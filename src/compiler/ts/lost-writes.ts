import ts from 'typescript';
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
import { staticConstName } from './static-const-name.js';
import { authorTypeText, programFileOf } from './written-context.js';
import type { ShaderType } from '../../core/ir/types.js';

interface Write {
  readonly variable: string;
  readonly span: SourceSpan | undefined;
  readonly in: FuncDecl;
}

interface Uses {
  readonly writes: Write[];
  readonly reads: Set<string>;
  readonly calls: Set<FuncDecl>;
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
  sourceFile: ts.SourceFile,
  node: ts.Node,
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
  const kind = ts.identifierToKeywordKind(ts.factory.createIdentifier(name));
  return (
    kind !== undefined &&
    kind >= ts.SyntaxKind.FirstReservedWord &&
    kind <= ts.SyntaxKind.LastFutureReservedWord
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
    const uses: Uses = { writes: [], reads: new Set(), calls: new Set() };
    const walk = (stmt: Stmt): void => {
      const written = new Set<string>();
      const read = new Set<string>();
      const write = (target: Expr | undefined, span: SourceSpan | undefined): void => {
        if (target === undefined) return;
        const root = rootOf(target);
        if (root.op !== 'varref' || !vars.has(root.name) || owned.has(root.name)) return;
        written.add(root.name);
        uses.writes.push({ variable: root.name, span, in: fn });
      };
      if (stmt.s === 'assign' || stmt.s === 'assignOp') write(stmt.target, stmt.span);
      eachStmtExpr(
        stmt,
        (expr) =>
          eachExpr(expr, (e) => {
            if (e.op === 'varref' && vars.has(e.name) && !owned.has(e.name)) read.add(e.name);
            if (e.op !== 'call') return;
            const callee = e.declRef ?? byName.get(e.fn);
            if (callee === undefined) {
              const root = atomicWriteRoot(e);
              if (root !== undefined) write(e.args[0], e.span ?? stmt.span);
              return;
            }
            uses.calls.add(callee);
            callee.params.forEach((p, i) => {
              if (p.mode === 'inout' && paramWrites.get(callee.name)?.has(p.name) === true)
                write(e.args[i], e.span ?? stmt.span);
            });
          }),
        walk,
      );
      for (const name of read) if (!written.has(name)) uses.reads.add(name);
    };
    for (const stmt of fn.body) walk(stmt);
    out.set(fn, uses);
  }
  return out;
}

function reachedFrom(entry: FuncDecl, uses: ReadonlyMap<FuncDecl, Uses>): ReadonlySet<FuncDecl> {
  const seen = new Set<FuncDecl>([entry]);
  for (const fn of seen) for (const callee of uses.get(fn)?.calls ?? []) seen.add(callee);
  return seen;
}

const readsReached = (
  from: ReadonlySet<FuncDecl>,
  uses: ReadonlyMap<FuncDecl, Uses>,
  variable: string,
): boolean => [...from].some((f) => uses.get(f)?.reads.has(variable) === true);

const isOwn = (node: ts.Node | undefined): boolean =>
  node === undefined || programFileOf(node) === 0;

function ownVariableNames(
  sourceFile: ts.SourceFile,
  statics: ReadonlyMap<string, string>,
): ReadonlySet<string> {
  const names = new Set<string>();
  for (const stmt of sourceFile.statements) {
    if (!ts.isVariableStatement(stmt) || !isOwn(stmt)) continue;
    for (const d of stmt.declarationList.declarations)
      if (ts.isIdentifier(d.name)) names.add(d.name.text);
  }
  const fields = staticFieldDeclarations(sourceFile);
  for (const [name, field] of statics) if (isOwn(fields.get(field))) names.add(name);
  return names;
}

function writerName(fn: FuncDecl, node: ts.Node | undefined): string {
  if (node === undefined) return fn.name;
  const own = (node as ts.NamedDeclaration).name;
  const holder = node.parent;
  const name =
    own !== undefined
      ? own.getText()
      : ts.isVariableDeclaration(holder) || ts.isPropertyDeclaration(holder)
        ? holder.name.getText()
        : ts.isConstructorDeclaration(node)
          ? 'constructor'
          : fn.name;
  return ts.isClassLike(holder) && holder.name !== undefined ? `${holder.name.text}.${name}` : name;
}

const withoutSemicolon = (sourceFile: ts.SourceFile, span: SourceSpan | undefined) =>
  span !== undefined && sourceFile.text[span.start + span.length - 1] === ';'
    ? { ...span, length: span.length - 1 }
    : span;

export function warnLostWrites(
  funcs: readonly FuncDecl[],
  vars: readonly ModuleVarDecl[],
  structs: Structs,
  nodes: ReadonlyMap<string, ts.NamedDeclaration>,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const statics = new Map(
    [...staticFieldDeclarations(sourceFile).keys()].map((field) => {
      const dot = field.indexOf('.');
      return [staticConstName(field.slice(0, dot), emittedMemberName(field.slice(dot + 1))), field];
    }),
  );
  const declaredHere = ownVariableNames(sourceFile, statics);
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
  const hostReach = new Map<FuncDecl, ReadonlySet<FuncDecl>>();
  const reachOf = (fn: FuncDecl): ReadonlySet<FuncDecl> => {
    const known = hostReach.get(fn) ?? reachedFrom(fn, uses);
    hostReach.set(fn, known);
    return known;
  };
  const isReadBack = (w: Write): boolean =>
    ownFuncs.some((f) => reachOf(f).has(w.in) && readsReached(reachOf(f), uses, w.variable));
  const seen = new Set<string>();
  for (const fn of ownFuncs) {
    for (const w of uses.get(fn)?.writes ?? []) {
      if (!perInvocation.has(w.variable) || reachedWrites.has(w.variable)) continue;
      const reader = reached.find((r) => readsReached(r.funcs, uses, w.variable));
      if (reader === undefined || isReadBack(w)) continue;
      const decl = perInvocation.get(w.variable)!;
      const field = statics.get(decl.name);
      const diagnostic = diagnosticAtSpan(
        sourceFile,
        withoutSemicolon(sourceFile, w.span),
        nodes.get(fn.name),
        lostWriteMessage(
          field ?? moduleVarSourceName(decl),
          writerName(fn, nodes.get(fn.name)),
          reader.entry.name,
          field === undefined ? 'let' : 'static',
          hostDeclaration(
            field ?? moduleVarSourceName(decl),
            decl.type,
            structs,
            sourceFile,
            nodes.get(fn.name) ?? sourceFile,
          ),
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
}
