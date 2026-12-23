import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { isBuiltinId } from '../../../core/builtin-ids.js';
import { CHECK_FN } from '../../../core/check-message.js';
import { atomicWriteRoot, EFFECTFUL_INTRINSICS } from '../../../core/passes/effects.js';
import { isAtomicIntrinsic } from '../../../core/intrinsics.js';

type Call = Extract<Expr, { op: 'call' }>;

const isNamed = (e: Expr): boolean =>
  e.op === 'index' || e.op === 'member' ? isNamed(e.base) : e.op === 'varref' || e.op === 'param';

const WRITES_ITS_FIRST: ReadonlySet<string> = new Set([
  'textureStore',
  'push',
  'collectionAdd',
  'collectionSet',
]);

const isKnownBuiltin = (id: string): boolean =>
  isBuiltinId(id) || EFFECTFUL_INTRINSICS.has(id) || id === CHECK_FN || id.startsWith('console.');

function unknownIn(x: Call, byName: ReadonlyMap<string, FuncDecl>): string | undefined {
  const callee = byName.get(x.fn);
  if (x.declRef === undefined && isKnownBuiltin(x.fn)) {
    const writes = WRITES_ITS_FIRST.has(x.fn) || (isAtomicIntrinsic(x.fn) && x.fn !== 'atomicLoad');
    return writes && atomicWriteRoot(x) === undefined ? 'writes a place with no name' : undefined;
  }
  if (callee === undefined) return 'is no function of the module and no builtin';
  const lost = callee.params.some((p, i) => p.mode === 'inout' && x.args[i] && !isNamed(x.args[i]));
  return lost ? 'writes a place with no name' : undefined;
}

export function assertKnownEffects(f: FuncDecl, byName: ReadonlyMap<string, FuncDecl>): void {
  const stop = (what: string, why: string): never => {
    throw new Error(`typeshade: in "${f.name}", ${what} ${why}, so its effect is not known.`);
  };
  const visit = (s: Stmt): void => {
    if (s.s === 'raw') stop('a raw statement', 'may write anything');
    if ((s.s === 'assign' || s.s === 'assignOp') && !isNamed(s.target))
      stop('an assignment', 'writes a place with no name');
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          const why = x.op === 'call' ? unknownIn(x, byName) : undefined;
          if (x.op === 'call' && why !== undefined) stop(`"${x.fn}"`, why);
        }),
      visit,
    );
  };
  f.body.forEach(visit);
}
