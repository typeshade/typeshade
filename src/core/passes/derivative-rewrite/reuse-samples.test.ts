import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { emitGlslStages } from '../../backends/glsl.js';
import { emitModule } from '../../backends/wgsl.js';
import { GPU_STUBS } from '../../cpu-runtime/gpu-stubs.js';
import { inline, mangle, minify } from '../../../emit-prod.js';
import type { ModuleDecl } from '../../ir/index.js';
import { compileModule } from '../../oracle.js';
import { optimizeAt, type OptLevel } from '../opt/optimize.js';

const DECLARED: Readonly<Record<string, string>> = {
  t: 'texture_2d<f32>',
  s: 'sampler',
  ta: 'texture_2d_array<f32>',
  tc: 'texture_cube<f32>',
  tca: 'texture_cube_array<f32>',
  t1: 'texture_1d<f32>',
  depth: 'texture_depth_2d',
  compare: 'sampler_comparison',
  hits: 'storage<array<f32>, "read_write">',
};

const program = (body: string, extra = '', after = ''): string => {
  const declares = Object.entries(DECLARED)
    .filter(([name]) => new RegExp(`\\b${name}\\b`).test(body + extra + after))
    .map(([name, type]) => `declare const ${name}: ${type};`)
    .join('\n');
  return `"use typeshade";
${declares}
class VsOut { pos: builtin<"position">; uv: location<0, vec2>; kind: location<1, f32>; }
@vertex export function vs(): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.), kind: 0. };
}
${extra}@fragment export function fs(uv: location<0, vec2>, kind: location<1, f32>): location<0, vec4> {
${body}
}
${after}`;
};

const compiled = (body: string, extra = '') =>
  bothTake(program(body, extra), { allowedWarnings: ['Backend emit failed: '] }).result;

