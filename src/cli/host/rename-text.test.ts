import { describe, expect, it } from 'bun:test';
import { stemApartFrom } from './rename-ir.js';
import { apartNames, declaredNames, renameIn } from './rename-text.js';

describe('the names of the linked host text', () => {
  it('makes no name with two underscores in a row', () => {
    const names = [...apartNames('host', ['_idiv', 'idiv', 'half_']).values()];
    expect(names).toEqual(['host1_idiv', 'host0_idiv', 'host0_half_']);
    expect(names.filter((n) => n.includes('__'))).toEqual([]);
  });

  it('takes another stem when the shader has a name that begins with the first', () => {
    expect(stemApartFrom('float host_PI;')).toBe('hostx');
    expect(stemApartFrom('float x; float hosted;')).toBe('host');
  });

  it('renames what a text declares and leaves fields and members', () => {
    const text = `struct Pair {\n  float a;\n};\nconst float a = 1.0;\nfloat f(Pair p) { return p.a + a; }\n`;
    expect([...declaredNames(text)].sort()).toEqual(['Pair', 'a', 'f']);
    expect(renameIn(text, apartNames('host', declaredNames(text)))).toBe(
      `struct host0_Pair {\n  float a;\n};\nconst float host0_a = 1.0;\nfloat host0_f(host0_Pair p) { return p.a + host0_a; }\n`,
    );
  });
});
