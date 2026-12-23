import { describe, expect, it } from 'bun:test';
import { costIn, explained, said } from '../../testing/explained.js';
import { observedIn } from '../../testing/observed-reads.js';
import { TOO_LARGE } from './count.js';
import { IN_HOST_TEXT, OF_F64, OF_STORAGE } from './texture-reads.js';
import { COUNTER_CHANGED, NOT_COUNTED, RECURSION } from './turns.js';

const TARGETS = ['wgsl', 'glsl'] as const;

const fragment = (body: string, before = ''): string => `"use typeshade";
class U { n: i32; k: f32; i: i32; }
declare const u: uniform<U>;
declare const t: texture_2d<f32>;
declare const whole: texture_2d<i32>;
declare const s: sampler;
function tap(x: f32): f32 { return textureSampleLevel(t, s, vec2(x, u.k), 0.).x; }
${before}
@fragment
export function fs(p: builtin<"position">): vec4 {
  let a = p.x;
${body}
  return vec4(a);
}
`;
const BODY_LINE = 12;

const boundsIn = (source: string, target: 'wgsl' | 'glsl', entry = 0) => {
  const { atLeast, atMost } = costIn(explained(source), target, entry).textureReads;
  return [atLeast, said(atMost)] as const;
};

type Case = readonly [
  name: string,
  body: string,
  bounds: readonly [atLeast: number, atMost: number | string],
  before?: string,
];

const unknownAt = (line: number, reason: string): string => `${String(line)}: ${reason}`;

const BRANCHES: readonly Case[] = [
  ['no read', 'a = sin(a);', [0, 0]],
  ['a size', 'a += f32(textureDimensions(t).x);', [0, 0]],
  ['an if with no else', 'if (a > 1.) { a += tap(a); }', [0, 1]],
  [
    'an if with three arms',
    'if (a > 1.) { a += tap(a); } else if (a > 0.) { a += tap(a) + tap(a + 1.); } else { a += tap(a) + tap(a * 2.) + tap(a * 3.); }',
    [1, 3],
  ],
  [
    'a read in each condition',
    'if (tap(a) > 1.) { a += 1.; } else if (tap(a + 3.) > 1.) { a -= 1.; }',
    [1, 2],
  ],
  ['?: with explicit levels', 'a = a > 1. ? tap(a) : tap(a + 1.) + tap(a + 2.);', [1, 2]],
  [
    '?: with implicit levels, which runs both arms',
    'a = a > 1. ? textureSample(t, s, p.xy).x : textureSample(t, s, p.yx).x + 1.;',
    [2, 2],
  ],
  ['&&', 'if (a > 1. && tap(a) > 0.5) { a += 1.; }', [0, 1]],
  ['||', 'if (tap(a) > 1. || tap(a + 1.) > 0.5) { a += 1.; }', [1, 2]],
  [
    'a switch, with a break inside a case',
    'switch (u.n) { case 1: { a += tap(a); break; } case 2: { a += tap(a) + tap(a + 1.); if (a > 1.) { break; } a += tap(a + 2.); break; } default: { a += tap(a * 4.) + tap(a * 5.); } }',
    [1, 3],
  ],
  [
    'a switch with no default',
    'switch (u.n) { case 1: { a += tap(a); break; } case 2: { a += tap(a) + tap(a + 1.); break; } }',
    [0, 2],
  ],
  [
    'an early return',
    'a += tap(a); if (a > 1.) { return vec4(a); } a += tap(a) + tap(a + 1.);',
    [1, 3],
  ],
  ['a discard', 'a += tap(a); if (a > 1.) { discard; } a += tap(a) + tap(a + 1.);', [1, 3]],
  [
    'a discard in a function',
    'a += gone(a); a += tap(a + 1.);',
    [0, 2],
    'function gone(x: f32): f32 { if (x > 1.) { discard; } return tap(x); }',
  ],
];

