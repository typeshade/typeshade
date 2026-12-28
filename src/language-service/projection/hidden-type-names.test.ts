// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { planInsertions } from '../projection.js';

const U = '"use typeshade";\n';
const HIDING = 'function id<vec3, f32, array, bool>(a: vec3): vec3 { return a; }\n';
const BODY = `class K { r = 1.; }
export function f(p: vec3f, q: boolean): vec3f {
  const k = new K();
  const a = p * 2.;
  const n = 2;
  const l = new Array(n).fill(p);
  const m = [1., 2.];
  const t = m.reduce((s, v) => s + v, 0.);
  const u = q & q;
  return a + l[0] * t * k.r;
}
`;

const inserted = (source: string) => planInsertions(source, 'a.shade.ts').map((i) => i.text);
const TYPES = /vec3|f32|array|bool/;

describe('the types the editor writes where the file hides their names', () => {
  it('writes each of them from the library scope, and both halves take the file', () => {
    bothTake(U + HIDING + BODY);
    expect(inserted(U + HIDING + BODY).filter((t) => TYPES.test(t))).toEqual([
      ': globalThis.f32',
      ': globalThis.vec3',
      ': globalThis.array<globalThis.vec3, 2>',
      ': globalThis.array<globalThis.f32, 2>',
      '<globalThis.f32, 2>',
      ': globalThis.f32',
      ') as unknown as globalThis.bool)',
    ]);
  });

  it('writes the short names where the file hides nothing', () => {
    const texts = inserted(U + BODY);
    expect(texts).toContain(': array<vec3, 2>');
    expect(texts.filter((t) => t.includes('globalThis'))).toEqual([]);
  });

  const SHORT = 'export function f(v: vec3<i32>): i32 { return v.x; }';

  it('takes vec3<i32> from the library where the file hides vec3i', () => {
    const source = `${U}function id<vec3i>(a: vec3i): vec3i { return a; }\n${SHORT}`;
    bothTake(source);
    expect(inserted(source)).toEqual(['globalThis.']);
    expect(inserted(U + SHORT)).toEqual([]);
  });

  it.each([
    ['', ''],
    ['beside a type parameter that hides it', 'function id<vec3>(a: vec3): vec3 { return a; }\n'],
  ])('refuses a globalThis.vec3 that the author writes %s', (_what, hiding) => {
    const source = `${U}${hiding}export function f(v: globalThis.vec3): f32 { return 1.; }`;
    const sentence = '"globalThis.vec3" names no struct this file declares.';
    expect(compile(source).diagnostics.map((d) => d.message)).toEqual([sentence]);
    bothRefuse(source, 'TS8002', sentence);
  });
});

describe('a file that declares vec3', () => {
  const SOURCE = `${U}export interface vec3 { q: f32 }
export function f(): vec3f { const a = vec3f(1.) * 2.; return a; }
`;

  it('writes the inferred vector from the library, and both halves take the file', () => {
    expect(bothTake(SOURCE).result.wgsl).toContain('fn f() -> vec3<f32>');
    expect(inserted(SOURCE)).toContain(': globalThis.vec3');
  });
});

describe('a file that the linker reads', () => {
  const LIBRARY = `${U}export function one(): f32 { return 1.; }\n`;
  const GLOW = `function glow(p: vec3f) { return p * 0.5; }
export function f(p: vec3f): vec3f { return glow(p) + glow(p) * 2.; }
`;

  it.each([
    ['a type parameter that hides vec3', 'function id<vec3>(a: vec3): vec3 { return a; }\n'],
    ['an interface that hides Map', 'interface Map { q: f32 }\n'],
    ['an import', "import { one } from './b.shade';\n"],
  ])('keeps the inferred result of a function: %s', (_, above) => {
    bothTake(U + above + GLOW, { compile: { readDocument: () => LIBRARY } });
  });
});
