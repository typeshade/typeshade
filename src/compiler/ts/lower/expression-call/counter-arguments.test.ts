// Verifies: Rule 5.3, Rule 7.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../../testing/both-halves.js';

const program = (body: string): string =>
  `"use typeshade";
declare const V: uniform<vec2f>;
declare const tex: texture_2d<f32>;
declare const smp: sampler;
@fragment export function fs(p: builtin<"position">): location<0, vec4f> {
  let s = 0.; let q: i32 = 0;
  for (let i = 0; i < 40; i++) { ${body} }
  return vec4f(s, f32(q), 0., 1.);
}`;

const wgslOf = (body: string): string => bothTake(program(body)).result.wgsl!;

describe('a loop counter as an argument of a builtin or a constructor (change 0207)', () => {
  it.each([
    ['s += sin(@);'],
    ['s += sqrt(@ * @ + 1);'],
    ['s += max(p.x, @);'],
    ['s = min(@, 0.5);'],
    ['s += clamp(@, 0., 1.);'],
    ['s += mix(p.x, p.y, @);'],
    ['s += mix(V, p.xy, @).x;'],
    ['s += smoothstep(0., 9., @);'],
    ['s += step(@, p.x);'],
    ['s += refract(V, p.xy, @).x;'],
    ['s += quantizeToF16(@);'],
    ['s += Math.sin(@) + Math.max(@, 0.5) + Math.hypot(@, 1.);'],
    ['s += ldexp(@, 2);'],
    ['s += vec2f(@, 0.).x;'],
    ['s += vec3f(p.xy, @ - 2).z;'],
    ['s += vec2(@, 0.5).x;'],
    ['s += vec2<f32>(@, @).x;'],
    ['s += vec4f(@).x;'],
    ['const m = mat2x2f(@, 0., 0., @); s += (m * V).x;'],
    ['s += length(vec2f(@, 0.) - p.xy);'],
    ['s += textureSampleLevel(tex, smp, p.xy, @).x;'],
  ])('reads %s with f32(i)', (body) => {
    expect(wgslOf(body.replaceAll('@', 'i'))).toBe(wgslOf(body.replaceAll('@', 'f32(i)')));
  });

  it('keeps the integer where the builtin or the constructor takes one', () => {
    const { wgsl } = bothTake(
      program(
        'q += max(i, 2) + abs(i) + vec2i(i, 1).x; s += ldexp(0.5, i) + textureLoad(tex, vec2i(i, 0), 0).x;',
      ),
    ).result;
    expect(wgsl).toContain('max(i, 2)');
    expect(wgsl).toContain('abs(i)');
    expect(wgsl).toContain('ldexp(0.5, i)');
    expect(wgsl).not.toContain('f32(i)');
  });

  it.each([
    ['d = max(d, @);'],
    ['d = clamp(@, d, d + 1.);'],
    ['d = mix(d, d, @);'],
    ['d = Math.pow(d, @) + Math.hypot(d, @);'],
    ['d = fma(d, @, d);'],
    ['e = mix(e, e, @);'],
    ['e = refract(e, e, @);'],
    ['e = vec2f64(@, d);'],
  ])('reads %s with f64(i) beside doubles', (body) => {
    const wgsl = (counter: string): string =>
      wgslOf(
        `let d = f64(p.x); let e = vec2f64(d); ${body.replaceAll('@', counter)}
         s += f32(d) + f32(e.x);`,
      );
    expect(wgsl('i')).toBe(wgsl('f64(i)'));
    expect(wgsl('i')).toContain('f32(i)');
  });

  it('reads it as f64(i) in a vector of f64', () => {
    expect(wgslOf('s += f32(vec2f64(i, i - 1).x);')).toContain('vec2<f32>(f32(i), 0.0)');
  });
});
