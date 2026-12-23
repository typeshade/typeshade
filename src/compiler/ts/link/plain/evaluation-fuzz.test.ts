import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';
import { Evaluation } from './evaluation.js';
import { plainLibraryOf } from './library.js';
import { isCompound } from './values.js';
import type { Value } from './values.js';

const CASES = Number(process.env['TYPESHADE_FUZZ_CASES'] ?? 120);
const SEED = Number(process.env['TYPESHADE_FUZZ_SEED'] ?? 208);

const directory = mkdtempSync(join(tmpdir(), 'typeshade-fuzz-'));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

let state = SEED;
const random = (below: number): number => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 2 ** 32) * below);
};
const pick = <T>(from: readonly T[]): T => from[random(from.length)]!;

const MEMBERS = ['A', 'B', 'C', 'K0', 'K1', 'nothing', 'T', 'default', 'constructor'];

function commonJs(): string {
  return pick([
    `exports.K0 = ${String(random(3))};\nexports.K1 = true;`,
    `module.exports = { K0: ${String(random(3))}, A: 2 };`,
    `const all = { K1: 'x' };\nmodule.exports = all;`,
    `Object.defineProperty(exports, 'K0', { value: 7, enumerable: true });`,
  ]);
}

interface Scope {
  readonly scalars: string[];
  readonly lists: string[];
  readonly objects: string[];
  readonly enums: string[];
  readonly modules: string[];
  readonly own: string[];
}

function atom(scope: Scope): string {
  const choices: (() => string)[] = [
    () => pick(['0', '1', '2', '2.5', '-3', '"s"', 'true', 'null', 'undefined', 'NaN', '-0']),
    () => (scope.scalars.length > 0 ? pick(scope.scalars) : '7'),
    () => (scope.lists.length > 0 ? `${pick(scope.lists)}[${String(random(4))}]` : '4'),
    () => (scope.lists.length > 0 ? `${pick(scope.lists)}.length` : '5'),
    () => (scope.objects.length > 0 ? `${pick(scope.objects)}.${pick(['s', 't', 'u'])}` : '6'),
    () => (scope.enums.length > 0 ? `${pick(scope.enums)}.${pick(['P', 'Q', 'R'])}` : '8'),
    () => (scope.modules.length > 0 ? `${pick(scope.modules)}.${pick(MEMBERS)}` : '9'),
    () => `Math.${pick(['PI', 'E', 'PI', 'random ? 1 : 2', 'floor(2.5)', 'max(1, 4)'])}`,
    () => pick(['Math.round(2.5)', 'Math.PI', 'Math.sqrt(2)', 'typeof Math']),
  ];
  return pick(choices)();
}

function expression(scope: Scope, depth: number): string {
  if (depth <= 0) return atom(scope);
  const next = (): string => expression(scope, depth - 1);
  return pick<() => string>([
    () => atom(scope),
    () => atom(scope),
    () =>
      `(${next()} ${pick(['+', '-', '*', '/', '%', '<<', '|', '&', '??', '||', '&&', '<', '==='])} ${next()})`,
    () => `(${next()} ? ${next()} : ${next()})`,
    () => `${pick(['-', '!', '~', 'typeof ', 'void '])}(${next()})`,
  ])();
}

const objectLiteral = (scope: Scope): string => {
  const spread = scope.objects.length > 0 && random(3) === 0 ? `...${pick(scope.objects)}, ` : '';
  return `{ ${spread}s: ${expression(scope, 1)}, t: ${expression(scope, 1)} }`;
};

const listLiteral = (scope: Scope): string => {
  const spread = scope.lists.length > 0 && random(3) === 0 ? `...${pick(scope.lists)}, ` : '';
  const hole = random(8) === 0 ? ', , 3' : '';
  return `[${spread}${expression(scope, 1)}, ${expression(scope, 1)}${hole}]`;
};

