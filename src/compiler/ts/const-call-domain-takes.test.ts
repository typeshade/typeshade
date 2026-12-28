// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import {
  CLASS_D_FORMS,
  CLASS_D_NEIGHBOURS,
  entry,
  type BoundForm,
} from '../../testing/const-bind-sources.js';
import { emitModuleAt } from '../../core/backends/wgsl.js';

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const spelled = (text: string): RegExp => new RegExp(escape(text).replace('#', '_c\\d+'));
const inGlsl = (text: string): string =>
  text.replace(/f32\(/g, 'float(').replace(/<f32>/g, '').replace('inverseSqrt', 'inversesqrt');

const fs = (body: string, consts = ''): string => `"use typeshade"
${consts}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let y: f32 = uv.x
  ${body}
  return vec4(y, 0., 0., 1.)
}
`;

const TYPED: Readonly<Record<string, string | undefined>> = {
  '0. ** 0.': 'f32(0.) ** 0.',
  'Math.pow(-2., 2.)': 'Math.pow(f32(-2.), 2.)',
};
const FORMS: readonly BoundForm[] = CLASS_D_FORMS.map((form) => {
  const call = TYPED[form.name];
  return call === undefined ? form : { ...form, name: call, call };
});

const VALUE = new Map<string, number>([
  ['(-2.) ** 0.5', Number.NaN],
  ['f32(0.) ** 0.', 1],
  ['sqrt(-1.)', Number.NaN],
  ['inverseSqrt(0.)', Number.POSITIVE_INFINITY],
  ['log(0.)', Number.NEGATIVE_INFINITY],
  ['log2(-1.)', Number.NaN],
  ['acos(1.5)', Number.NaN],
  ['asin(-1.5)', Number.NaN],
  ['acosh(0.5)', Number.NaN],
  ['atanh(1.)', Number.POSITIVE_INFINITY],
  ['Math.pow(f32(-2.), 2.)', 4],
  ['Math.sqrt(-4.)', Number.NaN],
  ['normalize(vec2(0., 0.)).x', Number.NaN],
  ['sqrt(vec2(1., -1.)).y', Number.NaN],
  ['a local constant: sqrt(kd)', Number.NaN],
  ['a module constant: sqrt(KD)', Number.NaN],
]);

const UV_Y = 0.5;
const value = (form: BoundForm, x: number): number => {
  const { result } = bothTake(entry(form.call, form.helpers, form.before));
  return (result.eval('fs', [[x, UV_Y]]) as number[])[0]!;
};

describe('a constant call outside its domain, written in the entry, is taken by both halves (decision D8)', () => {
  for (const form of FORMS) {
    it(`${form.name}: the default WGSL and GLSL hold the call`, () => {
      const { result } = bothTake(entry(form.call, form.helpers, form.before));
      expect(result.wgsl).toMatch(spelled(form.bound));
      expect(result.wgsl).toMatch(spelled(form.read));
      expect(result.wgsl).not.toMatch(form.refused);
      expect(result.glsl?.fragment).toMatch(spelled(inGlsl(form.read)));
      expect(result.glsl?.fragment).not.toMatch(form.refused);
    });

    it(`${form.name}: O0, O1 and O2 hold no refused constant expression`, () => {
      const { result } = bothTake(entry(form.call, form.helpers, form.before));
      for (const level of ['O0', 'O1', 'O2'] as const) {
        expect(emitModuleAt(result.module, level), level).not.toMatch(form.refused);
      }
    });

    const expected = VALUE.get(form.name);
    if (expected !== undefined) {
      it(`${form.name}: the CPU oracle gives ${String(expected)}`, () => {
        expect(value(form, 0.1)).toBe(expected + UV_Y);
      });
    }
  }

  it.each([
    ['0. ** 0.', '1.0'],
    ['Math.pow(-2., 2.)', '4.0'],
  ])('%s holds written numbers only, so the text holds %s', (call, text) => {
    const { result } = bothTake(entry(call));
    expect(result.wgsl).toContain(`(${text} + uv.y)`);
    expect(result.glsl?.fragment).toContain(`(${text} + uv.y)`);
    expect(result.wgsl).not.toContain('pow(');
  });

  it('smoothstep with two equal edges is a step at the edge, on the oracle', () => {
    for (const form of CLASS_D_FORMS.filter((f) => f.call.startsWith('smoothstep'))) {
      expect(value(form, 0.1), form.name).toBe(UV_Y);
      expect(value(form, 0.25), form.name).toBe(UV_Y);
      expect(value(form, 0.5), form.name).toBe(1 + UV_Y);
    }
  });

  it('lists the twelve forms of the owner decision, the vector, the constant and the settled forms', () => {
    expect(CLASS_D_FORMS).toHaveLength(18);
  });
});

describe('the same calls written as statements of a function body (decision D8)', () => {
  it('takes each program of #613', () => {
    for (const [body, consts] of [
      ['y = Math.pow(-2., 0.5)', ''],
      ['let p = Math.pow(-2., 2.)\n  y = y + p', ''],
      ['y = Math.pow(0., -1.)', ''],
      ['y = sqrt(-1.)', ''],
      ['y = Math.pow(K, 0.5)', 'const K: f32 = -2.'],
      ['const k = -2.\n  y = Math.pow(k, 0.5)', ''],
      ['y = (vec2(-2., 2.) ** vec2(2.)).x', ''],
      ['y = Math.sqrt(-4.)', ''],
      ['y = normalize(vec2(0., 0.)).x', ''],
      ['y = smoothstep(1., 1., y)', ''],
      ['const k = sqrt(-1.)\n  y = k', ''],
    ] as const)
      bothTake(fs(body, consts));
  });

  it('takes a call through a vector component, a constant and a local constant', () => {
    const { result } = bothTake(fs('y = sqrt(vec2(1., -1.)).y'));
    expect(result.wgsl).toMatch(/sqrt\(_c\d+\)\.y/);
    expect(result.glsl?.fragment).toMatch(/sqrt\(_c\d+\)\.y/);
  });

  it('gives a local constant the type f32, in the editor', () => {
    const halves = bothTake(fs('const k = sqrt(-1.)\n  y = k'));
    expect(halves.hover('k = sqrt')).toContain('f32');
    expect(halves.hover('y = k')).toContain('f32');
  });

  it('takes the neighbours inside the domain, and leaves each call as written', () => {
    for (const call of CLASS_D_NEIGHBOURS) {
      const { result } = bothTake(entry(call));
      expect(result.wgsl, call).not.toMatch(/let _c\d+/);
    }
  });

  it('takes a call of a function the author named pow', () => {
    bothTake(fs('y = pow(-2.)', 'function pow(x: f32): f32 { return x * x; }'));
  });
});
