import { describe, expect, it } from 'bun:test';
import { SyntaxKind } from 'typescript/ast';
import type { HeritageClauseElement } from 'typescript/ast';
import { isClassDeclaration, isInterfaceDeclaration } from 'typescript/ast/is';
import { parseSourceFile } from '../program/source-file.js';
import { heritageTarget } from './heritage-target.js';

function heritageOf(text: string): readonly HeritageClauseElement[] {
  const declaration = parseSourceFile('/heritage.ts', text).statements[0]!;
  if (!isClassDeclaration(declaration) && !isInterfaceDeclaration(declaration)) return [];
  return (declaration.heritageClauses ?? []).flatMap((clause) => clause.types);
}

describe('heritageTarget', () => {
  it('reads the expression of a class extends', () => {
    const [base] = heritageOf('class A extends B {}');
    expect(heritageTarget(base!).kind).toBe(SyntaxKind.Identifier);
  });

  it('reads the type name of an implements and of an interface extends', () => {
    const [implemented] = heritageOf('class A implements B {}');
    const [extended] = heritageOf('interface A extends B {}');
    expect(heritageTarget(implemented!).getText()).toBe('B');
    expect(heritageTarget(extended!).getText()).toBe('B');
  });

  it('gives a qualified name, not a property access, for a qualified implements', () => {
    const [implemented] = heritageOf('class A implements n.B {}');
    expect(heritageTarget(implemented!).kind).toBe(SyntaxKind.QualifiedName);
  });
});
