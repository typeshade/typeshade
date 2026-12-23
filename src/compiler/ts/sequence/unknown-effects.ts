import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { isBuiltinId } from '../../../core/builtin-ids.js';
import { isAtomicIntrinsic } from '../../../core/intrinsics.js';
import { CHECK_FN } from '../../../core/check-message.js';
import { atomicWriteRoot, EFFECTFUL_INTRINSICS } from '../../../core/passes/effects.js';
import { INTERNAL_OPS } from '../internal-ops.js';

type Call = Extract<Expr, { op: 'call' }>;
type ByName = ReadonlyMap<string, FuncDecl>;

const isNamed = (e: Expr): boolean =>
  e.op === 'index' || e.op === 'member' ? isNamed(e.base) : e.op === 'varref' || e.op === 'param';

const WRITES_ITS_FIRST: ReadonlySet<string> = new Set([
  'textureStore',
  'push',
  'collectionAdd',
  'collectionSet',
]);

const isKnownBuiltin = (id: string): boolean =>
  isBuiltinId(id) ||
  EFFECTFUL_INTRINSICS.has(id) ||
  Object.hasOwn(INTERNAL_OPS, id) ||
  id === CHECK_FN ||
  id.startsWith('console.');

export function mayWriteAnything(x: Call, byName: ByName): boolean {
  if (x.host === true) return false;
  if (x.declRef === undefined && isKnownBuiltin(x.fn)) {
    const writes = WRITES_ITS_FIRST.has(x.fn) || (isAtomicIntrinsic(x.fn) && x.fn !== 'atomicLoad');
    return writes && atomicWriteRoot(x) === undefined;
  }
  const callee = byName.get(x.fn);
  if (callee === undefined) return true;
  return callee.params.some((p, i) => p.mode === 'inout' && x.args[i] && !isNamed(x.args[i]));
}

export function functionsThatMayWriteAnything(byName: ByName): ReadonlySet<string> {
  const found = new Set<string>();
  const callers = new Map<string, Set<string>>();
  for (const f of byName.values()) {
    const visit = (s: Stmt): void => {
      if (s.s === 'raw') found.add(f.name);
      if ((s.s === 'assign' || s.s === 'assignOp') && !isNamed(s.target)) found.add(f.name);
      eachStmtExpr(
        s,
        (e) =>
          eachExpr(e, (x) => {
            if (x.op !== 'call') return;
            if (mayWriteAnything(x, byName)) found.add(f.name);
            if (byName.has(x.fn)) callers.set(x.fn, (callers.get(x.fn) ?? new Set()).add(f.name));
          }),
        visit,
      );
    };
    f.body.forEach(visit);
  }
  for (const name of found) for (const caller of callers.get(name) ?? []) found.add(caller);
  return found;
}