const reachable = (text: string, entry: string): string => {
  const blocks = new Map<string, string>();
  for (const m of text.matchAll(/^(?:fn |\w+ )(\w+)\([\s\S]*?^\}/gm)) blocks.set(m[1]!, m[0]);
  const seen = new Set<string>();
  const visit = (name: string): void => {
    const body = blocks.get(name);
    if (body === undefined || seen.has(name)) return;
    seen.add(name);
    for (const call of body.matchAll(/\b(\w+)\(/g)) visit(call[1]!);
  };
  visit(entry);
  return [...seen].map((n) => blocks.get(n)!).join('\n');
};

const WGSL_READ = /\btexture(?:Sample\w*|Gather\w*)\(/g;
const GLSL_READ = /\b(?:texture|textureGrad|textureLod|textureGather)\(/g;

const wgslOf = (wgsl: string | undefined): string => reachable(wgsl!, 'fs');

const reads = (body: string, extra = ''): [number, number | undefined] => {
  const out = compiled(body, extra);
  const fragment = out.glsl?.fragment;
  return [
    wgslOf(out.wgsl).match(WGSL_READ)?.length ?? 0,
    fragment === undefined
      ? undefined
      : (reachable(fragment, 'main').match(GLSL_READ)?.length ?? 0),
  ];
};

const RETURNS = 'if (kind > 0.5) { return vec4(0., 0., 0., 1.); }\n';

const ISSUE = `if (kind > 0.5) {
  const texel = textureSample(t, s, uv);
  const width = max(fwidth(texel.r), 1e-4);
  return vec4(smoothstep(0.5 - width, 0.5 + width, texel.r));
}
return vec4(uv, 0., 1.);`;

const EARLY = `${RETURNS}const texel = textureSample(t, s, uv);
const w = fwidth(texel.r);
return vec4(texel.r, w, texel.g, 1.);`;

const TWO_SAMPLES = `${RETURNS}const a = textureSample(t, s, uv);
const b = textureSample(t, s, uv * 2.);
const w = fwidth(a.r + b.r);
return vec4(a.r, b.r, w, 1.);`;

const CHAINED = `${RETURNS}const a = textureSample(t, s, uv);
const b = textureSample(t, s, a.xy);
const w = fwidth(b.r);
return vec4(a.r, b.r, w, 1.);`;

const NESTED = `if (kind > 0.5) {
  if (uv.x > 0.2) {
    const a = textureSample(t, s, uv);
    if (a.r > 0.1) { return vec4(fwidth(a.r), a.g, 0., 1.); }
    return vec4(a.b);
  }
}
return vec4(uv, 0., 1.);`;

const SIBLINGS = `if (kind > 0.5) {
  const a = textureSample(t, s, uv);
  return vec4(fwidth(a.r), a.g, 0., 1.);
} else {
  const a = textureSample(t, s, uv * 2.);
  return vec4(fwidth(a.r), a.g, 1., 1.);
}`;

const INPUT_BEFORE = `let p = uv;
${RETURNS}p = p * 2.;
const a = textureSample(t, s, p);
const w = fwidth(a.r);
return vec4(a.r, a.g, w, p.x);`;

const INPUT_AFTER = `let p = uv;
${RETURNS}const a = textureSample(t, s, p);
const w = fwidth(a.r);
p = p * 2.;
return vec4(a.r, a.g, w, p.x);`;

type Row = readonly [string, string, string, number];
const WID = 'function wid(p: vec2): f32 { return fwidth(p.x); }\n';
const BAND = `function band(p: vec2): f32 {
  if (p.x > 0.5) { return 0.; }
  const a = textureSample(t, s, p);
  return fwidth(a.r) + a.r;
}\n`;

const ONCE: readonly Row[] = [
  ['a branch that differs per pixel', ISSUE, '', 1],
  ['after an early return', EARLY, '', 1],
  ['two samples of one texture', TWO_SAMPLES, '', 2],
  ['a coordinate that comes from another sample', CHAINED, '', 2],
  ['nested branches', NESTED, '', 1],
  ['the same name in two branches', SIBLINGS, '', 2],
  [
    'a value that the branch reads again after it',
    `${RETURNS}const a = textureSample(t, s, uv);
if (a.r > 0.5) { return vec4(dpdx(a.g)); }
return a;`,
    '',
    1,
  ],
  [
    'a value of a branch that the code after the branch reads',
    `let k = 0.;
if (kind > 0.5) { const a = textureSample(t, s, uv); k = fwidth(a.r) + a.g; }
return vec4(k);`,
    '',
    1,
  ],
  [
    'a storage write before the read',
    `${RETURNS}hits[0] = 1.;
const a = textureSample(t, s, uv);
return vec4(a.r, fwidth(a.r), 0., 1.);`,
    '',
    1,
  ],
  [
    'a sample that a loop repeats',
    `let k = 0.;
${RETURNS}for (let i = 0; i < 3; i++) { const a = textureSample(t, s, uv); k += fwidth(a.r) + a.g; }
return vec4(k);`,
    '',
    1,
  ],
  [
    'a case of a switch',
    `switch (i32(kind)) {
  case 1: { const a = textureSample(t, s, uv); return vec4(fwidth(a.r) + a.g); }
  default: { return vec4(0.); }
}`,
    '',
    1,
  ],
  [
    'a swizzle of the sample',
    `${RETURNS}const a = textureSample(t, s, uv).rg;
return vec4(a, fwidth(a.x), 1.);`,
    '',
    1,
  ],
  [
    'a bias',
    `${RETURNS}const a = textureSampleBias(t, s, uv, 1.5);
return vec4(a.r, fwidth(a.r), 0., 1.);`,
    '',
    1,
  ],
  [
    'an array texture',
    `${RETURNS}const a = textureSample(ta, s, uv, 1);
return vec4(a.r, fwidth(a.r), 0., 1.);`,
    '',
    1,
  ],
  [
    'a cube texture',
    `${RETURNS}const a = textureSample(tc, s, vec3(uv, 1.));
return vec4(a.r, fwidth(a.r), 0., 1.);`,
    '',
    1,
  ],
  [
    'a depth comparison',
    `${RETURNS}const a = textureSampleCompare(depth, compare, uv, 0.5);
return vec4(a, fwidth(a), 0., 1.);`,
    '',
    1,
  ],
  [
    'a helper that samples',
    `${RETURNS}const a = tint(uv);
return vec4(a.r, fwidth(a.r), 0., 1.);`,
    'function tint(p: vec2): vec4 { return textureSample(t, s, p); }\n',
    1,
  ],
  [
    'a helper that samples after its own branch',
    `${RETURNS}const a = tint(uv);
return vec4(a.r, fwidth(a.r), 0., 1.);`,
    `function tint(p: vec2): vec4 { if (p.x > 0.5) { return vec4(0.); } return textureSample(t, s, p); }\n`,
    1,
  ],
  [
    'a helper that takes the texture and the sampler',
    `${RETURNS}const a = tint(t, s, uv);
return vec4(a.r, fwidth(a.r), 0., 1.);`,
    `function tint(tx: texture_2d<f32>, sm: sampler, p: vec2): vec4 { return textureSample(tx, sm, p); }\n`,
    1,
  ],
  [
    'a sample that a `let` variable holds',
    `${RETURNS}let a = textureSample(t, s, uv);
return vec4(a.r, fwidth(a.r), 0., 1.);`,
    '',
    1,
  ],
  ['a helper with its own branch that holds the derivative', 'return vec4(band(uv));', BAND, 1],
];

const TWICE: readonly Row[] = [
  [
    'a sample inside an earlier `if` that the derivative needs',
    `${RETURNS}let k = 0.;
if (uv.x > 0.5) { const a = textureSample(t, s, uv); k = a.r; }
const w = fwidth(k);
return vec4(w, k, 0., 1.);`,
    '',
    2,
  ],
  ['an input that is written before the sample', INPUT_BEFORE, '', 2],
  ['an input that is written after the sample', INPUT_AFTER, '', 2],
  [
    'the variable is written after the sample',
    `${RETURNS}let a = textureSample(t, s, uv);
const w = fwidth(a.r);
a = a * 2.;
return vec4(a.r, w, 0., 1.);`,
    '',
    2,
  ],
  [
    'a helper that holds the sample and the derivative',
    'if (kind > 0.5) { return vec4(band(uv)); }\nreturn vec4(0.);',
    `function band(p: vec2): f32 { const a = textureSample(t, s, p); return a.r + fwidth(a.r); }\n`,
    2,
  ],
  [
    'that helper takes the texture and the sampler',
    'if (kind > 0.5) { return vec4(band(t, s, uv)); }\nreturn vec4(0.);',
    `function band(tx: texture_2d<f32>, sm: sampler, p: vec2): f32 { const a = textureSample(tx, sm, p); return a.r + fwidth(a.r); }\n`,
    2,
  ],
  [
    'a helper that is called in a branch and outside it',
    `const u = band(uv);
if (kind > 0.5) { return vec4(band(uv * 2.) + u); }
return vec4(u);`,
    BAND,
    3,
  ],
];

describe('a sample that the derivative rewrite reads early is not read again (issue 3009)', () => {
  it.each(ONCE)('%s', (label, body, extra, count) => {
    const [wgsl, glsl] = reads(body, extra);
    expect(wgsl).toBe(count);
    expect(glsl).toBe(label === 'a storage write before the read' ? undefined : count);
  });

  it('leaves no gradient that nothing reads', () => {
    for (const body of [ISSUE, EARLY, CHAINED]) {
      const out = compiled(body);
      expect(wgslOf(out.wgsl)).not.toContain('hoist_g');
      expect(out.glsl!.fragment).not.toContain('hoist_g');
    }
  });

  it('writes the shader of the issue with the early read in the branch', () => {
    const fs = wgslOf(compiled(ISSUE).wgsl);
    const [, name] = /let (\w+) = textureSample\(t, s, uv\);/.exec(fs)!;
    expect(fs).toContain(`, ${name}.r)`);
    expect(fs.indexOf(`let ${name}`)).toBeLessThan(fs.indexOf('if ('));
  });

  it('keeps one read under inline, mangle and minify', () => {
    const out = compiled(ISSUE);
    const plugins = [inline(), mangle(), minify()];
    expect(emitModule(out.module, { plugins }).match(WGSL_READ)).toHaveLength(1);
    expect(emitGlslStages(out.module, { plugins }).fragment.match(GLSL_READ)).toHaveLength(1);
  });

  it('takes a derivative of a value that takes a derivative once', () => {
    const body = `${RETURNS}const g = dpdx(uv.x);
const h = wid(uv);
return vec4(g, h, fwidth(g + h), 1.);`;
    const fs = wgslOf(compiled(body, WID).wgsl);
    expect(fs.match(/dpdx\(/g)).toHaveLength(1);
    expect(fs.match(/fwidth\(/g)).toHaveLength(2);
  });

  it.each([
    ['a gather', 'const a = textureGather(0, t, s, uv);\nreturn vec4(a.r, fwidth(a.r), 0., 1.);'],
    [
      'a 1d texture',
      'const a = textureSample(t1, s, uv.x);\nreturn vec4(a.r, fwidth(a.r), 0., 1.);',
    ],
    [
      'a cube array texture',
      'const a = textureSample(tca, s, vec3(uv, 1.), 1);\nreturn vec4(a.r, fwidth(a.r), 0., 1.);',
    ],
  ])('%s is read once in the WGSL', (_label, rest) => {
    expect(reads(`${RETURNS}${rest}`)[0]).toBe(1);
  });
});

describe('a sample that may differ is read again (issue 3009)', () => {
  it.each(TWICE)('%s', (_label, body, extra, count) => {
    const [wgsl, glsl] = reads(body, extra);
    expect(wgsl).toBe(count);
    if (glsl !== undefined) expect(glsl).toBe(count);
  });
});

type Point = readonly [number, number, number];
const POINTS: readonly Point[] = [
  [0.25, 0.5, 0],
  [0.25, 0.5, 1],
  [0.75, 0.25, 1],
  [0.125, 0.75, 0],
];
const texel = (x: number, y: number): number[] => [x, y, 4 * x + y, 1];
const STUBBED = ['textureSample', 'textureSampleGrad'] as const;

const onTheCpu = (m: ModuleDecl, level: OptLevel, [u, v, kind]: Point): unknown => {
  const saved = STUBBED.map((name) => GPU_STUBS[name]!);
  for (const name of STUBBED)
    GPU_STUBS[name] = (_t, _s, at) => texel((at as number[])[0]!, (at as number[])[1]!);
  try {
    const cpu = compileModule(optimizeAt(m, level), { gpuStubs: true, precision: 'f32' });
    cpu.setBinding('t', 0);
    cpu.setBinding('s', 0);
    return cpu.fns['fs']!([u, v], kind);
  } finally {
    STUBBED.forEach((name, i) => (GPU_STUBS[name] = saved[i]!));
  }
};

const step = (edge: number, x: number): number => (x < edge ? 0 : 1);
const VALUES: readonly (readonly [string, string, (p: Point) => number[]])[] = [
  [
    'a branch that differs per pixel',
    ISSUE,
    ([u, v, k]) => (k > 0.5 ? Array<number>(4).fill(step(0.5, u)) : [u, v, 0, 1]),
  ],
  ['after an early return', EARLY, ([u, v, k]) => (k > 0.5 ? [0, 0, 0, 1] : [u, 0, v, 1])],
  [
    'two samples of one texture',
    TWO_SAMPLES,
    ([u, , k]) => (k > 0.5 ? [0, 0, 0, 1] : [u, 2 * u, 0, 1]),
  ],
  [
    'a coordinate that comes from another sample',
    CHAINED,
    ([u, , k]) => (k > 0.5 ? [0, 0, 0, 1] : [u, u, 0, 1]),
  ],
  [
    'nested branches',
    NESTED,
    ([u, v, k]) => {
      if (k <= 0.5 || u <= 0.2) return [u, v, 0, 1];
      return u > 0.1 ? [0, v, 0, 1] : Array<number>(4).fill(4 * u + v);
    },
  ],
  [
    'the same name in two branches',
    SIBLINGS,
    ([, v, k]) => (k > 0.5 ? [0, v, 0, 1] : [0, 2 * v, 1, 1]),
  ],
  [
    'an input that is written before the sample',
    INPUT_BEFORE,
    ([u, v, k]) => (k > 0.5 ? [0, 0, 0, 1] : [2 * u, 2 * v, 0, 2 * u]),
  ],
  [
    'an input that is written after the sample',
    INPUT_AFTER,
    ([u, v, k]) => (k > 0.5 ? [0, 0, 0, 1] : [u, v, 0, 2 * u]),
  ],
];

describe('a pixel keeps its value (issue 3009)', () => {
  it.each(VALUES)('%s', (_label, body, expected) => {
    const m = compiled(body).module;
    for (const level of ['O0', 'O1', 'O2'] as const)
      for (const p of POINTS) expect(onTheCpu(m, level, p)).toEqual(expected(p));
  });
});

describe('a helper that the file declares after the entry (issue 3009)', () => {
  it('keeps its own read', () => {
    const source = program(
      `${RETURNS}const a = tint(uv);
return vec4(a.r, fwidth(a.r), 0., 1.);`,
      '',
      'function tint(p: vec2): vec4 { return textureSample(t, s, p); }\n',
    );
    const { wgsl, glsl } = bothTake(source).result;
    expect(wgslOf(wgsl).match(WGSL_READ)).toHaveLength(2);
    expect(reachable(glsl!.fragment!, 'main').match(GLSL_READ)).toHaveLength(2);
  });
});

describe('a pixel that skips the branch reads no more than before (issue 3009)', () => {
  const beforeTheBranch = (body: string, extra = ''): number => {
    const fs = wgslOf(compiled(`${RETURNS}${body}`, extra).wgsl);
    const branch = fs.indexOf('if (');
    return fs.slice(0, branch < 0 ? fs.length : branch).match(WGSL_READ)?.length ?? 0;
  };
  const PAIR = `class Pair { h: f32; c: vec4; constructor(h: f32, c: vec4) { this.h = h; this.c = c; } }\n`;

  it.each([
    [
      'an object that holds a sample the derivative does not read',
      'const m = new Pair(uv.x, textureSample(t, s, uv));\nconst w = fwidth(m.h);\nreturn m.c * w;',
      PAIR,
      0,
    ],
    [
      'an object that holds two samples, one of which the derivative reads',
      'const m = new Pair(textureSample(t, s, uv).r, textureSample(t, s, uv * 3.));\nconst w = fwidth(m.h);\nreturn m.c * w;',
      PAIR,
      1,
    ],
    [
      'a vector of two samples',
      'const c = vec2(textureSample(t, s, uv).r, textureSample(t, s, uv * 3.).g);\nreturn vec4(c, fwidth(c.x), 1.);',
      '',
      1,
    ],
    [
      'an array that holds a sample the derivative does not read',
      'const m = [uv.x, textureSample(t, s, uv).r];\nreturn vec4(m[1], fwidth(m[0]), 0., 1.);',
      '',
      0,
    ],
  ])('%s', (_label, body, extra, count) => {
    expect(beforeTheBranch(body, extra)).toBe(count);
  });

  it('a helper that samples in a loop stays refused in both halves', () => {
    const many = `function many(p: vec2): vec4 {
  let k = vec4(0.);
  for (let i = 0; i < 8; i++) { k += textureSample(t, s, p * f32(i)); }
  return k;
}\n`;
    const source = program(
      `${RETURNS}const a = many(uv);\nreturn vec4(fwidth(a.r), a.g, 0., 1.);`,
      many,
    );
    const { compiler, editor } = bothHalves(source);
    expect(compiler.filter((d) => d.includes('TS8052'))).toHaveLength(1);
    expect(editor.filter((d) => d.includes('TS8052'))).toEqual(
      compiler.filter((d) => d.includes('TS8052')),
    );
  });
});
