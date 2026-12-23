import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const i32 = (body: string): string => `export function f(i: i32): i32 {\n  ${body}\n}\n`;

const options = (files: Record<string, string>) => ({
  compile: { readDocument: (name: string) => files[name] },
});

const source = (main: string): string => `"use typeshade";\n${main}`;

const taken = (main: string, files: Record<string, string>): string =>
  bothTake(source(main), options(files)).result.wgsl!;

describe('a .tsx file is a plain file (Rule 3.9)', () => {
  it('reads a constant beside JSX', () => {
    const files = {
      'c.tsx': 'export const V = () => <div a={1}>it is {2}</div>;\nexport const K = 3;',
    };
    expect(taken(`import { K } from "./c.tsx";\n${i32('return K;')}`, files)).toContain(
      'return 3;',
    );
  });
});

describe('an enum member as an array size (Rule 3.9)', () => {
  const body = 'function f(a: array<f32, E.A>): f32 { return a[0]; }\n';

  it('is the size, as in a shader module', () => {
    const files = { 'p.ts': 'export enum E { A = 3 }' };
    const imported = taken(`import { E } from "./p";\nexport ${body}`, files);
    expect(imported).toContain('fn f(a: array<f32, 3>) -> f32');
    expect(taken(`enum E { A = 3 }\nexport ${body}`, {})).toContain(
      'fn f(a: array<f32, 3>) -> f32',
    );
  });

  it('stays refused where the enum is a type', () => {
    bothRefuse(
      source('import { E } from "./p";\nexport function f(m: E): i32 { return 1; }\n'),
      'TS8072',
      '"E" of "./p.ts" gives a value and is not a type.',
      options({ 'p.ts': 'export enum E { A = 3 }' }),
    );
  });
});

describe('an object field as an array size (Rule 3.9)', () => {
  it('is the size (change 0215)', () => {
    const files = { 'p.ts': 'export const L = { n: 4 } as const;' };
    const main =
      'import { L } from "./p";\nexport function f(a: array<f32, L.n>): f32 { return a[0]; }\n';
    expect(taken(main, files)).toContain('fn f(a: array<f32, 4>) -> f32');
  });
});

describe('the literal types of a plain value raise no error of their own (Rule 12.7)', () => {
  const files = {
    'p.ts':
      'export const L = { n: 8, m: 9 } as const;\nexport const X = [[1], [1, 2]] as const;\n' +
      'export const Y = [1, 2] as const;',
  };

  it('takes an assignment and a comparison', () => {
    for (const body of [
      'let k = L.n; k = 5; return k;',
      'let k = L.n; k = L.m; return k;',
      'let a = L.n; let k = a; k = 5; return i32(k);',
      'if (L.n === 7) { return 1; } return 2;',
      'const k = L.n; if (k === 7) { return 1; } return 2;',
      'let k = Y[0]; k = 5.0; return i32(k);',
    ]) {
      taken(`import { L, Y } from "./p";\n${i32(body)}`, files);
    }
  });

  it('shows a mismatch that no literal type causes', () => {
    for (const body of [
      'const k: bool = L.n; return 1;',
      'let k = L.n; k = true; return k;',
      'let k: u32 = 1u; k = L.n; k = i; return 1;',
      'let k = 1.5; k = L.n; k = "a"; return 1;',
    ]) {
      const halves = bothHalves(source(`import { L } from "./p";\n${i32(body)}`), options(files));
      expect(halves.editor, body).not.toEqual([]);
    }
  });
});

describe('a default import of a plain file (Rule 3.9)', () => {
  const sentence = (form: string): string =>
    `"./p" is a plain TypeScript file, and a default import of one is not supported. ` +
    `Import it by name: ${form}.`;

  it('names the form that works', () => {
    const files = { 'p.ts': 'export default 5;' };
    bothRefuse(
      source(`import D from "./p";\n${i32('return D;')}`),
      'TS8072',
      sentence('import { default as D } from "./p"'),
      options(files),
    );
    expect(taken(`import { default as D } from "./p";\n${i32('return D;')}`, files)).toContain(
      'return 5;',
    );
  });

  it('asks for a name where there is no default export', () => {
    bothRefuse(
      source(`import D from "./p";\n${i32('return 1;')}`),
      'TS8072',
      sentence('import { name } from "./p"'),
      options({ 'p.ts': 'export const K = 5;' }),
    );
  });
});

describe('only a plain value repeats a refusal (Rule 12.4)', () => {
  const files = {
    'q.ts': '"use typeshade";\nexport function g(a: f32): f32 { return a; }\n',
  };

  it('keeps the error of TypeScript beside a refused name of a shader module', () => {
    const halves = bothHalves(
      source('import { gone, g } from "./q";\nexport function f(): f32 { return g(gone, "x"); }\n'),
      options(files),
    );
    expect(halves.editor.join('\n')).toContain('typescript 2554');
  });
});

describe('the editor reads the plain files that the compiler reads (Rule 12.7)', () => {
  it('reads nothing that the link does not', () => {
    const files: Record<string, string> = {
      'layout.ts':
        'import * as T from "three";\nimport { z } from "./other";\nexport const K = 1;\nexport const s = T.x;',
      'other.ts': 'export const z = 1;',
      'node_modules/three/package.json': '{"exports":"./i.js"}',
      'node_modules/three/i.js': 'export * from "./a.js"; export const x = 1;',
      'node_modules/three/a.js': 'export const y = 1;',
    };
    const asked = new Set<string>();
    const readDocument = (name: string): string | undefined => {
      asked.add(name);
      return files[name];
    };
    bothTake(source(`import { K } from "./layout";\n${i32('return K;')}`), {
      compile: { readDocument },
    });
    expect([...asked]).toEqual(['layout.ts']);
  });
});

describe('a plain value in a condition alone causes no literal type (Rule 12.7)', () => {
  it('keeps the error over the members of a shader enum', () => {
    const halves = bothHalves(
      '"use typeshade";\nimport { N } from "./p";\nenum E { A, B }\n' +
        'export function f(): i32 {\n  if ((N > 3 ? E.A : E.B) === 7) {\n    return 1;\n  }\n  return 2;\n}\n',
      options({ 'p.ts': 'export const N = 4;' }),
    );
    expect(halves.editor.filter((line) => line.startsWith('typescript 2367'))).toHaveLength(1);
  });
});
