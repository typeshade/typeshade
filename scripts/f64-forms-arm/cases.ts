// The operations of the emulated double with their arguments and what JavaScript's doubles give.

import type { F64Form, Value } from '../../src/core/testing/f64-forms/form.js';
import { onDoubles } from '../../src/core/testing/f64-forms/parity.js';
import { mulberry32 } from '../../src/core/testing/random-ir.js';
import { lanesOf, upTo, wordsOf } from './lanes.js';

export const SAMPLES = 12;

export interface Case {
  readonly form: F64Form;
  readonly args: readonly (readonly Value[])[];
  readonly expected: readonly (readonly number[])[];
  readonly input: readonly number[];
  readonly taken: number;
  readonly given: number;
}

/** The name `form_…`: a form called `cos` would otherwise lose its name to the builtin. */
export const casesOf = (forms: readonly F64Form[]): readonly Case[] =>
  forms.map((listed) => {
    const form = { ...listed, name: `form_${listed.name}` };
    const random = mulberry32(listed.name.length * 7919 + SAMPLES);
    const args = upTo(SAMPLES).map(() => form.sample(random));
    return {
      form,
      args,
      expected: args.map(onDoubles(form)),
      input: args.flatMap((values) => form.params.flatMap((t, i) => wordsOf(t, values[i]!))),
      taken: form.params.reduce((n, t) => n + lanesOf(t).length, 0),
      given: lanesOf(form.ret).length,
    };
  });
