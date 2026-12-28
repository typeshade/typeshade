import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { offsetAt } from '../positions.js';
import { createTypeshadeLanguageService } from '../service.js';
import type { TypeshadeCompletionItem } from '../types.js';

const HEAD = '"use typeshade";\n';

function offered(marked: string, label: string) {
  const offset = marked.indexOf('|');
  const source = marked.slice(0, offset) + marked.slice(offset + 1);
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', source);
  const item = service
    .getCompletions('a.ts', service.positionAt('a.ts', offset))
    .find((i) => i.label === label);
  return { source, offset, item };
}

function applied(source: string, item: TypeshadeCompletionItem): string {
  const { range, newText } = item.textEdit!;
  return (
    source.slice(0, offsetAt(source, range.start)) +
    newText +
    source.slice(offsetAt(source, range.end))
  );
}

function accepted(marked: string, label: string): string {
  const { source, item } = offered(marked, label);
  return applied(source, item!);
}

describe('accepting an attribute after @', () => {
  const places: readonly (readonly [string, string, string, string])[] = [
    [
      'a function',
      '@|\nexport function f(): void {}',
      '@compute',
      '@compute\nexport function f(): void {}',
    ],
    [
      'a typed prefix',
      '@ver|\nexport function f(): void {}',
      '@vertex',
      '@vertex\nexport function f(): void {}',
    ],
    [
      'the middle of a name',
      '@pu|re\ndeclare function g(): f32;',
      '@pure',
      '@pure\ndeclare function g(): f32;',
    ],
    [
      'a declare function',
      '@pur|\ndeclare function g(): f32;',
      '@pure',
      '@pure\ndeclare function g(): f32;',
    ],
    [
      'a declare function on one line',
      '@| declare function g(): f32;',
      '@blend_src',
      '@blend_src declare function g(): f32;',
    ],
    ['a class field', 'class V { @loc| p: vec4 }', '@location', 'class V { @location p: vec4 }'],
    [
      'the field name right after @',
      'class V { @|uv: vec2 }',
      '@location',
      'class V { @locationuv: vec2 }',
    ],
    [
      'a parameter',
      'function f(@bui| a: f32): void {}',
      '@builtin',
      'function f(@builtin a: f32): void {}',
    ],
  ];

  it.each(places)('writes one @ at %s', (_, marked, label, expected) => {
    expect(accepted(HEAD + marked, label)).toBe(HEAD + expected);
    const crlf = (text: string) => (HEAD + text).replaceAll('\n', '\r\n');
    expect(accepted(crlf(marked), label)).toBe(crlf(expected));
  });

  it.each(places)('gives the same text in insertText at %s', (_, marked, label) => {
    const { item } = offered(HEAD + marked, label);
    expect(item?.insertText).toBe(label);
    expect(item?.textEdit?.newText).toBe(label);
  });

  it('leaves a program that both halves take', () => {
    bothTake(
      accepted(`${HEAD}@ver|\nexport function f(): vec4 {\n  return vec4(0.)\n}\n`, '@vertex'),
    );
  });

  it.each([
    ['a space', '@ |\ndeclare function g(): f32;', '@ pure\ndeclare function g(): f32;'],
    ['a line end', '@\n|\ndeclare function g(): f32;', '@\npure\ndeclare function g(): f32;'],
  ])('writes the bare name where %s parts it from the @', (_, marked, expected) => {
    expect(offered(HEAD + marked, '@pure').item?.insertText).toBe('pure');
    expect(accepted(HEAD + marked, '@pure')).toBe(HEAD + expected);
  });

  it('writes the @ where none is typed', () => {
    expect(accepted(`${HEAD}\n|\n@vertex\nfunction f(): void {}`, '@compute')).toBe(
      `${HEAD}\n@compute\n@vertex\nfunction f(): void {}`,
    );
  });
});
