import { afterAll, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Evaluation } from './evaluation.js';
import { plainLibraryOf } from './library.js';
import { isCompound, isRefused } from './values.js';
import type { Value } from './values.js';

const directory = mkdtempSync(join(tmpdir(), 'typeshade-plain-'));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

let programs = 0;

function written(
  files: Record<string, string>,
  main = 'main.ts',
): { entry: string; compiler: (name: string) => Value | 'missing' } {
  const prefix = `p${String(programs++)}`;
  const texts = new Map(
    Object.entries(files).map(([name, text]) => [
      join(directory, `${prefix}-${name}`),
      text.replaceAll("'./", `'./${prefix}-`),
    ]),
  );
  for (const [path, text] of texts) writeFileSync(path, text);
  const library = plainLibraryOf({}, (path) => texts.get(path));
  const path = join(directory, `${prefix}-${main}`);
  const entry = library.load(path);
  if (entry === undefined || entry === 'shader') throw new Error('no entry');
  const evaluation = new Evaluation(library, entry);
  return { entry: path, compiler: (name) => evaluation.exported(name) };
}

function plainValue(value: Value): unknown {
  if (isRefused(value)) throw new Error(`refused: ${value.detail}`);
  if (!isCompound(value)) return value;
  if (value.of === 'array') return value.items.map(plainValue);
  if (value.of === 'object') {
    return Object.fromEntries([...value.fields].map(([k, v]) => [k, plainValue(v)]));
  }
  throw new Error(`no value to compare: ${value.of}`);
}

async function compare(files: Record<string, string>): Promise<void> {
  const { entry, compiler } = written(files);
  const host = (await import(entry)) as Record<string, unknown>;
  for (const [name, value] of Object.entries(host)) {
    const computed = compiler(name);
    if (computed === 'missing') throw new Error(`${name} is missing`);
    expect({ name, value: plainValue(computed) }).toStrictEqual({ name, value });
  }
}

describe('a value of a plain file is the one that the host computes (Rule 3.9)', () => {
  it('computes each form as ECMAScript does', async () => {
    await compare({
      'main.ts': [
        "import base, { LIST as list } from './other.ts';",
        "import * as all from './other.ts';",
        "export * from './more.ts';",
        "export { LIST, NESTED as renamed } from './other.ts';",
        'export enum E { A = 5, B, C = B * 2, D = -C, F = 1 << E.A, G = "g".length }',
        'export const half = E.A / 2;',
        'export const rounded = [Math.round(2.5), Math.round(-2.5), Math.trunc(-7 / 2)];',
        'export const bits = [1 << 31, -1 >>> 0, ~5, 5 & 3, 5 | 8, 6 ^ 3, -9 >> 1];',
        'export const big = [2 ** 53 + 1, 0.1 + 0.2, 0xff, 0b101, 0o17, 1_000_000, 1e21];',
        'export const zeros = [-0, 0 * -1, 1 / -Infinity];',
        'export const math = [Math.PI, Math.sin(1), Math.hypot(3, 4), Math.clz32(1), Math.fround(0.1)];',
        'export const fold = Math.max(...list, base, all.LIST.length);',
        "export const text = `n${1 + 1}`.length + ('a' < 'b' ? 1 : 0);",
        'export const logic = [null ?? 2, 0 || 3, 1 && 4, !0, typeof list, void 0 ?? 5, (1, 6)];',
        'export const object = { a: 1, "b c": [2], ...all.NESTED, a: 3 } as const;',
        'export const { a: first, ["b c"]: [second], missing = 7, ...rest } = object;',
        'export const [head, , third = 9, ...tail] = [1, 2, undefined, 4, 5];',
        'export default half;',
      ].join('\n'),
      'other.ts':
        'export default 40;\nexport const LIST = [1, 2, 3] as const;\n' +
        'export const NESTED = { x: { y: [1.5] } } satisfies object;',
      'more.ts': "import { LIST } from './other.ts';\nexport const sum = LIST[0] + LIST[2];",
    });
  });

  it('computes randomly generated expressions of a fixed seed', async () => {
    let seed = 20261222;
    const random = (bound: number): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return ((seed >>> 8) % bound) | 0;
    };
    const pick = <T>(list: readonly T[]): T => list[random(list.length)]!;
    const leaves = ['0', '1', '2', '3', '7', '31', '255', '4294967295', '0.5', '2.5', '1e9', '-0'];
    const binary = ['+', '-', '*', '/', '%', '**', '&', '|', '^', '<<', '>>', '>>>'];
    const logical = ['<', '<=', '>', '>=', '===', '!==', '&&', '||'];
    const one = ['abs', 'ceil', 'floor', 'round', 'trunc', 'sign', 'sqrt', 'cbrt', 'exp', 'log'];
    const trig = ['sin', 'cos', 'tan', 'atan', 'log2', 'log10', 'fround', 'clz32'];
    const declarations: string[] = [];
    const expression = (depth: number): string => {
      if (depth > 3 || random(3) === 0) {
        return declarations.length > 0 && random(3) === 0
          ? `c${String(random(declarations.length))}`
          : `(${pick(leaves)})`;
      }
      const next = (): string => expression(depth + 1);
      switch (random(6)) {
        case 0:
          return `(${next()} ${pick(binary)} ${next()})`;
        case 1:
          return `((${next()} ${pick(logical)} ${next()}) ? ${next()} : ${next()})`;
        case 2:
          return `(${pick(['-', '~', '+', '!'])}(${next()}))`;
        case 3:
          return `Math.${pick([...one, ...trig])}(${next()})`;
        case 4:
          return `Math.${pick(['max', 'min', 'pow', 'atan2', 'imul', 'hypot'])}(${next()}, ${next()})`;
        default:
          return `(+(${next()}))`;
      }
    };
    for (let i = 0; i < 1500; i++) {
      declarations.push(`export const c${String(i)}: number = +(${expression(0)});`);
    }
    await compare({ 'main.ts': declarations.join('\n') });
  });

  it('refuses a constant where the host fails to read it', () => {
    const early: Record<string, string>[] = [
      { 'main.mjs': 'export const A = B * 2;\nconst B = 1;' },
      { 'main.mjs': 'export const A = A + 1;' },
      {
        'main.mjs': "import { B } from './b.mjs';\nexport const C = 1;\nexport const A = B;",
        'b.mjs': "import { C } from './main.mjs';\nexport const B = C;",
      },
    ];
    for (const files of early) {
      const { entry, compiler } = written(files, 'main.mjs');
      const run = spawnSync('node', [entry], { encoding: 'utf8' });
      expect(run.stderr).toContain('before initialization');
      const value = compiler('A');
      expect(value !== 'missing' && isRefused(value) ? value.detail : value).toMatch(
        /before its declaration/,
      );
    }
  });
});