function write(scope: Scope): string {
  const lists = scope.lists.filter((name) => scope.own.includes(name));
  const objects = scope.objects.filter((name) => scope.own.includes(name));
  const list = lists.length > 0 ? pick(lists) : undefined;
  const object = objects.length > 0 ? pick(objects) : undefined;
  const statements = [
    ...(list === undefined
      ? []
      : [
          `${list}.push(9);`,
          `${list}["push"](9);`,
          `(${list}.pop)!();`,
          `${list}[0] = 11;`,
          `for (${list}[0] of [12]);`,
          `Array.prototype.push.call(${list}, 13);`,
        ]),
    ...(object === undefined
      ? []
      : [
          `${object}.s = 14;`,
          `delete (${object} as any).t;`,
          `(true ? ${object} : ${object}).t = 15;`,
          `({ s: ${object}.s } = { s: 16 });`,
          `${object}.u = 17;`,
        ]),
    '(Math as any).round = () => 18;',
    '{ const m: any = Math; m.PI = 19; }',
  ];
  return pick(statements);
}

function statement(scope: Scope, index: number): string {
  const name = pick(['A', 'B', 'C', 'D', 'L', 'O', 'M', 'N']) + String(index);
  const exported = random(3) === 0 ? '' : 'export ';
  const kind = random(14);
  if (kind <= 2) {
    const text = `${exported}const ${name} = ${expression(scope, 2)};`;
    scope.scalars.push(name);
    return text;
  }
  if (kind === 3) {
    const text = `${exported}const ${name} = ${listLiteral(scope)};`;
    scope.lists.push(name);
    scope.own.push(name);
    return text;
  }
  if (kind === 4) {
    const text = `${exported}const ${name} = ${objectLiteral(scope)};`;
    scope.objects.push(name);
    scope.own.push(name);
    return text;
  }
  if (kind === 5) {
    const text = `${exported}enum ${name} { P = ${expression(scope, 1).replace(/"s"/g, '1')}, Q, R = P + ${String(random(3))} }`;
    scope.enums.push(name);
    return text;
  }
  if (kind === 6 && scope.enums.length > 0) {
    return random(3) === 0 ? `namespace ${pick(scope.enums)} { export const S = 1; }` : ';';
  }
  if (kind === 7) {
    const hidden = pick(['Math', 'NaN', 'undefined', name]);
    const text = pick([
      `if (1 < 2) { var ${hidden}: any = 3; }`,
      `for (var i${String(index)} = 0, ${hidden}: any = { PI: 3 }; i${String(index)} < 1; i${String(index)}++) {}`,
      `{ const ${hidden} = [1]; ${hidden}.push(2); }`,
      `((${hidden}: any) => { if (${hidden}) ${hidden}.x = 1; })(0);`,
      `try {} catch { var ${hidden}: any = 4; }`,
    ]);
    return text;
  }
  if (kind === 8) return write(scope);
  if (kind === 9) {
    const source = scope.objects.length > 0 ? pick(scope.objects) : objectLiteral(scope);
    const text = `${exported}const { s: ${name}, ...${name}rest } = ${source} as any;`;
    scope.scalars.push(name);
    return text;
  }
  if (kind === 10) {
    const source = scope.lists.length > 0 ? pick(scope.lists) : listLiteral(scope);
    const text = `${exported}const [${name} = ${expression(scope, 1)}, ...${name}tail] = ${source};`;
    scope.scalars.push(name);
    return text;
  }
  if (kind === 11) {
    const text = `${exported}const ${name} = ((x) => x)(${expression(scope, 1)});`;
    scope.scalars.push(name);
    return text;
  }
  const text = `${exported}const ${name} = ${expression(scope, 3)};`;
  scope.scalars.push(name);
  return text;
}

