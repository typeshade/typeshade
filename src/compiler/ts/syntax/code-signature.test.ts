import { describe, expect, it } from 'bun:test';
import type { Node } from 'typescript/ast';
import { parseSourceFile } from '../program/source-file.js';
import { isCodeSignature } from './code-signature.js';

function kindsOf(text: string): string[] {
  const found: string[] = [];
  const walk = (node: Node): void => {
    if (isCodeSignature(node)) found.push(node.parameters.map((p) => p.name.getText()).join(','));
    node.forEachChild(walk);
  };
  walk(parseSourceFile('/signatures.ts', text));
  return found;
}

describe('isCodeSignature', () => {
  it('takes the function-like declarations of code and reads their parameters', () => {
    expect(kindsOf('function f(a: f32) { const g = (b: f32) => b; }')).toEqual(['a', 'b']);
  });

  it('takes no node that only holds a function', () => {
    expect(kindsOf('const x = 1; { let y = x; }')).toEqual([]);
  });
});
