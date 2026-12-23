// Verifies: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import type { Statement } from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import { SHADE_DTS } from '../../../language-service/ambient.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { parseSourceFile } from '../program/source-file.js';
import { isLibraryTypeName } from '../type-map.js';
import { builtinDeclarationSentence } from './builtin-declarations.js';

const U = '"use typeshade";\n';

const refuses = (source: string, ...names: readonly string[]): void => {
  bothRefuse(U + source, 'TS8099', names.map(builtinDeclarationSentence));
};

const takes = (source: string): string | undefined => bothTake(U + source).result.wgsl;

const READ_BY_THE_BUILTIN = [
  'bool',
  'f32',
  'f64',
  'i32',
  'u32',
  'sampler',
  'sampler_comparison',
  ...['2d', '2d_array', 'cube', 'cube_array', 'multisampled_2d'].map((s) => `texture_depth_${s}`),
  ...[2, 3, 4].flatMap((n) => ['', 'b', 'i', 'u', 'f', 'd', 'f64'].map((s) => `vec${n}${s}`)),
  ...[2, 3, 4].flatMap((n) => [`mat${n}`, ...[2, 3, 4].map((m) => `mat${n}x${m}`)]),
  ...[2, 3, 4].flatMap((n) => [2, 3, 4].map((m) => `mat${n}x${m}f`)),
];

function typeNamesIn(statements: readonly Statement[]): string[] {
  return statements.flatMap((s) => {
    if (isModuleDeclaration(s)) {
      return s.body !== undefined && isModuleBlock(s.body)
        ? typeNamesIn([...s.body.statements])
        : [];
    }
    return isInterfaceDeclaration(s) ||
      isTypeAliasDeclaration(s) ||
      isClassDeclaration(s) ||
      isEnumDeclaration(s)
      ? [s.name!.text]
      : [];
  });
}

const declaredByTheLibrary = [
  ...new Set(typeNamesIn([...parseSourceFile('ambient.d.ts', SHADE_DTS).statements])),
].sort();

describe('every type name of the ambient library, declared in a module', () => {
  it('is a name the shared question knows', () => {
    expect(declaredByTheLibrary.filter((name) => !isLibraryTypeName(name))).toEqual([]);
  });

  it('is refused when the builtin reads it, and is the struct of the file when not', () => {
    const wrong = declaredByTheLibrary.filter((name) => {
      const source = `${U}export interface ${name} { zz: f32 }\nexport function f(v: ${name}): f32 { return v.zz; }`;
      const { compiler, editor } = bothHalves(source);
      const attribute = name === 'builtin' || name === 'location';
      const want =
        attribute || READ_BY_THE_BUILTIN.includes(name)
          ? [`typeshade TS8099: ${builtinDeclarationSentence(name)}`]
          : [];
      return JSON.stringify([compiler, editor]) !== JSON.stringify([want, want]);
    });
    expect(wrong).toEqual([]);
  }, 90000);
});

