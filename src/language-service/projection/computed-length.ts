import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isNewExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPropertyDeclaration,
  isShorthandPropertyAssignment,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { ShaderType } from '../../core/ir/types.js';
import {
  constructedLength,
  isArrayConstructorExpression,
  unparenthesized,
} from '../../compiler/ts/lower/array-constructor/form.js';
import { loweredArraySize } from '../../compiler/ts/symbols.js';
import type { Insertion } from '../projection.js';
import type { LiteralInsertion } from './inserted-text.js';

type TypeOfNode = (node: Node) => ShaderType | undefined;

function sizeOf(type: ShaderType | undefined): number | undefined {
  return type?.kind === 'array' ? type.size : undefined;
}

function isBool(type: ShaderType | undefined): boolean {
  return type?.kind === 'scalar' && type.scalar === 'bool';
}

function untypedDeclarationName(form: Expression): Node | undefined {
  let at: Node = form;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const owner = at.parent;
  return (isVariableDeclaration(owner) || isPropertyDeclaration(owner)) &&
    owner.initializer === at &&
    owner.type === undefined
    ? owner.name
    : undefined;
}

export function computedLengthForms(sourceFile: SourceFile): Expression[] {
  const out: Expression[] = [];
  const visit = (node: Node): void => {
    if ((isNewExpression(node) || isCallExpression(node)) && isArrayConstructorExpression(node)) {
      const length = constructedLength(node);
      if (length !== undefined && !isNumericLiteral(unparenthesized(length))) out.push(node);
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

function insertionsAround(length: Expression, literal: LiteralInsertion): Insertion[] {
  const isShorthand = isShorthandPropertyAssignment(length.parent);
  const name = isShorthand ? length.getText() : '';
  const text = isShorthand ? `${name}: (` : '(';
  return [
    { at: length.getStart(), text, leads: true, repeats: name.length, literal },
    { at: length.getEnd(), text: `) as ${literal.label}` },
  ];
}

export function lengthInsertions(
  sourceFile: SourceFile,
  loweredType: TypeOfNode,
  declaredType: TypeOfNode,
): Insertion[] {
  return computedLengthForms(sourceFile).flatMap((form) => {
    const name = untypedDeclarationName(form);
    const size =
      loweredArraySize(sourceFile, form) ??
      (name === undefined ? undefined : sizeOf(declaredType(name)));
    const length = constructedLength(form);
    if (size === undefined || length === undefined || isBool(loweredType(length))) return [];
    const range = { from: form.getStart(), upTo: form.getEnd() };
    return insertionsAround(length, { label: String(size), ...range });
  });
}
