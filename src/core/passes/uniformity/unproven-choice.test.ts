import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';

const program = (helpers: string, body: string): string => `"use typeshade";
declare const k: uniform<f32>;
declare const t: texture_2d<f32>;
declare const s: sampler;
type Fn = (x: f32) => f32;
type Give = () => f32;
type Colour = (p: vec2) => vec3;
type Two = (p: vec2) => f32;
function plain(x: f32): f32 { return x + 1.; }
function slope(x: f32): f32 { return dpdx(x * x); }
${helpers}
@fragment export function fs(q: location<0, vec2>): vec4 { ${body} }`;

const used = (source: string): string =>
  ['plain', 'slope']
    .filter((name) => source.split(new RegExp(`\\b${name}\\b`)).length === 2)
    .reduce((text, name) => text.replace(new RegExp(`function ${name}\\b.*\n`), ''), source)
    .replace(/declare const (k|t|s): .*\n/g, (line, name: string) =>
      source.split(new RegExp(`\\b${name}\\b`)).length === 2 ? '' : line,
    )
    .replace(/type (\w+) = .*\n/g, (line, name: string) =>
      source.split(new RegExp(`\\b${name}\\b`)).length === 2 ? '' : line,
    );

const madeBy = (chosen: string): string => `function made(c: f32): Fn {
  return (x: f32): f32 => ${chosen}(x) * c;
}
function pick(c: f32): Fn { if (k > 0.) { return made(c); } return plain; }`;
const CALL = 'const f = pick(q.x); return vec4(f(q.y));';

describe('a derivative under a choice that is not proven to differ (Rule 8.5)', () => {
  it.each([
    [
      'in a function that a uniform place calls first',
      'class Held { f: Fn = plain; }',
      `const o = new Held(); if (q.x > 0.) { o.f = slope; }
       return vec4(slope(q.y) + o.f(q.y));`,
    ],
    [
      'in a branch of a called function',
      `function some(x: f32): f32 { if (k > 0.5) { return slope(x); } return x; }
${madeBy('some')}`,
      CALL,
    ],
    [
      'in a loop of a called function',
      `function sum(x: f32): f32 {
  let r = 0.; for (let i = 0; i < 3; i++) { r += slope(x); } return r;
}
${madeBy('sum')}`,
      CALL,
    ],
    [
      'at the end of a chain of calls',
      `function n0(): f32 { return dpdx(k * k); }
function n1(): f32 { return n0() + 1.; }
function n2(): f32 { return n1() + 1.; }
function n3(): f32 { return n2() + 1.; }
function n4(): f32 { return n3() + 1.; }
function gives(c: f32): Give { return (): f32 => c; }`,
      'const fs: array<Give, 2> = [n4, gives(q.x)]; return vec4(fs[0]());',
    ],
    [
      'in a function that an object holds',
      `function wood(p: vec2): vec3 { return textureSample(t, s, p).xyz; }
function brick(p: vec2): vec3 { return textureSample(t, s, p * 3.).xyz * 0.5; }
class Mat {
  tex: Colour;
  constructor(tex: Colour) { this.tex = tex; }
  shade(p: vec2): vec3 { return this.tex(p) * 2.; }
}`,
      'const m = new Mat(q.x > 0. ? wood : brick); return vec4(m.shade(q), 1.);',
    ],
  ])('is computed ahead of the switch %s', (_name, helpers, body) => {
    const wgsl = bothTake(used(program(helpers, body))).result.wgsl!;
    const [ahead, ...cases] = wgsl.split(/\bswitch\b/);
    expect(cases).toHaveLength(1);
    expect(ahead!.slice(ahead!.lastIndexOf('\nfn '))).toMatch(/= dpdx\(/);
    expect(cases[0]!.split('\n  }\n')[0]).not.toMatch(
      /\b(slope|some|sum|made\w*|n\d|wood|brick|textureSample)\(/,
    );
  });
});

const refusal = (source: string): string => {
  const { result, compiler, editor } = bothHalves(used(source));
  expect(editor).toEqual(compiler);
  expect(result.diagnostics.map((d) => d.code)).toEqual(['TS8052']);
  return result.diagnostics[0]!.message;
};

describe('the refusal of a derivative under a proven choice (Rule 8.5)', () => {
  it('keeps a captured value of an inner function that is not classified in its case', () => {
    const inner = (value: string): string =>
      program(
        `function made(c: f32): Fn { return (x: f32): f32 => dpdx(${value}); }
function ga(p: vec2): f32 { const fs: array<Fn, 2> = [made(p.y), plain]; return fs[0](p.x); }
function gb(p: vec2): f32 { return p.y; }`,
        'const g: Two = q.x > 0. ? ga : gb; return vec4(g(q));',
      );
    expect(refusal(inner('x * c'))).toContain(
      'its operand reads a value that the chosen function captured',
    );
    bothTake(used(inner('x) + (c')));
  });

  it('names a captured variable that a closure writes', () => {
    const message = refusal(
      program(
        '',
        `let n = q.x; const add = (x: f32): f32 => { n += x; return n; };
         const g: Fn = k > 0. ? add : plain; const r = g(1.);
         if (n > 0.) { let i = 0.; let d = 0.; while (i < k) { i += 1.; d += dpdx(i * r); }
           return vec4(d); } return vec4(r);`,
      ),
    );
    expect(message).toStartWith(
      'dpdx() is reached under a captured variable, which the compiler keeps in a module variable',
    );
  });
});