describe('a declaration of a builtin type name in a module is refused once, on its name', () => {
  it.each([
    [
      'an interface',
      'export interface vec3 { q: f32 }\nexport function f(v: vec3): f32 { return v.q; }',
      'vec3',
    ],
    [
      'a class used as a type',
      'class f32 { q: i32 = 0 }\nexport function g(a: f32): i32 { return a.q; }',
      'f32',
    ],
    [
      'a class used only as a value',
      'export class vec3 { q: f32 = 0. }\nexport function f(): f32 { return new vec3().q; }',
      'vec3',
    ],
    [
      'an object type alias',
      'export type mat3 = { q: f32 };\nexport function f(v: mat3): f32 { return v.q; }',
      'mat3',
    ],
    [
      'an alias of another type',
      'export type vec3 = vec2f;\nexport function f(a: vec3): f32 { return a.x; }',
      'vec3',
    ],
    ['an enum', 'export enum f32 { A }\nexport function f(a: f32): f32 { return a; }', 'f32'],
    [
      'an exported class of the default',
      'export default class vec3 { q: f32 = 0. }\nexport function f(v: vec3): f32 { return v.q; }',
      'vec3',
    ],
    [
      'a declaration exported by name',
      'interface vec3 { q: f32 }\nexport type { vec3 };\nexport function f(): f32 { return 1.; }',
      'vec3',
    ],
    [
      'a declaration no line uses',
      'export interface vec3 { q: f32 }\nexport function f(): f32 { return 1.; }',
      'vec3',
    ],
    [
      'a handle name',
      'export interface sampler { q: f32 }\nexport function f(a: sampler): f32 { return a.q; }',
      'sampler',
    ],
    [
      'a generic class of a vector',
      'export class vec3<T> { q: f32 = 0. }\nexport function f(a: vec3<f32>): f32 { return a.q; }',
      'vec3',
    ],
    [
      'a generic class of a handle',
      'export class sampler<T> { q: T }\nexport function f(a: sampler<i32>): i32 { return a.q; }',
      'sampler',
    ],
    [
      'a generic class of a vector no line uses',
      'export class vec2<T> { q: T }\nexport function f(): f32 { return 1.; }',
      'vec2',
    ],
    [
      'a declare class',
      'export declare class vec3 { q: f32 }\nexport function f(a: vec3): f32 { return a.q; }',
      'vec3',
    ],
    [
      'a class in a namespace',
      'export namespace N { export class vec3 { x: f32 = 7. } export function h(a: vec3): f32 { return a.x; } }\nexport function f(v: vec3f): f32 { return N.h(v); }',
      'vec3',
    ],
    [
      'a class in a nested namespace, used by a qualified name',
      'export namespace M { export namespace N { export class vec3 { x: f32 = 7. } } }\nexport function f(a: M.N.vec3): f32 { return a.x; }',
      'vec3',
    ],
    [
      'a class in a namespace of a scalar name',
      'export namespace N { export class f32 { x: i32 = 7 } export function h(a: f32): i32 { return a.x; } }\nexport function f(): i32 { return N.h(new N.f32()); }',
      'f32',
    ],
    [
      'an alias of another type through a namespace member',
      'namespace N { export const a: f32 = 1.; }\ninterface P { x: f32 }\nexport type vec3 = (P);\nexport function f(a: vec3): f32 { return a.x; }',
      'vec3',
    ],
    [
      'a generic alias',
      'export type array<T> = T;\nexport function f(a: array<f32>): f32 { return a; }',
      'array',
    ],
    [
      'a generic alias no line uses',
      'export type Map<K, V> = K;\nexport function f(): f32 { return 1.; }',
      'Map',
    ],
    [
      'the builtin attribute name',
      'export interface builtin { q: f32 }\nexport function f(a: builtin): f32 { return a.q; }',
      'builtin',
    ],
    [
      'the location attribute name',
      'export type location = f32;\nexport function f(a: location): f32 { return a; }',
      'location',
    ],
    [
      'a type parameter builtin',
      'export function g<builtin>(a: builtin): builtin { return a; }\nexport function f(): f32 { return g(1.); }',
      'builtin',
    ],
    [
      'a type parameter location',
      'export class B<location> { a: f32 = 0. }\nexport function f(): f32 { return 1.; }',
      'location',
    ],
  ])('%s', (_name, source, declared) => {
    refuses(source, declared);
  });

  it('refuses a class in a namespace of a file with no import or export', () => {
    refuses(
      'namespace N { export class vec3 { x: f32 = 7. } export function h(a: vec3): f32 { return a.x; } }\nfunction f(v: vec3f): f32 { return N.h(v); }',
      'vec3',
    );
  });

  it('refuses the class of each namespace', () => {
    const source =
      'export namespace N { export class vec3 { x: f32 = 7. } }\nexport namespace M { export class vec3 { x: f32 = 7. } }\nexport function f(a: M.vec3): f32 { return a.x; }';
    refuses(source, 'vec3', 'vec3');
  });

  it('reports a second declaration of a name as the duplicate it is', () => {
    const { compiler, editor } = bothHalves(
      `${U}export interface vec3 { a: f32 }\nexport interface vec3 { b: f32 }\nexport function f(a: vec3): f32 { return 1.; }`,
    );
    expect(compiler).toHaveLength(2);
    expect(compiler[0]).toBe(`typeshade TS8099: ${builtinDeclarationSentence('vec3')}`);
    expect(compiler[1]).toContain('typeshade TS8023: Struct "vec3" is declared more than once.');
    expect(editor).toEqual([...compiler]);
  });

  it('refuses each of two declarations of a file', () => {
    refuses(
      'export interface vec3 { q: f32 }\nexport type f32 = i32;\nexport function f(v: vec3): f32 { return v.q; }',
      'vec3',
      'f32',
    );
  });
});

