import ts from 'typescript';
import { sameFile, writtenName, writtenText } from '../written-context.js';
import { withoutParens, type Constraints } from './constraints.js';
import { declarationAt, type Scopes } from './scopes.js';

type Parameter = ts.TypeParameterDeclaration;
type Struct = ts.ClassDeclaration | ts.InterfaceDeclaration;

const HIDDEN = ts.ModifierFlags.Static | ts.ModifierFlags.Private | ts.ModifierFlags.Protected;

const isShown = (n: ts.Declaration): boolean => (ts.getCombinedModifierFlags(n) & HIDDEN) === 0;

const isAlways = (n: ts.Node): boolean =>
  (n as { readonly questionToken?: ts.Node }).questionToken === undefined;

interface Read {
  readonly name: string;
  readonly isCalled: boolean;
}

function has(struct: Struct, { name, isCalled }: Read): boolean {
  return struct.members.some((m) => {
    if (ts.isConstructorDeclaration(m))
      return (
        !isCalled &&
        m.parameters.some(
          (p) =>
            ts.isParameterPropertyDeclaration(p, m) &&
            p.name.getText() === name &&
            isShown(p) &&
            isAlways(p),
        )
      );
    const isMethod = ts.isMethodDeclaration(m) || ts.isMethodSignature(m);
    return m.name?.getText() === name && isMethod === isCalled && isShown(m) && isAlways(m);
  });
}

function structWith(
  reads: readonly Read[],
  parameter: Parameter,
  scopes: Scopes,
): string | undefined {
  const found = parameter.getSourceFile().statements.filter((st): st is Struct => {
    if (!ts.isClassDeclaration(st) && !ts.isInterfaceDeclaration(st)) return false;
    if (st.typeParameters !== undefined || st.name === undefined) return false;
    return sameFile(st.name, parameter) && reads.every((read) => has(st, read));
  });
  const [only, second] = found;
  if (only?.name === undefined || second !== undefined) return undefined;
  return declarationAt(scopes, only.name.text, parameter, 'type') === only
    ? writtenName(only.name)
    : undefined;
}

const COMPONENTS = /^(?:[xyzw]{1,4}|[rgba]{1,4})$/;

const isObjectOf = (user: ts.Node, e: ts.Node): boolean =>
  (ts.isPropertyAccessExpression(user) ||
    ts.isElementAccessExpression(user) ||
    ts.isCallExpression(user)) &&
  user.expression === e;

function resultUsed(e: ts.Node): boolean {
  let at = e;
  while (ts.isParenthesizedExpression(at.parent) || ts.isNonNullExpression(at.parent))
    at = at.parent;
  return isObjectOf(at.parent, at);
}

const isCalled = (member: ts.Identifier): boolean =>
  ts.isPropertyAccessExpression(member.parent) &&
  ts.isCallExpression(member.parent.parent) &&
  member.parent.parent.expression === member.parent;

function exampleField(member: ts.Identifier): string | undefined {
  const { parent } = member;
  if (isCalled(member)) {
    const call = parent.parent as ts.CallExpression;
    return call.arguments.length === 0 && !resultUsed(call) ? `${member.text}(): f32` : undefined;
  }
  if (ts.isPropertyAccessExpression(parent) && resultUsed(parent)) return undefined;
  if (ts.isBindingElement(parent) && !ts.isIdentifier(parent.name)) return undefined;
  const width = COMPONENTS.test(member.text) ? member.text.length : 1;
  return `${member.text}: ${width === 1 ? 'f32' : `vec${String(width)}`}`;
}

const written = (parameter: Parameter, constraint: string): string => {
  const rest = parameter.default === undefined ? undefined : writtenText(parameter.default);
  return rest === constraint
    ? `<${parameter.name.text} extends ${constraint} = ${rest}>`
    : `<${parameter.name.text} extends ${constraint}>`;
};

export function constraintToWrite(
  parameter: Parameter,
  reads: readonly ts.Identifier[],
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
  const rest = parameter.default === undefined ? '' : ` = ${writtenText(parameter.default)}`;
  const kept =
    ts.isUnionTypeNode(constraint) || ts.isIntersectionTypeNode(constraint)
      ? constraint.types.filter((t) => parameterNamed(t) === undefined).map(writtenText)
      : [];
  const bound = kept.join(ts.isUnionTypeNode(constraint) ? ' | ' : ' & ');
  return `<${parameter.name.text}${bound === '' ? '' : ` extends ${bound}`}${rest}>`;
}
