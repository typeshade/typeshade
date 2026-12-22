import { describe, expect, it } from 'bun:test';
import { SyntaxKind } from 'typescript/ast';
import type { ClassElement, NamedMemberBase, TypeElement } from 'typescript/ast';
import { isClassDeclaration, isIdentifier, isInterfaceDeclaration } from 'typescript/ast/is';
import { parseSourceFile } from '../program/source-file.js';
import { optionalMarkOf } from './optional-mark.js';
import { declaredNameOf } from '../syntax/declared-name.js';

const TEXT = `interface Shape { size?: f32; area?(): f32; edge: f32 }
class Frame { time?: f32; scale!: f32; count: f32 = 0; }
`;

function membersOf(text: string): ReadonlyMap<string, NamedMemberBase> {
  const [shape, frame] = parseSourceFile('/marks.ts', text).statements;
  if (!isInterfaceDeclaration(shape!) || !isClassDeclaration(frame!)) {
    throw new Error('The fixture declares an interface and then a class.');
  }
  const members = new Map<string, NamedMemberBase>();
  for (const member of [...shape.members, ...frame.members]) {
    const name = declaredNameOf(member);
    if (name === undefined || !isIdentifier(name)) {
      throw new Error('Each member of the fixture has an identifier for its name.');
    }
    members.set(name.text, member as (ClassElement | TypeElement) & NamedMemberBase);
  }
  return members;
}

describe('optionalMarkOf', () => {
  const members = membersOf(TEXT);
  const member = (name: string): NamedMemberBase => members.get(name)!;

  it('reads the question mark of a property and a method from postfixToken', () => {
    for (const name of ['size', 'area', 'time']) {
      expect(member(name).postfixToken?.kind, name).toBe(SyntaxKind.QuestionToken);
      expect<unknown>(optionalMarkOf(member(name)), name).toBe(member(name).postfixToken);
    }
  });

  it('finds no question mark on a definite or an unmarked member', () => {
    expect(member('scale').postfixToken?.kind).toBe(SyntaxKind.ExclamationToken);
    expect(optionalMarkOf(member('scale'))).toBeUndefined();
    expect(optionalMarkOf(member('edge'))).toBeUndefined();
    expect(optionalMarkOf(member('count'))).toBeUndefined();
  });
});