function program(prefix: string): Record<string, string> {
  const count = 1 + random(3);
  const names = Array.from({ length: count }, (_, i) => `${prefix}f${String(i)}.ts`);
  const exported: string[][] = [];
  const files: Record<string, string> = {};
  for (let at = count - 1; at >= 0; at--) {
    const scope: Scope = { scalars: [], lists: [], objects: [], enums: [], modules: [], own: [] };
    const lines: string[] = [];
    for (let other = 0; other < count; other++) {
      if (other === at || random(2) === 0) continue;
      const from = `'./${names[other]!}'`;
      const known = exported[other];
      if (random(3) === 0) {
        lines.push(`import * as ns${String(other)} from ${from};`);
        scope.modules.push(`ns${String(other)}`);
      } else if (known !== undefined && known.length > 0) {
        const name = pick(known);
        lines.push(`import { ${name} as i${String(other)} } from ${from};`);
        scope.scalars.push(`i${String(other)}`);
        if (random(4) === 0) lines.push(`export * from ${from};`);
      } else lines.push(`import ${from};`);
    }
    if (random(4) === 0) {
      const script = `${prefix}c${String(at)}.js`;
      files[script] = `${commonJs()}\n`;
      lines.push(`import * as cjs from './${script}';`);
      scope.modules.push('cjs');
      if (random(3) === 0) lines.push(`export * from './${script}';`);
    }
    if (random(5) === 0) lines.push('export type T = number;\nconst T = 1;');
    if (scope.modules.length > 0) {
      const read = `${pick(scope.modules)}.${pick(MEMBERS)}`;
      lines.push(`export const W = ${read} ? 1 : 4;`);
    }
    const length = 2 + random(6);
    for (let i = 0; i < length; i++) lines.push(statement(scope, at * 10 + i));
    lines.push(`export const A = ${expression(scope, 2)};`);
    lines.push(`export const B = ${pick([listLiteral(scope), objectLiteral(scope)])};`);
    lines.push('export const C = 1;');
    exported[at] = lines.flatMap((l) => /^export const (\w+)/.exec(l)?.[1] ?? []);
    files[names[at]!] = `${lines.join('\n')}\n`;
  }
  return files;
}

interface Tally {
  same: number;
  refused: number;
  hostThrew: number;
  wrong: string[];
}

function agrees(computed: Value, host: unknown, tally: Tally): boolean {
  if (isCompound(computed)) {
    if (computed.of === 'refused') {
      tally.refused++;
      return true;
    }
    if (computed.of === 'array') {
      return (
        Array.isArray(host) &&
        host.length === computed.items.length &&
        computed.items.every((item, i) => agrees(item, host[i], tally))
      );
    }
    if (computed.of === 'object') {
      if (typeof host !== 'object' || host === null || Array.isArray(host)) return false;
      const own = host as Record<string, unknown>;
      return (
        (computed.open !== undefined || Object.keys(own).length === computed.fields.size) &&
        [...computed.fields].every(([k, v]) => k in own && agrees(v, own[k], tally))
      );
    }
    return typeof host === 'function' || typeof host === 'object';
  }
  if (!Object.is(computed, host)) return false;
  tally.same++;
  return true;
}

const pristine = Object.getOwnPropertyDescriptors(Math);

async function check(index: number, tally: Tally): Promise<void> {
  const prefix = `c${String(SEED)}-${String(index)}-`;
  const texts = new Map(
    Object.entries(program(prefix)).map(([name, text]) => [join(directory, name), text]),
  );
  for (const [path, text] of texts) writeFileSync(path, text);
  const entry = join(directory, `${prefix}f0.ts`);
  let host: Record<string, unknown>;
  try {
    host = { ...((await import(entry)) as Record<string, unknown>) };
  } catch {
    tally.hostThrew++;
    return;
  } finally {
    Object.defineProperties(Math, pristine);
  }
  const library = plainLibraryOf({}, (path) => texts.get(path));
  const loaded = library.load(entry);
  if (loaded === undefined || loaded === 'shader') throw new Error('no entry');
  const evaluation = new Evaluation(library, loaded);
  for (const [name, value] of Object.entries(host)) {
    const computed = evaluation.exported(name);
    if (computed === 'missing') tally.refused++;
    else if (!agrees(computed, value, tally)) {
      tally.wrong.push(
        `case ${String(index)} ${name} host=${inspect(value)} computed=${inspect(computed)}\n${[...texts.values()].join('---\n')}`,
      );
      return;
    }
  }
}

describe('a generated plain file gives the value of the host, or none (Rule 3.9)', () => {
  it(`holds over ${String(CASES)} programs of seed ${String(SEED)}`, async () => {
    const tally: Tally = { same: 0, refused: 0, hostThrew: 0, wrong: [] };
    for (let index = 0; index < CASES; index++) await check(index, tally);
    if (process.env['TYPESHADE_FUZZ_CASES'] !== undefined) {
      process.stdout.write(
        `fuzz: ${String(CASES)} programs, ${String(tally.same)} equal values, ` +
          `${String(tally.refused)} refused, ${String(tally.hostThrew)} threw in the host, ` +
          `${String(tally.wrong.length)} wrong\n`,
      );
    }
    expect(tally.wrong.slice(0, 3)).toEqual([]);
    expect(tally.same).toBeGreaterThan(CASES);
  }, 300_000);
});
