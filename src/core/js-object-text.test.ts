import { describe, expect, it } from 'bun:test';
import { jsonLiteral, objectKey } from './js-object-text.js';

const read = (literal: string): unknown => new Function(`return (${literal});`)() as unknown;

describe('the text of an object', () => {
  it.each(['a', 'toString', 'constructor', '__proto__', 'a"b', 'a\nb'])(
    'gives the object an own property for the key %j',
    (name) => {
      const object = read(`{ ${objectKey(name)}: [1] }`) as Record<string, unknown>;
      expect(Object.keys(object)).toEqual([name]);
      expect(Object.getPrototypeOf(object)).toBe(Object.prototype);
    },
  );

  it.each([
    '{"__proto__":[0,0]}',
    '{"a":1,"__proto__":{"__proto__":2}}',
    '{"text":"{\\"__proto__\\":1}","list":["__proto__",",\\"__proto__"]}',
    '{"x\\"__proto__":1,",\\"__proto__":2}',
  ])('gives the value of the JSON text %s', (json) => {
    const value = JSON.parse(json) as unknown;
    expect(JSON.stringify(read(jsonLiteral(value)))).toBe(json);
  });
});