describe('what stays taken', () => {
  it.each([
    'export interface array { q: f32 }\nexport function f(a: array): f32 { return a.q; }',
    'export interface uniform { q: f32 }\nexport function f(a: uniform): f32 { return a.q; }',
    'export class array<T> { x: f32 = 0. }\nexport function f(a: array<f32>): f32 { return a.x; }',
    'export enum array { A }\nexport function f(): i32 { return i32(array.A); }',
    'export function g<vec3>(a: vec3): vec3 { return a; }\nexport function f(): f32 { return g(1.); }',
    'export namespace vec3 { export const a: f32 = 1.; }\nexport function f(): f32 { return vec3.a; }',
    'export function vec3(): f32 { return 1.; }\nexport function f(): f32 { return vec3(); }',
    'export interface vec3<T> { q: T }\nexport function f(a: vec3f): f32 { return a.x; }',
    'export interface builtin<T> { q: T }\nexport function f(): f32 { return 1.; }',
    ...['f32', 'u32', 'vec3f', 'mat3', 'mat4x4f', 'bool', 'f64'].map(
      (n) =>
        `export class ${n}<T> { q: T }\nexport function f(a: ${n}<i32>): i32 { const v: ${n}<i32> = a; return v.q; }`,
    ),
  ])('%s', (source) => {
    takes(source);
  });

  const plain = takes('export function f(a: vec3f): f32 { return a.x; }');

  it.each([
    'export type vec3 = vec3f;\nexport function f(a: vec3): f32 { return a.x; }',
    'type A = vec3f;\ntype vec3 = A;\nexport function f(a: vec3): f32 { return a.x; }',
    'type vec3 = B;\ntype B = C;\ntype C = vec3f;\nexport function f(a: vec3): f32 { return a.x; }',
    'type A = vec3f;\nexport type vec3 = (A);\nexport function f(a: vec3): f32 { return a.x; }',
    'export type vec3 = ((B));\ntype B = (C);\ntype C = vec3f;\nexport function f(a: vec3): f32 { return a.x; }',
  ])('%s', (source) => {
    expect(takes(source)).toBe(plain!);
  });

  it('takes an alias of number as f32', () => {
    expect(takes('export type f32 = number;\nexport function f(a: f32): f32 { return a; }')).toBe(
      takes('export function f(a: f32): f32 { return a; }')!,
    );
  });
});

describe('a generic class of a scalar name shadows the builtin', () => {
  it('refuses a bare f32 beside it, in both halves', () => {
    const { compiler, editor } = bothHalves(
      `${U}export class f32<T> { q: T }\nexport function f(a: f32<i32>, b: f32): i32 { return a.q; }`,
    );
    expect(compiler).toEqual(['typeshade TS8019: "f32" takes 1 type argument(s), got 0.']);
    expect(editor).toEqual([
      "typescript 2314: Generic type 'f32<T>' requires 1 type argument(s).",
      ...compiler,
    ]);
  });
});

describe('a class in an ambient module', () => {
  it.each([
    [
      'declare global',
      'declare global',
      '"declare namespace global" has no members to emit; declare the namespace in this file.',
    ],
    [
      'declare namespace',
      'declare namespace N',
      '"declare namespace N" has no members to emit; declare the namespace in this file.',
    ],
  ])('%s keeps its sentence alone', (_name, head, sentence) => {
    const { compiler, editor } = bothHalves(
      `${U}export {};\n${head} { class vec3 { x: f32 } }\nexport function f(): f32 { return 1.; }`,
    );
    expect(compiler).toEqual([`typeshade TS8014: ${sentence}`]);
    expect(editor).toEqual([...compiler]);
  });

  it('declare module keeps its sentence, and TypeScript adds its own', () => {
    const { compiler, editor } = bothHalves(
      `${U}export {};\ndeclare module 'x' { class vec3 { x: f32 } }\nexport function f(): f32 { return 1.; }`,
    );
    const sentence =
      'typeshade TS8014: A namespace is declared with a plain name, "namespace Palette { ... }".';
    expect(compiler).toEqual([sentence]);
    expect(editor).toEqual([
      "typescript 2664: Invalid module name in augmentation, module 'x' cannot be found.",
      sentence,
    ]);
  });
});

describe('a bare vector name beside a refused generic class', () => {
  it('reports the declaration alone', () => {
    const { compiler, editor } = bothHalves(
      `${U}export class vec3<T> { q: f32 = 0. }\nexport function f(a: vec3): f32 { return a.q; }`,
    );
    const refusal = `typeshade TS8099: ${builtinDeclarationSentence('vec3')}`;
    expect(compiler).toEqual([refusal]);
    expect(editor).toEqual([
      refusal,
      "typescript 2314: Generic type 'vec3<T>' requires 1 type argument(s).",
    ]);
  });
});

describe('what has a sentence of its own gets no second one', () => {
  it.each([
    'export namespace N { export interface vec3 { q: f32 } }\nexport function f(): f32 { return 1.; }',
    'declare global { interface vec3 { q: f32 } }\nexport function f(): f32 { return 1.; }',
    'export type vec3 = vec3;\nexport function f(): f32 { return 1.; }',
    'export function f(): f32 { interface vec3 { q: f32 } return 1.; }',
    'export declare enum vec3 { A }\nexport function f(): f32 { return 1.; }',
    'export declare enum builtin { A }\nexport function f(): f32 { return 1.; }',
    'export interface vec3<T> { q: T }\nexport function f(a: vec3<f32>): f32 { return 1.; }',
  ])('%s', (source) => {
    const { compiler, editor } = bothHalves(U + source);
    expect(compiler).toHaveLength(1);
    expect(editor.filter((d) => d.startsWith('typeshade'))).toEqual([...compiler]);
    expect(compiler[0]).not.toContain('builtin type name');
  });
});
