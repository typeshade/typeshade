import type { Node } from 'typescript/ast';
import { parseSourceFile } from './program/source-file.js';
import { describe, expect, it } from 'bun:test';
import { spanOf, withSpan } from './span.js';

const sourceFile = parseSourceFile('a.ts', 'const a = 1;\nconst b = 2;\n');
const [first, second] = sourceFile.statements as unknown as [Node, Node];

describe('withSpan', () => {
  it('stamps the value it was handed and returns the same reference', () => {
    const value: { kind: string; span?: unknown } = { kind: 'lit' };
    const stamped = withSpan(value, sourceFile, first);
    expect(stamped).toBe(value);
    expect(value.span).toEqual(spanOf(sourceFile, first));
  });

  it('keeps a Map keyed by the value valid after the stamp', () => {
    const value = { kind: 'lit' };
    const byIdentity = new Map<object, string>([[value, 'x']]);
    expect(byIdentity.get(withSpan(value, sourceFile, first))).toBe('x');
  });

  it('keeps the first span when it is called twice with different nodes', () => {
    const value: { span?: unknown } = {};
    withSpan(value, sourceFile, first);
    withSpan(value, sourceFile, second);
    expect(value.span).toEqual(spanOf(sourceFile, first));
    expect(value.span).not.toEqual(spanOf(sourceFile, second));
  });

  it('keeps a span that the value already carried', () => {
    const own = spanOf(sourceFile, second);
    const value = { span: own };
    expect(withSpan(value, sourceFile, first).span).toBe(own);
  });
});
