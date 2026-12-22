import { describe, expect, it } from 'bun:test';
import { ScriptKind, SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import { isFunctionDeclaration, isInterfaceDeclaration } from 'typescript/ast/is';
import { parseSourceFile } from './source-file.js';
import { withSharedApi } from './session.js';
import { heldSourceFiles } from '../../../testing/typescript-api-handles.js';

const TEXT = 'interface A { x?: number }\nfunction f<T = number>(a: T): T { return a; }\n';

function countNodes(node: Node): number {
  let count = 1;
  node.forEachChild((child) => {
    count += countNodes(child);
  });
  return count;
}

describe('parseSourceFile', () => {
  it('returns a tree that reads whole after its lease is released', () => {
    const sourceFile = parseSourceFile('/tree.ts', TEXT);
    expect(sourceFile.text).toBe(TEXT);
    expect(sourceFile.statements).toHaveLength(2);
    expect(countNodes(sourceFile)).toBeGreaterThan(15);
    const [, declaration] = sourceFile.statements;
    expect(isFunctionDeclaration(declaration!) && declaration.name?.text).toBe('f');
    expect(declaration!.getStart(sourceFile)).toBe(TEXT.indexOf('function'));
  });

  it('holds no lease on the API after it returns', () => {
    for (let i = 0; i < 10; i++) parseSourceFile(`/lease-${i}.ts`, TEXT);
    expect(withSharedApi(heldSourceFiles)).toBe(0);
  });

  it('parses with the script kind it is given', () => {
    const sourceFile = parseSourceFile('/view.txt', 'const v = <div/>;', ScriptKind.TSX);
    expect(sourceFile.statements).toHaveLength(1);
    const interfaceFile = parseSourceFile('/kind.ts', TEXT, ScriptKind.TS);
    expect(isInterfaceDeclaration(interfaceFile.statements[0]!)).toBe(true);
    expect(interfaceFile.statements[0]!.kind).toBe(SyntaxKind.InterfaceDeclaration);
  });
});
