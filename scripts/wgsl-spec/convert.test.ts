import { describe, expect, it } from 'bun:test';
import { toMarkdown } from './convert.js';
import { decodeEntities } from './entities.js';

const ctx = { macros: { FLOATS: 'S is f32<br>T is S or vecN&lt;S&gt;' }, where: 'test' };
const convert = (raw: string) => toMarkdown(raw, ctx);

describe('the conversion of a specification cell to Markdown', () => {
  it('drops comments, expands macros and breaks lines at <br>', () => {
    expect(convert('[FLOATS]<!-- note -->')).toBe('S is f32\nT is S or vecN<S>');
  });

  it('converts sup, sub, em, b and var', () => {
    expect(
      convert('`e1 * 2`<sup>`e2`</sup> <sub>x</sub> <em>bias</em> <b>fr</b>on <var>T</var>'),
    ).toBe('`e1 * 2`^(`e2`) _(x) *bias* **fr**on `T`');
  });

  it('converts HTML lists and keeps nesting of Markdown lists', () => {
    expect(convert('Result is:\n<ul>\n<li> 1\n<li> 0\n</ul>\n\nDone.')).toBe(
      'Result is:\n- 1\n- 0\n\nDone.',
    );
    expect(convert('a:\n    * b\n         * c\n    * d')).toBe('a:\n* b\n  * c\n* d');
  });

  it('converts xmp to a wgsl fence and a blockquote to quoted lines', () => {
    expect(convert('x\n<xmp highlight=wgsl>\n    let a = 1;\n</xmp>')).toBe(
      'x\n\n```wgsl\nlet a = 1;\n```',
    );
    expect(convert('<blockquote>\nx = f(x)\n</blockquote>')).toBe('> x = f(x)');
  });

  it('converts Bikeshed terms, links and |names|', () => {
    expect(
      convert('[=term|text=] [=type/abstract=] [[#id|text]] [[#id]] [[!IEEE-754|IEEE-754]] |e|'),
    ).toBe(
      'text abstract [text](https://gpuweb.github.io/gpuweb/wgsl/#id) [§ id](https://gpuweb.github.io/gpuweb/wgsl/#id) IEEE-754 `e`',
    );
  });

  it('joins the lines of a paragraph and escapes a comment end', () => {
    expect(convert('one\n    two */')).toBe('one two *\\/');
  });

  it('fails on an unknown entity and on markup it cannot read', () => {
    expect(() => decodeEntities('&nosuch;', 'test')).toThrow('unknown entity');
    expect(() => convert('<table>x</table>')).toThrow('markup left');
  });
});
