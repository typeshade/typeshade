import { stringToToken } from 'typescript/ast/scanner';
import type { Declaration, Node, SourceFile } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import { isIdentifier, isVariableStatement } from 'typescript/ast/is';
import type {
  BindingDecl,
  Expr,
  FuncDecl,
  ModuleVarDecl,
  Stmt,
  StructDecl,
} from '../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { atomicWriteRoot, fnWrites } from '../../core/passes/effects.js';
import { collectLocals } from '../../core/passes/opt/expr-utils.js';
import type { SourceSpan } from '../../core/ir/span.js';
import { checkHostShareable } from './bindings/host-shareable.js';
import { emittedMemberName } from './class-names/member-names.js';
import { staticFieldDeclarations } from './class-names/static-fields.js';
import { TS_CODES } from './codes.js';
import { diagnosticAtSpan } from './diagnostic.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { moduleVarSourceName } from './module-var-names.js';
import { authorNameOf, innermostAt } from './lost-writes/author-name.js';
import { declarationKey, referencesOfUnlowered } from './lost-writes/unlowered.js';
import { staticConstName } from './static-const-name.js';
import { authorTypeText, programFileOf } from './written-context.js';
import type { ShaderType } from '../../core/ir/types.js';

interface Write {
  readonly variable: string;
  readonly span: SourceSpan | undefined;
  readonly in: FuncDecl;
  readonly step: Step;
  readonly argument: Expr | undefined;
}

interface Step {
  readonly reads: Set<string>;
  readonly readAt: Set<Expr>;
  readonly calls: Map<FuncDecl, SourceSpan | undefined>;
}

interface Uses {
  readonly writes: Write[];
  readonly steps: Step[];
}

const rootOf = (e: Expr): Expr => (e.op === 'index' || e.op === 'member' ? rootOf(e.base) : e);

export const lostWriteMessage = (
  written: string,
  writer: string,
  entry: string,
  kind: 'let' | 'static',
  binding: string | undefined,
): string =>
  `${written} is written in ${writer}, and no write of it reaches ${entry}: ` +
  `${kind === 'let' ? 'a top-level let' : 'a static field'} is per invocation, so a write in a ` +
  `host call or in another file's entry never reaches ${entry} or a later call. ` +
  `Pass the value from the host instead: ` +
  (binding === undefined
    ? 'declare it as a uniform or storage binding and give it at the call.'
    : `declare const ${binding}, and give it at the call.`);

type Structs = ReadonlyMap<string, StructDecl>;

const isLane = (t: ShaderType): boolean =>
  (t.kind === 'scalar' && ['f32', 'i32', 'u32'].includes(t.scalar)) ||
  (t.kind === 'vec' && ['f32', 'i32', 'u32'].includes(t.elem));

const isStorageElement = (t: ShaderType, structs: Structs): boolean =>
  isLane(t) ||
  (t.kind === 'struct' &&
    structs
      .get(t.name)
      ?.fields.every(
        (f) =>
          isLane(f.type) &&
          (f.type.kind === 'scalar' || (f.type.kind === 'vec' && f.type.elem === 'f32')),
      ) === true);

const isArrayFree = (t: ShaderType, structs: Structs): boolean =>
  t.kind !== 'array' &&
  (t.kind !== 'struct' ||
    structs.get(t.name)?.fields.every((f) => isArrayFree(f.type, structs)) === true);

