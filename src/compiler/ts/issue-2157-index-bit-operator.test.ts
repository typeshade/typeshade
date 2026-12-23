import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

// Verifies: Rule 5.1

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const header = '"use typeshade";\nexport interface P { n: i32; opPos: array<vec4i, 2> }\n';

const loop = (index: string, before = ''): string =>
  `${header}export function f(p: P): f32 {\n  for (let j = 0; j < 8; ++j) {\n    ${before}const x = p.opPos[${index}].x;\n    if (x == 1) return 1.;\n  }\n  return 0.;\n}\n`;

const runAt = (source: string, args: readonly unknown[]): unknown[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
    return (cpu.fns['f'] as (...a: readonly unknown[]) => unknown)(...args);
  });
};

describe('an index built with a bit operator reads the field type of the element (issue 2157, Rule 5.1)', () => {
  it.each([
    ['j >> 2', 'opPos[j >> 2]', ''],
    ['j & 1', 'opPos[j & 1]', ''],
    ['j | 0', 'opPos[j | 0]', ''],
    ['j ^ 1', 'opPos[j ^ 1]', ''],
    ['j << 0', 'opPos[j << 0]', ''],
    ['~j & 1', 'opPos[~j & 1]', ''],
    ['const k = j >> 2', 'opPos[k]', 'const k = j >> 2;\n    '],
    ['const k = j & 1', 'opPos[k]', 'const k = j & 1;\n    '],
    ['j / 4', 'opPos[j / 4]', ''],
    ['j % 2', 'opPos[j % 2]', ''],
  ])('both halves take x read through %s', (_name, access, before) => {
    const index = access.slice('opPos['.length, -1);
    bothTake(loop(index, before));
  });

  it('both halves take the lane index and the typed loop index', () => {
    bothTake(
      `${header}export function f(p: P): f32 {\n  for (let j = 0; j < 8; ++j) {\n    const x = p.opPos[1][j & 3];\n    if (x == 1) return 1.;\n  }\n  return 0.;\n}\n`,
    );
    bothTake(loop('j >> 2').replace('let j = 0', 'let j: i32 = 0'));
  });

  it('both halves take a while loop, a nested loop and a u32 element', () => {
    bothTake(
      `${header}export function f(p: P): f32 {\n  let j = 0;\n  while (j < 8) {\n    const x = p.opPos[j >> 2].x;\n    if (x == 1) return 1.;\n    ++j;\n  }\n  return 0.;\n}\n`,
    );
    bothTake(
      `${header}export function f(p: P): f32 {\n  for (let i = 0; i < 2; ++i) {\n    for (let j = 0; j < 8; ++j) {\n      const x = p.opPos[(i + j) & 1].y;\n      if (x == 1) return 1.;\n    }\n  }\n  return 0.;\n}\n`,
    );
    bothTake(
      '"use typeshade";\nexport interface Q { opPos: array<vec4u, 2> }\nexport function f(p: Q): f32 {\n  for (let j = 0; j < 8; ++j) {\n    const x = p.opPos[j >> 2].x;\n    if (x == u32(1)) return 1.;\n  }\n  return 0.;\n}\n',
    );
  });

  it('emits WGSL and runs on the CPU oracle at every level', () => {
    const source = loop('j >> 2');
    const { result } = bothTake(source);
    expect(result.wgsl).toContain('>>');
    const hit = {
      n: 0,
      opPos: [
        [0, 0, 0, 0],
        [1, 0, 0, 0],
      ],
    };
    const miss = {
      n: 0,
      opPos: [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
    };
    expect(runAt(source, [hit])).toEqual([1, 1, 1]);
    expect(runAt(source, [miss])).toEqual([0, 0, 0]);
  });

  it.each([
    ['a conditional arm and 0', 'const x = j > 3 ? p.opPos[j >> 2].x : 0;'],
    ['a conditional arm and p.n', 'const x = j > 3 ? p.opPos[j >> 2].x : p.n;'],
    ['a conditional arm through k', 'const k = j >> 2;\n    const x = j > 3 ? p.opPos[k].x : 0;'],
    ['a select arm', 'const x = select(p.opPos[j & 0].x, 0, j > 3);'],
  ])('both halves take x read in %s', (_name, before) => {
    bothTake(
      `${header}export function f(p: P): f32 {\n  for (let j = 0; j < 8; ++j) {\n    ${before}\n    if (x == 1) return 1.;\n  }\n  return 0.;\n}\n`,
    );
  });

  it('both halves take an element read whose values the trip count proves, as a scalar read is', () => {
    bothTake(
      `${header}export function f(p: P): f32 {\n  for (let j = 0; j < 8; ++j) {\n    const a = [j >> 1, j & 1];\n    return f32(a[j & 1]);\n  }\n  return 0.;\n}\n`,
    );
  });

  it('both halves still refuse an element read of a list that holds a wrapping tree', () => {
    bothRefuse(
      `${header}export function f(p: P): f32 {\n  for (let j = 0; j < 8; ++j) {\n    const a = [3000000000 | 0, u32(j & 1)];\n    return f32(a[j & 1]);\n  }\n  return 0.;\n}\n`,
      'TS8003',
      '"3000000000 | 0" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "u32" written for the elements of "a" does not say which value it means. Write "u32(3000000000 | 0)" for the u32 value.',
    );
  });

  it('both halves still refuse an index tree that is also read as a value', () => {
    const sentence =
      '"c" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the ">>" does not say which value it means.';
    bothRefuse(
      `${header}export function f(p: P): f32 {\n  const c = (3000000000 | 0);\n  return f32(p.opPos[c >> 30].x + (c & 1));\n}\n`,
      'TS8003',
      sentence,
    );
    bothRefuse(
      `${header}export function f(p: P): f32 {\n  const c = (3000000000 | 0);\n  return f32(p.opPos[c >> 30].x);\n}\n`,
      'TS8003',
      sentence,
    );
    bothRefuse(
      `${header}export function f(p: P): f32 {\n  let c = (3000000000 | 0);\n  return f32(p.opPos[c >> 30].x);\n}\n`,
      'TS8003',
      `${sentence} Write "i32(c)" for the i32 value.`,
    );
    bothTake(
      `${header}export function f(p: P): f32 {\n  let c = (3000000000 | 0);\n  return f32(p.opPos[i32(c) >> 30].x);\n}\n`,
    );
    bothRefuse(
      `"use typeshade";\nexport interface Q { s: array<i32, 2> }\nexport function f(p: Q): f32 {\n  const c = (3000000000 | 0);\n  return f32(p.s[c >> 30]);\n}\n`,
      'TS8003',
      sentence,
    );
  });
});
