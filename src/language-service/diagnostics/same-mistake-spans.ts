import ts from 'typescript';
import { attributeArgumentsOf, isAttributeType } from '../../compiler/ts/attribute-types.js';
import { JS_ARRAY_METHODS } from '../../compiler/ts/lower/expression-prop/js-array-methods.js';
import { TS_CODES } from '../../compiler/ts/codes.js';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic, TypeshadeTextSpan } from '../types.js';
import { spanEnd, spanOfNode, within } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';
import { unparenthesized } from './unparenthesized.js';
import { ruleCodeOf } from './rule-code.js';
import { CALL_CODES, MEMBER_CODES, DUPLICATE_CODES, UNIMPLEMENTED_CODES } from './code-sets.js';
import { callOf } from './failed-calls.js';
import { sameSecondDeclaration } from './second-declaration.js';
import { sameTypeParameterMistake } from './type-parameter.js';

const modifiersOf = (member: ts.ClassElement): readonly ts.ModifierLike[] =>
  (ts.canHaveModifiers(member) ? ts.getModifiers(member) : undefined) ?? [];

function memberAt(
  context: DiagnosticFilterContext,
  span: TypeshadeTextSpan,
): ts.ClassElement | undefined {
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, span.start);
  while (node !== undefined && !(ts.isClassElement(node) && ts.isClassLike(node.parent))) {
    node = node.parent;
  }
  if (node === undefined) return undefined;
  const member = node;
  const parts: readonly (ts.Node | undefined)[] = [member, member.name, ...modifiersOf(member)];
  return parts.some((p) => p?.getStart(context.sourceFile) === span.start) ? member : undefined;
}

function memberKey(member: ts.ClassElement): string | undefined {
  const isStatic = modifiersOf(member).some((m) => m.kind === ts.SyntaxKind.StaticKeyword);
  if (ts.isConstructorDeclaration(member)) return 'constructor';
  const name = member.name;
  if (name === undefined || !(ts.isIdentifier(name) || ts.isPrivateIdentifier(name))) {
    return undefined;
  }
  return `${isStatic ? 'static ' : ''}${name.text}`;
}

function extendsClass(
  context: DiagnosticFilterContext,
  derived: ts.ClassLikeDeclaration,
  base: ts.ClassLikeDeclaration,
): boolean {
  const checker = context.checker;
  if (checker === undefined) return false;
  const seen = new Set<ts.Type>();
  const reaches = (type: ts.Type): boolean => {
    if (seen.has(type)) return false;
    seen.add(type);
    if (type.isIntersection()) return type.types.some(reaches);
    if (type.symbol?.declarations?.includes(base) === true) return true;
    const target = (type as ts.TypeReference).target ?? type;
    return target.isClassOrInterface() && checker.getBaseTypes(target).some(reaches);
  };
  const type = checker.getTypeAtLocation(derived);
  return type.isClassOrInterface() && checker.getBaseTypes(type).some(reaches);
}

function sameClassDeclaration(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean | undefined {
  const code = diagnostic.code;
  if (typeof code !== 'number') return undefined;
  if (MEMBER_CODES.has(code) || DUPLICATE_CODES.has(code)) {
    const member = memberAt(context, diagnostic.span);
    const other = memberAt(context, error.span);
    if (member === undefined || other === undefined) return false;
    const key = memberKey(member);
    return (
      member === other ||
      (member.parent === other.parent && key !== undefined && key === memberKey(other))
    );
  }
  if (UNIMPLEMENTED_CODES.has(code)) {
    if (
      diagnostic.span.start === error.span.start &&
      diagnostic.span.length === error.span.length
    ) {
      return true;
    }
    const member = memberAt(context, error.span);
    if (member === undefined) return false;
    if (!modifiersOf(member).some((m) => m.kind === ts.SyntaxKind.AbstractKeyword)) return false;
    const named = nodeAtPosition(context.sourceFile, diagnostic.span.start).parent;
    return (
      named !== undefined &&
      ts.isClassLike(named) &&
      ts.isClassLike(member.parent) &&
      extendsClass(context, named, member.parent)
    );
  }
  return undefined;
}

function newCovering(
  context: DiagnosticFilterContext,
  span: TypeshadeTextSpan,
): ts.NewExpression | undefined {
  for (
    let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, span.start);
    node !== undefined && node.getStart(context.sourceFile) === span.start;
    node = node.parent
  ) {
    if (ts.isNewExpression(node) && node.getEnd() === spanEnd(span)) return node;
  }
  return undefined;
}

