import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr } from '../../../../core/ir/visit.js';
import type { LoweringScope } from '../../context.js';

function rootOf(e: Expr): string | undefined {
  if (e.op === 'member' || e.op === 'index') return rootOf(e.base);
  return e.op === 'varref' || e.op === 'param' ? e.name : undefined;
}

function rootsOf(list: Expr): readonly string[] | undefined {
  if (list.op === 'select') {
    const yes = rootsOf(list.ifTrue);
    const no = rootsOf(list.ifFalse);
    return yes === undefined || no === undefined ? undefined : [...yes, ...no];
  }
  const root = rootOf(list);
  return root === undefined ? undefined : [root];
}

function calls(e: Expr): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'call' && x.declRef !== undefined) found = true;
  });
  return found;
}

function readsWhatItStores(places: readonly Expr[], list: Expr): boolean {
  const roots = rootsOf(list);
  if (roots === undefined || places.some(calls)) return false;
  return places.some((p) => roots.includes(rootOf(p) ?? ''));
}

function hold(prefix: string, value: Expr, scope: LoweringScope, out: Stmt[]): Expr {
  if (value.op === 'lit') return value;
  const name = scope.defineTemp(prefix, value.type);
  out.push({ s: 'let', name, expr: value });
  return { op: 'varref', type: value.type, name };
}

function heldPath(list: Expr, scope: LoweringScope, out: Stmt[]): Expr {
  switch (list.op) {
    case 'select':
      return {
        ...list,
        cond: hold('_list', list.cond, scope, out),
        ifTrue: heldPath(list.ifTrue, scope, out),
        ifFalse: heldPath(list.ifFalse, scope, out),
      };
    case 'member':
      return { ...list, base: heldPath(list.base, scope, out) };
    case 'index':
      return {
        ...list,
        base: heldPath(list.base, scope, out),
        idx: hold('_list', list.idx, scope, out),
      };
    default:
      return list;
  }
}

function elementAt(list: Expr, type: Expr['type'], idx: Expr): Expr {
  if (list.op !== 'select') return { op: 'index', type, base: list, idx };
  return {
    ...list,
    type,
    ifTrue: elementAt(list.ifTrue, type, idx),
    ifFalse: elementAt(list.ifFalse, type, idx),
  };
}

export function listSource(
  places: readonly Expr[],
  value: Expr,
  elem: Expr['type'],
  scope: LoweringScope,
): { readonly setup: Stmt[]; readonly element: (idx: Expr) => Expr } {
  const setup: Stmt[] = [];
  const list = readsWhatItStores(places, value)
    ? heldPath(value, scope, setup)
    : hold('_list', value, scope, setup);
  return { setup, element: (idx) => elementAt(list, elem, idx) };
}
