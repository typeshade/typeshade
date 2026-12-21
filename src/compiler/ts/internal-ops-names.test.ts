import { describe, it } from 'bun:test';
import { bothRefuse } from '../../testing/both-halves.js';
import { INTERNAL_OPS } from './internal-ops.js';

const ARGUMENTS: Readonly<Record<string, string>> = {
  __f64Hi: 'f64(1.)',
  __f64Lo: 'f64(1.)',
  __f64FromWords: 'u32(1), u32(2)',
  __f64ToI32: 'f64(1.)',
};

describe('an internal operation name in an author file', () => {
  it('names every internal operation in this test', () => {
    const missing = Object.keys(INTERNAL_OPS).filter((name) => ARGUMENTS[name] === undefined);
    if (missing.length > 0) throw new Error(`no arguments for ${missing.join(', ')}`);
  });

  it.each(Object.keys(INTERNAL_OPS))('%s is a name nothing declares', (name) => {
    bothRefuse(
      `"use typeshade";\nexport function f(): f32 { return f32(${name}(${ARGUMENTS[name] ?? ''})); }\n`,
      'TS8004',
      `Unknown function "${name}". Declare it in this file, or import it from another shader module.`,
    );
  });
});
