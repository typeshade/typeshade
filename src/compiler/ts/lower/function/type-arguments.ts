import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  Identifier,
  Node,
  SignatureDeclaration,
  SourceFile,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isCallExpression,
  isFunctionDeclaration,
  isIdentifier,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText } from '../../context.js';
import { inferFrom } from '../../generics.js';
import { isImplicitParameter, widthsOfImplicitParameters } from '../../implicit-parameters.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { mapTsTypeToShaderType } from '../../type-map.js';
import { functionTypeOf } from '../function-types.js';
import { pushDiag } from '../push-diag.js';
import { getNameOfDeclaration } from 'typescript/ast/utils';
import { argumentSitesOf } from '../../syntax/written-arguments.js';
import { declaredFunctionName, type DeclaredFunction } from '../declared-function.js';
import { stageCallOfFunction } from '../../stage-call.js';
import { keepsConstraints } from './type-constraints.js';

type HandedTypes = ReadonlyMap<
  number,
  { readonly params: readonly ShaderType[]; readonly ret: ShaderType }
>;

export function arrayLengthParameters(decl: DeclaredFunction): TypeParameterDeclaration[] {
  const used = new Set<string>();
  const visit = (node: Node): void => {
    if (
      isTypeReferenceNode(node) &&
      isIdentifier(node.typeName) &&
      node.typeName.text === 'array'
    ) {
      const length = node.typeArguments?.[1];
      if (length !== undefined && isTypeReferenceNode(length) && isIdentifier(length.typeName))
        used.add(length.typeName.text);
    }
    node.forEachChild(visit);
  };
  for (const parameter of decl.parameters) if (parameter.type !== undefined) visit(parameter.type);
  if (decl.type !== undefined) visit(decl.type);
  return decl.typeParameters?.filter((parameter) => used.has(parameter.name.text)) ?? [];
}

const namedBy = (name: Node | undefined): Identifier | undefined =>
  name !== undefined && isIdentifier(name) ? name : undefined;

function shownName(decl: SignatureDeclaration): string {
  const held =
    isFunctionDeclaration(decl) || stageCallOfFunction(decl) !== undefined
      ? declaredFunctionName(decl as DeclaredFunction)
      : namedBy(getNameOfDeclaration(decl));
  return held?.text ?? 'this function';
}

function readTypeArguments(
  decl: SignatureDeclaration,
  order: readonly string[],
  node: Expression,
  argTypes: readonly (ShaderType | undefined)[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  named: HandedTypes,
  shown: string,
): Map<string, ShaderType> | undefined {
  if (order.length === 0) return new Map();
  const out = new Map<string, ShaderType>();
  const written = isCallExpression(node) ? (node.typeArguments ?? []) : [];
  if (written.length > 0) {
    if (written.length !== order.length) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"${shown}" takes ${String(order.length)} type argument(s), got ${String(written.length)}.`,
        TS_CODES.ARITY_MISMATCH,
      );
      return undefined;
    }
    for (const [i, typeNode] of written.entries()) {
      const mapped = mapTsTypeToShaderType(typeNode, sourceFile, diagnostics);
      if (!mapped) return undefined;
      out.set(order[i]!, mapped);
    }
    return out;
  }
  const names = new Set(order);
  for (const [i, p] of decl.parameters.entries()) {
    const fnType = functionTypeOf(p.type);
    const handed = named.get(i);
    if (fnType !== undefined) {
      if (handed === undefined) continue;
      fnType.parameters.forEach((fp, j) => {
        const actual = handed.params[j];
        if (fp.type !== undefined && actual !== undefined) inferFrom(fp.type, actual, names, out);
      });
      if (fnType.type.kind !== SyntaxKind.VoidKeyword) {
        inferFrom(fnType.type, handed.ret, names, out);
      }
      continue;
    }
    const actual = argTypes[i];
    if (p.type === undefined || actual === undefined || isImplicitParameter(p)) continue;
    inferFrom(p.type, actual, names, out);
  }
  widthsOfImplicitParameters(decl, argumentSitesOf(node, argTypes.length), argTypes, out);
  const missing = order.filter((n) => !out.has(n));
  if (missing.length > 0) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `This call does not say what ${missing.map((n) => `"${n}"`).join(' and ')} ` +
        `${missing.length === 1 ? 'is' : 'are'} in "${shown}". A type argument is read off an ` +
        `argument whose parameter is written as it, or as array<it, N>; write it instead, as ` +
        `"${shown}<${order.map((n) => (out.get(n) === undefined ? 'f32' : authorTypeText(out.get(n)!))).join(', ')}>(…)".`,
      TS_CODES.UNKNOWN_TYPE,
    );
    return undefined;
  }
  return out;
}

function mentions(type: Node | undefined, parameter: string): boolean {
  if (type === undefined) return false;
  if (isTypeReferenceNode(type) && isIdentifier(type.typeName)) {
    if (type.typeName.text === parameter) return true;
  }
  return type.forEachChild((child) => mentions(child, parameter)) ?? false;
}

export function typeArgumentsFor(
  decl: SignatureDeclaration,
  order: readonly string[],
  node: Expression,
  argTypes: readonly (ShaderType | undefined)[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  named: HandedTypes = new Map(),
  shown: string = shownName(decl),
): Map<string, ShaderType> | undefined {
  const bound = readTypeArguments(
    decl,
    order,
    node,
    argTypes,
    sourceFile,
    diagnostics,
    named,
    shown,
  );
  if (bound === undefined) return undefined;
  const settledAt = (parameter: string): Node | undefined => {
    const written = isCallExpression(node)
      ? node.typeArguments?.[order.indexOf(parameter)]
      : undefined;
    if (written !== undefined) return written;
    const by = decl.parameters.filter((p) => mentions(p.type, parameter));
    const callback = by.some((p) => functionTypeOf(p.type) !== undefined);
    return callback || by[0] === undefined
      ? undefined
      : argumentSitesOf(node, argTypes.length)[decl.parameters.indexOf(by[0])];
  };
  const kept = keepsConstraints(
    shown,
    decl.typeParameters ?? [],
    bound,
    settledAt,
    sourceFile,
    diagnostics,
  );
  return kept ? bound : undefined;
}
