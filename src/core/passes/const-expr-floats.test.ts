import { describe, expect, it } from 'bun:test';
import { inline } from '../../emit-prod.js';
import { bothTake } from '../../testing/both-halves.js';
import { emitModule } from '../backends/wgsl.js';
import { compileModule } from '../oracle.js';

const programOf = (value: string, before = ''): string => `"use typeshade";
function ones(v: vec2): vec2 { return vec2(1., 1.); }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let v = vec2i(7, 9);
  ${before}
  return vec4(vec2(${value}), 0., 1.);
}
`;

const SETTINGS = {
  'no plugin': undefined,
  'inline()': { plugins: [inline()] },
  "inline({ opaque: 'single-call' })": { plugins: [inline({ opaque: 'single-call' })] },
  "inline({ opaque: 'all' })": { plugins: [inline({ opaque: 'all' })] },
} as const;

const IS_READ_FROM_A_LET = /(?:\/|%|<<|>>)=? _c\d+\b/;
const IS_A_CALL = /(?:\/|%|<<|>>) vec2<[iu]32>\(\(_pow_zero_vec2f32\(/;

const ONES = ['ones(uv)', '(uv ** vec2(0.))'];

const FORMS: Readonly<Record<string, readonly [value: string, want: readonly number[]]>> = {
  'a divisor of zero': ['vec2i(5, 6) / vec2i(W - 1.)', [5, 6]],
  'a remainder by zero': ['vec2i(5, 6) % vec2i(W - 1.)', [0, 0]],
  'a zero in one component': ['vec2i(5, 6) / vec2i(W * vec2(1., 0.))', [5, 6]],
  'a shift left past 31': ['vec2i(1, 3) << vec2u(W * 33.)', [2, 6]],
  'a shift right past 31': ['vec2u(7, 9) >> vec2u(W * 33.)', [3, 4]],
  'a dividend that the shader computes': ['vec2i(uv * 8.) / vec2i(W - 1.)', [10, 4]],
};

describe('an integer vector that a float constant gives', () => {
  for (const [form, [value, want]] of Object.entries(FORMS))
    for (const ones of ONES)
      it(`${form}, from ${ones}`, () => {
        const { module } = bothTake(programOf(value.replaceAll('W', ones))).result;
        const [x, y] = compileModule(module).fns['fs']!([1.3, 0.5]) as number[];
        expect([x, y]).toEqual([...want]);
        for (const [setting, options] of Object.entries(SETTINGS))
          expect(emitModule(module, options), setting).toMatch(
            ones !== 'ones(uv)' && (setting === 'no plugin' || setting === 'inline()')
              ? IS_A_CALL
              : IS_READ_FROM_A_LET,
          );
      });

  it('is read from a `let` in a compound assignment', () => {
    const { module } = bothTake(programOf('v', 'v /= vec2i(ones(uv) - 1.);')).result;
    expect(emitModule(module)).toMatch(IS_READ_FROM_A_LET);
  });

  it('is read from a `let` where it goes back to a float vector', () => {
    const value = 'vec2i(uv * 8.) / vec2i(vec2(vec2i(ones(uv) - 1.)))';
    const { module } = bothTake(programOf(value)).result;
    expect(emitModule(module)).toMatch(IS_READ_FROM_A_LET);
  });

  it('is read from a `let` where a module constant holds it', () => {
    const consts = 'const Z: f32 = 1.; const K: i32 = i32(Z - 1.);';
    const source = programOf('vec2i(5, 6) / K').replace(
      'function ones',
      `${consts}\nfunction ones`,
    );
    const { module } = bothTake(source).result;
    expect(emitModule(module)).toMatch(IS_READ_FROM_A_LET);
  });

  it('leaves a power of a converted integer vector as the base', () => {
    const { module } = bothTake(programOf('vec2(vec2i(-31, -16777183)) ** vec2(1.)')).result;
    expect(emitModule(module)).toContain('vec2<f32>(vec2<i32>(-31, -16777183))');
    expect(emitModule(module)).not.toContain('pow(');
  });

  it('keeps its spelling where WGSL takes it', () => {
    const { module } = bothTake(programOf('vec2i(5, 6) / vec2i(ones(uv) * 2.)')).result;
    expect(emitModule(module)).toContain(
      'vec2<i32>(5, 6) / vec2<i32>((vec2<f32>(1.0, 1.0) * 2.0))',
    );
  });
});
