import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  Identifier,
  Node,
  PropertyDeclaration,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isPropertyDeclaration,
  isShorthandPropertyAssignment,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { SourceChange } from '../remedies/contracts.js';
import { readingsFrom } from '../abstract-const.js';
import { authoredText } from './authored-text.js';
import { declarationOf } from './declaration-of.js';
import { identifiersNamed } from './syntax-lookup.js';
import { readingsAtType } from './written-readings.js';
import { skipParenNodes } from './written-syntax.js';

function readsVariable(node: Node, d: VariableDeclaration): boolean {
  if (isIdentifier(node)) return declarationOf(node.text, node) === d;
  return node.forEachChild((c) => readsVariable(c, d) || undefined) === true;
}

export function storedDiffering(
  d: VariableDeclaration | PropertyDeclaration,
  type: string,
): Expression | undefined {
  if (type !== 'u32' && type !== 'i32') return undefined;
  const stored: Expression[] = d.initializer === undefined ? [] : [d.initializer];
  if (isVariableDeclaration(d) && isIdentifier(d.name)) {
    for (const id of identifiersNamed(d.getSourceFile(), d.name.text)) {
      const p = id.parent;
      if (
        isBinaryExpression(p) &&
        p.left === id &&
        p.operatorToken.kind === SyntaxKind.EqualsToken &&
        declarationOf(id.text, id) === d &&
        !readsVariable(p.right, d)
      ) {
        stored.push(p.right);
      }
    }
  }
  return stored.find((e) => readingsAtType(readingsFrom(e), type) !== undefined);
}

export function declarationChange(
  name: string,
  at: Node,
  type: string,
  annotate = false,
): SourceChange | undefined {
  let d: VariableDeclaration | PropertyDeclaration | undefined;
  const local = declarationOf(name, at);
  if (local !== undefined && isVariableDeclaration(local)) d = local;
  else if (local === undefined) {
    const fields = identifiersNamed(at.getSourceFile(), name)
      .map((id) => id.parent)
      .filter(
        (p): p is PropertyDeclaration =>
          isPropertyDeclaration(p) &&
          p.name.kind === SyntaxKind.Identifier &&
          (p.name as Identifier).text === name,
      );
    if (fields.length === 1) d = fields[0];
  }
  if (d === undefined) return undefined;
  const stored = storedDiffering(d, type);
  if (stored !== undefined && !annotate) return conversionAt(stored, type);
  if (stored !== undefined && stored === d.initializer) {
    const text = `: ${type} = ${conversionAt(stored, type).text}`;
    return { start: d.name.getEnd(), end: stored.getEnd(), text };
  }
  return { start: d.name.getEnd(), end: d.type?.getEnd() ?? d.name.getEnd(), text: `: ${type}` };
}

export const isShorthand = (node: Expression): boolean =>
  isShorthandPropertyAssignment(node.parent) && node.parent.name === node;

export function conversionAt(node: Expression, type: string): SourceChange {
  const text = authoredText(skipParenNodes(node));
  return {
    start: node.getStart(),
    end: node.getEnd(),
    text: `${isShorthand(node) ? `${text}: ` : ''}${type}(${text})`,
  };
}
