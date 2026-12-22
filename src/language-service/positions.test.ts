import { describe, expect, it } from 'bun:test';
import { ScriptKind } from 'typescript/ast';
import type { Identifier, SourceFile } from 'typescript/ast';
import { isIdentifier, isReturnStatement, isTypeReferenceNode } from 'typescript/ast/is';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import { nodeAtPosition, touchingNodeAtPosition } from './positions.js';

const SOURCE = '"use typeshade";\n// a comment\nexport function f(x: f32): f32 {\n  return x\n}\n';

function parse(text: string): SourceFile {
  return parseSourceFile('a.ts', text, ScriptKind.TS);
}

describe('nodeAtPosition (the one shared stand-in for ts.getTokenAtPosition)', () => {
  it('finds the innermost node whose own span contains the offset', () => {
    const sourceFile = parse(SOURCE);
    const node = nodeAtPosition(sourceFile, SOURCE.indexOf('return x') + 'return '.length);
    expect(isIdentifier(node)).toBe(true);
    expect((node as Identifier).text).toBe('x');
    expect(isReturnStatement(node.parent)).toBe(true);
  });

  it('anchors a type annotation to its type reference, not the parameter', () => {
    const sourceFile = parse(SOURCE);
    const node = nodeAtPosition(sourceFile, SOURCE.indexOf('f32'));
    expect(isIdentifier(node)).toBe(true);
    expect(isTypeReferenceNode(node.parent)).toBe(true);
  });

  it('returns the enclosing node, never a token, for an offset inside leading trivia', () => {
    const sourceFile = parse(SOURCE);
    const inComment = SOURCE.indexOf('comment');
    const node = nodeAtPosition(sourceFile, inComment);
    expect(node).toBe(sourceFile);
  });

  it('treats the span as half-open: the offset right after a token is outside it', () => {
    const sourceFile = parse(SOURCE);
    const end = SOURCE.indexOf('return x') + 'return x'.length;
    const inside = nodeAtPosition(sourceFile, end - 1);
    const after = nodeAtPosition(sourceFile, end);
    expect(isIdentifier(inside)).toBe(true);
    expect(isIdentifier(after)).toBe(false);
  });
});

describe('touchingNodeAtPosition (the editor rule, #56)', () => {
  it('answers for the identifier that ends exactly at the position', () => {
    const sourceFile = parse(SOURCE);
    const end = SOURCE.indexOf('return x') + 'return x'.length;
    const node = touchingNodeAtPosition(sourceFile, end);
    expect(isIdentifier(node)).toBe(true);
    expect((node as Identifier).text).toBe('x');
  });

  it('prefers the token the position is inside to the one before it', () => {
    const sourceFile = parse(SOURCE);
    const inside = SOURCE.indexOf('return x') + 'return '.length;
    expect((touchingNodeAtPosition(sourceFile, inside) as Identifier).text).toBe('x');
  });

  it('changes nothing where no identifier ends at the position', () => {
    const sourceFile = parse(SOURCE);
    const afterBrace = SOURCE.indexOf('f32 {') + 'f32 {'.length;
    expect(touchingNodeAtPosition(sourceFile, afterBrace)).toBe(
      nodeAtPosition(sourceFile, afterBrace),
    );
    expect(touchingNodeAtPosition(sourceFile, 0)).toBe(nodeAtPosition(sourceFile, 0));
  });
});
