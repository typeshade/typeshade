// Verifies: Rule 6.3, Rule 3.9, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake, type BothHalvesOptions } from '../../../testing/both-halves.js';
import { hostFace } from '../host-face.js';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';

const LIB =
  '"use typeshade";\nexport const k = 3.;\nexport const w = vec2(1., 2.);\n' +
  'export function h(x: f32): f32 { return x * 5.; }\n';
const HOST = 'export const CFG = { a: 2, in: { b: 3 } };\nexport const m = 4;\n';

const beside = (files: Record<string, string>): BothHalvesOptions => ({
  fileName: '/a.shade.ts',
  compile: { readDocument: (path) => files[path] },
});
const FILES = beside({ '/lib.shade.ts': LIB, '/host.ts': HOST });

const file = (top: string, body: string): string =>
  `"use typeshade";\n${top}\nexport function f(x: f32): f32 { ${body} }\n`;

const same = (pattern: string, hand: string, value: number, files = FILES): void => {
  const read = bothTake(pattern, files).result;
  const byHand = bothTake(hand, files).result;
  expect(read.eval('f', [2])).toBe(value);
  expect(byHand.eval('f', [2])).toBe(value);
  expect(read.wgsl).toBe(byHand.wgsl);
};

const ALL = 'import * as M from "./lib.shade";\n';

describe('a pattern over the names of another file (issue #3337, Rule 3.9)', () => {
  it.each([
    [
      'a module namespace',
      `${ALL}const { k, h: g } = M;`,
      `${ALL}const k = M.k, g = M.h;`,
      'return g(k);',
      15,
    ],
    [
      'a nested pattern of a module namespace',
      `${ALL}const { w: { y } } = M;`,
      `${ALL}const y = M.w.y;`,
      'return y;',
      2,
    ],
    [
      'an imported vector',
      'import { w } from "./lib.shade";\nconst { x: a } = w;',
      'import { w } from "./lib.shade";\nconst a = w.x;',
      'return a;',
      1,
    ],
    [
      'a name that the other file declares too',
      'import { k as q } from "./lib.shade";\nconst { k } = { k: 4. };',
      'import { k as q } from "./lib.shade";\nconst k = 4.;',
      'return k * q;',
      12,
    ],
    [
      'an object of a plain file',
      'import { CFG } from "./host";\nconst { a, in: { b } } = CFG;',
      'import { CFG } from "./host";\nconst a = CFG.a, b = CFG.in.b;',
      'return a + b;',
      5,
    ],
    [
      'the namespace of a plain file',
      'import * as H from "./host";\nconst { m } = H;',
      'import * as H from "./host";\nconst m = H.m;',
      'return m;',
      4,
    ],
  ])('reads %s', (_, pattern, hand, body, value) => {
    same(file(pattern, body), file(hand, body), value);
  });

  it('reads a module namespace in a function', () => {
    same(
      file(ALL, 'const { k, h } = M; return h(k);'),
      file(ALL, 'const k = M.k, h = M.h; return h(k);'),
      15,
    );
  });

  it('gives its names to a file that imports them, under the names of that file', () => {
    const own = 'function h(x: f32): f32 { return x * 5.; }\n';
    const user = file(
      'import { a, k, p, q } from "./lib.shade";\nconst { h } = { h: 100. };',
      'return k(a) + p + q + h;',
    );
    const lib = (decls: string) => beside({ '/lib.shade.ts': `"use typeshade";\n${own}${decls}` });
    const pattern =
      'export const { a, k } = { a: 1., k: h };\nexport const { x: p, y: q } = vec2(4., 5.);';
    const hand =
      'export const a = 1., k = h;\nconst _d = vec2(4., 5.); export const p = _d.x, q = _d.y;';
    const read = bothTake(user, lib(pattern)).result;
    expect(read.eval('f', [2])).toBe(114);
    expect(read.wgsl).toBe(bothTake(user, lib(hand)).result.wgsl);
  });

  it('keeps the name of a shorthand that another file declares', () => {
    const lib = '"use typeshade";\nexport const { x, y } = vec2(1., 2.);\nexport const s = x + y;';
    const files = beside({ '/lib.shade.ts': lib });
    const user = file('import { s } from "./lib.shade";\nconst x = 10.;', 'return x + s;');
    expect(bothTake(user.replace('f(x: f32)', 'f(t: f32)'), files).result.eval('f', [2])).toBe(13);
  });

  it('refuses a member that the module has not, once', () => {
    bothRefuse(
      file(`${ALL}const { nope } = M;`, 'return x;'),
      'TS8072',
      '"M" is a module namespace, read one name at a time (M.name). It is not a value.',
      FILES,
    );
  });
});

