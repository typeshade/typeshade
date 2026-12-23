import { describe, expect, it } from 'bun:test';
import type { Node } from 'typescript/ast';
import { parseSourceFile } from '../program/source-file.js';
import { isShorthandProperty } from './shorthand-property.js';

describe('isShorthandProperty', () => {
  it('takes a shorthand property and reads its name as an identifier', () => {
    const found: string[] = [];
    const walk = (node: Node): void => {
      if (isShorthandProperty(node)) found.push(node.name.text);
      node.forEachChild(walk);
    };
    walk(parseSourceFile('/shorthand.ts', 'const o = { a, b: 1, c };'));
    expect(found).toEqual(['a', 'c']);
  });
});
