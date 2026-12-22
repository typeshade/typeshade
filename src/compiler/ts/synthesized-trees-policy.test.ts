import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isDeleteExpression,
  isElementAccessExpression,
  isExportDeclaration,
  isIdentifier,
  isImportDeclaration,
  isObjectLiteralExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isNoSubstitutionTemplateLiteral,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
  isStringLiteral,
} from 'typescript/ast/is';
import { describe, expect, it } from 'bun:test';
import { parseSourceFile } from './program/source-file.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const TREES = ['src/compiler/ts', 'src/language-service'];
const MAKERS = new Set([
  'typescript/ast/factory',
  'typescript/ast/clone',
  'typescript/ast/visitor',
]);
const PLACED = new Set(['parent', 'pos', 'end']);
const NOT_A_NODE = new Map([
  ['src/compiler/ts/program-refusals.ts: assigns .end', 'the Place of a mistake chain is a record'],
]);

const textOf = (node: Node | undefined): string | undefined =>
  node !== undefined && (isStringLiteral(node) || isNoSubstitutionTemplateLiteral(node))
    ? node.text
    : undefined;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

function placedKey(target: Expression): string | undefined {
  if (isPropertyAccessExpression(target) && PLACED.has(target.name.text)) return target.name.text;
  const key = isElementAccessExpression(target) ? textOf(target.argumentExpression) : undefined;
  return key !== undefined && PLACED.has(key) ? key : undefined;
}

const isObjectCall = (node: Node, method: string): boolean =>
  isCallExpression(node) &&
  isPropertyAccessExpression(node.expression) &&
  isIdentifier(node.expression.expression) &&
  node.expression.expression.text === 'Object' &&
  node.expression.name.text === method;

function synthesizedTreesIn(fileName: string, text: string): string[] {
  const source = parseSourceFile(fileName, text);
  const found: string[] = [];
  const say = (node: Node, what: string): void => {
    const line = text.slice(0, node.getStart(source)).split('\n').length;
    found.push(`${fileName}:${String(line)}: ${what}`);
  };
  const visit = (node: Node): void => {
    const specifier =
      isImportDeclaration(node) || isExportDeclaration(node)
        ? node.moduleSpecifier
        : isCallExpression(node) && node.expression.kind === SyntaxKind.ImportKeyword
          ? node.arguments[0]
          : undefined;
    const made = textOf(specifier);
    if (made !== undefined && MAKERS.has(made)) say(node, `reads ${made}`);
    const written =
      isBinaryExpression(node) &&
      node.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= SyntaxKind.LastAssignment
        ? node.left
        : isDeleteExpression(node)
          ? node.expression
          : (isPrefixUnaryExpression(node) || isPostfixUnaryExpression(node)) &&
              (node.operator === SyntaxKind.PlusPlusToken ||
                node.operator === SyntaxKind.MinusMinusToken)
            ? node.operand
            : undefined;
    const key = written === undefined ? undefined : placedKey(written);
    if (key !== undefined) say(node, `writes .${key}`);
    if (isObjectCall(node, 'assign') && isCallExpression(node)) {
      for (const arg of node.arguments.slice(1)) {
        if (!isObjectLiteralExpression(arg)) continue;
        for (const p of arg.properties) {
          const name =
            isPropertyAssignment(p) || isShorthandPropertyAssignment(p) ? p.name : undefined;
          const text = name !== undefined && isIdentifier(name) ? name.text : textOf(name);
          if (text !== undefined && PLACED.has(text)) say(node, `assigns .${text}`);
        }
      }
    }
    if (isObjectCall(node, 'defineProperty') && isCallExpression(node)) {
      const defined = textOf(node.arguments[1]);
      if (defined !== undefined && PLACED.has(defined)) say(node, `defines .${defined}`);
    }
    node.forEachChild(visit);
  };
  visit(source);
  return found;
}

describe('the front end and the editor read the trees TypeScript parses and make none (0198)', () => {
  it('finds each way of making or placing a node', () => {
    const text = [
      "import { createBlock } from 'typescript/ast/factory';",
      "import { getSynthesizedDeepClone } from 'typescript/ast/clone';",
      "import { visitEachChild } from 'typescript/ast/visitor';",
      "export { createBlock } from 'typescript/ast/factory';",
      "const f = await import('typescript/ast/factory');",
      '(node as { parent: Node }).parent = at;',
      '(made as { pos: number }).pos = range.pos;',
      "node['end'] = 4;",
      'Object.assign(node, { parent: at });',
      "Object.defineProperty(node, 'pos', { value: 1 });",
      'delete node.parent;',
      'node.end++;',
      'const end = range.end;',
    ].join('\n');
    expect(synthesizedTreesIn('probe.ts', text)).toEqual([
      'probe.ts:1: reads typescript/ast/factory',
      'probe.ts:2: reads typescript/ast/clone',
      'probe.ts:3: reads typescript/ast/visitor',
      'probe.ts:4: reads typescript/ast/factory',
      'probe.ts:5: reads typescript/ast/factory',
      'probe.ts:6: writes .parent',
      'probe.ts:7: writes .pos',
      'probe.ts:8: writes .end',
      'probe.ts:9: assigns .parent',
      'probe.ts:10: defines .pos',
      'probe.ts:11: writes .parent',
      'probe.ts:12: writes .end',
    ]);
  });

  it('no file of src/compiler/ts or src/language-service makes or places a node', () => {
    const found = TREES.flatMap((tree) =>
      sourceFiles(join(ROOT, tree)).flatMap((path) =>
        synthesizedTreesIn(relative(ROOT, path), readFileSync(path, 'utf8')),
      ),
    );
    const unplaced = (line: string): string => line.replace(/:\d+:/, ':');
    expect(found.filter((line) => !NOT_A_NODE.has(unplaced(line)))).toEqual([]);
  });
});
