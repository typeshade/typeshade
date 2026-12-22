import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { eachExpr } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import { markHelper } from '../optional/helpers.js';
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

export function defaultInScope(decl: FuncDecl, i: number, scope: LoweringScope): Expr | undefined {
  const value = paramDefault(decl, i, (n) => scope.structByName(n));
  if (value === undefined) return undefined;
  const hidden = new Set(scope.owner()?.params.map((p) => p.name));
  if (!readsAName(value, hidden)) return value;
  const reader = readerOf(value, `${decl.name}_default_${decl.params[i]!.name}`);
  return { op: 'call', type: reader.ret, fn: reader.name, args: [], declRef: reader };
}
