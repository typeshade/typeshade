import type { Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { eachExpr } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import { markHelper } from '../optional/helpers.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authoredParamName } from './authored-param-name.js';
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

const ownParams = (scope: LoweringScope): FuncDecl['params'] => scope.owner()?.params ?? [];

const isHidden = (value: Expr, params: FuncDecl['params']): boolean =>
  readsAName(value, new Set(params.map((p) => p.name)));

export function refuseHiddenReference(
  decl: FuncDecl,
  i: number,
  shown: string,
  node: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const param = decl.params[i]!;
  const value = paramDefault(decl, i, (n) => scope.structByName(n));
  if (param.mode !== 'inout' || value === undefined || !isHidden(value, ownParams(scope)))
    return false;
  const message =
    `"${shown}" writes the object that "${authoredParamName(param)}" takes by default, and that default reads a ` +
    'name that a parameter of this function hides: not supported yet (change 0142). Rename the ' +
    'parameter of this function.';
  pushDiag(diagnostics, sourceFile, node, message, TS_CODES.UNSUPPORTED);
  return true;
}

export function defaultInScope(
  decl: FuncDecl,
  i: number,
  scope: LoweringScope,
  hiding: FuncDecl['params'] = ownParams(scope),
): Expr | undefined {
  const value = paramDefault(decl, i, (n) => scope.structByName(n));
  if (value === undefined) return undefined;
  if (!isHidden(value, hiding)) return value;
  const reader = readerOf(value, `${decl.name}_default_${authoredParamName(decl.params[i]!)}`);
  return { op: 'call', type: reader.ret, fn: reader.name, args: [], declRef: reader };
}
