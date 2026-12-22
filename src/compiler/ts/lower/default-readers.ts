import type ts from 'typescript';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { eachExpr } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import { markHelper } from '../optional/helpers.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from './push-diag.js';
import { paramDefault } from './param-defaults.js';

const READERS = new WeakMap<Expr, FuncDecl>();

function readsAName(value: Expr, names: ReadonlySet<string>): boolean {
  let found = false;
  eachExpr(value, (e) => {
    if (e.op === 'varref' && names.has(e.name)) found = true;
  });
  return found;
}

function readerOf(value: Expr, name: string): FuncDecl {
  let reader = READERS.get(value);
  if (reader === undefined) {
    reader = { name, params: [], ret: value.type, body: [{ s: 'return', expr: value }] };
    markHelper(reader);
    READERS.set(value, reader);
  }
  return reader;
}

function isHidden(value: Expr, scope: LoweringScope): boolean {
  return readsAName(value, new Set(scope.owner()?.params.map((p) => p.name)));
}

export function refuseHiddenReference(
  decl: FuncDecl,
  i: number,
  shown: string,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const param = decl.params[i]!;
  const value = paramDefault(decl, i, (n) => scope.structByName(n));
  if (param.mode !== 'inout' || value === undefined || !isHidden(value, scope)) return false;
  const message =
    `"${shown}" writes the object that "${param.name}" takes by default, and a parameter of this ` +
    'function has the name of that object: not supported yet (change 0142). Rename the parameter ' +
    `of this function, or pass "${param.name}" in the call.`;
  pushDiag(diagnostics, sourceFile, node, message, TS_CODES.UNSUPPORTED);
  return true;
}

export function defaultInScope(decl: FuncDecl, i: number, scope: LoweringScope): Expr | undefined {
  const value = paramDefault(decl, i, (n) => scope.structByName(n));
  if (value === undefined) return undefined;
  if (!isHidden(value, scope)) return value;
  const reader = readerOf(value, `${decl.name}_default_${decl.params[i]!.name}`);
  return { op: 'call', type: reader.ret, fn: reader.name, args: [], declRef: reader };
}
