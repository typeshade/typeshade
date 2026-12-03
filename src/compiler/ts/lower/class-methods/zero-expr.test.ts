import { describe, expect, it } from 'vitest';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';
import { ZERO_ARRAY_LITERAL_LIMIT } from '../../../../core/ir/zero-array.js';

const OUT = `declare const out: storage<array<f32, 64>, "read_write">;`;
const KERNEL = `@compute([64]) export function k(g: builtin<"global_invocation_id">): void`;

const fragmentWith = (length: number): string => `"use typeshade";
class C { a: array<f32, ${length}>; constructor() {} }
${OUT}
${KERNEL} { const c = new C(); out[g.x] = c.a[g.x]; }
`;

const localWith = (length: number): string => `"use typeshade";
${OUT}
${KERNEL} { const a = array<f32, ${length}>(); out[g.x] = a[g.x]; }
`;

const storageWith = (length: number): string => `"use typeshade";
class C { a: array<f32, ${length}>; constructor() {} }
declare const s: storage<C, "read_write">;
${KERNEL} { s.a[g.x] = 1.; }
`;

const renderWith = (length: number): string => `"use typeshade";
class C { a: array<f32, ${length}>; constructor() {} }
@fragment export function fs(): vec4 { const c = new C(); return vec4(c.a[0], 0., 0., 1.); }
`;

const withoutSpans = (key: string, value: unknown): unknown =>
  key === 'span' || key === 'nameSpan' ? undefined : value;

const shape = (source: string, length: number): { wgsl: string; module: string } => {
  const { result } = bothTake(source);
  return {
    wgsl: result.wgsl!.replaceAll(String(length), 'N'),
    module: JSON.stringify(result.module, withoutSpans).replaceAll(String(length), 'N'),
  };
};

const LARGE = [ZERO_ARRAY_LITERAL_LIMIT + 1, 100_000_000, 1_073_741_823];

describe('the zero value of a large array is not built element by element', () => {
  it.each([
    ['a class field', fragmentWith],
    ['a local array<f32, N>()', localWith],
    ['a class in a storage binding', storageWith],
  ])('%s: the emit and the IR do not depend on the length', (_, program) => {
    const [first, ...rest] = LARGE.map((n) => shape(program(n), n));
    for (const other of rest) expect(other).toEqual(first);
  });

  it('a class field writes the zero-value constructor of its array', () => {
    const { wgsl } = bothTake(fragmentWith(100_000_000)).result;
    expect(wgsl).toContain('var _i0_self_: C = C(array<f32, 100000000>());');
  });

  it('a local array writes the zero-value constructor', () => {
    const { wgsl } = bothTake(localWith(100_000_000)).result;
    expect(wgsl).toContain('var a: array<f32, 100000000> = array<f32, 100000000>();');
  });

  it('an array of arrays and an array of structs hold no element list', () => {
    const { result } = bothTake(`"use typeshade";
${OUT}
interface P { x: f32; y: f32 }
class C { a: array<array<f32, 100000000>, 2>; b: array<P, 100000000>; constructor() {} }
${KERNEL} { const c = new C(); out[g.x] = c.a[1][0] + c.b[3].x; }
`);
    expect(result.wgsl).toContain('array<f32, 100000000> = array<f32, 100000000>();');
    expect(result.wgsl).toContain('array<P, 100000000> = array<P, 100000000>();');
    expect(result.wgsl!.length).toBeLessThan(1000);
  });

  it('a length at the limit keeps the element list, and one past it does not', () => {
    const atLimit = bothTake(fragmentWith(ZERO_ARRAY_LITERAL_LIMIT)).result.wgsl!;
    expect(atLimit).toContain('array<f32, 65536>(0.0, 0.0, 0.0,');
    const past = bothTake(fragmentWith(ZERO_ARRAY_LITERAL_LIMIT + 1)).result.wgsl!;
    expect(past).toContain('array<f32, 65537>()');
  });

  it('a length that keeps its element list emits as it did', () => {
    const { wgsl } = bothTake(fragmentWith(4)).result;
    expect(wgsl).toContain('var _i0_self_: C = C(array<f32, 4>(0.0, 0.0, 0.0, 0.0));');
    const glsl = bothTake(renderWith(4)).result.glsl;
    expect(glsl?.fragment).toContain('C _i0_self_ = C(float[4](0.0, 0.0, 0.0, 0.0));');
  });

  it('GLSL ES has no zero-value array constructor, so a large one is a backend warning', () => {
    const { result } = bothHalves(renderWith(100_000_000));
    expect(result.glsl).toBeUndefined();
    expect(result.diagnostics.map((d) => `${d.category}: ${d.message}`)).toEqual([
      'warning: Backend emit failed: glsl-es300: float[100000000] is too large to write out ' +
        'element by element, and this target has no zero-value constructor for an array.',
    ]);
  });

  it('the CPU tier reads the zero value', () => {
    const { result } = bothHalves(`"use typeshade";
class C { a: array<f32, 100000>; constructor() {} }
export function f(): f32 { const c = new C(); return c.a[3] + 1.; }
`);
    expect(result.eval('f')).toBe(1);
  });
});
