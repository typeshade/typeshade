import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
let n: f32 = 0.;
function fac(x: f32): f32 { return x <= 0. ? 1. : x * fac(x - 1.); }
function mark(x: f32): f32 { n += x; return n; }
function add(a: f32, b: f32): f32 { return a + b; }
function last(a: f32, b: f32): f32 { return b * 2.; }
function reads(a: f32, b: f32): f32 { return a + n; }
`;

describe('a call that can stop the entry, beside a choice (Rule 8.5)', () => {
  it('stays in its place, so the sample runs before the entry stops', () => {
    const { wgsl } = bothTake(`${HEAD}declare const t: texture_2d<f32>;
declare const s: sampler;
@fragment export function fs(q: location<0, vec2>): vec4 {
  const h = q.y > .5 ? add : last;
  return textureSample(t, s, vec2(fac(3.), h(1., q.y)));
}`).result;
    const entry = wgsl!.slice(wgsl!.indexOf('@fragment'));
    const sample = entry.indexOf('textureSample(');
    expect(sample).toBeGreaterThan(entry.indexOf('switch '));
    expect(entry.slice(0, sample).match(/return/g)).toHaveLength(1);
  });
});

describe('an operand that writes, beside a choice (Rule 7.9)', () => {
  it.each([
    ['reads what the operand writes', 'mark(x) * 10. + h(1., x)', 'x > 0. ? reads : last'],
    ['writes too', 'mark(x) * 10. + h(mark(2.), x)', 'x > 0. ? add : last'],
    ['does neither', 'mark(x) * 10. + h(1., x)', 'x > 0. ? add : last'],
  ])('gives the value of TypeScript where the choice %s', (_name, value, held) => {
    const source = `${HEAD}export function f(x: f32): f32 {
  n = 0.; const h = ${held}; const r = ${value}; return r + n * 100.;
}`;
    for (const x of [1, -2]) takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
  });
});
