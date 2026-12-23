import type {
  ClassDeclaration,
  EnumDeclaration,
  InterfaceDeclaration,
  TypeAliasDeclaration,
  Node,
  SourceFile,
  Statement,
  TypeNode,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isClassLikeDeclaration,
  isEnumDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isLiteralTypeNode,
  isParenthesizedTypeNode,
  isStatement,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { SyntaxKind } from 'typescript/ast';
import { typeKey, type ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { boundTypeArgument, withTypeArguments } from '../../generics.js';
import { literalClassByName } from '../../object-classes/registry.js';
import { optionalInner } from '../../optional.js';
import { mapTsTypeToShaderType } from '../../type-map.js';
import { aliasTargetsOf } from '../../type-map/alias-targets.js';
import { unionMembers } from '../../union/registry.js';
import { isCodeSignature } from '../../syntax/code-signature.js';
import { pushDiag } from '../push-diag.js';

type Fit = 'fits' | 'differs' | 'unknown';

const VALUE_KINDS: ReadonlySet<ShaderType['kind']> = new Set([
  'scalar',
  'f64',
  'vec',
  'vec64',
  'mat',
  'array',
]);

const isNumber = (t: ShaderType): boolean =>
  t.kind === 'f64' || (t.kind === 'scalar' && t.scalar !== 'bool');

const isBoolean = (t: ShaderType): boolean => t.kind === 'scalar' && t.scalar === 'bool';

const holdsOneOf = (t: ShaderType): boolean =>
  t.kind === 'struct' && (unionMembers(t) !== undefined || optionalInner(t) !== undefined);

const isAbsence = (t: TypeNode): boolean =>
  t.kind === SyntaxKind.UndefinedKeyword ||
  (isLiteralTypeNode(t) && t.literal.kind === SyntaxKind.NullKeyword);

const when = (holds: boolean): Fit => (holds ? 'fits' : 'differs');

function fitsType(actual: ShaderType, bound: ShaderType): Fit {
  if (!VALUE_KINDS.has(bound.kind)) return 'unknown';
  if (isNumber(bound)) return when(isNumber(actual));
  if (isBoolean(bound)) return when(isBoolean(actual));
  if (actual.kind !== bound.kind) return 'differs';
  if (actual.kind === 'vec' && bound.kind === 'vec') {
    return when(actual.n === bound.n && actual.elem === bound.elem);
  }
  if (actual.kind === 'vec64' && bound.kind === 'vec64') return when(actual.n === bound.n);
  if (actual.kind === 'mat' && bound.kind === 'mat')
    return when(typeKey(actual) === typeKey(bound));
  if (actual.kind === 'array' && bound.kind === 'array') {
    if (actual.size === undefined || bound.size === undefined || bound.elem.kind === 'array') {
      return 'unknown';
    }
    return actual.size === bound.size ? fitsType(actual.elem, bound.elem) : 'differs';
  }
  return 'unknown';
}

type TypeDeclaration =
  TypeAliasDeclaration | InterfaceDeclaration | ClassDeclaration | EnumDeclaration;

const declaresType = (st: Statement): st is TypeDeclaration =>
  isTypeAliasDeclaration(st) ||
  isInterfaceDeclaration(st) ||
  isClassDeclaration(st) ||
  isEnumDeclaration(st);

const boundNameIsDeclaredType = (sourceFile: SourceFile): boolean =>
  sourceFile.statements.some(
    (st) =>
      declaresType(st) && st.name !== undefined && boundTypeArgument(st.name.text) !== undefined,
  );

function fitsWritten(
  actual: ShaderType,
  bound: TypeNode,
  sourceFile: SourceFile,
  aliases: ReadonlySet<string> = new Set(),
): Fit {
  if (isParenthesizedTypeNode(bound)) {
    return fitsWritten(actual, bound.type, sourceFile, aliases);
  }
  if (bound.kind === SyntaxKind.NumberKeyword) return when(isNumber(actual));
  if (bound.kind === SyntaxKind.BooleanKeyword) return when(isBoolean(actual));
  if (isAbsence(bound)) return 'differs';
  if (isUnionTypeNode(bound)) {
    const each = bound.types.map((t) => fitsWritten(actual, t, sourceFile, aliases));
    if (each.includes('fits')) return 'fits';
    return each.includes('unknown') ? 'unknown' : 'differs';
  }
  if (!isTypeReferenceNode(bound)) return 'unknown';
  if (isIdentifier(bound.typeName) && boundTypeArgument(bound.typeName.text) === undefined) {
    const name = bound.typeName.text;
    const target = aliasTargetsOf(sourceFile).get(name);
    if (target !== undefined) {
      if (aliases.has(name)) return 'unknown';
      return withTypeArguments(undefined, () =>
        fitsWritten(actual, target, sourceFile, new Set([...aliases, name])),
      );
    }
  }
  if (bound.typeArguments !== undefined && boundNameIsDeclaredType(sourceFile)) return 'unknown';
  const type = mapTsTypeToShaderType(bound, sourceFile, []);
  if (type === undefined || holdsOneOf(type)) return 'unknown';
  const isRecord = type.kind === 'array' && bound.typeName.getText() !== 'array';
  return isRecord ? 'unknown' : fitsType(actual, type);
}

const namesOneOf = (at: Node, names: ReadonlySet<string>): boolean =>
  (isIdentifier(at) && names.has(at.text)) ||
  (at.forEachChild((child) => namesOneOf(child, names)) ?? false);

const declaredInside = new WeakMap<SourceFile, ReadonlySet<string>>();

function typesDeclaredInside(sourceFile: SourceFile): ReadonlySet<string> {
  const known = declaredInside.get(sourceFile);
  if (known !== undefined) return known;
  const names = new Set<string>();
  const visit = (at: Node): void => {
    if (isStatement(at) && declaresType(at) && at.parent !== sourceFile) {
      if (at.name !== undefined) names.add(at.name.text);
    }
    at.forEachChild(visit);
  };
  visit(sourceFile);
  declaredInside.set(sourceFile, names);
  return names;
}

function namesScopeAround(constraint: TypeNode, own: readonly TypeParameterDeclaration[]): boolean {
  const outer = new Set(typesDeclaredInside(constraint.getSourceFile()));
  for (let at: Node = constraint.parent.parent.parent; at !== undefined; at = at.parent) {
    if (isCodeSignature(at) || isClassLikeDeclaration(at)) {
      for (const p of at.typeParameters ?? []) outer.add(p.name.text);
    }
  }
  for (const p of own) outer.delete(p.name.text);
  return namesOneOf(constraint, outer);
}

const shownType = (t: ShaderType, sourceFile: SourceFile): string =>
  t.kind === 'struct' && literalClassByName(sourceFile, t.name) !== undefined
    ? 'an object literal'
    : authorTypeText(t);

export function keepsConstraints(
  shown: string,
  parameters: readonly TypeParameterDeclaration[],
  bound: ReadonlyMap<string, ShaderType>,
  settledAt: (parameter: string) => Node | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const unsettled = new Set(
    parameters.map((p) => p.name.text).filter((name) => settledAt(name) === undefined),
  );
  const broken = parameters.find(({ name, constraint }) => {
    const actual = bound.get(name.text);
    if (constraint === undefined || actual === undefined || holdsOneOf(actual)) return false;
    if (namesScopeAround(constraint, parameters)) return false;
    if (namesOneOf(constraint, unsettled)) return false;
    return (
      withTypeArguments(bound, () => fitsWritten(actual, constraint, sourceFile)) === 'differs'
    );
  });
  const at = broken === undefined ? undefined : settledAt(broken.name.text);
  if (broken === undefined || at === undefined) return true;
  const name = broken.name.text;
  pushDiag(
    diagnostics,
    sourceFile,
    at,
    `"${name}" of "${shown}" extends ${broken.constraint!.getText()}, and this call makes it ` +
      `${shownType(bound.get(name)!, sourceFile)}, which does not fit.`,
    TS_CODES.TYPE_MISMATCH,
  );
  return false;
}
