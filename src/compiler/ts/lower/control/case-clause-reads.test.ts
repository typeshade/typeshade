// Verifies: Rule 8.17
import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { TS_CODES } from '../../codes.js';

function typescriptValue(source: string, fn: string, args: readonly number[]): number {
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports: Record<string, (...a: number[]) => number> = {};
  const vec2 = (x: number, y: number): { x: number; y: number } => ({ x, y });
  new Function('exports', 'f32', 'i32', 'vec2', js)(exports, Math.fround, (v: number) => v | 0, vec2);
  return exports[fn]!(...args);
}

function agrees(source: string, args: readonly number[]): void {
  const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
  const want = typescriptValue(source, 'h', args);
  expect(halves.result.eval('h', [...args])).toBe(want);
}

const program = (body: string): string =>
  `"use typeshade"\nexport function h(k: i32, x: f32): f32 {\n  let acc = 0.;\n${body}\n  return acc;\n}\n`;

const across = (name: string): string =>
  `"${name}" is declared in another clause of this switch. TypeScript runs one clause, so ` +
  `"${name}" is not there when this clause reads it, and TypeScript throws. Declare "${name}" ` +
  `in this clause, or above the switch.`;

describe('a let or a const of a case clause read in a later clause (issue #2461)', () => {
  it('refuses the second name that a local function of a later clause captures', () => {
    bothRefuse(
      `"use typeshade";\ndeclare const xs: storage<array<f32>, "read_write">;\n` +
        `@compute([1]) export function main(k: builtin<"local_invocation_index">): void {\n` +
        `  switch (k) {\n    case 1: const ys = xs; xs[2] = 9.; break;\n` +
        `    case 2: { const g = (): f32 => ys[0]; xs[1] = g(); }\n  }\n}\n`,
      TS_CODES.UNKNOWN_NAME,
      across('ys'),
    );
  });

  const refused: readonly (readonly [string, string])[] = [
    ['a folded const read directly', 'case 1: const y = 3.; acc = y; break;\ncase 2: acc = y; break;'],
    ['a const read directly', 'case 1: const y = x * 2.; acc = y; break;\ncase 2: acc = y; break;'],
    [
      'a const that a local function captures',
      'case 1: const y = x * 2.; acc = y; break;\ncase 2: { const g = (): f32 => y; acc = g(); }',
    ],
    ['a let read in the default clause', 'case 1: let y = x; acc = y; break;\ndefault: acc = y;'],
    ['a let written', 'case 1: let y = x; acc = y; break;\ncase 2: y = 1.; acc = x; break;'],
    [
      'a destructured const',
      'case 1: const [y] = [x]; acc = y; break;\ncase 2: acc = y; break;',
    ],
    [
      'a const read in a nested switch',
      'case 1: const y = x; acc = y; break;\ncase 2: switch (k) { case 2: acc = y; break; } break;',
    ],
  ];
  for (const [form, cases] of refused) {
    it(`refuses ${form}`, () => {
      bothRefuse(
        program(`  switch (k) {\n${cases}\n  }`),
        TS_CODES.UNKNOWN_NAME,
        across('y'),
      );
    });
  }

  const taken: readonly (readonly [string, string])[] = [
    [
      'a const that a local function of its own clause captures',
      'case 1: const y = x * 2.; { const g = (): f32 => y; acc = g(); } break;\ncase 2: acc = x; break;',
    ],
    [
      'a const declared above the switch',
      'const y = x * 3.;\nswitch (k) { case 1: acc = y; break; case 2: { const g = (): f32 => y; acc = g(); } }',
    ],
    [
      'a const of a block in a clause and one of the same name in a later clause',
      'case 1: { const y = x * 2.; acc = y; } break;\ncase 2: { const y = x + 1.; acc = y; } break;',
    ],
    [
      'a component that has the name of a const of an earlier clause',
      'case 1: const y = x * 2.; acc = y; break;\ncase 2: { const v = vec2(x, 7.); acc = v.y; } break;',
    ],
  ];
  for (const [form, body] of taken) {
    it(`takes ${form}`, () => {
      const source = program(body.startsWith('case') ? `  switch (k) {\n${body}\n  }` : body);
      for (const k of [1, 2, 3]) agrees(source, [k, 5]);
    });
  }
});
