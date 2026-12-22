import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, ObjectLiteralExpression, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isIdentifier,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPropertyAssignment,
  isStringLiteralLikeNode,
} from 'typescript/ast/is';
import { parseSourceFile } from '../../src/compiler/ts/program/source-file.js';

export type Quote = "'" | '"' | '`';

export interface EvidenceLiteral {
  readonly file: string;
  readonly value: string;
  readonly line: number;
  readonly start: number;
  readonly end: number;
  readonly quote: Quote | undefined;
  readonly rowName: string;
  readonly covers: readonly string[];
}

function stringValue(node: Expression): string | undefined {
  if (isStringLiteralLikeNode(node)) return node.text;
  if (isParenthesizedExpression(node)) return stringValue(node.expression);
  if (isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.PlusToken) {
    const left = stringValue(node.left);
    const right = stringValue(node.right);
    return left === undefined || right === undefined ? undefined : left + right;
  }
  return undefined;
}

function siblingValue(row: ObjectLiteralExpression, key: string): Expression | undefined {
  for (const property of row.properties) {
    if (isPropertyAssignment(property) && isIdentifier(property.name)) {
      if (property.name.text === key) return property.initializer;
    }
  }
  return undefined;
}

function coversOf(row: ObjectLiteralExpression): string[] {
  const covers = siblingValue(row, 'covers');
  if (covers === undefined || !isArrayLiteralExpression(covers)) return [];
  return covers.elements.flatMap((element) => {
    const value = isStringLiteralLikeNode(element) ? element.text : undefined;
    return value === undefined ? [] : [value];
  });
}

function quoteOf(source: SourceFile, node: Expression): Quote | undefined {
  if (!isStringLiteralLikeNode(node)) return undefined;
  const first = node.getText(source)[0];
  return first === "'" || first === '"' || first === '`' ? first : undefined;
}

export function findEvidenceLiterals(file: string, text: string): EvidenceLiteral[] {
  const source = parseSourceFile(file, text);
  const found: EvidenceLiteral[] = [];
  const visit = (node: Node): void => {
    if (
      isPropertyAssignment(node) &&
      isIdentifier(node.name) &&
      node.name.text === 'evidence' &&
      isObjectLiteralExpression(node.parent)
    ) {
      const value = stringValue(node.initializer);
      if (value !== undefined) {
        const name = siblingValue(node.parent, 'name');
        found.push({
          file,
          value,
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
          start: node.initializer.getStart(source),
          end: node.initializer.getEnd(),
          quote: quoteOf(source, node.initializer),
          rowName: name !== undefined ? (stringValue(name) ?? '') : '',
          covers: coversOf(node.parent),
        });
      }
    }
    node.forEachChild(visit);
  };
  visit(source);
  return found;
}

export function encodeLiteral(value: string, quote: Quote): string {
  let body = value.replace(/\\/g, '\\\\');
  if (quote === '`') body = body.replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  else body = body.replace(new RegExp(quote, 'g'), `\\${quote}`);
  return `${quote}${body}${quote}`;
}