const LOOPS: readonly Case[] = [
  ['a loop that is written out', 'for (let i = 0; i < 4; i++) { a += tap(a); }', [4, 4]],
  [
    'break: one read, or 19 turns of two and then one, or 20 turns of two',
    'for (let i = 0; i < 20; i++) { a += tap(a); if (a > 9.) { break; } a += tap(a + 1.); }',
    [1, 40],
  ],
  [
    'break after more reads than a whole turn makes',
    'for (let i = 0; i < 20; i++) { a += tap(a); if (a > 9.) { a += tap(a) + tap(a + 2.); break; } }',
    [3, 22],
  ],
  [
    'continue',
    'for (let i = 0; i < 20; i++) { a += tap(a); if (a > 9.) { continue; } a += tap(a + 1.); }',
    [20, 40],
  ],
  [
    'return in a loop',
    'for (let i = 0; i < 20; i++) { a += tap(a); if (a > 9.) { return vec4(a); } } a += tap(a);',
    [1, 21],
  ],
  [
    'break and continue of a switch in a loop',
    'for (let i = 0; i < 20; i++) { switch (i % 3) { case 0: { continue; } case 1: { a += tap(a); break; } default: { a += 1.; } } a += tap(a + 1.); }',
    [0, 40],
  ],
  [
    'a loop in a loop',
    'for (let i = 0; i < 10; i++) { a += tap(a); for (let j = 0; j < 12; j++) { a = sin(a) + tap(a + 1.); } }',
    [130, 130],
  ],
  [
    'a function that loops, called in a loop and after it',
    'for (let i = 0; i < 30; i++) { a += both(a); } a += both(a);',
    [279, 279],
    'function both(x: f32): f32 { let r = x; for (let i = 0; i < 9; i++) { r = sin(r) + tap(r); } return r; }',
  ],
  [
    'an array method',
    'const ys = Array.from({ length: 12 }, (_, i) => tap(f32(i))); a = ys.reduce((q, y) => q + y, 0.);',
    [12, 12],
  ],
  [
    'an unknown loop in a known one',
    'for (let i = 0; i < 10; i++) { a += tap(a); for (let j = 0; j < u.n; j++) { a = sin(a) + tap(a + 1.); } }',
    [10, unknownAt(BODY_LINE, NOT_COUNTED)],
  ],
  ['a while loop', 'while (a < 9.) { a += tap(a) + 1.; }', [0, unknownAt(BODY_LINE, NOT_COUNTED)]],
  [
    'a read in the header of an unknown loop',
    'for (let j = 0; f32(j) < tap(a) * 4.; j++) { a += 1.; }',
    [1, unknownAt(BODY_LINE, NOT_COUNTED)],
  ],
  [
    'a loop that changes its counter',
    'for (let i = 0; i < 20; i++) { a += tap(a); if (a > 1.) { i += 2; } }',
    [0, unknownAt(BODY_LINE, COUNTER_CHANGED)],
  ],
  [
    'an unknown loop with no read',
    'for (let j = 0; j < u.n; j++) { a += sin(a); } a += tap(a);',
    [1, 1],
  ],
  [
    'a recursion',
    'a += tap(a) + down(u.n, a);',
    [1, unknownAt(8, RECURSION)],
    'function down(n: i32, x: f32): f32 { if (n < 1) { return tap(x); } return down(n - 1, x + tap(x)); }',
  ],
];

const MERGED: readonly Case[] = [
  ['one read written twice', 'a = tap(p.x) + tap(p.x);', [1, 1]],
  ['a read whose value nothing uses', 'const unused = tap(p.x); a += 1.;', [0, 0]],
  [
    'a read at a place that a read gives',
    'a = textureSampleLevel(t, s, textureSampleLevel(t, s, p.xy, 0.).xy, 0.).x;',
    [2, 2],
  ],
];

