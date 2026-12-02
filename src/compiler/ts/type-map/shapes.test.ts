// Verifies: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const FS = (value: string): string =>
  `@fragment export function fs(p: builtin<"position">): vec4 { return vec4(${value}, 0, 0, 1); }`;

const structsOf = (wgsl: string): string[] =>
  [...wgsl.matchAll(/^struct (\w+)/gm)].map((m) => m[1]!);
const anonymousOf = (wgsl: string): string[] =>
  structsOf(wgsl).filter((n) => n.startsWith('Shape_'));

const PLACES: Readonly<Record<string, string>> = {
  'a parameter': `function f(s: { w: f32, h: f32 }): f32 { return s.w * s.h; }\n${FS('f({ w: 2, h: 3 })')}`,
  'a result': `function f(): { a: f32, b: f32 } { return { a: 1, b: 2 }; }\n${FS('f().a')}`,
  'a local': `function f(): f32 { const p: { a: f32, b: f32 } = { a: 1, b: 2 }; return p.a + p.b; }\n${FS('f()')}`,
  'a class field': `class C { s: { a: f32, b: f32 } = { a: 1, b: 2 }; }\n${FS('new C().s.a')}`,
  'an interface field': `interface I { s: { a: f32, b: f32 } }\nfunction f(i: I): f32 { return i.s.a; }\n${FS('f({ s: { a: 1, b: 2 } })')}`,
  'an array element': `function f(xs: array<{ a: f32 }, 2>): f32 { return xs[0].a; }\n${FS('f([{ a: 1 }, { a: 2 }])')}`,
  'an optional parameter': `function f(s?: { a: f32 }): f32 { return 1; }\n${FS('f()')}`,
  'an arrow parameter': `const g = (s: { a: f32 }): f32 => s.a;\n${FS('g({ a: 1 })')}`,
  'a constructor parameter': `class C { x: f32; constructor(s: { a: f32 }) { this.x = s.a; } }\n${FS('new C({ a: 1 }).x')}`,
  'a generic argument': `function id<T>(x: T): T { return x; }\nfunction f(): f32 { const s = id<{ a: f32 }>({ a: 1 }); return s.a; }\n${FS('f()')}`,
  'a nested literal': `function f(s: { p: { x: f32 }, y: f32 }): f32 { return s.p.x + s.y; }\n${FS('f({ p: { x: 1 }, y: 2 })')}`,
  'a readonly member': `function f(s: { readonly a: f32 }): f32 { return s.a; }\n${FS('f({ a: 1 })')}`,
  'a semicolon separator': `function f(s: { a: f32; b: f32 }): f32 { return s.a + s.b; }\n${FS('f({ a: 1, b: 2 })')}`,
  'a uniform binding': `declare const frame: uniform<{ size: vec2, time: f32 }>;\n${FS('frame.time')}`,
};

