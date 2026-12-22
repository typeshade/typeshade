import ts from 'typescript';
import type { ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { inferFrom, typeSuffix } from '../../generics.js';
import { isImplicitParameter, widthsOfImplicitParameters } from '../../implicit-parameters.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { mapTsTypeToShaderType } from '../../type-map.js';
import { functionTypeOf } from '../function-types.js';
import { pushDiag } from '../function.js';
import { keepsConstraints } from './type-constraints.js';

type HandedTypes = ReadonlyMap<
  number,
  { readonly params: readonly ShaderType[]; readonly ret: ShaderType }
>;

export function arrayLengthParameters(decl: ts.FunctionDeclaration): ts.TypeParameterDeclaration[] {
  const used = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (
      ts.isTypeReferenceNode(node) &&
      ts.isIdentifier(node.typeName) &&
      node.typeName.text === 'array'
    ) {
      const length = node.typeArguments?.[1];
      if (
        length !== undefined &&
        ts.isTypeReferenceNode(length) &&
        ts.isIdentifier(length.typeName)
      )
        used.add(length.typeName.text);
    }
    ts.forEachChild(node, visit);
  };
  for (const parameter of decl.parameters) if (parameter.type !== undefined) visit(parameter.type);
  if (decl.type !== undefined) visit(decl.type);
  return decl.typeParameters?.filter((parameter) => used.has(parameter.name.text)) ?? [];
}

function readTypeArguments(
  decl: ts.SignatureDeclaration,
  order: readonly string[],
  node: ts.CallExpression,
  argTypes: readonly (ShaderType | undefined)[],
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  named: HandedTypes,
  shown: string,
): Map<string, ShaderType> | undefined {
  if (order.length === 0) return new Map();
  const out = new Map<string, ShaderType>();
  const written = node.typeArguments ?? [];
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
      if (fnType.type.kind !== ts.SyntaxKind.VoidKeyword) {
        inferFrom(fnType.type, handed.ret, names, out);
      }
      continue;
    }
    const actual = argTypes[i];
    if (p.type === undefined || actual === undefined || isImplicitParameter(p)) continue;
    inferFrom(p.type, actual, names, out);
  }
  widthsOfImplicitParameters(decl, node.arguments, argTypes, out);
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

function mentions(type: ts.Node | undefined, parameter: string): boolean {
  if (type === undefined) return false;
  if (ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName)) {
    if (type.typeName.text === parameter) return true;
  }
  return ts.forEachChild(type, (child) => mentions(child, parameter)) ?? false;
}

export function typeArgumentsFor(
  decl: ts.SignatureDeclaration,
  order: readonly string[],
  node: ts.CallExpression,
  argTypes: readonly (ShaderType | undefined)[],
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  named: HandedTypes = new Map(),
  shown: string = decl.name !== undefined && ts.isIdentifier(decl.name)
    ? decl.name.text
    : 'this function',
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
  const settledAt = (parameter: string): ts.Node | undefined => {
    const written = node.typeArguments?.[order.indexOf(parameter)];
    if (written !== undefined) return written;
    const by = decl.parameters.filter((p) => mentions(p.type, parameter));
    const callback = by.some((p) => functionTypeOf(p.type) !== undefined);
    return callback || by[0] === undefined
      ? undefined
      : node.arguments[decl.parameters.indexOf(by[0])];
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
