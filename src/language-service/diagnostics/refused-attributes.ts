import type { Declaration, Decorator, Node, SourceFile, TypeReferenceNode } from 'typescript/ast';
import {
  canHaveDecorators,
  isArrowFunction,
  isCallExpression,
  isDecorator,
  isFunctionExpression,
  isIdentifier,
  isObjectLiteralExpression,
  isParameterDeclaration,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeNode,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import type { TsCompilerDiagnostic } from '../../compiler/ts/source-file.js';
import { TS_CODES } from '../../compiler/ts/codes.js';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { DECORATOR_REFUSALS, METHOD_DECORATOR_REFUSAL } from './refusal-tables.js';
import { spanOfNode, within } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';
import { CALL_CODES } from './code-sets.js';
import { STAGE_CALLEES } from '../../compiler/ts/stage-call.js';
import { fileDeclaresType } from '../../compiler/ts/type-map.js';
import { QUALIFIER_DECORATORS } from '../../compiler/ts/decorated-form.js';

export function isAboutRefusedStageCall(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  if (typeof diagnostic.code !== 'number') return false;
  const code = diagnostic.code;
  return compilerErrors.some((error) => {
    if (error.code !== TS_CODES.ATTRIBUTE_NAME) return false;
    const callee = nodeAtPosition(context.sourceFile, error.span.start);
    const call = callee.parent;
    if (
      !isIdentifier(callee) ||
      !(STAGE_CALLEES as readonly string[]).includes(callee.text) ||
      !isCallExpression(call) ||
      call.expression !== callee ||
      isDecorator(call.parent)
    ) {
      return false;
    }
    if (within(diagnostic.span, error.span)) return true;
    const declared = isVariableDeclaration(call.parent) ? call.parent.name : undefined;
    if (declared !== undefined && within(diagnostic.span, spanOfNode(declared, context.sourceFile)))
      return true;
    if (!CALL_CODES.has(code) || !within(diagnostic.span, spanOfNode(call, context.sourceFile)))
      return false;
    return !call.arguments.some(
      (arg) =>
        (isFunctionExpression(arg) || isArrowFunction(arg)) &&
        within(diagnostic.span, spanOfNode(arg.body, context.sourceFile)),
    );
  });
}

export function isInRefusedDecorator(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  const refused = (decorator: Decorator, codes: ReadonlySet<string>): boolean => {
    const span = spanOfNode(decorator, context.sourceFile);
    return compilerErrors.some(
      (error) =>
        codes.has(String(error.code)) &&
        error.span.start === span.start &&
        error.span.length === span.length,
    );
  };
  if (diagnostic.code === 2318 && diagnostic.message.includes("'TypedPropertyDescriptor'")) {
    return compilerErrors.some((error) => {
      if (error.code !== TS_CODES.CLASS_MEMBER) return false;
      let node: Node | undefined = nodeAtPosition(context.sourceFile, error.span.start);
      while (node !== undefined && !isDecorator(node)) node = node.parent;
      return node !== undefined && refused(node, METHOD_DECORATOR_REFUSAL);
    });
  }
  let node: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  while (node !== undefined && !isDecorator(node)) node = node.parent;
  if (node === undefined) return false;
  if (refused(node, DECORATOR_REFUSALS)) return true;
  const declaration = node.parent;
  const siblings = canHaveDecorators(declaration)
    ? (declaration.modifiers?.filter(isDecorator) ?? [])
    : [];
  return siblings.some((d) => refused(d, METHOD_DECORATOR_REFUSAL));
}

export function isRemovedQualifierTypeName(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  if (diagnostic.code !== 2304 && diagnostic.code !== 2552) return false;
  const node = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  if (!isIdentifier(node) || !QUALIFIER_DECORATORS.has(node.text)) return false;
  if (!isTypeReferenceNode(node.parent) || node.parent.typeName !== node) return false;
  return compilerErrors.some(
    (error) => error.code === TS_CODES.ATTRIBUTE_NAME && within(diagnostic.span, error.span),
  );
}

const OPTION_REFUSAL_CODES: ReadonlySet<string> = new Set([
  TS_CODES.ATTRIBUTE_NAME,
  TS_CODES.STRUCT_FIELD,
  TS_CODES.FUNCTION_SHAPE,
]);

function refusesLocationOptions(
  context: DiagnosticFilterContext,
  node: TypeReferenceNode,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  if (!isIdentifier(node.typeName) || node.typeName.text !== 'location') return false;
  const options = node.typeArguments?.[2];
  if (options === undefined || fileDeclaresType(node, 'location', context.sourceFile)) return false;
  const optionsSpan = spanOfNode(options, context.sourceFile);
  if (!within(diagnostic.span, optionsSpan)) return false;
  const declaration = spanOfNode(node.parent, context.sourceFile);
  const alias = isTypeAliasDeclaration(node.parent) ? node.parent.name.text : undefined;
  return compilerErrors.some(
    (error) =>
      OPTION_REFUSAL_CODES.has(String(error.code)) &&
      error.uri === diagnostic.uri &&
      (within(error.span, optionsSpan) ||
        (error.span.start === declaration.start && error.span.length === declaration.length) ||
        (alias !== undefined && isFieldTypedAs(context, error, alias))),
  );
}

function isFieldTypedAs(
  context: DiagnosticFilterContext,
  error: TypeshadeDiagnostic,
  alias: string,
): boolean {
  const field = nodeAtPosition(context.sourceFile, error.span.start).parent;
  return (
    field !== undefined &&
    isPropertySignatureDeclaration(field) &&
    field.type !== undefined &&
    isTypeReferenceNode(field.type) &&
    isIdentifier(field.type.typeName) &&
    field.type.typeName.text === alias &&
    spanOfNode(field, context.sourceFile).start === error.span.start
  );
}

export function isAboutRefusedIoArgument(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  if (diagnostic.code !== 2344) return false;
  let node: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  while (node !== undefined) {
    if (
      isTypeReferenceNode(node) &&
      refusesLocationOptions(context, node, diagnostic, compilerErrors)
    )
      return true;
    if (isTypeReferenceNode(node) && isIdentifier(node.typeName)) {
      const code =
        node.typeName.text === 'builtin'
          ? TS_CODES.BUILTIN_NAME
          : node.typeName.text === 'location'
            ? TS_CODES.ATTRIBUTE_NAME
            : undefined;
      const first = node.typeArguments?.[0];
      if (
        code !== undefined &&
        first !== undefined &&
        within(diagnostic.span, spanOfNode(first, context.sourceFile))
      ) {
        const span = spanOfNode(node, context.sourceFile);
        const nameSpan = spanOfNode(first, context.sourceFile);
        const ownName = fileDeclaresType(node, node.typeName.text, context.sourceFile);
        if (
          compilerErrors.some(
            (error) =>
              error.code === code &&
              ((error.span.start === span.start && error.span.length === span.length) ||
                (code === TS_CODES.BUILTIN_NAME &&
                  !ownName &&
                  error.span.start === nameSpan.start &&
                  error.span.length === nameSpan.length)),
          )
        )
          return true;
      }
    }
    node = node.parent;
  }
  return false;
}

export function refusedBuiltinDeclarations(
  sourceFile: SourceFile,
  compilerErrors: readonly TypeshadeDiagnostic[],
): Node[] {
  const out: Node[] = [];
  for (const error of compilerErrors) {
    if (error.code !== TS_CODES.TYPE_MISMATCH && error.code !== TS_CODES.BUILTIN_NAME) continue;
    let node: Node | undefined = nodeAtPosition(sourceFile, error.span.start);
    while (node !== undefined && !isTypeReferenceNode(node)) node = node.parent;
    if (
      node === undefined ||
      !isIdentifier(node.typeName) ||
      node.typeName.text !== 'builtin' ||
      fileDeclaresType(node, 'builtin', sourceFile)
    )
      continue;
    const second = node.typeArguments?.[1];
    if (second !== undefined && !isTypeLiteralNode(second)) continue;
    const declaration = node.parent;
    if (
      isParameterDeclaration(declaration) ||
      isPropertySignatureDeclaration(declaration) ||
      isPropertyDeclaration(declaration)
    )
      out.push(declaration);
  }
  return out;
}

export function isAboutRefusedBuiltinValue(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  refused: readonly Node[],
  imported: readonly TsCompilerDiagnostic[],
): boolean {
  const checker = context.checker;
  if ((refused.length === 0 && imported.length === 0) || checker === undefined) return false;
  if (!diagnostic.message.includes("'never'")) return false;
  const end = diagnostic.span.start + diagnostic.span.length;
  let found = false;
  const refusedElsewhere = (d: Declaration): boolean => {
    if (
      !isPropertySignatureDeclaration(d) &&
      !isPropertyDeclaration(d) &&
      !isParameterDeclaration(d)
    )
      return false;
    const type = d.type;
    if (
      type === undefined ||
      !isTypeReferenceNode(type) ||
      !isIdentifier(type.typeName) ||
      type.typeName.text !== 'builtin'
    )
      return false;
    const file = d.getSourceFile();
    return imported.some(
      (e) => e.fileName === file.fileName && type.getStart(file) <= e.start && e.start < type.end,
    );
  };
  const seen = new Set<Node>();
  const readsRefused = (node: Node): boolean => {
    if (isIdentifier(node)) return declares(checker.getSymbolAtLocation(node));
    if (isTypeNode(node)) return false;
    return node.forEachChild(readsRefused) === true;
  };
  const declares = (symbol: Symbol | undefined): boolean =>
    symbol?.declarations.some((handle) => {
      const d = handle.resolve();
      if (d === undefined) return false;
      if (refused.includes(d) || refusedElsewhere(d)) return true;
      if (!isVariableDeclaration(d) || d.initializer === undefined || seen.has(d)) return false;
      seen.add(d);
      const reads = readsRefused(d.initializer);
      seen.delete(d);
      return reads;
    }) === true;
  const visit = (node: Node): void => {
    if (found || node.getEnd() <= diagnostic.span.start || node.getStart(context.sourceFile) >= end)
      return;
    if (isIdentifier(node)) {
      const parent = node.parent;
      if (
        isPropertyAssignment(parent) &&
        parent.name === node &&
        isObjectLiteralExpression(parent.parent)
      ) {
        const expected = checker.getContextualType(parent.parent);
        if (declares(expected?.getProperty(node.text))) found = true;
      }
      if (!found && declares(checker.getSymbolAtLocation(node))) found = true;
      return;
    }
    node.forEachChild(visit);
  };
  visit(context.sourceFile);
  return found;
}
