// Change 0209, D1: a module that reads a global and calls a function of the host's own text,
// joined with that text as a build joins them, and change 0218's example with `@pure` and its conditionals beside a derivative. The compile gate judges the joined GLSL on WebGL2
// (compile and link) and the joined WGSL on Tint.
import { compile } from '../src/compiler/ts/compile.js';
import { emitGlslFragment } from '../src/core/backends/glsl.js';

const SOURCE = `"use typeshade";
declare function hostProject(p: vec2, height: f32): vec4;
declare const u_gain: extern<f32>;

interface VsOut { pos: builtin<"position">; }

@vertex
export function vs(p: location<0, vec2>): VsOut {
  return { pos: hostProject(p * u_gain, 0.) };
}
`;

const GLSL_PRELUDE = `uniform float u_gain;
vec4 hostProject(vec2 p, float height) { return vec4(p, height, 1.0); }`;

const WGSL_PRELUDE = `@group(0) @binding(0) var<uniform> u_gain: f32;
fn hostProject(p: vec2<f32>, height: f32) -> vec4<f32> { return vec4<f32>(p, height, 1.0); }
`;

const FRAGMENT = `#version 300 es
precision highp float;
out vec4 c;
void main() { c = vec4(0.0); }
`;

const PURE_SOURCE = `"use typeshade";
@pure declare function project(p: vec2, h: f32): vec4;

function place(p: vec2): vec4 {
  return project(p, sin(p.x));
}

@fragment
export function fs(q: location<0, vec2>): vec4 {
  const a = place(q);
  return a * sin(q.x);
}
`;

const PURE_GLSL_PRELUDE = `vec4 project(vec2 p, float h) { return vec4(p, h, 1.0); }`;

const PURE_WGSL_PRELUDE = `fn project(p: vec2<f32>, h: f32) -> vec4<f32> { return vec4<f32>(p, h, 1.0); }
`;

const BRANCH_SOURCE = `"use typeshade";
@pure declare function hostScale(x: f32): f32;
declare const tone: texture_2d<f32>;
declare const smooth: sampler;

function both(x: f32): f32 {
  return dpdx(x) + hostScale(x);
}

@fragment
export function fs(q: location<0, vec2>): vec4 {
  const a = q.x > 0. ? dpdx(q.y) : hostScale(q.x);
  const b = q.x > 0. ? textureSample(tone, smooth, q) : vec4(hostScale(q.y));
  const c = select(hostScale(1.), dpdy(q.y), q.y > 0.);
  const d = q.y > 0. ? both(q.y) : 1.;
  const e = q.x > 0. ? fwidth(q) : vec2(hostScale(q.x));
  return b * (a + c + d + e.x + e.y);
}
`;

const BRANCH_GLSL_PRELUDE = `float hostScale(float x) { return x * 2.0; }`;

const BRANCH_WGSL_PRELUDE = `fn hostScale(x: f32) -> f32 { return x * 2.0; }
`;

const MOVED_SOURCE = `"use typeshade";
@pure declare function hostScale(x: f32): f32;
declare const hostGain: extern<f32>;
declare const tone: texture_2d<f32>;
declare const smooth: sampler;

function twice(x: f32): f32 {
  return hostScale(x) + hostScale(x + 1.);
}

@fragment
export function fs(q: location<0, vec2>): vec4 {
  if (hostScale(1.) > 5.) { return vec4(3.); }
  if (q.x * twice(1.) > 0.) { return vec4(1.); }
  return textureSample(tone, smooth, q * hostGain) * dpdx(hostGain * q.y);
}
`;

const MOVED_GLSL_PRELUDE = `const float hostGain = 2.0;
${BRANCH_GLSL_PRELUDE}`;

const MOVED_WGSL_PRELUDE = `const hostGain: f32 = 2.0;
${BRANCH_WGSL_PRELUDE}`;

const VERTEX = `#version 300 es
out vec2 q;
void main() { q = vec2(0.0); gl_Position = vec4(0.0); }
`;

export interface HostSymbolCase {
  readonly id: string;
  readonly wgsl: string;
  readonly vertex: string;
  readonly fragment: string;
}

