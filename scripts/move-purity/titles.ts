import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isNoSubstitutionTemplateLiteral,
  isPropertyAccessExpression,
  isStringLiteral,
  isTemplateExpression,
} from 'typescript/ast/is';
import { parseSourceFile } from '../../src/compiler/ts/program/source-file.js';
import { normalizeLineEndings } from './units.js';

export interface Title {
  readonly title: string;
  readonly path: string;
  readonly line: number;
}

const SUITES = new Set(['describe', 'it', 'test']);
const MEMBERS = new Set(['each', 'skip', 'only', 'todo', 'concurrent', 'fails', 'skipIf', 'runIf']);

export function isSuiteCallee(expression: Expression): boolean {
  if (isCallExpression(expression)) return isSuiteCallee(expression.expression);
  if (isIdentifier(expression)) return SUITES.has(expression.text);
  if (isPropertyAccessExpression(expression)) {
    return MEMBERS.has(expression.name.text) && isSuiteCallee(expression.expression);
  }
  return false;
}

function titleText(argument: Expression, source: SourceFile): string | undefined {
  if (isStringLiteral(argument) || isNoSubstitutionTemplateLiteral(argument)) {
    return argument.text;
  }
  if (isTemplateExpression(argument)) return argument.getText(source);
  return undefined;
}

export function testTitles(path: string, rawText: string): Title[] {
  const text = normalizeLineEndings(rawText);
  const source = parseSourceFile(path, text);
  const titles: Title[] = [];
  const visit = (node: Node): void => {
    if (isCallExpression(node) && isSuiteCallee(node.expression) && node.arguments.length > 0) {
      const title = titleText(node.arguments[0]!, source);
      if (title !== undefined) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        titles.push({ title, path, line });
      }
    }
    node.forEachChild(visit);
  };
  visit(source);
  return titles;
}
