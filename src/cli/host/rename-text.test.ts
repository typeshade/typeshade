import { describe, expect, it } from 'bun:test';
import { apartNames, declaredNames, renameIn } from './rename-text.js';

describe('the names of the linked host text', () => {
  it('makes no name with two underscores in a row', () => {
    const names = [...apartNames('', ['_idiv', 'half_', 'PI']).values()];
    expect(names).toEqual(['host0_idiv', 'host_half_', 'host_PI']);
    expect(names.filter((n) => n.includes('__'))).toEqual([]);
  });

  it('takes another stem when the shader has a name that begins with the first', () => {
    expect(apartNames('float host_PI;', ['PI']).get('PI')).toBe('hostx_PI');
  });

  it('renames what a text declares and leaves fields and members', () => {
    const text = `struct Pair {\n  float a;\n};\nconst float a = 1.0;\nfloat f(Pair p) { return p.a + a; }\n`;
    expect([...declaredNames(text)].sort()).toEqual(['Pair', 'a', 'f']);
    expect(renameIn(text, apartNames('', declaredNames(text)))).toBe(
      `struct host_Pair {\n  float a;\n};\nconst float host_a = 1.0;\nfloat host_f(host_Pair p) { return p.a + host_a; }\n`,
    );
  });
});
