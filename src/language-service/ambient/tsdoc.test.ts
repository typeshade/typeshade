import { describe, expect, it } from 'bun:test';
import { renderTsDoc } from './tsdoc.js';

describe('renderTsDoc', () => {
  it('writes a one-line block for a short summary', () => {
    expect(renderTsDoc({ summary: 'A vector.' })).toBe('/** A vector. */');
  });

  it('writes the tags in the order of D9 rule 5, with no hyphen after a name', () => {
    const text = renderTsDoc({
      summary: 'Returns `v` scaled.',
      typeParams: [{ name: 'V', text: 'The vector type.' }],
      params: [{ name: 'v', text: 'The vector.' }],
      returns: 'A unit vector.',
      remarks: 'WGSL specification, § `normalize`:\n`fn normalize(v: T) -> T`',
      example: '```ts\nnormalize(v);\n```',
      see: [{ url: 'https://example.com/#a', text: 'WGSL specification' }],
    });
    expect(text).toBe(
      [
        '/**',
        ' * Returns `v` scaled.',
        ' *',
        ' * @typeParam V The vector type.',
        ' * @param v The vector.',
        ' * @returns A unit vector.',
        ' * @remarks WGSL specification, § `normalize`:',
        ' * `fn normalize(v: T) -> T`',
        ' * @example',
        ' * ```ts',
        ' * normalize(v);',
        ' * ```',
        ' * @see {@link https://example.com/#a | WGSL specification}',
        ' */',
      ].join('\n'),
    );
  });

  it('wraps at 100 columns, indent included, and refuses the end of a comment', () => {
    const text = renderTsDoc({ summary: 'word '.repeat(60).trim() }, '  ');
    for (const line of text.split('\n')) expect(line.length).toBeLessThanOrEqual(100);
    expect(() => renderTsDoc({ summary: 'a */ b' })).toThrow();
  });
});