export function sameMistakeSpans(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  const code = ruleCodeOf(diagnostic.code);
  if (code === 2867 || code === 2868) {
    if (diagnostic.uri !== error.uri) return false;
    if (diagnostic.span.start === error.span.start && diagnostic.span.length === error.span.length)
      return true;
    const built = error.code === 'TS8022' ? newCovering(context, error.span) : undefined;
    if (built === undefined) return false;
    let target = unparenthesized(built.expression);
    while (ts.isPropertyAccessExpression(target)) {
      target = unparenthesized(target.expression);
    }
    const name = spanOfNode(target, context.sourceFile);
    return (
      ts.isIdentifier(target) &&
      name.start === diagnostic.span.start &&
      name.length === diagnostic.span.length
    );
  }
  if (code === 2304 && error.code === TS_CODES.ATTRIBUTE_NAME) {
    return sameUtilityOptionsMistake(context, diagnostic, error);
  }
  const ofParameter = sameTypeParameterMistake(context, diagnostic, error);
  if (ofParameter !== undefined) return ofParameter;
  if (code === 2576 && !error.message.includes(' is static')) return false;
  if (code === 2717) return sameSecondDeclaration(context, diagnostic, error);
  if (code === 2790) return sameDeleteMistake(context, diagnostic, error);
  if (code === 2339 && error.code === TS_CODES.UNSUPPORTED) {
    return sameRefusedArrayMethod(context, diagnostic, error);
  }
  if (code === 2344) {
    return (
      diagnostic.uri === error.uri &&
      diagnostic.span.start === error.span.start &&
      diagnostic.span.length === error.span.length
    );
  }
  if (code === 2559) {
    if (error.code === TS_CODES.ATTRIBUTE_NAME) {
      return (
        diagnostic.uri === error.uri &&
        diagnostic.span.start === error.span.start &&
        diagnostic.span.length === error.span.length
      );
    }
    return sameInvariantOptionMistake(context, diagnostic, error);
  }
  if (code === 2558) {
    return sameTypeArgumentMistake(context, diagnostic, error);
  }
  if (error.code === TS_CODES.MODULE_VAR) {
    return sameModuleVariableMistake(context, diagnostic, error);
  }
  const built = newCovering(context, error.span);
  if (
    built !== undefined &&
    within(diagnostic.span, spanOfNode(built.expression, context.sourceFile))
  ) {
    return true;
  }
  if (typeof diagnostic.code === 'number' && CALL_CODES.has(diagnostic.code)) {
    const call = callOf(context, diagnostic.span);
    const region = call === undefined ? diagnostic.span : spanOfNode(call, context.sourceFile);
    return within(error.span, region) || within(diagnostic.span, error.span);
  }
  const declared = sameClassDeclaration(context, diagnostic, error);
  if (declared !== undefined) return declared;
  if (sameParameterDefault(context, diagnostic, error)) return true;
  return (
    within(diagnostic.span, error.span) &&
    (diagnostic.span.start === error.span.start || spanEnd(diagnostic.span) === spanEnd(error.span))
  );
}

function sameParameterDefault(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  const name = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  const parameter = name.parent;
  if (!ts.isParameter(parameter) || parameter.initializer === undefined) return false;
  const whole = spanOfNode(parameter, context.sourceFile);
  return (
    whole.start === diagnostic.span.start &&
    whole.length === diagnostic.span.length &&
    within(error.span, spanOfNode(parameter.initializer, context.sourceFile))
  );
}

function isRefusedArrayMethod(
  checker: ts.TypeChecker,
  access: ts.PropertyAccessExpression,
): boolean {
  const receiver = checker.getTypeAtLocation(access.expression);
  return (
    JS_ARRAY_METHODS.has(access.name.text) &&
    receiver.getProperty('map') !== undefined &&
    receiver.getProperty('forEach') !== undefined
  );
}

