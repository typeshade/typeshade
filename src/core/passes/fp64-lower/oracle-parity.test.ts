import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../cpu-codegen.js';
import { compileModule } from '../../oracle.js';
import { flushSubnormals } from '../../testing/flush-subnormals.js';
import { mulberry32 } from '../../testing/random-ir.js';
import { MATRIX_FORMS } from '../../testing/f64-forms/matrix.js';
import { misses, moduleOf } from '../../testing/f64-forms/parity.js';
import { SCALAR_FORMS } from '../../testing/f64-forms/scalar.js';
import { VECTOR_FORMS } from '../../testing/f64-forms/vector.js';

const FORMS = { scalar: SCALAR_FORMS, vector: VECTOR_FORMS, matrix: MATRIX_FORMS };

describe.each([
  ['float', { scalar: 400, vector: 40, matrix: 20 }],
  ['integer', { scalar: 40, vector: 4, matrix: 2 }],
] as const)('an f64 operation of the %s flavour', (flavor, samples) => {
  it.each(['scalar', 'vector', 'matrix'] as const)(
    'gives the value of the CPU oracle for each %s form',
    (kind) => {
      expect(misses(FORMS[kind], flavor, samples[kind])).toEqual([]);
    },
  );

  it.each(['scalar', 'vector', 'matrix'] as const)(
    'gives it on a device that flushes subnormals for each %s form',
    (kind) => {
      expect(misses(FORMS[kind], flavor, samples[kind], flushSubnormals)).toEqual([]);
    },
  );
});

describe('an f64 operation of the CPU oracle', () => {
  it.each(['scalar', 'vector', 'matrix'] as const)(
    'gives one value in the interpreter and in the generated code for each %s form',
    (kind) => {
      const source = moduleOf(FORMS[kind]);
      const walked = compileModule(source).fns;
      const generated = compileModuleJs(source).fns;
      const random = mulberry32(11);
      for (const { name, sample } of FORMS[kind]) {
        const args = sample(random) as never[];
        expect([name, walked[name]!(...args)]).toEqual([name, generated[name]!(...args)]);
      }
    },
  );
});
