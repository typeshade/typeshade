import { describe, expect, it } from 'vitest';
import { isClassDeclaration } from 'typescript/ast/is';
import { parseSourceFile } from '../program/source-file.js';
import { memberNameOf } from './member-name.js';

describe('memberNameOf', () => {
  it('gives the name of a named member and none for a constructor, an index or a block', () => {
    const text =
      'class A { x = 1; m() {} get g() { return 1; } constructor() {} [k: string]: number; static {} }';
    const declaration = parseSourceFile('/members.ts', text).statements[0]!;
    if (!isClassDeclaration(declaration)) throw new Error('a class');
    expect(declaration.members.map((m) => memberNameOf(m)?.getText())).toEqual([
      'x',
      'm',
      'g',
      undefined,
      undefined,
      undefined,
    ]);
  });
});
