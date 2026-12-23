import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../cpu-codegen.js';
import { compileModule } from '../../oracle.js';
import { flushSubnormals } from '../../testing/flush-subnormals.js';
import { inexactQuotients } from '../../testing/inexact-quotients.js';
import { mulberry32 } from '../../testing/random-ir.js';
import { CANCELLING_FORMS } from '../../testing/f64-forms/cancelling.js';
import type { F64Form } from '../../testing/f64-forms/form.js';
import { MATRIX_FORMS } from '../../testing/f64-forms/matrix.js';
import { misses, moduleOf } from '../../testing/f64-forms/parity.js';
import { SCALAR_FORMS } from '../../testing/f64-forms/scalar.js';
import { VECTOR_FORMS } from '../../testing/f64-forms/vector.js';

const FORMS = { scalar: SCALAR_FORMS, vector: VECTOR_FORMS, matrix: MATRIX_FORMS };

const to44Bits = (form: F64Form): F64Form => {
  const { within } = form;
  if (within.kind === 'exact') return form;
  return { ...form, within: { ...within, bits: Math.min(within.bits, 44) } };
};

describe.each([
  ['float', { scalar: 400, vector: 40, matrix: 20 }],
  ['integer', { scalar: 40, vector: 4, matrix: 2 }],
] as const)('an f64 operation of the %s flavour', (flavor, samples) => {
  it('gives the value of the CPU oracle where the terms cancel', () => {
    expect(misses(CANCELLING_FORMS, flavor, 600)).toEqual([]);
    expect(misses(CANCELLING_FORMS, flavor, 600, flushSubnormals)).toEqual([]);
  });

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

  it.each(['scalar', 'vector'] as const)(
    'gives it to 44 bits for each %s form where quotients and roots are 2 units off',
    (kind) => {
      const forms = FORMS[kind].map(to44Bits);
      const found = [2, -2].flatMap((ulps) =>
        misses(forms, flavor, samples[kind], inexactQuotients(ulps)),
      );
      expect(found).toEqual([]);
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
