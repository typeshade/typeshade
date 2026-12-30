// Verifies: Rule 8.8
import { describe, expect, it } from 'bun:test';
import { CpuTexture } from '../../../core/cpu-texture.js';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt } from '../../../core/passes/opt/optimize.js';
import { lowerKernel } from '../../../core/passes/kernel-lower.js';
import { proveKernels } from '../../../core/passes/parallel-loop.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const entry = (body: string, before = ''): string => `"use typeshade";
declare const tex: texture_2d<f32>;
declare const tex2: texture_2d<f32>;
declare const smp: sampler;
declare const smp2: sampler;
${before}
@fragment export function fs(p: builtin<"position">): location<0, vec4> { ${body} }`;

const why = (what: string): string =>
  `: a ${what} is a resource handle, which is not a value, and no variable can hold one. ` +
  `Read each ${what} where it is used, and select between the results.`;

describe('a name of one texture and then another, in code that an entry runs', () => {
  it.each([
    [
      'in a branch',
      'let t = tex; if (p.x > 2.) { t = tex2; } return textureLoad(t, vec2i(p.xy), 0);',
    ],
    [
      'one after the other',
      'let t = tex; const a = textureLoad(t, vec2i(p.xy), 0); t = tex2; return a + textureLoad(t, vec2i(p.xy), 0);',
    ],
  ])('is refused %s', (_name, body) => {
    bothRefuse(entry(body), 'TS8099', `"t" names one texture and then another${why('texture')}`);
  });

  it('is refused for a sampler', () => {
    bothRefuse(
      entry(
        'let s = smp; if (p.x > 2.) { s = smp2; } return textureSampleLevel(tex, s, p.xy, 0.);',
      ),
      'TS8099',
      `"s" names one sampler and then another${why('sampler')}`,
    );
  });

  it('is refused for a function that returns one or the other', () => {
    const either = `function either(c: bool): texture_2d<f32> { if (c) { return tex; } return tex2; }`;
    bothRefuse(
      entry('return textureLoad(either(p.x > 2.), vec2i(p.xy), 0);', either),
      'TS8099',
      `"either" returns one texture or another${why('texture')}`,
    );
  });

  it('is taken in a function that no entry runs', () => {
    const unused = `function f(c: bool): vec4 { let t = tex; if (c) { t = tex2; } return textureLoad(t, vec2i(0, 0), 0); }`;
    bothTake(entry('return vec4(1.);', unused));
  });
});

const RW = 'texture_storage_2d<"r32float", "read_write">';
const AT = 'vec2u(0, 0)';
const KERNEL_HELPERS = `function store(z: ${RW}, v: f32): f32 { const q = z; textureStore(q, ${AT}, vec4(v)); return v; }
function either(z: ${RW}, y: ${RW}, n: u32, v: f32): f32 {
  let q = z; if (n > 2) { q = y; } textureStore(q, ${AT}, vec4(v)); return v;
}
function pick(z: ${RW}): ${RW} { return z; }
function read(z: ${RW}): f32 { return textureLoad(z, ${AT}).x; }
`;
const kernel = (body: string): string => `"use typeshade";
${KERNEL_HELPERS}export function f(out: array<f32>, t: ${RW}, u: ${RW}, xs: array<f32>, n: u32) { ${body} }`;

function run(source: string, level: 'O0' | 'O1' | 'O2'): number[] {
  const { result, compiler } = bothHalves(source);
  expect(compiler).toEqual([]);
  const textures = [3, 5].map((value) => {
    const t = new CpuTexture(1, 1, 'r32float');
    t.store([0, 0], [value, 0, 0, 1]);
    return t;
  });
  const out = [0];
  compileModule(optimizeAt(result.module, level)).fns['f']!(
    out,
    ...(textures as never[]),
    [0.5, 3, -1],
    3,
  );
  return [out[0]!, ...textures.map((t) => t.load([0, 0])[0]!)];
}

const CHOSEN = 'let o = t; if (n > 2) { o = u; }';
const LEFT = `out[0] = textureLoad(u, ${AT}).x * 100. +`;

describe('a store through a second name is seen by each reader, as in JavaScript', () => {
  it.each<readonly [string, string, readonly number[]]>([
    [
      'some, second name in the called function',
      'out[0] = xs.some((x) => store(t, x) > 2.) ? 1. : 2.;',
      [1, 3, 5],
    ],
    [
      'some, second name outside the callback',
      'const q = t; out[0] = xs.some((x) => { textureStore(q, vec2u(0, 0), vec4(x)); return x > 2.; }) ? 1. : 2.;',
      [1, 3, 5],
    ],
    [
      'reduce, second name in the callback',
      `${LEFT} xs.reduce((a, x) => { const q = u; textureStore(q, ${AT}, vec4(7.)); return a + x; }, 0.);`,
      [502.5, 3, 7],
    ],
    [
      'reduce, second name outside the callback',
      `const q = u; ${LEFT} xs.reduce((a, x) => { textureStore(q, ${AT}, vec4(7.)); return a + x; }, 0.);`,
      [502.5, 3, 7],
    ],
    [
      'reduce, second name of a parameter',
      `${LEFT} xs.reduce((a, x) => a + store(u, x), 0.);`,
      [502.5, 3, -1],
    ],
    [
      'reduce, texture from a function',
      `${LEFT} xs.reduce((a, x) => a + store(pick(u), x), 0.);`,
      [502.5, 3, -1],
    ],
    [
      'two equal loads around a call',
      `const a = textureLoad(u, ${AT}).x; store(u, 4.); out[0] = a * 10. + textureLoad(u, ${AT}).x;`,
      [54, 3, 4],
    ],
    [
      'some, chosen name',
      `${CHOSEN} out[0] = xs.some((x) => store(o, x) > 2.) ? 1. : 2.;`,
      [1, 3, 3],
    ],
    [
      'reduce, chosen name',
      `${CHOSEN} ${LEFT} xs.reduce((a, x) => a + store(o, x), 0.);`,
      [502.5, 3, -1],
    ],
    [
      'reduce, chosen in the called function',
      `${LEFT} xs.reduce((a, x) => a + either(t, u, n, x), 0.);`,
      [502.5, 3, -1],
    ],
    [
      'two equal calls around a call that chooses',
      'out[0] = read(u) * 100. + either(t, u, n, 4.) + read(u);',
      [508, 3, 4],
    ],
  ])('%s', (_name, body, want) => {
    for (const level of ['O0', 'O1', 'O2'] as const)
      expect([level, ...run(kernel(body), level)]).toEqual([level, ...want]);
  });

  it.each([
    ['does not run', 9, false],
    ['runs', 0, true],
  ])('stores through a second name in a part that %s', (_name, least, stores) => {
    const sum = `xs.reduce((a, x) => { const q = t; textureStore(q, ${AT}, vec4(7.)); return a + x; }, 0.)`;
    const inArm = kernel(`out[0] = xs[0] > ${String(least)}. ? ${sum} : 1.;`);
    const inIf = kernel(`out[0] = 1.; if (xs[0] > ${String(least)}.) { out[0] = ${sum}; }`);
    expect(run(inArm, 'O2')).toEqual(run(inIf, 'O2'));
    expect(run(inArm, 'O2').includes(7)).toBe(stores);
  });
});

describe('a kernel function on the GPU', () => {
  const planOf = (source: string): string => {
    const { module } = bothHalves(source).result;
    const [proof] = proveKernels(module);
    const plan = lowerKernel(
      module.funcs.find((f) => f.kernel === true)!,
      module,
      proof!,
    );
    return 'noGpu' in plan ? plan.noGpu : 'plan';
  };
  const loop = (stores: string, rest = ''): string => `"use typeshade";
