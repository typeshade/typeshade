import type { FuncDecl } from '../../ir/nodes.js';
import { DF64_INTEGER_LEAVES } from '../../fp64/df64-int.js';
import { DF64_SCALARS } from '../../fp64/df64-lib.js';
import { derivedMatrix } from '../../fp64/df64-lib/derived-matrix.js';
import { derivedScalar, wholePower } from '../../fp64/df64-lib/derived-scalar.js';
import { derivedVector } from '../../fp64/df64-lib/derived-vector.js';
import { lanewise } from '../../fp64/df64-lib/lanewise.js';
import { timesVector } from '../../fp64/df64-lib/matrix.js';
import { vectorHelper } from '../../fp64/df64-lib/vector.js';
import type { Width } from '../../fp64/df64-lib/vector-types.js';
import type { LowerCtx } from './context.js';
import { NO_HOST_CALLERS } from '../host-calls.js';
import { fetchesGuard, withGuardParam, withoutGuard } from './guard.js';
import { mapType } from './mapping.js';
import { lowerStmt } from './stmt.js';
import { helperCallees } from './usage.js';
import { markMade } from '../../ir/made.js';

const inHelper = (joinsProducts: boolean): LowerCtx => ({
  used: new Set(),
  vecWidths: new Set(),
  matShapes: new Map(),
  writes: Object.assign(new Map(), { hostCallers: NO_HOST_CALLERS }),
  runtimeNames: new Map(),
  constTypes: new Set(),
  fnNames: new Set(),
  settlesLoads: false,
  computed: new Set(),
  settledWrites: new Set(),
  joinsProducts,
  unrounded: new Set(),
  fresh: () => {
    throw new Error('a df64 helper writes no lane');
  },
});

interface Helper {
  readonly decl: FuncDecl;
  readonly guarded: boolean;
  readonly callees: readonly string[];
}

const SHAPED = /^df64_(?:v(\d)|m(\d)(?:x(\d))?)_(\w+)$/;
const WHOLE_POWER = /^df64_pow(\d+)$/;

class HelperLibrary {
  readonly #leaves: ReadonlyMap<string, FuncDecl> | undefined;
  readonly #ctx: LowerCtx;
  readonly #made = new Map<string, Helper>();

  constructor(leaves?: ReadonlyMap<string, FuncDecl>) {
    this.#leaves = leaves;
    this.#ctx = inHelper(leaves === undefined);
  }

  readonly guarded = (name: string): boolean => this.#made.get(name)?.guarded ?? false;

  closure(used: Iterable<string>): readonly FuncDecl[] {
    const decls = new Map<string, FuncDecl>();
    const add = (name: string): void => {
      if (decls.has(name)) return;
      const { decl, callees } = this.#helper(name);
      callees.forEach(add);
      decls.set(name, decl);
    };
    [...used].sort().forEach(add);
    return [...decls.values()];
  }

  #helper(name: string, called?: FuncDecl): Helper {
    const made = this.#made.get(name);
    if (made !== undefined) return made;
    const source = (this.#written(name) ?? called)!;
    const plain = this.#leaves === undefined ? source : withoutGuard(source);
    const callees = helperCallees(plain);
    let guarded = fetchesGuard(plain);
    for (const [callee, decl] of callees) guarded = this.#helper(callee, decl).guarded || guarded;
    const decl = guarded ? withGuardParam(plain, this.guarded) : plain;
    const helper = {
      decl: markMade({ ...decl, opaque: true }),
      guarded,
      callees: [...callees.keys()],
    };
    this.#made.set(name, helper);
    return helper;
  }

  #written(name: string): FuncDecl | undefined {
    const shaped = SHAPED.exec(name);
    if (shaped === null) return this.#scalar(name);
    const [, lanes, cols, rows = cols, base] = shaped;
    if (lanes === undefined) {
      const shape = {
        cols: Number(cols) as Width,
        rows: Number(rows) as Width,
      };
      return base === 'matvec' && this.#leaves === undefined
        ? timesVector(shape)
        : this.#lowered(derivedMatrix(shape, base!));
    }
    const n = Number(lanes) as Width;
    if (this.#leaves?.has(`df64_${base}`)) return this.#lanewise(n, base!);
    return (
      this.#leaves?.get(name) ??
      vectorHelper(n, name) ??
      this.#lowered(derivedVector(n, base!)) ??
      this.#lanewise(n, base!)
    );
  }

  #lowered(d: FuncDecl | undefined): FuncDecl | undefined {
    return (
      d && {
        ...d,
        params: d.params.map((p) => ({ ...p, type: mapType(p.type) })),
        ret: mapType(d.ret),
        body: d.body.flatMap((s) => lowerStmt(s, this.#ctx)),
      }
    );
  }

  #lanewise(n: Width, base: string): FuncDecl {
    return lanewise(n, this.#scalar(`df64_${base}`)!, `df64_v${n}_${base}`);
  }

  #scalar(name: string): FuncDecl | undefined {
    const power = WHOLE_POWER.exec(name);
    return (
      this.#leaves?.get(name) ??
      DF64_SCALARS.get(name) ??
      this.#lowered(
        power ? wholePower(Number(power[1])) : derivedScalar(name.slice('df64_'.length)),
      )
    );
  }
}

export const FLOAT_HELPERS = new HelperLibrary();
export const INTEGER_HELPERS = new HelperLibrary(DF64_INTEGER_LEAVES);
