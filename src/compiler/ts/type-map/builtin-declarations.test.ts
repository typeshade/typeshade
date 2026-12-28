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

const U = '"use typeshade";\n';

const takes = (source: string): string | undefined => bothTake(U + source).result.wgsl;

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

  it('is the struct of the file, in both halves', () => {
    const wrong = declaredByTheLibrary.filter((name) => {
      const field = name === 'f32' ? 'u32' : 'f32';
      const source = `${U}export interface ${name} { zz: ${field} }\nexport function f(v: ${name}): ${field} { return v.zz; }`;
      const { compiler, editor, result } = bothHalves(source);
      const emitted = new RegExp(`\\bfn f\\(v: (\\w+_)?${name}_?\\) -> ${field}`);
      return compiler.length > 0 || editor.length > 0 || !emitted.test(result.wgsl ?? '');
    });
    expect(wrong).toEqual([]);
  }, 90000);
});

describe('a declaration of a builtin type name in a module is the declaration of the file', () => {
  it.each([
    [
      'an interface',
      'export interface vec3 { q: f32 }\nexport function f(v: vec3): f32 { return v.q; }',
      'fn f(v: a_vec3) -> f32',
    ],
    [
      'a class used as a type',
      'class f32 { q: i32 = 0 }\nexport function g(a: f32): i32 { return a.q; }',
      'fn g(a: a_f32) -> i32',
    ],
    [
      'a class used only as a value',
      'export class vec3 { q: f32 = 0. }\nexport function f(): f32 { return new vec3().q; }',
      'return a_vec3_new().q;',
    ],
    [
      'an object type alias',
      'export type mat3 = { q: f32 };\nexport function f(v: mat3): f32 { return v.q; }',
      'fn f(v: a_mat3) -> f32',
    ],
    [
      'an alias of another type',
      'export type vec3 = vec2f;\nexport function f(a: vec3): f32 { return a.x; }',
      'fn f(a: vec2<f32>) -> f32',
    ],
    [
      'an exported class of the default',
      'export default class vec3 { q: f32 = 0. }\nexport function f(v: vec3): f32 { return v.q; }',
      'fn f(v: a_vec3) -> f32',
    ],
    [
      'a declaration exported by name',
      'interface vec3 { q: f32 }\nexport type { vec3 };\nexport function f(): f32 { return 1.; }',
      'fn f() -> f32',
    ],
    [
      'a declaration no line uses',
      'export interface vec3 { q: f32 }\nexport function f(): f32 { return 1.; }',
      'fn f() -> f32',
    ],
    [
      'a handle name',
      'export interface sampler { q: f32 }\nexport function f(a: sampler): f32 { return a.q; }',
      'fn f(a: a_sampler) -> f32',
    ],
    [
      'a generic class of a vector',
      'export class vec3<T> { q: f32 = 0. }\nexport function f(a: vec3<f32>): f32 { return a.q; }',
      'fn f(a: a_vec3_f32) -> f32',
    ],
    [
      'a generic class of a handle',
      'export class sampler<T> { q: T }\nexport function f(a: sampler<i32>): i32 { return a.q; }',
      'fn f(a: a_sampler_i32) -> i32',
    ],
    [
      'a generic class of a vector no line uses',
      'export class vec2<T> { q: T }\nexport function f(): f32 { return 1.; }',
      'fn f() -> f32',
    ],
    [
      'a declare class',
      'export declare class vec3 { q: f32 }\nexport function f(a: vec3): f32 { return a.q; }',
      'fn f(a: a_vec3) -> f32',
    ],
    [
      'a class in a nested namespace, used by a qualified name',
      'export namespace M { export namespace N { export class vec3 { x: f32 = 7. } } }\nexport function f(a: M.N.vec3): f32 { return a.x; }',
      'fn f(a: M_N_a_vec3) -> f32',
    ],
    [
      'a class in a namespace of a scalar name',
      'export namespace N { export class f32 { x: i32 = 7 } export function h(a: f32): i32 { return a.x; } }\nexport function f(): i32 { return N.h(new N.f32()); }',
      'fn N_h(a: N_a_f32) -> i32',
    ],
    [
      'an alias of another type through a namespace member',
      'namespace N { export const a: f32 = 1.; }\ninterface P { x: f32 }\nexport type vec3 = (P);\nexport function f(a: vec3): f32 { return a.x; }',
      'fn f(a: P) -> f32',
    ],
    [
      'a generic alias no line uses',
      'export type Map<K, V> = K;\nexport function f(): f32 { return 1.; }',
      'fn f() -> f32',
    ],
    [
      'the builtin attribute name',
      'export interface builtin { q: f32 }\nexport function f(a: builtin): f32 { return a.q; }',
      'fn f(a: a_builtin) -> f32',
    ],
    [
      'the location attribute name',
      'export type location = f32;\nexport function f(a: location): f32 { return a; }',
      'fn f(a: f32) -> f32',
    ],
    [
      'a type parameter builtin',
      'export function g<builtin>(a: builtin): builtin { return a; }\nexport function f(): f32 { return g(1.); }',
      'fn g_f32(a: f32) -> f32',
    ],
    [
      'a type parameter location',
      'export class B<location> { a: f32 = 0. }\nexport function f(): f32 { return 1.; }',
      'fn f() -> f32',
    ],
  ])('%s', (_name, source, emitted) => {
    expect(takes(source)).toContain(emitted);
  });

  it.each([
    [
      'a module',
      'export namespace N { export class vec3 { x: f32 = 7. } export function h(a: vec3): f32 { return a.x; } }\nexport function f(v: vec3f): f32 { return N.h(v); }',
    ],
    [
      'a file with no import or export',
      'namespace N { export class vec3 { x: f32 = 7. } export function h(a: vec3): f32 { return a.x; } }\nfunction f(v: vec3f): f32 { return N.h(v); }',
    ],
  ])('gives a namespace of %s its own class, which the vector is not', (_name, source) => {
    bothRefuse(U + source, 'TS8003', 'Argument 1 of "N.h" type mismatch.');
  });

  it('writes the class of each namespace under its own name', () => {
    const wgsl = takes(
      'export namespace N { export class vec3 { x: f32 = 7. } }\nexport namespace M { export class vec3 { x: f32 = 7. } }\nexport function f(a: M.vec3): f32 { return a.x; }',
    );
    expect(wgsl).toContain('struct N_a_vec3 {');
    expect(wgsl).toContain('fn f(a: M_a_vec3_2) -> f32');
  });

  it('keeps the refusal of a generic alias that a line uses', () => {
    const sentence = 'Type arguments are not supported yet (got "array<...>").';
    bothRefuse(
      `${U}export type array<T> = T;\nexport function f(a: array<f32>): f32 { return a; }`,
      'TS8002',
      sentence,
    );
  });

  it('reports a second declaration of a name as the duplicate it is', () => {
    const { compiler, editor } = bothHalves(
      `${U}export interface vec3 { a: f32 }\nexport interface vec3 { b: f32 }\nexport function f(a: vec3): f32 { return 1.; }`,
    );
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toContain('typeshade TS8023: Struct "vec3" is declared more than once.');
    expect(editor).toEqual([...compiler]);
  });

  it('reads each of two declarations of a file', () => {
    expect(
      takes(
        'export interface vec3 { q: f32 }\nexport type f32 = i32;\nexport function f(v: vec3): f32 { return v.q; }',
      ),
    ).toContain('fn f(v: a_vec3) -> i32');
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

describe('a bare vector name beside a generic class of the name', () => {
  it('asks for the type argument of the class, in both halves', () => {
    const { compiler, editor } = bothHalves(
      `${U}export class vec3<T> { q: f32 = 0. }\nexport function f(a: vec3): f32 { return a.q; }`,
    );
    expect(compiler).toEqual([
      'typeshade TS8019: "vec3" takes 1 type argument(s), got 0.',
      'typeshade TS8022: Unknown field "q" on vec3.',
    ]);
    expect(editor).toEqual([
      "typescript 2314: Generic type 'vec3<T>' requires 1 type argument(s).",
      ...compiler,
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