function hostDeclaration(
  written: string,
  type: ShaderType,
  structs: Structs,
  sourceFile: SourceFile,
  node: Node,
): string | undefined {
  const name = written.slice(written.lastIndexOf('.') + 1).replace(/^#/, '');
  const author = authorTypeText(type);
  const spelled = author.replace(/^bool$/, 'u32').replace(/^vec([234])b$/, 'vec$1u');
  if (/[|{]|=>/.test(spelled) || isReservedWord(name)) return undefined;
  if (type.kind === 'array') {
    const taken = type.sizeOverride === undefined && isStorageElement(type.elem, structs);
    return taken ? `${name}: storage<${spelled}>` : undefined;
  }
  if (!isArrayFree(type, structs)) return undefined;
  const refused: TsCompilerDiagnostic[] = [];
  if (spelled === author)
    checkHostShareable(
      { name, type, space: 'uniform' } as BindingDecl,
      structs,
      sourceFile,
      node,
      refused,
    );
  return refused.length === 0 ? `${name}: uniform<${spelled}>` : undefined;
}

function isReservedWord(name: string): boolean {
  const kind = stringToToken(name);
  return (
    kind !== undefined &&
    kind >= SyntaxKind.FirstReservedWord &&
    kind <= SyntaxKind.LastFutureReservedWord
  );
}

function usesOf(
  funcs: readonly FuncDecl[],
  vars: ReadonlySet<string>,
): ReadonlyMap<FuncDecl, Uses> {
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const paramWrites = fnWrites({
    consts: [],
    structs: [],
    bindings: [],
    funcs: [...funcs],
  });
  const out = new Map<FuncDecl, Uses>();
  for (const fn of funcs) {
    const owned = new Set(fn.params.map((p) => p.name));
    collectLocals(fn.body, owned);
    const uses: Uses = { writes: [], steps: [] };
    const walk = (stmt: Stmt): void => {
      const step: Step = {
        reads: new Set(),
        readAt: new Set(),
        calls: new Map(),
      };
      uses.steps.push(step);
      let overwritten = stmt.s === 'assign' ? rootOf(stmt.target) : undefined;
      const write = (
        target: Expr | undefined,
        span: SourceSpan | undefined,
        throughArgument = false,
      ): void => {
        if (target === undefined) return;
        const root = rootOf(target);
        if (root.op !== 'varref' || !vars.has(root.name) || owned.has(root.name)) return;
        const argument = throughArgument ? root : undefined;
        uses.writes.push({ variable: root.name, span, in: fn, step, argument });
      };
      if (stmt.s === 'assign' || stmt.s === 'assignOp') write(stmt.target, stmt.span);
      eachStmtExpr(
        stmt,
        (expr) =>
          eachExpr(expr, (e) => {
            if (e === overwritten) overwritten = undefined;
            else if (e.op === 'varref' && vars.has(e.name) && !owned.has(e.name)) {
              step.reads.add(e.name);
              step.readAt.add(e);
            }
            if (e.op !== 'call') return;
            const callee = e.declRef ?? byName.get(e.fn);
            if (callee === undefined) {
              const root = atomicWriteRoot(e);
              if (root !== undefined) write(e.args[0], e.span ?? stmt.span, true);
              return;
            }
            if (!step.calls.has(callee)) step.calls.set(callee, e.span ?? stmt.span);
            callee.params.forEach((p, i) => {
              if (p.mode === 'inout' && paramWrites.get(callee.name)?.has(p.name) === true)
                write(e.args[i], e.span ?? stmt.span, true);
            });
          }),
        walk,
      );
    };
    for (const stmt of fn.body) walk(stmt);
    out.set(fn, uses);
  }
  return out;
}

function reachedFrom(
  entry: FuncDecl,
  uses: ReadonlyMap<FuncDecl, Uses>,
  skipped?: Step,
): ReadonlySet<FuncDecl> {
  const seen = new Set<FuncDecl>([entry]);
  for (const fn of seen)
    for (const step of uses.get(fn)?.steps ?? [])
      if (step !== skipped) for (const callee of step.calls.keys()) seen.add(callee);
  return seen;
}

const readsReached = (
  from: ReadonlySet<FuncDecl>,
  uses: ReadonlyMap<FuncDecl, Uses>,
  variable: string,
  skipped?: Step,
): boolean =>
  [...from].some((f) =>
    uses.get(f)?.steps.some((step) => step !== skipped && step.reads.has(variable)),
  );

function writtenAt(write: Write, uses: ReadonlyMap<FuncDecl, Uses>): readonly Write[] {
  if (write.span !== undefined) return [write];
  const callers = [...uses].flatMap(([caller, { steps }]) =>
    steps.flatMap((step) => {
      const span = step.calls.get(write.in);
      return span === undefined ? [] : [{ ...write, span, in: caller, step }];
    }),
  );
  return callers.length === 0 ? [write] : callers;
}

const isOwn = (node: Node | undefined): boolean => node === undefined || programFileOf(node) === 0;

function ownVariables(
  sourceFile: SourceFile,
  statics: ReadonlyMap<string, string>,
): ReadonlyMap<string, Declaration> {
  const names = new Map<string, Declaration>();
  for (const stmt of sourceFile.statements) {
    if (!isVariableStatement(stmt) || !isOwn(stmt)) continue;
    for (const d of stmt.declarationList.declarations)
      if (isIdentifier(d.name)) names.set(d.name.text, d);
  }
  const fields = staticFieldDeclarations(sourceFile);
  for (const [name, field] of statics) {
    const declaration = fields.get(field);
    if (declaration !== undefined && isOwn(declaration)) names.set(name, declaration);
  }
  return names;
}

function writerName(write: Write, node: Node | undefined, sourceFile: SourceFile): string {
  const written = write.span === undefined ? undefined : innermostAt(sourceFile, write.span.start);
  return authorNameOf(written) ?? authorNameOf(node) ?? write.in.name;
}

export function dropLostWritesOnError(diagnostics: TsCompilerDiagnostic[]): void {
  if (!diagnostics.some((d) => d.category === 'error')) return;
  const kept = diagnostics.filter((d) => d.code !== TS_CODES.MODULE_VAR_WRITE_LOST);
  diagnostics.splice(0, diagnostics.length, ...kept);
}

const withoutSemicolon = (sourceFile: SourceFile, span: SourceSpan | undefined) =>
  span !== undefined && sourceFile.text[span.start + span.length - 1] === ';'
    ? { ...span, length: span.length - 1 }
    : span;

export function warnLostWrites(
  funcs: readonly FuncDecl[],
  vars: readonly ModuleVarDecl[],
  structs: Structs,
  nodes: ReadonlyMap<string, Declaration>,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const statics = new Map(
    [...staticFieldDeclarations(sourceFile).keys()].map((field) => {
      const dot = field.indexOf('.');
      return [staticConstName(field.slice(0, dot), emittedMemberName(field.slice(dot + 1))), field];
    }),
  );
  const declaredHere = ownVariables(sourceFile, statics);
  const perInvocation = new Map(
    vars
      .filter((v) => v.space === 'private' && declaredHere.has(moduleVarSourceName(v)))
      .map((v) => [v.name, v]),
  );
  const ownFuncs = funcs.filter((f) => isOwn(nodes.get(f.name)));
  const entries = ownFuncs
    .filter((f) => f.stage !== undefined || f.kernel === true)
    .sort((a, b) => (nodes.get(a.name)?.pos ?? 0) - (nodes.get(b.name)?.pos ?? 0));
  if (perInvocation.size === 0 || entries.length === 0) return;
  if (diagnostics.some((d) => d.category === 'error')) return;
  const uses = usesOf(funcs, new Set(perInvocation.keys()));
  const reached = entries.map((entry) => ({
    entry,
    funcs: reachedFrom(entry, uses),
  }));
  const reachedWrites = new Set(
    reached.flatMap((r) =>
      [...r.funcs].flatMap((f) => (uses.get(f)?.writes ?? []).map((w) => w.variable)),
    ),
  );
  const pending = referencesOfUnlowered(
    sourceFile,
    sourceFile.statements.filter(isOwn),
    new Set(funcs.map((f) => declarationKey(nodes.get(f.name)))),
  );
  const isReadBack = (w: Write, declaration: Declaration): boolean => {
    const readsBeside = [...w.step.readAt].some(
      (e) => e !== w.argument && e.op === 'varref' && e.name === w.variable,
    );
    if (w.argument !== undefined && readsBeside) return true;
    const reachesWrite = (f: FuncDecl): boolean => reachedFrom(f, uses).has(w.in);
    const reachesRead = (f: FuncDecl): boolean =>
      readsReached(reachedFrom(f, uses, w.step), uses, w.variable, w.step);
    if (ownFuncs.some((f) => reachesWrite(f) && reachesRead(f))) return true;
    return pending.some((references) => {
      const used = ownFuncs.filter((f) => {
        const node = declarationKey(nodes.get(f.name));
        return node !== undefined && references.has(node);
      });
      return used.some(reachesWrite) && (references.has(declaration) || used.some(reachesRead));
    });
  };
  const siteOf = (w: Write): string | Write =>
    w.span === undefined ? w : `${String(w.span.start)}:${w.variable}`;
  const lost = ownFuncs.flatMap((fn) =>
    (uses.get(fn)?.writes ?? []).flatMap((w) => {
      if (!perInvocation.has(w.variable) || reachedWrites.has(w.variable)) return [];
      const reader = reached.find((r) => readsReached(r.funcs, uses, w.variable));
      if (reader === undefined) return [];
      return writtenAt(w, uses)
        .filter((at) => ownFuncs.includes(at.in))
        .map((at) => ({ fn: at.in, w: at, reader }));
    }),
  );
  const observed = new Set(
    lost
      .filter(({ w }) =>
        isReadBack(w, declaredHere.get(moduleVarSourceName(perInvocation.get(w.variable)!))!),
      )
      .map(({ w }) => siteOf(w)),
  );
  const seen = new Set<string>();
  for (const { fn, w, reader } of lost) {
    if (observed.has(siteOf(w))) continue;
    const decl = perInvocation.get(w.variable)!;
    const field = statics.get(decl.name);
    const written = field ?? moduleVarSourceName(decl);
    const diagnostic = diagnosticAtSpan(
      sourceFile,
      withoutSemicolon(sourceFile, w.span),
      nodes.get(fn.name),
      lostWriteMessage(
        written,
        writerName(w, nodes.get(fn.name), sourceFile),
        reader.entry.name,
        field === undefined ? 'let' : 'static',
        hostDeclaration(written, decl.type, structs, sourceFile, nodes.get(fn.name) ?? sourceFile),
      ),
      TS_CODES.MODULE_VAR_WRITE_LOST,
      'warning',
    );
    const key = `${diagnostic.fileName}:${String(diagnostic.start)}:${String(diagnostic.length)}:${w.variable}`;
    if (seen.has(key)) continue;
    seen.add(key);
    diagnostics.push(diagnostic);
  }
}
