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

function membersOf(struct: Struct): ReadonlySet<string> {
  const out = new Set<string>();
  for (const m of struct.members) {
    if (m.name !== undefined && isShown(m) && isAlways(m)) out.add(m.name.getText());
    if (!ts.isConstructorDeclaration(m)) continue;
    for (const p of m.parameters)
      if (ts.isParameterPropertyDeclaration(p, m) && isShown(p) && isAlways(p))
        out.add(p.name.getText());
  }
  return out;
}

function structWith(
  members: ReadonlySet<string>,
  parameter: Parameter,
  scopes: Scopes,
): string | undefined {
  const found = parameter.getSourceFile().statements.filter((st): st is Struct => {
    if (!ts.isClassDeclaration(st) && !ts.isInterfaceDeclaration(st)) return false;
    if (st.typeParameters !== undefined || st.name === undefined) return false;
    if (!sameFile(st.name, parameter)) return false;
    const own = membersOf(st);
    return [...members].every((m) => own.has(m));
  });
  const [only, second] = found;
  if (only?.name === undefined || second !== undefined) return undefined;
  return declarationAt(scopes, only.name.text, parameter, 'type') === only
    ? writtenName(only.name)
    : undefined;
}

const COMPONENTS = /^(?:[xyzw]{1,4}|[rgba]{1,4})$/;

function exampleField(member: ts.Identifier): string | undefined {
  const { parent } = member;
  const read = ts.isPropertyAccessExpression(parent) ? parent : undefined;
  const user = read?.parent;
  const goesOn =
    read !== undefined &&
    user !== undefined &&
    (ts.isPropertyAccessExpression(user) || ts.isElementAccessExpression(user)) &&
    user.expression === read;
  if (goesOn) return undefined;
  if (user !== undefined && ts.isCallExpression(user) && user.expression === read)
    return user.arguments.length === 0 ? `${member.text}(): f32` : undefined;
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
  const struct = structWith(new Set(reads.map((m) => m.text)), parameter, scopes);
  if (struct !== undefined) return `Write ${written(parameter, struct)}.`;
  const fields = new Set(reads.map(exampleField));
  if (fields.has(undefined))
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