const USES: readonly (readonly [string, RegExp])[] = [
  ['the call of hostProject', /\bhostProject\(/],
  ['the read of u_gain', /\bu_gain\b/],
];

export function requireHostUses(target: string, emitted: string): void {
  for (const [what, pattern] of USES)
    if (!pattern.test(emitted))
      throw new Error(`compile-gate: host-symbols/joined: the ${target} lost ${what}`);
}

export function hostSymbolCases(): HostSymbolCase[] {
  const { module, wgsl, diagnostics } = compile(SOURCE, { fileName: 'host-symbols.shade.ts' });
  if (diagnostics.length > 0 || wgsl === undefined)
    throw new Error(
      `compile-gate: host-symbols/joined does not compile: ${diagnostics[0]?.message}`,
    );
  const vertex = emitGlslFragment(module, 'vertex', { entryPoints: true });
  requireHostUses('WGSL', wgsl);
  requireHostUses('GLSL', vertex.source);
  return [
    {
      id: 'host-symbols/joined',
      wgsl: `${wgsl}\n${WGSL_PRELUDE}`,
      vertex: [...vertex.preamble, GLSL_PRELUDE, vertex.source].join('\n'),
      fragment: FRAGMENT,
    },
    pureCase(),
    branchCase(),
    movedCase(),
  ];
}

function pureCase(): HostSymbolCase {
  const { module, wgsl, diagnostics } = compile(PURE_SOURCE, { fileName: 'host-pure.shade.ts' });
  if (diagnostics.some((d) => d.category === 'error') || wgsl === undefined)
    throw new Error(`compile-gate: host-symbols/pure does not compile: ${diagnostics[0]?.message}`);
  const fragment = emitGlslFragment(module, 'fragment', { entryPoints: true });
  for (const [target, text] of [
    ['WGSL', wgsl],
    ['GLSL', fragment.source],
  ] as const)
    if (text.match(/\bproject\(/g)?.length !== 1 || text.match(/\bsin\(/g)?.length !== 1)
      throw new Error(`compile-gate: host-symbols/pure: the ${target} runs a call twice`);
  return {
    id: 'host-symbols/pure',
    wgsl: `${wgsl}\n${PURE_WGSL_PRELUDE}`,
    vertex: VERTEX,
    fragment: [...fragment.preamble, PURE_GLSL_PRELUDE, fragment.source].join('\n'),
  };
}

function branchCase(): HostSymbolCase {
  const id = 'host-symbols/pure-branch';
  const { module, wgsl, diagnostics } = compile(BRANCH_SOURCE, {
    fileName: 'host-branch.shade.ts',
  });
  if (diagnostics.some((d) => d.category === 'error') || wgsl === undefined)
    throw new Error(`compile-gate: ${id} does not compile: ${diagnostics[0]?.message}`);
  const fragment = emitGlslFragment(module, 'fragment', { entryPoints: true });
  for (const [target, text] of [
    ['WGSL', wgsl],
    ['GLSL', fragment.source],
  ] as const)
    if (/select\([^;]*hostScale\(|\?[^;]*hostScale\(/.test(text))
      throw new Error(`compile-gate: ${id}: the ${target} evaluates both arms of a call`);
  return {
    id,
    wgsl: `${wgsl}\n${BRANCH_WGSL_PRELUDE}`,
    vertex: VERTEX,
    fragment: [...fragment.preamble, BRANCH_GLSL_PRELUDE, fragment.source].join('\n'),
  };
}

function movedCase(): HostSymbolCase {
  const id = 'host-symbols/pure-moved-derivative';
  const { module, wgsl, diagnostics } = compile(MOVED_SOURCE, { fileName: 'host-moved.shade.ts' });
  if (diagnostics.some((d) => d.category === 'error') || wgsl === undefined)
    throw new Error(`compile-gate: ${id} does not compile: ${diagnostics[0]?.message}`);
  const fragment = emitGlslFragment(module, 'fragment', { entryPoints: true });
  return {
    id,
    wgsl: `${wgsl}\n${MOVED_WGSL_PRELUDE}`,
    vertex: VERTEX,
    fragment: [...fragment.preamble, MOVED_GLSL_PRELUDE, fragment.source].join('\n'),
  };
}
