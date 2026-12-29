import { SWIZZLE_NAME } from '../../../core/ir/lanes.js';
import { ModifierFlags } from 'typescript/ast';
import type {
  CallExpression,
  ClassDeclaration,
  Declaration,
  Identifier,
  InterfaceDeclaration,
  Node,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isBindingElement,
  isCallExpression,
  isClassDeclaration,
  isConstructorDeclaration,
  isElementAccessExpression,
  isIdentifier,
  isInterfaceDeclaration,
  isIntersectionTypeNode,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isNonNullExpression,
  isParameterPropertyDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { getCombinedModifierFlags } from 'typescript/ast/utils';
import { declaredNameOf } from '../syntax/declared-name.js';
import { isOptional } from './optional-member.js';
import { sameFile, writtenName, writtenText } from '../written-context.js';
import { withoutParens, type Constraints } from './constraints.js';
import { declarationAt, type Scopes } from './scopes.js';

type Parameter = TypeParameterDeclaration;
type Struct = ClassDeclaration | InterfaceDeclaration;

const HIDDEN = ModifierFlags.Static | ModifierFlags.Private | ModifierFlags.Protected;

const isShown = (n: Declaration): boolean => (getCombinedModifierFlags(n) & HIDDEN) === 0;

interface Read {
  readonly name: string;
  readonly isCalled: boolean;
}

function has(struct: Struct, { name, isCalled }: Read): boolean {
  return struct.members.some((m) => {
    if (isConstructorDeclaration(m))
      return (
        !isCalled &&
        m.parameters.some(
          (p) =>
            isParameterPropertyDeclaration(p, m) &&
            p.name.getText() === name &&
            isShown(p) &&
            !isOptional(p),
        )
      );
    const isMethod = isMethodDeclaration(m) || isMethodSignatureDeclaration(m);
    return (
      declaredNameOf(m)?.getText() === name && isMethod === isCalled && isShown(m) && !isOptional(m)
    );
  });
}

function structWith(
  reads: readonly Read[],
  parameter: Parameter,
  scopes: Scopes,
): string | undefined {
  const found = parameter.getSourceFile().statements.filter((st): st is Struct => {
    if (!isClassDeclaration(st) && !isInterfaceDeclaration(st)) return false;
    if (st.typeParameters !== undefined || st.name === undefined) return false;
    return sameFile(st.name, parameter) && reads.every((read) => has(st, read));
  });
  const [only, second] = found;
  if (only?.name === undefined || second !== undefined) return undefined;
  return declarationAt(scopes, only.name.text, parameter, 'type') === only
    ? writtenName(only.name)
    : undefined;
}

const isObjectOf = (user: Node, e: Node): boolean =>
  (isPropertyAccessExpression(user) || isElementAccessExpression(user) || isCallExpression(user)) &&
  user.expression === e;

function resultUsed(e: Node): boolean {
  let at = e;
  while (isParenthesizedExpression(at.parent) || isNonNullExpression(at.parent)) at = at.parent;
  return isObjectOf(at.parent, at);
}

const isCalled = (member: Identifier): boolean =>
  isPropertyAccessExpression(member.parent) &&
  isCallExpression(member.parent.parent) &&
  member.parent.parent.expression === member.parent;

function exampleField(member: Identifier): string | undefined {
  const { parent } = member;
  if (isCalled(member)) {
    const call = parent.parent as CallExpression;
    return call.arguments.length === 0 && !resultUsed(call) ? `${member.text}(): f32` : undefined;
  }
  if (isPropertyAccessExpression(parent) && resultUsed(parent)) return undefined;
  if (isBindingElement(parent) && parent.name && !isIdentifier(parent.name)) return undefined;
  const width = SWIZZLE_NAME.test(member.text) ? member.text.length : 1;
  return `${member.text}: ${width === 1 ? 'f32' : `vec${String(width)}`}`;
}

const written = (parameter: Parameter, constraint: string): string => {
  const rest = parameter.defaultType === undefined ? undefined : writtenText(parameter.defaultType);
  return rest === constraint
    ? `<${parameter.name.text} extends ${constraint} = ${rest}>`
    : `<${parameter.name.text} extends ${constraint}>`;
};

export function constraintToWrite(
  parameter: Parameter,
  reads: readonly Identifier[],
  scopes: Scopes,
): string {
  const read = reads.map((m) => ({ name: m.text, isCalled: isCalled(m) }));
  const struct = structWith(read, parameter, scopes);
  if (struct !== undefined) return `Write ${written(parameter, struct)}.`;
  const fields = new Set(reads.map(exampleField));
  const names = new Set(reads.map((m) => m.text));
  if (fields.has(undefined) || fields.size > names.size)
    return `Declare a class or an interface that has it, and write that as the constraint.`;
  const shape = `{ ${[...fields].join('; ')} }`;
  return `Write a constraint that has it, for example ${written(parameter, shape)}.`;
}

export function withoutTheCircle(parameter: Parameter, { parameterNamed }: Constraints): string {
  const constraint = withoutParens(parameter.constraint!);
  const rest =
    parameter.defaultType === undefined ? '' : ` = ${writtenText(parameter.defaultType)}`;
  const kept =
    isUnionTypeNode(constraint) || isIntersectionTypeNode(constraint)
      ? constraint.types.filter((t) => parameterNamed(t) === undefined).map(writtenText)
      : [];
  const bound = kept.join(isUnionTypeNode(constraint) ? ' | ' : ' & ');
  return `<${parameter.name.text}${bound === '' ? '' : ` extends ${bound}`}${rest}>`;
}