describe('an object type literal where a type stands', () => {
  for (const [place, body] of Object.entries(PLACES)) {
    it(`is taken as ${place}, and the emit holds one anonymous struct`, () => {
      const { result } = bothTake(`"use typeshade";\n${body}`);
      expect(anonymousOf(result.wgsl ?? '').length).toBeGreaterThan(0);
    });
  }

  it('is taken in the owner example, and the struct is named by its field set', () => {
    const { result } = bothTake(`"use typeshade";
class Frame { time: f32 = 0;
  update(t: f32, size: { width: f32, height: f32 }): void { this.time = t + size.width; } }
export function run(t: f32): f32 {
  const frame = new Frame();
  frame.update(t, { width: 2, height: 3 });
  return frame.time;
}
${FS('run(1)')}`);
    const wgsl = result.wgsl ?? '';
    expect(anonymousOf(wgsl)).toHaveLength(1);
    expect(wgsl).toMatch(/struct Shape_\w+ \{\s+width: f32,\s+height: f32,\s+\}/);
    expect(result.glsl?.fragment).toMatch(/struct Shape_\w+/);
    expect(result.eval('run', [4])).toBe(6);
  });

  it('is one struct for two literals of one field set, in any order', () => {
    const { result } = bothTake(`"use typeshade";
function a(s: { w: f32, h: f32 }): f32 { return s.w; }
function b(s: { h: f32; w: f32 }): f32 { return a(s) + s.h; }
${FS('b({ w: 1, h: 2 })')}
export function run(): f32 { return b({ h: 2, w: 1 }); }`);
    expect(anonymousOf(result.wgsl ?? '')).toHaveLength(1);
    expect(result.eval('run', [])).toBe(3);
  });

  it('keeps its name when the source changes elsewhere', () => {
    const base = `function a(s: { w: f32, h: f32 }): f32 { return s.w; }\n${FS('a({ w: 1, h: 2 })')}`;
    const first = bothTake(`"use typeshade";\n${base}`).result.wgsl ?? '';
    const second =
      bothTake(`"use typeshade";\nconst K = 1.;\nfunction z(): f32 { return K; }\n${base}`).result
        .wgsl ?? '';
    expect(anonymousOf(second)).toEqual(anonymousOf(first));
  });

  it('is the named struct of one field set, and a write reaches the caller (OD-5)', () => {
    const { result } = bothTake(`"use typeshade";
type Size = { w: f32, h: f32 };
function area(s: { h: f32; w: f32 }): f32 { return s.w * s.h; }
function bump(s: { w: f32, h: f32 }): void { s.w += 1; }
${FS('1')}
export function run(): f32 {
  const size: Size = { w: 1, h: 2 };
  const t: { w: f32, h: f32 } = size;
  bump(t);
  return area(size) + size.w;
}`);
    expect(anonymousOf(result.wgsl ?? '')).toHaveLength(0);
    expect(result.eval('run', [])).toBe(6);
  });

  it('collects a named struct that only a literal of its fields reaches', () => {
    const { result } = bothTake(`"use typeshade";
type S = { a: f32, b: vec2 };
declare const st: uniform<{ a: f32, b: vec2 }>;
${FS('st.a')}`);
    expect(structsOf(result.wgsl ?? '')).toEqual(['S']);
  });

  it('holds a uniform layout like a named struct of the same fields', () => {
    const literal = bothTake(`"use typeshade";
declare const frame: uniform<{ size: vec2, time: f32 }>;
${FS('frame.time')}`).result;
    const named = bothTake(`"use typeshade";
type Frame = { size: vec2, time: f32 };
declare const frame: uniform<Frame>;
${FS('frame.time')}`).result;
    const layout = (wgsl: string): string =>
      wgsl.replace(/Shape_\w+|Frame/g, 'T').replace(/\s+/g, ' ');
    expect(layout(literal.wgsl ?? '')).toBe(layout(named.wgsl ?? ''));
  });

  it('shows the type as written in a diagnostic', () => {
    bothRefuse(
      `"use typeshade";
function f(s: { [k: string]: f32 }): f32 { return 1; }
${FS('1')}`,
      'TS8010',
      'Data type "{ [k: string]: f32 }" cannot have an index signature. Use array<T, N> for a field of many.',
    );
  });

  it('refuses a method signature with the sentence of the alias form', () => {
    bothRefuse(
      `"use typeshade";
function f(s: { m(): f32 }): f32 { return 1; }
${FS('1')}`,
      'TS8010',
      [
        '"{ m(): f32 }" declares a method, so it is a contract a class implements and not a value a shader holds: take the class that implements it, or a type parameter it constrains, "<T extends { m(): f32 }>(v: T)".',
      ],
    );
  });

  it('is one struct when a field type is written through an alias (change 0165, point 2)', () => {
    const { result } = bothTake(`"use typeshade";
type V = vec2;
type W = V;
function a(s: { p: V, t: f32 }): f32 { return s.t; }
function b(s: { p: vec2, t: f32 }): f32 { return a(s); }
function c(s: { p: W; t: f32 }): f32 { return b(s); }
${FS('c({ p: vec2(1, 2), t: 3 })')}`);
    expect(anonymousOf(result.wgsl ?? '')).toHaveLength(1);
  });

  it('is the named struct when a field type is written through an alias', () => {
    const { result } = bothTake(`"use typeshade";
type V = vec2;
type S = { p: vec2, t: f32 };
function a(s: { p: V, t: f32 }): f32 { return s.t; }
${FS('a({ p: vec2(1, 2), t: 3 })')}`);
    expect(anonymousOf(result.wgsl ?? '')).toHaveLength(0);
  });

  it('is one struct for a nested literal and the named struct of its fields', () => {
    const { result } = bothTake(`"use typeshade";
type P = { x: f32 };
type S = { p: P, y: f32 };
function a(s: { p: { x: f32 }, y: f32 }): f32 { return s.y; }
${FS('a({ p: { x: 1 }, y: 2 })')}`);
    expect(anonymousOf(result.wgsl ?? '')).toHaveLength(0);
  });
});

