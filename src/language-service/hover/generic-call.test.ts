import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';

const GEN = '"use typeshade";\nfunction gen<T>(x: T): T { return x }\n';

function at(source: string, needle: string, skip: number) {
  const service = createTypeshadeLanguageService();
  service.openDocument('/a.shade.ts', source);
  const position = service.positionAt('/a.shade.ts', source.indexOf(needle) + skip);
  return { service, position };
}

const signatureAt = (source: string, needle: string, skip: number) => {
  const { service, position } = at(source, needle, skip);
  return service.getSignatureHelp('/a.shade.ts', position)?.signatures.map((s) => s.label);
};

const hoverAt = (source: string, needle: string) => {
  const { service, position } = at(source, needle, 0);
  return service.getHover('/a.shade.ts', position)?.contents;
};

const line = (text: string) => `\`\`\`ts\nfunction ${text}\n\`\`\``;

describe('a call of an author generic function shows the types the compiler gives', () => {
  it.each([
    ['f32 from a float literal', 'f32', 'return gen(1.5)', 'gen(1.5)'],
    ['f32 from an integer literal', 'f32', 'return gen(2)', 'gen(2)'],
    ['f32 from a negative literal', 'f32', 'return gen(-1.5)', 'gen(-1.5)'],
    ['bool from a boolean literal', 'bool', 'return gen(true)', 'gen(true)'],
    ['vec3 from a vector', 'vec3', 'return gen(vec3(1.))', 'gen(vec3'],
    ['i32 from a written type argument', 'i32', 'return gen<i32>(1)', 'gen<i32>(1)'],
  ])('%s', (_name, type, body, needle) => {
    const source = `${GEN}export function f(): ${type} { ${body} }\n`;
    bothTake(source);
    const open = needle.indexOf('(') + 1;
    const skip = needle === 'gen(vec3' ? 'gen('.length : open;
    expect(signatureAt(source, needle, skip)).toEqual([`gen(x: ${type}): ${type}`]);
    expect(hoverAt(source, needle)).toBe(line(`gen(x: ${type}): ${type}`));
  });

  it('shows each copy of one function in its own place', () => {
    const source = `${GEN}export function f(n: i32): i32 { const a = gen(2)\n  return gen(n) }\n`;
    bothTake(source);
    expect(hoverAt(source, 'gen(2)')).toBe(line('gen(x: f32): f32'));
    expect(hoverAt(source, 'gen(n)')).toBe(line('gen<i32>(x: i32): i32'));
  });

  it('shows two type parameters', () => {
    const source =
      '"use typeshade";\nfunction two<A, B>(a: A, b: B): A { return a }\n' +
      'export function f(): f32 { return two(1.5, -2) }\n';
    bothTake(source);
    expect(signatureAt(source, 'two(1', 4)).toEqual(['two(a: f32, b: f32): f32']);
  });

  it('shows the type of a generic arrow function', () => {
    const source =
      '"use typeshade";\nconst id = <T,>(x: T): T => x\nexport function f(): f32 { return id(1.5) }\n';
    bothTake(source);
    expect(signatureAt(source, 'id(1.5', 3)).toEqual(['id(x: f32): f32']);
    expect(hoverAt(source, 'id(1.5')).toBe('```ts\nconst id: (x: f32) => f32\n```');
  });

  it('keeps the written parameter types before an argument is written', () => {
    const source = `${GEN}export function f(): f32 { return gen() }\n`;
    expect(signatureAt(source, 'gen()', 4)).toEqual(['gen<T>(x: T): T']);
  });
});
