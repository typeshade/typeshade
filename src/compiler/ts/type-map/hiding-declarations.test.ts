// Verifies: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { bothTake } from '../../../testing/both-halves.js';
import { describe, expect, it } from 'bun:test';
import { parseSourceFile } from '../program/source-file.js';
import { hiddenLibraryTypes, hidingDeclarations } from './hiding-declarations.js';

const parsed = (text: string) => parseSourceFile('a.shade.ts', `"use typeshade";\n${text}\n`);
const declared = (text: string) => hidingDeclarations(parsed(text)).map((name) => name.text);
const hidden = (text: string) => [...hiddenLibraryTypes(parsed(text))].sort();

describe('the declarations that hide a library type name', () => {
  it.each([
    ['an interface', 'export interface array { q: f32 }', 'array'],
    ['a class', 'export class Map { q: f32 = 0. }', 'Map'],
    ['a type alias', 'export type Set = f32;', 'Set'],
    ['an enum', 'export enum Record { A }', 'Record'],
    ['a type parameter', 'export function g<vec3>(a: vec3): vec3 { return a; }', 'vec3'],
  ])('%s', (_what, source, name) => {
    expect(declared(source)).toEqual([name]);
  });

  it('finds a declaration in a namespace and a type parameter of a method', () => {
    expect(
      declared('export namespace N { export class C { m<f32>(a: f32): f32 { return a; } } }'),
    ).toEqual(['f32']);
    expect(declared('export namespace N { export interface array { q: i32 } }')).toEqual(['array']);
  });

  it('leaves the top level of a script file out, but keeps its type parameters', () => {
    const script = 'interface array { q: f32 }\nfunction g<vec3>(a: vec3): vec3 { return a; }';
    expect(declared(script)).toEqual(['vec3']);
    expect(declared('namespace N { export interface array { q: f32 } }')).toEqual(['array']);
  });

  it('excludes extern and a name the library does not have', () => {
    expect(declared('export interface extern { q: f32 }\nexport class K {}')).toEqual([]);
  });

  it('counts the names that imports declare', () => {
    expect(
      hidden(
        "import { S as vec3, T } from './a.shade';\nimport f32 from './b.shade';\nimport array = L.array;",
      ),
    ).toEqual(['array', 'f32', 'vec3']);
  });
});

describe('a name that the compiler reads by its spelling and the library does not declare', () => {
  it.each(['inout', 'out'])('is the type parameter of the file: %s', (name) => {
    bothTake(
      `"use typeshade";\nfunction same<${name}>(a: ${name}): ${name} { return a; }\nexport function f(v: f32): f32 { return same(v); }`,
    );
  });
});
