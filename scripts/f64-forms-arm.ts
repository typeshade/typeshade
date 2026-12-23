// ═══ The emulated double on the GPU tiers against JavaScript's doubles (surface §39) ═══
//
// WHAT IT PROVES. `src/core/testing/f64-forms/` lists the operations of an `f64`, each with the
// bound that surface §39 states for it. The unit tests run them on the CPU with the target's `f32`
// arithmetic. This arm runs the emitted WGSL on WebGPU and the emitted GLSL on WebGL2, in both
// flavors, and holds each result to the same operation on JavaScript's doubles, within the same
// bound. So it reports a driver that drops a low word, a declaration whose precision loses one and
// a text that a target reads otherwise than the CPU engines do.
//
// THE CORPUS. The forms of a scalar, of a vector of three and of a 3 by 3 matrix, which are every
// operation, and the products and the determinant of the other two square matrices, whose terms are
// others. The rest of the widths differ in the number of lanes only, and `TYPESHADE_F64_FORMS=all`
// runs them too. The arm writes the entry of each shader itself. It reads the words of the arguments,
// calls the form's function and stores the words of the result, so no pass of the compiler sees it.
//
// ON A REAL DEVICE. With `TYPESHADE_GPU_BACKEND=native` the arm says what the device's compiler
// leaves of the pair. Where `recommendFp64Flavor` names `'integer'` for the device (Apple), the
// float flavor is known to collapse, so only the integer flavor is held.
//
//   TYPESHADE_CHROMIUM=/path/to/headless_shell TYPESHADE_DIFF_ARMS=f64 bun run gate:differential
//
// WHY IT CANNOT BE VACUOUSLY GREEN:
//   1. A shader that does not compile, or a page that returns no words, fails its forms.
//   2. A sum run with a guard texel of 0 instead of 1 must be reported on each target.
//   3. A floor of compared values.

import type { Page } from 'playwright';
import { recommendFp64Flavor } from '../src/core/fp64/flavor-select.js';
import type { Fp64Flavor } from '../src/core/passes/fp64-lower.js';
import { MATRIX_FORMS } from '../src/core/testing/f64-forms/matrix.js';
import { agrees } from '../src/core/testing/f64-forms/parity.js';
import { SCALAR_FORMS } from '../src/core/testing/f64-forms/scalar.js';
import { VECTOR_FORMS } from '../src/core/testing/f64-forms/vector.js';
import { casesOf, SAMPLES, type Case } from './f64-forms-arm/cases.js';
import { upTo, valueOf } from './f64-forms-arm/lanes.js';
import { dispatched, drawn } from './f64-forms-arm/page.js';
import { webglJob, webgpuJob } from './f64-forms-arm/shaders.js';

const FORMS_IN_A_SHADER = 6;
/** The fewest values each target must compare in each flavor. */
const COMPARED_FLOOR = 3000;

const ANOTHER_WIDTH = /[vm][24]|x[24]/;
const WITH_OTHER_TERMS = /^m([24])x\1_(?:determinant|mul_vector|mul_m\1x\1|turned_length)$/;
const everyWidth = process.env['TYPESHADE_F64_FORMS'] === 'all';
const isRun = (name: string): boolean =>
  everyWidth || !ANOTHER_WIDTH.test(name) || WITH_OTHER_TERMS.test(name);

interface Verdict {
  readonly compared: number;
  readonly missed?: string;
}

/** Whether the words `at(sample, k)` of each result are normalized pairs within the bound of the form. */
function verdict(c: Case, at: (sample: number, k: number) => number | undefined): Verdict {
  let compared = 0;
  for (const [sample, expected] of c.expected.entries()) {
    const words = upTo(c.given).map((k) => at(sample, k));
    if (words.includes(undefined)) return { compared, missed: 'no words came back' };
    const { value: got, isNormalized } = valueOf(c.form.ret, words as readonly number[]);
    const of = `of ${JSON.stringify(c.args[sample])}`;
    for (const [i, want] of expected.entries()) {
      compared++;
      if (!agrees(c.form, got[i]!, want))
        return { compared, missed: `${of} is ${String(want)}, got ${String(got[i])}` };
    }
    if (!isNormalized) return { compared, missed: `${of} has words that overlap: ${got.join()}` };
  }
  return { compared };
}

