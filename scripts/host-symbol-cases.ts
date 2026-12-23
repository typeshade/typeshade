// Change 0209, D1: a module that reads a global and calls a function of the host's own text,
// joined with that text as a build joins them. The compile gate judges the joined GLSL on WebGL2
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
  ];
}