${rest}export function f(t: ${RW}, u: ${RW}, xs: array<f32>, n: u32) {
  for (let i: u32 = 0; i < xs.length; i++) { ${stores} }
}`;

  it('runs there with a second name of a texture', () => {
    expect(planOf(loop('const q = t; textureStore(q, vec2u(i % n, i / n), vec4(xs[i]));'))).toBe(
      'plan',
    );
  });

  it('runs there with a texture beside a start value that is worked out first', () => {
    expect(
      planOf(`"use typeshade";
export function f(t: ${RW}, xs: array<f32>, n: u32): f32 {
  return xs.reduce((s, x) => s + x * textureLoad(t, vec2u(0, 0)).x * f32(n), 0.);
}`),
    ).toBe('plan');
  });

  it('stays on the CPU where a function that it calls chooses a texture', () => {
    const either = (
      use: string,
    ): string => `function either(z: ${RW}, y: ${RW}, n: u32, i: u32): f32 {
  let q = z; if (n > 2) { q = y; } ${use}
}
`;
    const reads = either('return textureLoad(q, vec2u(i, 0)).x;');
    const stores = either('textureStore(q, vec2u(i % 4, i / 4), vec4(1.)); return 1.;');
    expect(planOf(loop('xs[i] = either(t, u, n, i);', reads))).toBe(
      '"either" holds a texture as a value, and no shader variable holds one',
    );
    expect(planOf(loop('xs[i] = either(t, u, n, i);', stores))).toBe(
      'a loop of it runs on the CPU (TS8070)',
    );
  });
});
