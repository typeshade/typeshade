// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { reflect } from '../../../core/reflect.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const D = '"use typeshade";\n';

const FILES: Readonly<Record<string, string>> = {
  'lib.shade.ts': `${D}export type Gain = f32;
export declare const gain: extern<Gain>;
export declare const unused: extern<f32>;
`,
  'same.shade.ts': `${D}export declare const gain: extern<f32>;\n`,
  'other.shade.ts': `${D}export declare const gain: extern<i32>;
export function count(): i32 { return gain; }
`,
  'fn.shade.ts': `${D}export declare function gain(): f32;\n`,
  'own.shade.ts': `${D}export function gain(): f32 { return 2.; }\n`,
};

const readDocument = (file: string): string | undefined => FILES[file.replace(/^.*\//, '')];

const options = {
  fileName: '/app/a.shade.ts',
  compile: { readDocument },
  allowedWarnings: ['Backend emit failed: the module needs host symbols'],
};

const entry = (imports: string, value: string): string =>
  `${D}${imports}\nexport function f(): f32 { return ${value}; }\n`;

const namesOf = (module: Parameters<typeof reflect>[0]): string[] =>
  reflect(module).requires.map((r) => r.wgsl);

const LIB = "import { gain } from './lib.shade.ts';";

describe('a host global and another file (D4)', () => {
  it('is imported, and only what the module reads is required', () => {
    const { result } = bothTake(
      entry("import { gain as g, unused } from './lib.shade.ts';", 'g'),
      options,
    );
    expect(result.wgsl).toContain('return gain;');
    expect(namesOf(result.module)).toEqual(['gain']);
  });

  it('is read through a namespace import', () => {
    const { result } = bothTake(entry("import * as L from './lib.shade.ts';", 'L.gain'), options);
    expect(namesOf(result.module)).toEqual(['gain']);
  });

  it('is one symbol in two files with one type', () => {
    const { result } = bothTake(
      entry(`${LIB}\nimport { gain as b } from './same.shade.ts';`, 'gain + b'),
      options,
    );
    expect(result.wgsl).toContain('(gain + gain)');
    expect(namesOf(result.module)).toEqual(['gain']);
  });

  it('is refused with two types', () => {
    bothRefuse(
      entry(`${LIB}\nimport { count } from './other.shade.ts';`, 'gain + f32(count())'),
      'TS8023',
      '"/app/lib.shade.ts" and "/app/other.shade.ts" declare "gain" with two types, and the ' +
        'host has one global "gain": make the two declarations the same.',
      options,
    );
  });

  it('is refused as a function and a global', () => {
    bothRefuse(
      entry(`${LIB}\nimport { gain as b } from './fn.shade.ts';`, 'gain + b()'),
      'TS8023',
      '"gain" is declared as a function and as a global the host supplies, and the host has ' +
        'one "gain": rename one of them.',
      options,
    );
  });

  it("keeps the host's name, and a function of another file gives way", () => {
    const { result } = bothTake(
      entry(`${LIB}\nimport { gain as mine } from './own.shade.ts';`, 'gain + mine()'),
      options,
    );
    expect(result.wgsl).toContain('return (gain + ');
    expect(namesOf(result.module)).toEqual(['gain']);
  });

  it('is refused beside a declaration of the same name that imports it', () => {
    bothRefuse(
      entry(`${LIB}\ndeclare const gain: extern<f32>;`, 'gain'),
      'TS8023',
      '"gain" is supplied by the host, and this file also declares "gain": rename the other ' +
        'declaration.',
      options,
    );
  });

  it('is refused in a module const of the file that imports it', () => {
    bothRefuse(
      entry(`${LIB}\nconst A = gain;`, 'A'),
      'TS8099',
      '"gain" is a global the host supplies, and it has no value here: read it inside a function.',
      options,
    );
  });
});
