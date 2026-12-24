// Verifies: Rule 12.3 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { checkDocuments } from '../check.js';

const checked = (text: string): string[] =>
  checkDocuments([{ path: 'a.shade.ts', uri: '/a.shade.ts', text }]).diagnostics.map(
    (d) => `${d.severity} ${d.code} ${d.message}`,
  );

const TS8015 = (text: string): string[] =>
  compile(text)
    .diagnostics.filter((d) => d.code === 'TS8015')
    .map((d) => d.message);

const NESTED = 'declare const scale: uniform<array<array<vec4, 2>, 2>>;';
const nested = (name: string): string =>
  `@fragment export function ${name}(): vec4 { return scale[0][0]; }`;
const plain = (name: string): string =>
  `@fragment export function ${name}(q: location<0, vec2>): vec4 { return vec4(q, 0., 1.); }`;
const file = (...parts: string[]): string => ['"use typeshade";', ...parts].join('\n');

const HOST = 'export declare function project(p: vec2, h: f32): vec4;';

describe('typeshade check on a file whose GLSL the host picks (#3254)', () => {
  it('takes a colour entry and a picking entry, where compile() still says why glsl is undefined', () => {
    const text = file(plain('color'), plain('pick'));
    expect(checked(text)).toEqual([]);
    expect(TS8015(text)).toHaveLength(1);
    expect(compile(text).glsl).toBeUndefined();
  });

  it('names only the entry that has no GLSL', () => {
    const rows = checked(file(NESTED, plain('color'), nested('pick')));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toStartWith(
      "warning TS8015 Backend emit failed: 'pick' has no GLSL ES 3.00 program: ",
    );
    expect(rows[0]).toContain("uniform binding 'scale' must be a struct");
  });

  it('reports one mistake once, with each entry that it stops', () => {
    const rows = checked(file(NESTED, nested('color'), nested('pick')));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("'color', 'pick' has no GLSL ES 3.00 program: ");
  });

  it('checks the entries of the other stage too', () => {
    const vertex = `@vertex export function vs(): builtin<"position"> { return scale[0][0]; }`;
    const rows = checked(file(NESTED, vertex, plain('color'), plain('pick')));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("uniform binding 'scale' must be a struct");
  });

  it.each([
    [
      'calls a host function',
      file(HOST, 'export function lift(p: vec2): vec4 { return project(p, 1.); }'),
    ],
    [
      'recurses',
      file('export function sum(n: i32): i32 { if (n <= 0) { return 0; } return n + sum(n - 1); }'),
    ],
  ])(
    'takes a library that %s, where compile() still says why there is no glsl.library',
    (_, text) => {
      expect(checked(text)).toEqual([]);
      expect(TS8015(text)).toHaveLength(1);
      expect(compile(text).glsl!.library).toBeUndefined();
    },
  );

  it('reports two mistakes of two entries', () => {
    const list = 'declare const other: uniform<array<array<vec4, 3>, 2>>;';
    const pick = '@fragment export function pick(): vec4 { return other[0][0]; }';
    const rows = checked(file(NESTED, list, nested('color'), pick));
    expect(rows.map((r) => /'(\w+)' has no .*uniform binding '(\w+)'/.exec(r)?.slice(1))).toEqual([
      ['color', 'scale'],
      ['pick', 'other'],
    ]);
  });
});
