import ts from 'typescript';
import type { ShaderType } from '../../core/ir/types.js';
import {
  constructedLength,
  isArrayConstructorExpression,
  unparenthesized,
} from '../../compiler/ts/lower/array-constructor/form.js';
import type { Insertion } from '../projection.js';

type TypeOfNode = (node: ts.Node) => ShaderType | undefined;

function sizeOf(type: ShaderType | undefined): number | undefined {
  return type?.kind === 'array' ? type.size : undefined;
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

function insertionsOf(
  form: ts.Expression,
  loweredType: TypeOfNode,
  declaredType: TypeOfNode,
): Insertion[] {
  const length = constructedLength(form);
  if (length === undefined) return [];
  const name = untypedDeclarationName(form);
  const size =
    sizeOf(loweredType(form)) ?? (name === undefined ? undefined : sizeOf(declaredType(name)));
  if (size === undefined) return [];
  const literal = ` as unknown as ${String(size)})`;
  if (ts.isShorthandPropertyAssignment(length.parent))
    return [{ at: length.getEnd(), text: `: (${length.getText()}${literal}` }];
  return [
    { at: length.getStart(), text: '((' },
    { at: length.getEnd(), text: `)${literal}` },
  ];
}

export function lengthInsertions(
  sourceFile: ts.SourceFile,
  loweredType: TypeOfNode,
  declaredType: TypeOfNode,
): Insertion[] {
  return computedLengthForms(sourceFile).flatMap((form) =>
    insertionsOf(form, loweredType, declaredType),
  );
}