describe('the texture reads in one run', () => {
  for (const [title, cases] of [
    ['a branch', BRANCHES],
    ['a loop', LOOPS],
    ['a merged or removed read', MERGED],
  ] as const)
    describe(title, () => {
      for (const [name, body, bounds, before] of cases)
        it(`counts ${name}, and the reads of 200 runs lie inside the bounds`, () => {
          const source = fragment(`  ${body}`, before);
          for (const target of TARGETS) {
            expect(boundsIn(source, target)).toEqual(bounds);
            const [fewest, most] = observedIn(source, target);
            expect(fewest).toBeGreaterThanOrEqual(bounds[0]);
            if (typeof bounds[1] === 'number') expect(most).toBeLessThanOrEqual(bounds[1]);
          }
        });
    });

  it('counts each builtin that reads a texture one time, and no size', () => {
    const source = (call: string, value: string) => `"use typeshade";
declare const t: texture_2d<f32>;
declare const layers: texture_2d_array<f32>;
declare const depth: texture_depth_2d;
declare const picture: texture_storage_2d<"r32float", "read">;
declare const samples: texture_multisampled_2d<f32>;
declare const s: sampler;
declare const compare: sampler_comparison;
@fragment
export function fs(p: builtin<"position">): vec4 {
  const r = ${call};
  return vec4(${value});
}
`;
    const uv = 'p.xy';
    const onBoth: readonly (readonly [string, string, number])[] = [
      [`textureSample(t, s, ${uv})`, 'r.x', 1],
      [`textureSample(layers, s, ${uv}, 1)`, 'r.x', 1],
      [`textureSampleLevel(t, s, ${uv}, 0.)`, 'r.x', 1],
      [`textureSampleBias(t, s, ${uv}, 1.)`, 'r.x', 1],
      [`textureSampleGrad(t, s, ${uv}, ${uv}, ${uv})`, 'r.x', 1],
      [`textureSampleCompare(depth, compare, ${uv}, 0.5)`, 'r', 1],
      [`textureSampleCompareLevel(depth, compare, ${uv}, 0.5)`, 'r', 1],
      [`textureLoad(t, vec2i(${uv}), 0)`, 'r.x', 1],
      ['textureDimensions(t)', 'f32(r.x)', 0],
      ['textureNumLayers(layers)', 'f32(r)', 0],
    ];
    const onWgsl: readonly (readonly [string, string, number])[] = [
      [`textureGather(0, t, s, ${uv})`, 'r.x', 1],
      [`textureGatherCompare(depth, compare, ${uv}, 0.5)`, 'r.x', 1],
      [`textureLoad(picture, vec2i(${uv}))`, 'r.x', 1],
      [`textureLoad(samples, vec2i(${uv}), 0)`, 'r.x', 1],
      ['textureNumSamples(samples)', 'f32(r)', 0],
    ];
    for (const [call, value, reads] of [...onBoth, ...onWgsl])
      expect([call, ...boundsIn(source(call, value), 'wgsl')]).toEqual([call, reads, reads]);
    for (const [call, value, reads] of onBoth) {
      const own = source(call, value).replace(/^declare const (?:picture|samples).*\n/gm, '');
      expect([call, ...boundsIn(own, 'glsl')]).toEqual([call, reads, reads]);
    }
  });

  it('counts one read for a builtin that GLSL spells with a helper', () => {
    const packed = fragment('  a += f32(pack4x8unorm(textureSampleLevel(t, s, p.xy, 0.)) & 3);');
    expect(TARGETS.map((target) => boundsIn(packed, target))).toEqual([
      [1, 1],
      [1, 1],
    ]);
  });

  it('counts a read again when GLSL spells an operator with its operand more than once', () => {
    const remainder = fragment('  a = tap(p.x) % tap(p.y);');
    expect(TARGETS.map((target) => boundsIn(remainder, target))).toEqual([
      [2, 2],
      [4, 4],
    ]);
    const place = fragment(`  const xs: array<f32, 4> = [a, 1., 2., 3.];
  let ys = xs;
  ys[textureLoad(whole, vec2i(p.xy), 0).x] %= u.k;
  a = ys[1] + ys[u.i];`);
    expect(TARGETS.map((target) => boundsIn(place, target))).toEqual([
      [1, 1],
      [3, 3],
    ]);
  });

  it('counts the read of a storage buffer in GLSL only, and says so', () => {
    const source = fragment(
      '  a += xs[1] + xs[u.n] + tap(a); if (a > 1.) { a += xs[2]; }',
      'declare const xs: storage<f32[]>;',
    );
    const [wgsl, glsl] = TARGETS.map((target) => costIn(explained(source), target).textureReads);
    expect([wgsl!.atLeast, wgsl!.atMost.value, wgsl!.includes]).toEqual([1, 1, []]);
    expect([glsl!.atLeast, glsl!.atMost.value, glsl!.includes]).toEqual([3, 4, [OF_STORAGE]]);
  });

  it('counts the read that guards the f64 arithmetic, and says so', () => {
    const source = `"use typeshade";
declare const k: uniform<f32>;
@fragment
export function fs(p: builtin<"position">): vec4 {
  const x: f64 = f64(p.x) * f64(k) + f64(p.y);
  return vec4(f32(x - f64(p.x)));
}
`;
    for (const target of TARGETS) {
      const { atLeast, atMost, includes } = costIn(explained(source), target).textureReads;
      expect([atLeast, atMost.value, includes]).toEqual([1, 1, [OF_F64]]);
    }
  });

  it('takes a function of the source that has the name of a read as a function', () => {
    const source = fragment(
      '  a += textureLoadTwice(a);',
      'function textureLoadTwice(x: f32): f32 { let r = x; for (let i = 0; i < 9; i++) { r = sin(r + tap(r)) + tap(r + 1.); } return r; }',
    );
    for (const target of TARGETS) expect(boundsIn(source, target)).toEqual([18, 18]);
  });

  it('says unknown for a number that is too large, and keeps the lower bound', () => {
    const loops = ['i', 'j', 'k', 'l', 'm', 'n']
      .map((n) => `for (let ${n} = 0; ${n} < 1000; ${n}++) {`)
      .join(' ');
    const source = fragment(`  ${loops} a = sin(a) + tap(a); ${'}'.repeat(6)}`);
    for (const target of TARGETS) {
      const [atLeast, atMost] = boundsIn(source, target);
      expect(atLeast).toBe(Number.MAX_SAFE_INTEGER);
      expect(atMost).toBe(unknownAt(10, TOO_LARGE));
    }
  });

  it('gives each entry its own reads', () => {
    const source = `${fragment('  a += tap(a);')}
@vertex
export function vs(): vec4 { return vec4(tap(1.) + tap(2.)); }
@compute([1])
export function cs(id: builtin<"global_invocation_id">): void {}
`;
    expect([0, 1, 2].map((entry) => boundsIn(source, 'wgsl', entry))).toEqual([
      [1, 1],
      [2, 2],
      [0, 0],
    ]);
  });
});

describe('a function that the host supplies', () => {
  const HOST =
    'declare function light(x: f32): f32;\nfunction lit(x: f32): f32 { return light(x); }';
  const ENTRY_LINE = 11;
  const notCounted = unknownAt(ENTRY_LINE, IN_HOST_TEXT);

  for (const target of TARGETS) {
    it(`has a number of reads that nothing gives, and can end the run: ${target}`, () => {
      const bounds = (body: string) => boundsIn(fragment(body, HOST), target);
      expect(bounds('a += light(a);')).toEqual([0, notCounted]);
      expect(bounds('a += lit(a);')).toEqual([0, notCounted]);
      expect(bounds('a += tap(a); a += light(a);')).toEqual([1, notCounted]);
      expect(bounds('a += light(a); a += tap(a);')).toEqual([0, notCounted]);
      expect(bounds('a += tap(a);')).toEqual([1, 1]);
    });
  }
});
