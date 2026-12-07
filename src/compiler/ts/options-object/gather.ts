import ts from 'typescript';
import { optionNameOf } from '../option-member.js';
import { declarationOf, type OptionsDeclaration } from './declared.js';
import { NO_BINDINGS, type Bindings, type OptionMember, type OptionsRefusal } from './types.js';

export interface Gathered {
  readonly members: OptionMember[];
  refusal: OptionsRefusal | undefined;
}

export const UTILITY_TYPES: ReadonlySet<string> = new Set([
  'Readonly',
  'Partial',
  'Required',
  'Pick',
  'Omit',
  'Record',
]);

const empty = (): Gathered => ({ members: [], refusal: undefined });

const refused = (refusal: OptionsRefusal): Gathered => ({ members: [], refusal });

function absorb(into: Gathered, from: Gathered): void {
  into.members.push(...from.members);
  into.refusal ??= from.refusal;
}

function keyOf(name: ts.PropertyName): string | undefined {
  return ts.isIdentifier(name) ||
    ts.isStringLiteral(name) ||
    ts.isNumericLiteral(name) ||
    ts.isNoSubstitutionTemplateLiteral(name)
    ? name.text
    : undefined;
}

function elementGathered(element: ts.TypeElement | ts.ClassElement, bindings: Bindings): Gathered {
  if (ts.isSemicolonClassElement(element)) return empty();
  const key = element.name === undefined ? undefined : keyOf(element.name);
  const name = optionNameOf(element);
  if (name !== undefined) {
    const isStatic =
      ts.isPropertyDeclaration(element) &&
      (ts.getCombinedModifierFlags(element) & ts.ModifierFlags.Static) !== 0;
    if (isStatic) return refused({ kind: 'unsupported' });
    const type = (element as { type?: ts.TypeNode }).type;
    return { members: [{ name, member: element, type, bindings }], refusal: undefined };
  }
  const isProperty = ts.isPropertySignature(element) || ts.isPropertyDeclaration(element);
  if (key !== undefined && (isProperty || ts.isMethodSignature(element)))
    return refused({ kind: 'key', key });
  return refused({ kind: 'unsupported' });
}

function bindingsOf(
  declaration: OptionsDeclaration,
  args: readonly ts.TypeNode[] | undefined,
  outer: Bindings,
): Bindings {
  const parameters = declaration.typeParameters ?? [];
  if (parameters.length === 0) return NO_BINDINGS;
  const out = new Map<string, ts.TypeNode>();
  parameters.forEach((parameter, index) => {
    const written = args?.[index];
    const given =
      written !== undefined && ts.isTypeReferenceNode(written) && ts.isIdentifier(written.typeName)
        ? (outer.get(written.typeName.text) ?? written)
        : written;
    const node = given ?? parameter.default;
    if (node !== undefined) out.set(parameter.name.text, node);
  });
  return out;
}

function gatherNamed(
  expression: ts.Node,
  args: readonly ts.TypeNode[] | undefined,
  bindings: Bindings,
  trail: readonly string[],
): Gathered {
  if (!ts.isIdentifier(expression)) return refused({ kind: 'unsupported' });
  const name = expression.text;
  const bound = bindings.get(name);
  if (bound !== undefined) return gatherType(bound, NO_BINDINGS, trail);
  const declaration = declarationOf(expression.getSourceFile(), name);
  if (declaration === undefined)
    return UTILITY_TYPES.has(name) ? refused({ kind: 'unsupported' }) : empty();
  if (trail.includes(name)) return empty();
  const inner = bindingsOf(declaration, args, bindings);
  const next = [...trail, name];
  if (ts.isTypeAliasDeclaration(declaration)) return gatherType(declaration.type, inner, next);
  const out = empty();
  for (const clause of declaration.heritageClauses ?? []) {
    if (clause.token !== ts.SyntaxKind.ExtendsKeyword) continue;
    for (const base of clause.types)
      absorb(out, gatherNamed(base.expression, base.typeArguments, inner, next));
  }
  for (const element of declaration.members as readonly (ts.TypeElement | ts.ClassElement)[])
    absorb(out, elementGathered(element, inner));
  return out;
}

export function gatherType(
  type: ts.TypeNode,
  bindings: Bindings,
  trail: readonly string[],
): Gathered {
  if (ts.isParenthesizedTypeNode(type)) return gatherType(type.type, bindings, trail);
  if (ts.isTypeLiteralNode(type)) {
    const out = empty();
    for (const element of type.members) absorb(out, elementGathered(element, bindings));
    return out;
  }
  if (ts.isIntersectionTypeNode(type)) {
    const out = empty();
    for (const part of type.types) absorb(out, gatherType(part, bindings, trail));
    return out;
  }
  if (ts.isUnionTypeNode(type)) return refused({ kind: 'union' });
  if (ts.isTypeReferenceNode(type))
    return gatherNamed(type.typeName, type.typeArguments, bindings, trail);
  return refused({ kind: 'unsupported' });
}
