// Verifies: Rule 4.2, Rule 9.5 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const U = '"use typeshade";\n';
const take = (source: string) => bothTake(U + source).result;

const KINDS: readonly (readonly [string, (name: string, field: string) => string])[] = [
  [
    'interface',
    (n, t) =>
      `export interface ${n} { q: ${t} }\nexport function f(v: ${n}): ${t} { const w: ${n} = v; return w.q; }`,
  ],
  [
    'class',
    (n, t) =>
      `export class ${n} { q: ${t} }\nexport function f(v: ${n}): ${t} { const w: ${n} = new ${n}(); return w.q + v.q; }`,
  ],
  [
    'type literal',
    (n, t) =>
      `export type ${n} = { q: ${t} };\nexport function f(v: ${n}): ${t} { const w: ${n} = v; return w.q; }`,
  ],
  [
    'enum',
    (n) =>
      `export enum ${n} { A, B }\nexport function f(v: ${n}): ${n} { const w: ${n} = ${n}.B; return v == ${n}.A ? w : v; }`,
  ],
];

const NAMES = [
  'vec3',
  'vec3f',
  'mat3',
  'mat3x3',
  'f32',
  'i32',
  'u32',
  'bool',
  'f64',
  'sampler',
  'texture_depth_2d',
  'builtin',
  'location',
];

describe('a declaration of a builtin type name in a module (change 0217)', () => {
  it('takes the opening example as the struct of the file', () => {
    const result = take(
      'export interface vec3 { q: f32 }\nexport function f(v: vec3): f32 { return v.q; }',
    );
    expect(result.wgsl).toContain('struct a_vec3 {');
    expect(result.wgsl).toContain('fn f(v: a_vec3) -> f32');
    expect(result.eval('f', [{ q: 3 }])).toBe(3);
  });

  describe.each(KINDS)('as an %s', (_kind, source) => {
    it.each(NAMES)('%s reads as a neutral name does', (name) => {
      const field = name === 'f32' ? 'u32' : 'f32';
      const neutral = take(source('Foo', field)).wgsl!;
      expect(take(source(name, field)).wgsl).toBe(neutral.replace(/\bFoo/g, `a_${name}`));
    });
  });

  it('gives Box<vec3> and Box<vec3f> a struct each', () => {
    const result = take(
      'export interface vec3 { q: f32 }\nclass Box<T> { v: T; constructor(v: T) { this.v = v; } }\nexport function f(a: vec3): f32 { const x = new Box<vec3>(a); const y = new Box<vec3f>(vec3f(5.)); return x.v.q + y.v.x; }',
    );
    expect(result.eval('f', [{ q: 2 }])).toBe(7);
  });

  it('reads a call of the name as the builtin constructor', () => {
    const result = take(
      'export interface vec3 { q: f32 }\nexport function f(): f32 { return vec3(4.).y; }',
    );
    expect(result.eval('f', [])).toBe(4);
  });

  it.each([
    [
      'a vector',
      'export interface vec3 { q: f32 }\nexport function f(): f32 { const a: vec3 = vec3(1., 2., 3.); return 1.; }',
      'a vec3 and builtin vec3',
    ],
    [
      'a scalar',
      'export class f32 { q: i32 = 0 }\nexport function g(): void { const y: f32 = 1.5; }',
      'y f32 and builtin f32',
    ],
  ])('tells the file type from %s of the same name', (_what, source, types) => {
    bothRefuse(U + source, 'TS8003', `Type mismatch: cannot let/const ${types}. Types must match.`);
  });

  it.each([
    [
      'vec3',
      'export interface vec3 { q: f32 }\nexport function f(a: vec3<f32>): f32 { return 1.; }',
    ],
    [
      'array',
      'export interface array { q: f32 }\nexport function f(a: array<f32, 4>): f32 { return 1.; }',
    ],
  ])('refuses a type argument on %s, which takes none', (name, source) => {
    const halves = bothHalves(U + source);
    const sentence = `typeshade TS8002: Type arguments are not supported yet (got "${name}<...>").`;
    expect(halves.compiler).toEqual([sentence]);
    expect(halves.editor).toEqual([`typescript 2315: Type '${name}' is not generic.`, sentence]);
  });

  it('refuses a type argument on uniform, which takes none', () => {
    const halves = bothHalves(
      `${U}export interface uniform { q: f32 }\ndeclare const u: uniform<vec4>;\nexport function f(): f32 { return 1.; }`,
    );
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toStartWith('typeshade TS8099: declare "u" must be uniform<T>');
    expect(halves.editor).toEqual([
      "typescript 2315: Type 'uniform' is not generic.",
      ...halves.compiler,
    ]);
  });

  it('refuses a struct that contains itself under a scalar name', () => {
    const halves = bothHalves(
      `${U}export interface f32 { q: f32 }\nexport function g(a: f32): void {}`,
    );
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toStartWith(
      'typeshade TS8010: Field "f32.q" makes "f32" contain itself',
    );
    expect(halves.editor).toEqual([...halves.compiler]);
  });
});

describe('a refusal that quotes the source quotes it as written', () => {
  it('a statement with the name in shorthand', () => {
    bothRefuse(
      `${U}export class vec3 { q: f32 = 1.; }\nexport function f(v: vec3): f32 { ({ vec3 }); return v.q; }`,
      'TS8099',
      'Unsupported expression statement "({ vec3 });".',
    );
  });
});