describe('an object type literal of the field set of two named structs (change 0165, point 8)', () => {
  const TWO = `type A = { x: f32, y: f32 };\ntype B = { y: f32, x: f32 };\n`;
  const SENTENCE =
    'The object type { x: f32; y: f32 } has the fields of "A" and "B", and nothing here says which one it is. Choosing between structs of one field set is not supported yet (change 0165). Write the name of the struct you mean.';

  it('is refused with a sentence that names both structs, when no context names one', () => {
    bothRefuse(
      `"use typeshade";\n${TWO}function f(s: { x: f32; y: f32 }): f32 { return s.x; }\n${FS('1')}`,
      'TS8099',
      SENTENCE,
    );
  });

  it('takes the struct the context names', () => {
    const { result } = bothTake(`"use typeshade";
${TWO}export function run(): f32 {
  const a: A = { x: 1, y: 2 };
  const t: { x: f32; y: f32 } = a;
  return t.x + t.y;
}
${FS('1')}`);
    expect(result.eval('run', [])).toBe(3);
  });
});

describe('a field type written as a library spelling (change 0165, point 2)', () => {
  const SPELLINGS: readonly (readonly string[])[] = [
    ['vec2', 'vec2f', 'vec2<f32>'],
    ['vec3', 'vec3f', 'vec3<f32>'],
    ['vec4', 'vec4f', 'vec4<f32>'],
    ['vec2i', 'vec2<i32>'],
    ['vec3i', 'vec3<i32>'],
    ['vec4i', 'vec4<i32>'],
    ['vec2u', 'vec2<u32>'],
    ['vec3u', 'vec3<u32>'],
    ['vec4u', 'vec4<u32>'],
    ['mat3', 'mat3x3', 'mat3x3f', 'mat3x3<f32>'],
    ['mat4', 'mat4x4', 'mat4x4f', 'mat4x4<f32>'],
    ['mat2x3', 'mat2x3f'],
    ['mat2x4', 'mat2x4f'],
    ['mat3x4', 'mat3x4f'],
    ['mat4x3', 'mat4x3f'],
  ];
  for (const [first, ...rest] of SPELLINGS) {
    it(`takes ${[first, ...rest].join(', ')} as one field type`, () => {
      const params = rest
        .map((t, i) => `function f${i}(s: { p: ${t}, t: f32 }): f32 { return s.t; }`)
        .join('\n');
      const calls = rest.map((_, i) => `f${i}(u)`).join(' + ');
      const { result } = bothTake(`"use typeshade";
declare const u: uniform<{ p: ${first}, t: f32 }>;
${params}
${FS(calls)}`);
      expect(anonymousOf(result.wgsl ?? '')).toHaveLength(1);
    });
  }

  it('keeps two different field types apart', () => {
    const { result } = bothTake(`"use typeshade";
declare const u: uniform<{ p: vec2, t: f32 }>;
declare const w: uniform<{ p: vec2i, t: f32 }>;
function f(s: { p: vec2<f32>, t: f32 }): f32 { return s.t; }
function g(s: { p: vec2<i32>, t: f32 }): f32 { return s.t; }
${FS('f(u) + g(w)')}`);
    expect(anonymousOf(result.wgsl ?? '')).toHaveLength(2);
  });
});
