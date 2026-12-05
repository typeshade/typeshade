// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { bothTake } from '../../testing/both-halves.js';
import { hostFace } from './host-face.js';
import { buildGlCompute } from '../../core/passes/gl-compute.js';
import { keepHelpers } from '../../core/testing/keep-helpers.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const TYPES = 'float|int|uint|bool|[iub]?vec[234]|mat[234]|P';

const declares = (text: string, name: string): boolean =>
  new RegExp(
    `\\b(?:let|var) ${name}\\b|[(,] ?${name}: |\\b(?:${TYPES}) ${name}\\s*[=;,)\\[]|^(?:in|uniform) \\w+ ${name};`,
    'm',
  ).test(text);

const calls = (text: string, name: string): boolean => new RegExp(`\\b${name}\\(`).test(text);

function bothTexts(source: string): {
  wgsl: string;
  glsl: string;
  eval: (...a: never[]) => unknown;
} {
  const { result } = bothTake(source);
  return {
    wgsl: result.wgsl!,
    glsl: [result.glsl!.vertex, result.glsl!.fragment].filter(Boolean).join('\n'),
    eval: result.eval as never,
  };
}

const HELPER_CASES: readonly (readonly [string, string, string, string])[] = [
  ['sqrt', 'const K: f32 = sqrt(-1.);', 'K', 'NaN'],
  ['acos', 'const K: f32 = acos(1.5);', 'K', 'NaN'],
  ['pow', 'const K: f32 = (-1.) ** 0.5;', 'K', 'NaN'],
  ['mix', 'const K: f32 = mix(1. / 0., 1., 0.5);', 'K', 'NaN'],
  ['normalize', 'const N = normalize(vec3(0., 0., 0.));', 'N.x', 'NaN'],
  ['f32', 'const K: f32 = f32(1. / 0. - 1. / 0.);', 'K', 'NaN'],
  ['vec3', 'const Y = vec3(1. / 0., 1., 1.);', 'Y.y', '1'],
  ['array', 'const A: array<f32, 2> = array<f32, 2>(1. / 0., 2.);', 'A[1]', '2'],
  ['P', 'interface P { x: f32; y: f32; }\nconst O: P = { x: sqrt(-1.), y: 3. };', 'O.y', '3'],
];

describe('a helper parameter named like the callee of a lifted initializer', () => {
  for (const [name, decl, read, value] of HELPER_CASES) {
    it(`keeps the parameter ${name} apart from the call of the lift`, () => {
      const source = `"use typeshade";
${decl}
function h(${name}: f32): vec2 {
  let s = 0.;
  for (let i = 0; i < 3; i++) { s += ${name}; }
  return vec2(s, ${read});
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(h(uv.x), 0., 1.); }
`;
      const { wgsl, glsl, eval: run } = bothTexts(source);
      expect(wgsl).toContain('_k_');
      expect(glsl).toContain('_k_');
      expect(declares(wgsl, name), wgsl).toBe(false);
      if (name !== 'P' && name !== 'array') expect(declares(glsl, name), glsl).toBe(false);
      if (name === 'P') expect(declares(glsl, name), glsl).toBe(false);
      const out = (run as (n: string, a: unknown[]) => number[])('fs', [[2, 0]]);
      expect(out[0]).toBe(6);
      expect(String(out[1])).toBe(value);
    });
  }
});

describe('a local named like the callee of a lifted initializer', () => {
  const forms: Record<string, string> = {
    'a top-level local': '  let sqrt = uv.x * 2.;\n  return vec4(sqrt, K, 0., 1.);',
    'a nested local':
      '  let t = uv.x;\n  if (t > 0.) { let sqrt = t * 2.; return vec4(sqrt, K, 0., 1.); }\n  return vec4(0., K, 0., 1.);',
    'a loop variable':
      '  let s = 0.;\n  for (let sqrt = 0.; sqrt < 3.; sqrt += 1.) { s += sqrt; }\n  return vec4(s, K, 0., 1.);',
  };
  for (const [form, body] of Object.entries(forms)) {
    it(`keeps ${form} apart from the call of the lift`, () => {
      const {
        wgsl,
        glsl,
        eval: run,
      } = bothTexts(`"use typeshade";
const K: f32 = sqrt(-1.);
@fragment export function fs(uv: location<0, vec2>): vec4 {
${body}
}
`);
      for (const text of [wgsl, glsl]) {
        const at = text.search(/\b(?:let|var|float) sqrt\b/);
        expect(calls(text.slice(0, at), 'sqrt'), text).toBe(true);
      }
      const out = (run as (n: string, a: unknown[]) => number[])('fs', [[1, 0]]);
      expect(out[0]).toBe(form === 'a loop variable' ? 3 : 2);
      expect(out[1]).toBeNaN();
    });
  }
});

describe('an entry parameter named like the callee of a lifted variable', () => {
  const entry = (stage: string, name: string): string => `"use typeshade";
${stage === 'compute' ? 'declare const out: storage<array<f32>, "read_write">;' : ''}
let v: f32 = ${name}(1.5);
function readV(): f32 {
  let s = 0.;
  for (let i = 0; i < 3; i++) { s += v; }
  return s;
}
${
  stage === 'compute'
    ? `@compute([4]) export function main(${name}: builtin<"local_invocation_index">) { out[${name}] = readV(); }`
    : `@${stage} export function main(${name}: location<0, f32>): vec4 { return vec4(${name}, readV(), 0., 1.); }`
}
`;

  for (const stage of ['fragment', 'vertex']) {
    it(`keeps the parameter of a ${stage} entry`, () => {
      const { wgsl, glsl, eval: run } = bothTexts(entry(stage, 'acos'));
      expect(declares(wgsl, 'acos'), wgsl).toBe(false);
      expect(declares(glsl, 'acos'), glsl).toBe(false);
      expect(calls(glsl, 'acos')).toBe(true);
      const out = (run as (n: string, a: unknown[]) => number[])('main', [0.7]);
      expect(out[0]).toBeCloseTo(0.7, 6);
      expect(out[1]).toBeNaN();
    });
  }

  it('keeps the parameter of a compute entry, in WGSL and in the WebGL2 pass program', () => {
    const { result } = bothTake(entry('compute', 'acos'));
    expect(declares(result.wgsl!, 'acos'), result.wgsl).toBe(false);
    const pass = keepHelpers(buildGlCompute)(result.module, 'main');
    expect(declares(pass.vertex, 'acos'), pass.vertex).toBe(false);
  });
});

describe('a kernel function that reads a lifted constant', () => {
  it('keeps the GPU and WebGL2 faces apart from the call of the lift', () => {
    const g = hostFace(
      `"use typeshade";
const K: f32 = sqrt(-1.);
export function addK(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { let sqrt = x[i]; out[i] = sqrt + K; }
}
`,
      { fileName: '/app/m.shade.ts', runtime: RUNTIME, fuse: true },
    );
    const face = g.exports?.find((e) => e.kind === 'kernel')?.face;
    for (const text of [face!.gpu!.wgsl, face!.gl!.loops[0]!.glsl]) {
      const at = text.search(/\b(?:let|var|float) sqrt\b/);
      expect(calls(text.slice(0, at), 'sqrt'), text).toBe(true);
    }
  });
});
