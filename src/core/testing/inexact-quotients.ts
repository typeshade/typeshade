import { bitcastF32, bitcastU32, Let, u32, type Expr, type ModuleDecl } from '../ir/index.js';
import { withEachResult } from './f32-results.js';

const EXPONENT = 0x7f800000;
const LEAST_NORMAL = 0x00800000;

export interface UnitsOff {
  readonly quotient: number;
  readonly root: number;
  readonly inverseRoot: number;
}

const isQuotient = (e: Expr): boolean => e.op === 'binop' && e.bop === '/';
const isCallOf =
  (name: string) =>
  (e: Expr): boolean =>
    e.op === 'call' && e.fn === name;

const moved = (m: ModuleDecl, name: string, isTaken: (e: Expr) => boolean, units: number) =>
  withEachResult(m, name, isTaken, (x) => {
    const bits = Let(bitcastU32(x));
    const exponent = Let(bits.bitAnd(EXPONENT));
    const isNormal = exponent.sub(u32(LEAST_NORMAL)).lt(u32(EXPONENT - LEAST_NORMAL));
    return isNormal.select(bitcastF32(bits.add(u32(units >>> 0))), x);
  });

export const inexactQuotients =
  (units: UnitsOff) =>
  (m: ModuleDecl): ModuleDecl => {
    const quotients = moved(m, 'inexact_quotient', isQuotient, units.quotient);
    const roots = moved(quotients, 'inexact_root', isCallOf('sqrt'), units.root);
    return moved(roots, 'inexact_inverse_root', isCallOf('inverseSqrt'), units.inverseRoot);
  };

// Why: WGSL §15.7.4 allows 2.5 ULP for a quotient, 2 for an inverse root, and for a root what a
// quotient over an inverse root gives. The rounding of the exact value adds half a unit.
export const WGSL_LIMITS: Readonly<Record<string, UnitsOff>> = {
  above: { quotient: 3, root: 7, inverseRoot: 2 },
  below: { quotient: -3, root: -7, inverseRoot: -2 },
  'above for a quotient and below for a root': { quotient: 3, root: -7, inverseRoot: -2 },
  'below for a quotient and above for a root': { quotient: -3, root: 7, inverseRoot: 2 },
};
