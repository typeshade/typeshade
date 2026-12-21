import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile, TypeParameterDeclaration } from 'typescript/ast';
import { isCallExpression, isIdentifier, isTypeReferenceNode } from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { inferFrom, typeSuffix } from '../../generics.js';
import { isImplicitParameter, widthsOfImplicitParameters } from '../../implicit-parameters.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { mapTsTypeToShaderType } from '../../type-map.js';
import { functionTypeOf } from '../function-types.js';
import { pushDiag } from '../push-diag.js';
import { argumentSitesOf } from '../../syntax/written-arguments.js';
import { declaredFunctionName, type DeclaredFunction } from '../declared-function.js';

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

export function typeArgumentsFor(
  decl: DeclaredFunction,
  order: readonly string[],
  node: Expression,
  argTypes: readonly (ShaderType | undefined)[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  named: ReadonlyMap<
    number,
    { readonly params: readonly ShaderType[]; readonly ret: ShaderType }
  > = new Map(),
): Map<string, ShaderType> | undefined {
  if (order.length === 0) return new Map();
  const shown = declaredFunctionName(decl)?.text ?? 'this function';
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
        `"${shown}<${order.map((n) => (out.get(n) === undefined ? 'f32' : typeSuffix(out.get(n)!))).join(', ')}>(…)".`,
      TS_CODES.UNKNOWN_TYPE,
    );
    return undefined;
  }
  return out;
}
