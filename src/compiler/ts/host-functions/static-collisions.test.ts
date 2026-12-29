// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import type { SourceFile } from 'typescript/ast';
import { reflect } from '../../../core/reflect.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { reportCrossDeclarationCollisions } from '../source-file/collisions.js';

const D = '"use typeshade";\n';
const GAIN = `${D}declare const u_gain: extern<f32>;\n`;
const fs = (value: string): string =>
  `@fragment\nexport function fs(): location<0, vec4> {\n  return vec4(${value}, 0., 1.);\n}\n`;

const requires = (module: Parameters<typeof reflect>[0]): string[] =>
  reflect(module).requires.map((r) => r.wgsl);

describe('a name the compiler makes gives way to a host global (D2)', () => {
  const MADE: readonly (readonly [string, string, string, string])[] = [
    ['a static field', 'class u { static gain: f32 = 3.; }', 'u.gain', 'u_gain_1'],
    ['a static readonly field', 'class u { static readonly gain = 3.; }', 'u.gain', 'u_gain_1'],
    ['a namespace constant', 'namespace u { export const gain: f32 = 3.; }', 'u.gain', 'u_a_gain'],
    ['an enum member', 'enum u { gain = 3 }', 'f32(u.gain)', 'u_gain_1'],
  ];
  for (const [what, declaration, read, made] of MADE)
    it(`reads the constant of ${what} and the host global apart`, () => {
      const { result } = bothTake(`${GAIN}${declaration}\n${fs(`${read}, u_gain`)}`);
      const reads = new RegExp(`${made}\\)?, u_gain, 0\\.0`);
      expect(result.wgsl).toContain(`const ${made}`);
      expect(result.wgsl).toMatch(reads);
      expect(result.glsl!.fragment).toMatch(new RegExp(`const (float|int) ${made} = 3`));
      expect(result.glsl!.fragment).toMatch(reads);
      expect(requires(result.module)).toEqual(['u_gain']);
    });

  it('does the same for i32', () => {
    const { result } = bothTake(
      `${D}declare const u_n: extern<i32>;\nclass u { static n: i32 = 3; }\n` +
        fs('f32(u.n), f32(u_n)'),
    );
    for (const text of [result.wgsl!, result.glsl!.fragment]) {
      expect(text).toMatch(/u_n_1\), (f32|float)\(u_n\)/);
    }
    expect(requires(result.module)).toEqual(['u_n']);
  });

  it('writes a module variable made from a static, and reads the host global', () => {
    const { result } = bothTake(
      `${GAIN}class u { static gain: f32 = 3.; }\n@fragment\nexport function fs(): location<0, vec4> {\n` +
        `  u.gain = 4.;\n  u.gain += 1.;\n  return vec4(u.gain, u_gain, 0., 1.);\n}\n`,
    );
    for (const text of [result.wgsl!, result.glsl!.fragment]) {
      expect(text).toContain('u_gain_1 = 4.0;\n  u_gain_1 += 1.0;');
      expect(text).toContain('u_gain_1, u_gain, 0.0');
    }
  });

  it('passes the host global, not the constant, to a parameter default', () => {
    const { result } = bothTake(
      `${GAIN}class u { static gain: f32 = 3.; }\n` +
        `export function g(x: f32 = u_gain): f32 { return x + u.gain; }\n` +
        `export function h(): f32 { return g(); }\n`,
      {
        allowedWarnings: ['Backend emit failed: the module needs host symbols'],
      },
    );
    expect(result.wgsl).toContain('return g(u_gain);');
  });

  const STATIC = `${GAIN}class u { static gain: f32 = 3.; }\n`;

  it('still refuses a write of the host global', () => {
    bothRefuse(
      `${STATIC}export function f(): f32 {\n  u_gain = 4.;\n  return u.gain;\n}\n`,
      'TS8005',
      'Cannot assign to "u_gain" — it is a global the host supplies, which a shader only reads.',
    );
  });

  it('still refuses the host global outside a function', () => {
    const text =
      '"u_gain" is a global the host supplies, and it has no value here: read it inside a function.';
    for (const declaration of ['const k = u_gain * 2.;', 'let k = u_gain;'])
      bothRefuse(
        `${STATIC}${declaration}\nexport function f(): f32 { return k; }\n`,
        'TS8099',
        text,
      );
  });
});

const FILES: Readonly<Record<string, string>> = {
  'host.shade.ts': `${D}export declare const u_gain: extern<f32>;
export function supplied(): f32 { return u_gain; }
`,
  'made.shade.ts': `${D}export class u { static gain: f32 = 3.; }
export function own(): f32 { return u.gain; }
`,
  'space.shade.ts': `${D}export namespace u { export const gain: f32 = 3.; }\n`,
};

const options = {
  fileName: '/app/a.shade.ts',
  compile: { readDocument: (file: string) => FILES[file.replace(/^.*\//, '')] },
  allowedWarnings: ['Backend emit failed: the module needs host symbols'],
};

describe('a host global and a made name of another file (D2)', () => {
  const both = (source: string): void => {
    const { result } = bothTake(source, options);
    expect(result.wgsl).toContain('const u_gain_1: f32 = 3.0;');
    expect(result.wgsl).toMatch(/return u_gain;/);
    expect(requires(result.module)).toEqual(['u_gain']);
  };

  it('holds for a host global of the entry file and a static of another', () => {
    for (const [file, read] of [
      ['made', 'u.gain'],
      ['space', 'u.gain'],
    ])
      both(
        `${D}import { u } from './${file}.shade.ts';\ndeclare const u_gain: extern<f32>;\n` +
          `export function g(): f32 { return u_gain; }\n` +
          `export function f(): f32 { return ${read} + g(); }\n`,
      );
  });

  it('holds for a static of the entry file and a host global of another', () => {
    both(
      `${D}import { supplied } from './host.shade.ts';\nclass u { static gain: f32 = 3.; }\n` +
        `export function f(): f32 { return u.gain + supplied(); }\n`,
    );
  });
});

describe('the net of the module-scope names', () => {
  it('reports a resource and an override that hold the name of a host global', () => {
    const diagnostics: TsCompilerDiagnostic[] = [];
    const file = {
      fileName: 'a.shade.ts',
      text: '',
      statements: [],
      getLineAndCharacterOfPosition: () => ({ line: 0, character: 0 }),
    } as unknown as SourceFile;
    reportCrossDeclarationCollisions(
      file,
      diagnostics,
      [{ name: 'g' }],
      [{ name: 'g' }],
      [{ name: 'k' }],
      [],
      [{ name: 'g' }, { name: 'k' }],
    );
    expect(diagnostics.map((d) => d.message)).toEqual([
      '"g" is declared as a global the host supplies and as a resource; one module-scope name means one thing.',
      '"k" is declared as a global the host supplies and as an override; one module-scope name means one thing.',
      '"g" is declared as a module const and as a resource; one module-scope name means one thing.',
    ]);
  });
});