const TARGETS = {
  WebGPU: async (page: Page, cases: readonly Case[], flavor: Fp64Flavor, texel?: number) => {
    const batches = upTo(Math.ceil(cases.length / FORMS_IN_A_SHADER)).map((b) =>
      cases.slice(b * FORMS_IN_A_SHADER, (b + 1) * FORMS_IN_A_SHADER),
    );
    const answers = await dispatched(
      page,
      batches.map((batch) => webgpuJob(batch, flavor, texel)),
    );
    return batches.flatMap((batch, b) => {
      let from = 0;
      return batch.map((c): Verdict => {
        const start = from;
        from += c.given * SAMPLES;
        const { words, error } = answers[b]!;
        if (error !== undefined) return { compared: 0, missed: error };
        return verdict(c, (sample, k) => words[start + sample * c.given + k]);
      });
    });
  },
  WebGL2: async (page: Page, cases: readonly Case[], flavor: Fp64Flavor, texel?: number) => {
    const answers = await drawn(
      page,
      cases.map((c) => webglJob(c, flavor, texel)),
    );
    return cases.map((c, i): Verdict => {
      const { words, error } = answers[i]!;
      if (error !== undefined) return { compared: 0, missed: error };
      return verdict(c, (sample, k) => words[4 * (Math.floor(k / 4) * SAMPLES + sample) + (k % 4)]);
    });
  },
} as const;

const flavorsHeld = async (page: Page): Promise<readonly Fp64Flavor[]> => {
  const signals = await page.evaluate(async () => {
    const adapter = await navigator.gpu.requestAdapter();
    const { vendor, architecture } = adapter!.info;
    return { adapterInfo: { vendor, architecture }, userAgent: navigator.userAgent };
  });
  return recommendFp64Flavor(signals) === 'integer' ? ['integer'] : ['float', 'integer'];
};

/** Run the arm on `page`; the number of failures. */
export async function f64FormsArm(page: Page): Promise<number> {
  const cases = casesOf(
    [...SCALAR_FORMS, ...VECTOR_FORMS, ...MATRIX_FORMS].filter(({ name }) => isRun(name)),
  );
  const sum = cases.filter((c) => c.form.name === 'form_add');
  const flavors = await flavorsHeld(page);
  let failures = 0;
  const fail = (what: string): void => {
    console.error(`FAIL  ${what}`);
    failures++;
  };
  const totals: string[] = [];
  for (const [target, run] of Object.entries(TARGETS)) {
    const [collapsed] = await run(page, sum, 'float', 0);
    if (collapsed?.missed === undefined || collapsed.compared === 0)
      fail(`instrument: a sum on ${target} with a guard texel of 0 was not reported as wrong`);
    else console.log(`instrument: a sum on ${target} with a guard texel of 0 was REPORTED`);
    for (const flavor of flavors) {
      const verdicts = await run(page, cases, flavor);
      for (const [i, { missed }] of verdicts.entries())
        if (missed !== undefined)
          fail(`${target}, ${flavor}: ${cases[i]!.form.name} ${missed.slice(0, 400)}`);
      const compared = verdicts.reduce((n, v) => n + v.compared, 0);
      if (compared < COMPARED_FLOOR)
        fail(
          `${target}, ${flavor}: ${String(compared)} values compared, under the floor of ${String(COMPARED_FLOOR)}`,
        );
      totals.push(`${String(compared)} on ${target} (${flavor})`);
    }
  }
  console.log(
    `f64 differential: ${String(cases.length)} operations of a double, ${String(SAMPLES)} samples each, within the bounds of surface §39 · values compared: ${totals.join(', ')} · failures: ${String(failures)}`,
  );
  return failures;
}
