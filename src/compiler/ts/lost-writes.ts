import ts from 'typescript';
import type { Expr, FuncDecl, ModuleVarDecl, Stmt } from '../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { atomicWriteRoot, fnWrites } from '../../core/passes/effects.js';
import { collectLocals } from '../../core/passes/opt/expr-utils.js';
import type { SourceSpan } from '../../core/ir/span.js';
import { emittedMemberName } from './class-names/member-names.js';
import { staticFieldDeclarations } from './class-names/static-fields.js';
import { TS_CODES } from './codes.js';
import { diagnosticAtSpan } from './diagnostic.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { moduleVarSourceName } from './module-var-names.js';
import { staticConstName } from './static-const-name.js';
import { authorTypeText } from './written-context.js';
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
  binding: string,
): string =>
  `${written} is written in ${writer}, which no entry calls, and an entry reads it: ` +
  `${kind === 'let' ? 'a top-level let' : 'a static field'} is per invocation, so the write never ` +
  `reaches ${entry} or a later call. Pass the value from the host instead: ` +
  `declare const ${written.slice(written.lastIndexOf('.') + 1)}: ${binding}, ` +
  `and give it at the call.`;

function hostBinding(type: ShaderType): string {
  const written = authorTypeText(type);
  const host = written === 'bool' ? 'u32' : written.replace(/^vec([234])b$/, 'vec$1u');
  return `${type.kind === 'array' ? 'storage' : 'uniform'}<${host}>`;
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
    const write = (target: Expr | undefined, span: SourceSpan | undefined): void => {
      if (target === undefined) return;
      const root = rootOf(target);
      if (root.op === 'varref' && vars.has(root.name) && !owned.has(root.name))
        uses.writes.push({ variable: root.name, span, in: fn });
    };
    const walk = (stmt: Stmt): void => {
      if (stmt.s === 'assign' || stmt.s === 'assignOp') write(stmt.target, stmt.span);
      eachStmtExpr(
        stmt,
        (expr) =>
          eachExpr(expr, (e) => {
            if (e.op === 'varref' && vars.has(e.name) && !owned.has(e.name)) uses.reads.add(e.name);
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
  nodes: ReadonlyMap<string, ts.NamedDeclaration>,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const perInvocation = new Map(vars.filter((v) => v.space === 'private').map((v) => [v.name, v]));
  const entries = funcs
    .filter((f) => f.stage !== undefined)
    .sort((a, b) => (nodes.get(a.name)?.pos ?? 0) - (nodes.get(b.name)?.pos ?? 0));
  if (perInvocation.size === 0 || entries.length === 0) return;
  if (diagnostics.some((d) => d.category === 'error')) return;
  const uses = usesOf(funcs, new Set(perInvocation.keys()));
  const reached = entries.map((entry) => ({
    entry,
    funcs: reachedFrom(entry, uses),
  }));
  const reachedWrites = new Set(
    reached.flatMap((r) => [...r.funcs].flatMap((f) => uses.get(f)!.writes.map((w) => w.variable))),
  );
  const statics = new Map(
    [...staticFieldDeclarations(sourceFile).keys()].map((field) => {
      const dot = field.indexOf('.');
      return [staticConstName(field.slice(0, dot), emittedMemberName(field.slice(dot + 1))), field];
    }),
  );
  const seen = new Set<string>();
  for (const fn of funcs) {
    for (const w of uses.get(fn)!.writes) {
      if (reachedWrites.has(w.variable)) continue;
      const reader = reached.find((r) =>
        [...r.funcs].some((f) => uses.get(f)!.reads.has(w.variable)),
      );
      if (reader === undefined) continue;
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
          hostBinding(decl.type),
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
