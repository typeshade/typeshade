// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Node, SourceFile } from 'typescript/ast';
import { isParameterDeclaration } from 'typescript/ast/is';
import type { BindingDecl, Expr, FuncDecl, ModuleVarDecl, Stmt } from '../../core/ir/nodes.js';
import { sourceSpanOf } from '../../core/ir/span.js';
import { mapChildren, mapStmtExpr } from '../../core/ir/visit.js';
import { isRuntimeArray } from '../../core/passes/kernel-lower-ir.js';
import { TS_CODES } from './codes.js';
import { diagnosticAtSpan, makeDiagnostic, type TsCompilerDiagnostic } from './diagnostic.js';
import { namesIn } from './function-values/cells/index-names.js';
import { kernelSourceNames } from './kernel-loops.js';
import { renamedModuleVar } from './module-var-names.js';

const isEntry = (f: FuncDecl): boolean => f.stage !== undefined || f.kernel === true;

function renameVarrefs(f: FuncDecl, renamed: ReadonlyMap<string, string>): void {
  const expr = (e: Expr): Expr => {
    const inner = mapChildren(e, expr);
    const name = inner.op === 'varref' ? renamed.get(inner.name) : undefined;
    return name === undefined ? inner : ({ ...inner, name } as Expr);
  };
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, expr, stmt);
  Object.assign(f, { body: f.body.map(stmt) });
}

function hiddenReads(f: FuncDecl): ReadonlySet<string> {
  const isAParamOp = (p: FuncDecl['params'][number]): boolean =>
    p.mode !== 'inout' || isRuntimeArray(p.type);
  const params = new Set(f.params.filter(isAParamOp).map((p) => p.name));
  const found = new Set<string>();
  const expr = (e: Expr): Expr => {
    if (e.op === 'varref' && params.has(e.name)) found.add(e.name);
    return mapChildren(e, expr);
  };
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, expr, stmt);
  f.body.forEach(stmt);
  return found;
}

const hiddenBindingSentence = (name: string, entry: string): string =>
  `The parameter "${name}" of "${entry}" has the name of a binding that code written into ` +
  `"${entry}" reads, and the host reads both names, which is not supported yet: rename the parameter.`;

function parameterNode(sourceFile: SourceFile, f: FuncDecl, name: string): Node | undefined {
  const span = sourceSpanOf(f);
  if (span === undefined) return undefined;
  const find = (node: Node): Node | undefined => {
    if (node.end <= span.start || node.pos >= span.start + span.length) return undefined;
    if (isParameterDeclaration(node) && node.name.getText(sourceFile) === name) return node;
    return node.forEachChild(find);
  };
  return find(sourceFile);
}

function refusalAt(
  sourceFile: SourceFile,
  f: FuncDecl,
  name: string,
  message: string,
): TsCompilerDiagnostic {
  const at = parameterNode(sourceFile, f, name);
  return at === undefined
    ? diagnosticAtSpan(sourceFile, sourceSpanOf(f), undefined, message, TS_CODES.UNSUPPORTED)
    : makeDiagnostic(sourceFile, at, message, TS_CODES.UNSUPPORTED);
}

interface Declared {
  readonly funcs: readonly FuncDecl[];
  readonly vars: readonly ModuleVarDecl[];
  readonly bindings: readonly BindingDecl[];
}

export const namesOf = (...lists: (readonly { readonly name: string }[])[]): string[] =>
  lists.flatMap((list) => list.map((d) => d.name));

export function giveWayToEntryParameters(
  sourceFile: SourceFile,
  { funcs, vars, bindings }: Declared,
  names: readonly string[],
  diagnostics: TsCompilerDiagnostic[],
): ModuleVarDecl[] {
  const hidden = new Set<string>();
  for (const f of funcs.filter(isEntry))
    for (const name of hiddenReads(f)) {
      hidden.add(name);
      if (!bindings.some((b) => b.name === name)) continue;
      const message = hiddenBindingSentence(name, f.name);
      diagnostics.push(refusalAt(sourceFile, f, name, message));
    }
  if (!vars.some((v) => hidden.has(v.name))) return [...vars];
  const taken = new Set([...names, ...namesOf(vars)]);
  for (const f of funcs) for (const name of [f.name, ...namesIn(f)]) taken.add(name);
  const out = vars.map((v) => (hidden.has(v.name) ? renamedModuleVar(v, taken) : v));
  const renamed = new Map(
    out.flatMap((v, i) => (v === vars[i] ? [] : [[vars[i]!.name, v.name] as const])),
  );
  for (const f of funcs) {
    renameVarrefs(f, renamed);
    const names = kernelSourceNames.get(f);
    if (names === undefined) continue;
    const values = new Map([
      ...names.values,
      ...[...renamed].map(([from, to]) => [to, from] as const),
    ]);
    kernelSourceNames.set(f, { ...names, values });
  }
  return out;
}
