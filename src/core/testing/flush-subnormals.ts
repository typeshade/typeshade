import { abs, type ModuleDecl } from '../ir/index.js';
import { withEachResult } from './f32-results.js';

const LEAST_NORMAL = 2 ** -126;

export const flushSubnormals = (m: ModuleDecl): ModuleDecl =>
  withEachResult(
    m,
    'flushSubnormal',
    (e) => e.op === 'binop',
    (x) => abs(x).lt(LEAST_NORMAL).select(x.mul(0), x),
  );
