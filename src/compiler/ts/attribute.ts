import type { Decorator, Expression, Node, SourceFile } from 'typescript/ast';
import { isCallExpression, isIdentifier } from 'typescript/ast/is';

export interface TypeAttribute {
  readonly kind: 'type-attribute';
  readonly name: string;
  readonly args: readonly Expression[] | undefined;
  readonly site: Node;
  readonly owner: Node;
}

export type Attribute = Decorator | TypeAttribute;

export const isTypeAttribute = (attribute: Attribute): attribute is TypeAttribute =>
  attribute.kind === 'type-attribute';

export function attributeNameOf(attribute: Attribute): string | undefined {
  if (isTypeAttribute(attribute)) return attribute.name;
  const written = attribute.expression;
  if (isIdentifier(written)) return written.text;
  return isCallExpression(written) && isIdentifier(written.expression)
    ? written.expression.text
    : undefined;
}

export function attributeCallArgumentsOf(attribute: Attribute): readonly Expression[] | undefined {
  if (isTypeAttribute(attribute)) return attribute.args;
  return isCallExpression(attribute.expression) ? attribute.expression.arguments : undefined;
}

export const attributeSiteOf = (attribute: Attribute): Node =>
  isTypeAttribute(attribute) ? attribute.site : attribute;

export const attributeOwnerOf = (attribute: Attribute): Node | undefined =>
  isTypeAttribute(attribute) ? attribute.owner : attribute.parent;

export const attributeTextOf = (attribute: Attribute, sourceFile: SourceFile): string =>
  attributeSiteOf(attribute).getText(sourceFile);

export const attributeWritesTypeArguments = (attribute: Attribute): boolean =>
  !isTypeAttribute(attribute) &&
  isCallExpression(attribute.expression) &&
  attribute.expression.typeArguments !== undefined;

export const hasInvariantAttribute = (attributes: readonly Attribute[]): boolean =>
  attributes.some(
    (attribute) =>
      attributeNameOf(attribute) === 'invariant' &&
      attributeCallArgumentsOf(attribute) === undefined,
  );
