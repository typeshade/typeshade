import ts from 'typescript';
import type { ShaderType } from '../../core/ir/types.js';
import {
  constructedLength,
  isArrayConstructorExpression,
  unparenthesized,
} from '../../compiler/ts/lower/array-constructor/form.js';
import { loweredArraySize } from '../../compiler/ts/symbols.js';
import type { TsCompilerDiagnostic } from '../../compiler/ts/diagnostic.js';
import type { Insertion } from '../projection.js';
import type { LiteralInsertion } from './inserted-text.js';

type TypeOfNode = (node: ts.Node) => ShaderType | undefined;

function sizeOf(type: ShaderType | undefined): number | undefined {
  return type?.kind === 'array' ? type.size : undefined;
}

function isBool(type: ShaderType | undefined): boolean {
  return type?.kind === 'scalar' && type.scalar === 'bool';
}

function untypedDeclarationName(form: ts.Expression): ts.Node | undefined {
  let at: ts.Node = form;
  while (ts.isParenthesizedExpression(at.parent)) at = at.parent;
  const owner = at.parent;
  return (ts.isVariableDeclaration(owner) || ts.isPropertyDeclaration(owner)) &&
    owner.initializer === at &&
    owner.type === undefined
    ? owner.name
    : undefined;
}

export function computedLengthForms(sourceFile: ts.SourceFile): ts.Expression[] {
  const out: ts.Expression[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isNewExpression(node) || ts.isCallExpression(node)) &&
      isArrayConstructorExpression(node)
    ) {
      const length = constructedLength(node);
      if (length !== undefined && !ts.isNumericLiteral(unparenthesized(length))) out.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return out;
}

function insertionsAround(length: ts.Expression, literal: LiteralInsertion): Insertion[] {
  const isShorthand = ts.isShorthandPropertyAssignment(length.parent);
  const name = isShorthand ? length.getText() : '';
  const text = isShorthand ? `${name}: (` : '(';
  return [
    { at: length.getStart(), text, leads: true, repeats: name.length, literal },
    { at: length.getEnd(), text: `) as ${literal.label}` },
  ];
}

export function lengthInsertions(
  sourceFile: ts.SourceFile,
  sentences: readonly TsCompilerDiagnostic[],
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
    return insertionsAround(length, { label: String(size), ...range, sentences });
  });
}
