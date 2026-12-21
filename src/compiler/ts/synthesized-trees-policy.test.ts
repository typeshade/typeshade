import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isImportDeclaration,
  isPropertyAccessExpression,
  isStringLiteral,
} from 'typescript/ast/is';
import { describe, expect, it } from 'vitest';
import { parseSourceFile } from './program/source-file.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const FRONT_END = fileURLToPath(new URL('.', import.meta.url));
const PLACED = new Set(['parent', 'pos', 'end']);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

function synthesizedTreesIn(fileName: string, text: string): string[] {
  const source = parseSourceFile(fileName, text);
  const found: string[] = [];
  const line = (node: Node): number => text.slice(0, node.getStart(source)).split('\n').length;
  const visit = (node: Node): void => {
    if (
      isImportDeclaration(node) &&
      isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text === 'typescript/ast/factory'
    ) {
      found.push(`${fileName}:${String(line(node))}: imports typescript/ast/factory`);
    }
    if (
      isBinaryExpression(node) &&
      node.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= SyntaxKind.LastAssignment &&
      isPropertyAccessExpression(node.left) &&
      PLACED.has(node.left.name.text)
    ) {
      found.push(`${fileName}:${String(line(node))}: writes .${node.left.name.text}`);
    }
    node.forEachChild(visit);
  };
  visit(source);
  return found;
}

describe('the front end reads the trees TypeScript parses and makes none (change 0198)', () => {
  it('finds a factory import and a write of a node position or parent', () => {
    const text = [
      "import { createBlock } from 'typescript/ast/factory';",
      '(node as { parent: Node }).parent = at;',
      '(made as { pos: number }).pos = range.pos;',
      'const end = range.end;',
    ].join('\n');
    expect(synthesizedTreesIn('probe.ts', text)).toEqual([
      'probe.ts:1: imports typescript/ast/factory',
      'probe.ts:2: writes .parent',
      'probe.ts:3: writes .pos',
    ]);
  });

  it('no file of src/compiler/ts imports the factory or places a node', () => {
    const found = sourceFiles(FRONT_END).flatMap((path) =>
      synthesizedTreesIn(relative(ROOT, path), readFileSync(path, 'utf8')),
    );
    expect(found).toEqual([]);
  });
});
