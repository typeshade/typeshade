import { bitcastF32, bitcastU32, Let, u32, type Expr, type ModuleDecl } from '../ir/index.js';
import { withEachResult } from './f32-results.js';

const EXPONENT = 0x7f800000;
const LEAST_NORMAL = 0x00800000;

const isQuotientOrRoot = (e: Expr): boolean =>
  (e.op === 'binop' && e.bop === '/') ||
  (e.op === 'call' && (e.fn === 'sqrt' || e.fn === 'inverseSqrt'));

export const inexactQuotients =
  (ulps: number) =>
  (m: ModuleDecl): ModuleDecl =>
    withEachResult(m, 'inexact', isQuotientOrRoot, (x) => {
      const bits = Let(bitcastU32(x));
      const exponent = Let(bits.bitAnd(EXPONENT));
      const isNormal = exponent.sub(u32(LEAST_NORMAL)).lt(u32(EXPONENT - LEAST_NORMAL));
      return isNormal.select(bitcastF32(bits.add(u32(ulps >>> 0))), x);
    });
