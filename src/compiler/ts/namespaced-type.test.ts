import { describe, expect, it } from 'bun:test';
import type { Identifier, TypeReferenceNode } from 'typescript/ast';
import { isIdentifier, isQualifiedName, isTypeAliasDeclaration } from 'typescript/ast/is';
import { parseSourceFile } from './program/source-file.js';
import { declaresNamespacedType } from './namespaced-type.js';

function pathOfLastAlias(text: string): Identifier[] {
  const statements = parseSourceFile('/namespaced.ts', text).statements;
  const alias = statements[statements.length - 1]!;
  if (!isTypeAliasDeclaration(alias)) throw new Error('the last statement is a type alias');
  const path: Identifier[] = [];
  let name = (alias.type as TypeReferenceNode).typeName;
  while (isQualifiedName(name)) {
    if (!isIdentifier(name.right)) throw new Error('an identifier');
    path.unshift(name.right);
    name = name.left;
  }
  path.unshift(name);
  return path;
}

describe('declaresNamespacedType', () => {
  it('reads a namespace that a declare global holds', () => {
    const text = 'export {};\ndeclare global { namespace N { interface Z {} } }\ntype T = N.Z;';
    expect(declaresNamespacedType(pathOfLastAlias(text))).toBe(true);
  });

  it('reads no global augmentation from a module named global that is not declared', () => {
    const text = 'export {};\nmodule global { namespace N { interface Z {} } }\ntype T = N.Z;';
    expect(declaresNamespacedType(pathOfLastAlias(text))).toBe(false);
  });

  it('reads no global augmentation from a declared module that spells its keyword', () => {
    const text =
      'export {};\ndeclare module global { namespace N { interface Z {} } }\ntype T = N.Z;';
    expect(declaresNamespacedType(pathOfLastAlias(text))).toBe(false);
  });

  it('reads a namespace that a declare global holds with a comment before global', () => {
    const text =
      'export {};\ndeclare /* c */ global { namespace N { interface Z {} } }\ntype T = N.Z;';
    expect(declaresNamespacedType(pathOfLastAlias(text))).toBe(true);
  });
});
