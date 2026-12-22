import ts from 'typescript';
import type { ShaderType } from '../../core/ir/types.js';
import {
  constructedLength,
  fillFormOf,
  isArrayConstructorExpression,
  unparenthesized,
} from '../../compiler/ts/lower/array-constructor/form.js';
import type { Insertion } from '../projection.js';
import { elementSpelling } from './spelling.js';

type TypeOfNode = (node: ts.Node) => ShaderType | undefined;

type SizedArray = Extract<ShaderType, { kind: 'array' }> & { readonly size: number };

function sizedArray(type: ShaderType | undefined): SizedArray | undefined {
  return type?.kind === 'array' && type.size !== undefined ? (type as SizedArray) : undefined;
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

function calleeNameOf(form: ts.Expression): ts.Expression | undefined {
  if (ts.isNewExpression(form))
    return form.typeArguments === undefined ? form.expression : undefined;
  if (!ts.isCallExpression(form)) return undefined;
  const fill = fillFormOf(form);
  if (fill !== undefined)
    return fill.made.typeArguments === undefined ? fill.made.expression : undefined;
  return form.typeArguments === undefined ? form.expression : undefined;
}

export function lengthInsertions(
  sourceFile: ts.SourceFile,
  loweredType: TypeOfNode,
  declaredType: TypeOfNode,
): Insertion[] {
  return computedLengthForms(sourceFile).flatMap((form) => {
    const name = untypedDeclarationName(form);
    const type =
      sizedArray(loweredType(form)) ??
      (name === undefined ? undefined : sizedArray(declaredType(name)));
    const callee = calleeNameOf(form);
    if (type === undefined || callee === undefined) return [];
    const isFrom = ts.isCallExpression(form) && fillFormOf(form) === undefined;
    const args = isFrom ? `${elementSpelling(type)}, ${String(type.size)}` : String(type.size);
    return [{ at: callee.getEnd(), text: `<${args}>`, quotedAfter: callee.getText() }];
  });
}
