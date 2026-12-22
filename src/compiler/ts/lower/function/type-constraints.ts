import ts from 'typescript';
import type { ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { boundTypeArgument, withTypeArguments } from '../../generics.js';
import { literalClassByName } from '../../object-classes/registry.js';
import { optionalInner } from '../../optional.js';
import { mapTsTypeToShaderType } from '../../type-map.js';
import { aliasTargetsOf } from '../../type-map/alias-targets.js';
import { unionMembers } from '../../union/registry.js';
import { pushDiag } from '../push-diag.js';
import { declaredMembers } from './declared-members.js';

type Fit = 'fits' | 'differs' | 'unknown';

const VALUE_KINDS: ReadonlySet<ShaderType['kind']> = new Set([
  'scalar',
  'f64',
  'vec',
  'mat',
  'array',
]);

const isNumber = (t: ShaderType): boolean =>
  t.kind === 'f64' || (t.kind === 'scalar' && t.scalar !== 'bool');

const isBoolean = (t: ShaderType): boolean => t.kind === 'scalar' && t.scalar === 'bool';

const holdsOneOf = (t: ShaderType): boolean =>
  t.kind === 'struct' && (unionMembers(t) !== undefined || optionalInner(t) !== undefined);

const isAbsence = (t: ts.TypeNode): boolean =>
  t.kind === ts.SyntaxKind.UndefinedKeyword ||
  (ts.isLiteralTypeNode(t) && t.literal.kind === ts.SyntaxKind.NullKeyword);

const when = (holds: boolean): Fit => (holds ? 'fits' : 'differs');

const SWIZZLE = /^[xyzwrgba]{1,4}$/;

function hasMember(actual: ShaderType, name: string, sourceFile: ts.SourceFile): Fit {
  if (name in Object.prototype) return 'unknown';
  switch (actual.kind) {
    case 'struct': {
      const has = declaredMembers(actual.name, false, sourceFile);
      return has === undefined || has.has(name) ? 'unknown' : 'differs';
    }
    case 'vec':
      return SWIZZLE.test(name) || name === 'length' ? 'unknown' : 'differs';
    case 'array':
      return name in Array.prototype ? 'unknown' : 'differs';
    case 'scalar':
    case 'f64':
      return name in Number.prototype ? 'unknown' : 'differs';
    case 'mat':
      return name === 'length' ? 'unknown' : 'differs';
    default:
      return 'unknown';
  }
}

function fitsObject(
  actual: ShaderType,
  bound: string | ts.TypeLiteralNode,
  sourceFile: ts.SourceFile,
): Fit {
  const needs = [...(declaredMembers(bound, true, sourceFile) ?? [])];
  return needs.some((name) => hasMember(actual, name, sourceFile) === 'differs')
    ? 'differs'
    : 'unknown';
}

function fitsType(actual: ShaderType, bound: ShaderType, sourceFile: ts.SourceFile): Fit {
  if (bound.kind === 'struct') return fitsObject(actual, bound.name, sourceFile);
  if (!VALUE_KINDS.has(bound.kind)) return 'unknown';
  if (isNumber(bound)) return when(isNumber(actual));
  if (isBoolean(bound)) return when(isBoolean(actual));
  if (actual.kind !== bound.kind) return 'differs';
  if (actual.kind === 'vec' && bound.kind === 'vec') {
    return when(actual.n === bound.n && actual.elem === bound.elem);
  }
  if (actual.kind === 'mat' && bound.kind === 'mat') {
    return when(actual.cols === bound.cols && actual.rows === bound.rows);
  }
  if (actual.kind === 'array' && bound.kind === 'array') {
    if (actual.size === undefined || bound.size === undefined) return 'unknown';
    return actual.size === bound.size ? fitsType(actual.elem, bound.elem, sourceFile) : 'differs';
  }
  return 'unknown';
}

const declaresType = (st: ts.Statement): st is ts.DeclarationStatement =>
  ts.isTypeAliasDeclaration(st) ||
  ts.isInterfaceDeclaration(st) ||
  ts.isClassDeclaration(st) ||
  ts.isEnumDeclaration(st);

const boundNameIsDeclaredType = (sourceFile: ts.SourceFile): boolean =>
  sourceFile.statements.some(
    (st) =>
      declaresType(st) &&
      st.name !== undefined &&
      ts.isIdentifier(st.name) &&
      boundTypeArgument(st.name.text) !== undefined,
  );

function fitsWritten(
  actual: ShaderType,
  bound: ts.TypeNode,
  sourceFile: ts.SourceFile,
  aliases: ReadonlySet<string> = new Set(),
): Fit {
  if (ts.isParenthesizedTypeNode(bound)) {
    return fitsWritten(actual, bound.type, sourceFile, aliases);
  }
  if (bound.kind === ts.SyntaxKind.NumberKeyword) return when(isNumber(actual));
  if (bound.kind === ts.SyntaxKind.BooleanKeyword) return when(isBoolean(actual));
  if (isAbsence(bound)) return 'differs';
  if (ts.isTypeLiteralNode(bound)) return fitsObject(actual, bound, sourceFile);
  if (ts.isUnionTypeNode(bound)) {
    const each = bound.types.map((t) => fitsWritten(actual, t, sourceFile, aliases));
    if (each.includes('fits')) return 'fits';
    return each.includes('unknown') ? 'unknown' : 'differs';
  }
  if (!ts.isTypeReferenceNode(bound)) return 'unknown';
  if (ts.isIdentifier(bound.typeName) && boundTypeArgument(bound.typeName.text) === undefined) {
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
  return type === undefined || holdsOneOf(type) ? 'unknown' : fitsType(actual, type, sourceFile);
}

function namesOuterTypeParameter(
  constraint: ts.TypeNode,
  own: readonly ts.TypeParameterDeclaration[],
): boolean {
  const outer = new Set<string>();
  for (let at: ts.Node = constraint.parent.parent.parent; at !== undefined; at = at.parent) {
    if (!ts.isFunctionLike(at) && !ts.isClassLike(at)) continue;
    for (const p of at.typeParameters ?? []) outer.add(p.name.text);
  }
  for (const p of own) outer.delete(p.name.text);
  const names = (at: ts.Node): boolean =>
    (ts.isIdentifier(at) && outer.has(at.text)) || (ts.forEachChild(at, names) ?? false);
  return names(constraint);
}

const shownType = (t: ShaderType, sourceFile: ts.SourceFile): string =>
  t.kind === 'struct' && literalClassByName(sourceFile, t.name) !== undefined
    ? 'an object literal'
    : authorTypeText(t);

export function keepsConstraints(
  shown: string,
  parameters: readonly ts.TypeParameterDeclaration[],
  bound: ReadonlyMap<string, ShaderType>,
  whereSettled: (parameter: string) => ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const broken = parameters.find(({ name, constraint }) => {
    const actual = bound.get(name.text);
    if (constraint === undefined || actual === undefined || holdsOneOf(actual)) return false;
    if (namesOuterTypeParameter(constraint, parameters)) return false;
    return (
      withTypeArguments(bound, () => fitsWritten(actual, constraint, sourceFile)) === 'differs'
    );
  });
  if (broken === undefined) return true;
  const name = broken.name.text;
  pushDiag(
    diagnostics,
    sourceFile,
    whereSettled(name),
    `"${name}" of "${shown}" extends ${broken.constraint!.getText()}, and this call makes it ` +
      `${shownType(bound.get(name)!, sourceFile)}, which does not fit.`,
    TS_CODES.TYPE_MISMATCH,
  );
  return false;
}