function sameRefusedArrayMethod(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  const checker = context.checker;
  if (checker === undefined || diagnostic.uri !== error.uri) return false;
  const name = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  const access = name.parent;
  if (!ts.isIdentifier(name) || !ts.isPropertyAccessExpression(access) || access.name !== name) {
    return false;
  }
  const span = spanOfNode(access, context.sourceFile);
  return (
    span.start === error.span.start &&
    within(span, error.span) &&
    isRefusedArrayMethod(checker, access)
  );
}

function sameDeleteMistake(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  if (diagnostic.uri !== error.uri) return false;
  const { sourceFile } = context;
  let node: ts.Node | undefined = nodeAtPosition(sourceFile, diagnostic.span.start);
  while (node !== undefined && !ts.isDeleteExpression(node)) node = node.parent;
  if (node === undefined) return false;
  const operand = spanOfNode(unparenthesized(node.expression), sourceFile);
  return (
    operand.start === diagnostic.span.start &&
    operand.length === diagnostic.span.length &&
    node.getStart(sourceFile) === error.span.start
  );
}

function sameTypeArgumentMistake(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  if (
    diagnostic.uri !== error.uri ||
    !/ takes \d+(?: to \d+)? type argument\(s\), got \d+\.$/.test(error.message)
  )
    return false;
  const { sourceFile } = context;
  for (
    let node: ts.Node | undefined = nodeAtPosition(sourceFile, diagnostic.span.start);
    node !== undefined;
    node = node.parent
  ) {
    if (!ts.isCallExpression(node) && !ts.isNewExpression(node)) continue;
    const types = node.typeArguments;
    if (types === undefined || types.length === 0) continue;
    if (
      types[0]!.getStart(sourceFile) === diagnostic.span.start &&
      types[types.length - 1]!.getEnd() === spanEnd(diagnostic.span)
    ) {
      const call = spanOfNode(node, sourceFile);
      return call.start === error.span.start && call.length === error.span.length;
    }
  }
  return false;
}

function sameModuleVariableMistake(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  if (diagnostic.uri !== error.uri) return false;
  const { sourceFile } = context;
  const matches = (node: ts.Node, span: TypeshadeTextSpan): boolean => {
    const actual = spanOfNode(node, sourceFile);
    return actual.start === span.start && actual.length === span.length;
  };
  const name = nodeAtPosition(sourceFile, diagnostic.span.start);
  if (!ts.isIdentifier(name) || !matches(name, diagnostic.span)) return false;
  const code = ruleCodeOf(diagnostic.code);
  const parent = name.parent;
  if (ts.isTypeReferenceNode(parent) && parent.typeName === name) {
    const wrapper =
      (code === 2304 && name.text === 'perInvocation') ||
      (code === 2314 && name.text === 'workgroup' && !parent.typeArguments?.length);
    return wrapper && matches(parent, error.span);
  }
  if (code !== 1155 || !ts.isVariableDeclaration(parent) || parent.name !== name) return false;
  const type = parent.type;
  return (
    ts.isVariableDeclarationList(parent.parent) &&
    (parent.parent.flags & ts.NodeFlags.Const) !== 0 &&
    parent.initializer === undefined &&
    type !== undefined &&
    ts.isTypeReferenceNode(type) &&
    ts.isIdentifier(type.typeName) &&
    type.typeName.text === 'workgroup' &&
    matches(parent, error.span)
  );
}

function sameInvariantOptionMistake(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  if (diagnostic.uri !== error.uri || !within(diagnostic.span, error.span)) return false;
  const options = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  const actual = spanOfNode(options, context.sourceFile);
  return (
    ts.isTypeLiteralNode(options) &&
    actual.start === diagnostic.span.start &&
    actual.length === diagnostic.span.length &&
    options.members.some((member) => member.name?.getText(context.sourceFile) === 'invariant')
  );
}

function sameUtilityOptionsMistake(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  if (diagnostic.uri !== error.uri) return false;
  const name = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  const reference = name.parent;
  if (!ts.isIdentifier(name) || !ts.isTypeReferenceNode(reference)) return false;
  for (let at: ts.Node = reference; at.parent !== undefined; at = at.parent) {
    const outer = at.parent;
    if (
      isAttributeType(outer as ts.TypeNode) &&
      attributeArgumentsOf(outer as ts.TypeReferenceNode).options === at
    ) {
      const options = spanOfNode(at, context.sourceFile);
      return options.start === error.span.start && options.length === error.span.length;
    }
  }
  return false;
}
