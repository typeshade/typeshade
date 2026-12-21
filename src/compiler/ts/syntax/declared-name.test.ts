import { describe, expect, it } from 'bun:test';
import type { Node } from 'typescript/ast';
import {
  isArrowFunction,
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
} from 'typescript/ast/is';
import { parseSourceFile } from '../program/source-file.js';
import { declaredNameOf } from './declared-name.js';

describe('declaredNameOf', () => {
  it('gives the name of a named member and none for a constructor, an index or a block', () => {
    const text =
      'class A { x = 1; m() {} get g() { return 1; } constructor() {} [k: string]: number; static {} }';
    const declaration = parseSourceFile('/members.ts', text).statements[0]!;
    if (!isClassDeclaration(declaration)) throw new Error('a class');
    expect(declaration.members.map((m) => declaredNameOf(m)?.getText())).toEqual([
      'x',
      'm',
      'g',
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('gives the name of an enum member', () => {
    const declaration = parseSourceFile('/enum.ts', 'enum E { A, B = 2 }').statements[0]!;
    if (!isEnumDeclaration(declaration)) throw new Error('an enum');
    expect(declaration.members.map((m) => declaredNameOf(m)?.getText())).toEqual(['A', 'B']);
  });

  it('gives the name a function writes, and none for an arrow', () => {
    const named: (string | undefined)[] = [];
    const walk = (node: Node): void => {
      if (isFunctionDeclaration(node) || isFunctionExpression(node) || isArrowFunction(node)) {
        named.push(declaredNameOf(node)?.getText());
      }
      node.forEachChild(walk);
    };
    walk(
      parseSourceFile(
        '/functions.ts',
        'function f() {} const g = function h() {}; const k = () => 1;',
      ),
    );
    expect(named).toEqual(['f', 'h', undefined]);
  });
});