describe('the editor over a pattern (issue #3337, Rule 12.7)', () => {
  const source = file(
    `${ALL}const { k, h: g } = M;\nconst { x: a } = vec2(1., 2.) * 2.;`,
    'return g(k) + a;',
  );

  it('shows each name with the type of its read', () => {
    const { hover } = bothTake(source, FILES);
    expect(hover('g }')).toContain('const g: (x: f32) => f32');
    expect(hover('k, h')).toContain('const k = M.k (f32 or f64 where it is read)');
    expect(hover('a }')).toContain('const a: f32');
  });

  it('goes from a call to the function that the pattern names', () => {
    const service = createTypeshadeLanguageService({
      readDocument: (path) => (path === '/lib.shade.ts' ? LIB : undefined),
    });
    service.openDocument('/a.shade.ts', source);
    const line = source.split('\n').findIndex((l) => l.includes('g(k)'));
    const character = source.split('\n')[line]!.indexOf('g(k)');
    const found = service.getDefinition('/a.shade.ts', { line, character });
    expect(JSON.stringify(found)).toContain('/lib.shade.ts');
  });
});

describe('the host view of a file that exports a pattern (issue #3337)', () => {
  const faceOf = (decls: string) =>
    hostFace(file(decls, 'return x;'), { fileName: '/a.shade.ts', readDocument: () => undefined });
  const H = 'export function h(a: f32): f32 { return a * 5.; }\n';

  it.each([
    [
      'a function and a number',
      `${H}export const { h: g, k } = { h, k: 3. };`,
      `${H}export const g = h, k = 3.;`,
      ['h', 'g', 'k', 'f'],
    ],
    [
      'a vector, without the value held for the reads',
      'export const { x: a, y } = vec2(1., 2.);',
      'const _d = vec2(1., 2.); export const a = _d.x, y = _d.y;',
      ['a', 'y', 'f'],
    ],
  ])('exports the names of %s', (_, pattern, hand, names) => {
    const read = faceOf(pattern);
    expect(read.diagnostics).toEqual([]);
    expect(read.view).toBe(faceOf(hand).view!);
    const exported = [...read.view!.matchAll(/export declare (?:const|function) (\w+)/g)];
    expect(exported.map((m) => m[1]!)).toEqual(names);
    for (const name of names) expect(read.code).toContain(` as ${name}`);
  });
});

describe('a function that a pattern names, where another set of strings is wanted (issue #3337)', () => {
  const HEAD =
    '"use typeshade";\n' +
    "type Two = (k: 'a' | 'c') => f32;\n" +
    "function w(k: 'a' | 'b' | 'c'): f32 { return k === 'a' ? 1. : k === 'b' ? 2. : 3.; }\n" +
    "function use(g: Two): f32 { return g('c'); }\n";

  it.each(['const h = w;', 'const { h } = { h: w };', 'const [h] = [w];'])(
    'keeps the member that the call gives: %s',
    (pattern) => {
      for (const body of ['return use(h);', "const g: Two = h; return g('c');"]) {
        const source = `${HEAD}${pattern}\nexport function f(x: f32): f32 { ${body} }\n`;
        expect(bothTake(source).result.eval('f', [2])).toBe(3);
      }
    },
  );
});
