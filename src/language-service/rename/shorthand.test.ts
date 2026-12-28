import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { bothTake } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';

const URI = '/a.shade.ts';
const TYPE = '"use typeshade";\ntype S = { v: f32; u: f32 }\n';

function renamed(source: string, needle: string, skip: number): string {
  const service = createTypeshadeLanguageService();
  service.openDocument(URI, source);
  const at = service.positionAt(URI, source.indexOf(needle) + skip);
  const edits = [...(service.rename(URI, at, 'zz')[URI] ?? [])].sort(
    (a, b) => service.offsetAt(URI, b.range.start) - service.offsetAt(URI, a.range.start),
  );
  return edits.reduce(
    (text, edit) =>
      text.slice(0, service.offsetAt(URI, edit.range.start)) +
      edit.newText +
      text.slice(service.offsetAt(URI, edit.range.end)),
    source,
  );
}

const wgslOf = (source: string): string => compile(source, { fileName: URI }).wgsl!;

describe('rename of a destructured or a shorthand name', () => {
  const destructured = `${TYPE}export function f(s: S): f32 { const { v } = s\n  return v + s.v }\n`;
  const literal = `${TYPE}export function f(): f32 { const v = 1.\n  const s: S = { v, u: 2. }\n  return s.v + v }\n`;

  it.each([
    [
      'the local, at its pattern',
      destructured,
      '{ v }',
      2,
      'const { v: zz } = s\n  return zz + s.v',
    ],
    ['the local, at a use', destructured, 'return v', 7, 'const { v: zz } = s\n  return zz + s.v'],
    ['the field, at a use', destructured, 's.v', 2, 'const { zz: v } = s\n  return v + s.zz'],
    [
      'the local of a literal',
      literal,
      'const v',
      6,
      'const zz = 1.\n  const s: S = { v: zz, u: 2. }',
    ],
    [
      'the local at the literal',
      literal,
      '{ v,',
      2,
      'const zz = 1.\n  const s: S = { v: zz, u: 2. }',
    ],
    [
      'the field of a literal',
      literal,
      's.v',
      2,
      'const s: S = { zz: v, u: 2. }\n  return s.zz + v',
    ],
  ])('renames %s', (_name, source, needle, skip, expected) => {
    bothTake(source);
    const after = renamed(source, needle, skip);
    expect(after).toContain(expected);
    bothTake(after);
  });

  it('keeps the meaning of the program when a local is renamed', () => {
    const before = wgslOf(destructured);
    const after = before.replace('let v =', 'let zz =').replace('(v +', '(zz +');
    expect(wgslOf(renamed(destructured, 'return v', 7))).toBe(after);
  });

  it('renames a nested binding and keeps the field', () => {
    const source =
      '"use typeshade";\ntype T = { p: vec2 }\ntype S = { t: T }\n' +
      'export function f(s: S): f32 { const { t: { p } } = s\n  return p.x }\n';
    const after = renamed(source, 'return p', 7);
    expect(after).toContain('const { t: { p: zz } } = s\n  return zz.x');
    bothTake(after);
  });

  it('renames a destructured pick of a vector to a form that compiles', () => {
    const source =
      '"use typeshade";\nexport function f(v: vec3): vec2 { const { xy } = v\n  return xy }\n';
    bothTake(source);
    const after = renamed(source, 'return xy', 7);
    expect(after).toContain('const { xy: zz } = v\n  return zz');
    bothTake(after);
  });

  it('renames a parameter pattern without a change of the field', () => {
    const source = `${TYPE}function g({ v }: S): f32 { return v }\n`;
    expect(renamed(source, 'return v', 7)).toContain('function g({ v: zz }: S): f32 { return zz }');
  });
});
