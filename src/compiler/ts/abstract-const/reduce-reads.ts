import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  ClassDeclaration,
  ClassElement,
  Expression,
  Identifier,
  InterfaceDeclaration,
  Node,
  ParameterDeclaration,
  SourceFile,
  TypeElement,
  TypeNode,
  TypeReferenceNode,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isClassDeclaration,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isInterfaceDeclaration,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isTypeReferenceNode,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { VALUE_BUILTINS } from './builtin-readings.js';
import { declarationOf } from './declaration-of.js';
import { TYPED_BUILTIN } from './written-conversion.js';
import { COUNTING_BUILTINS } from './written-syntax.js';
import { optionalMarkOf } from '../structs/optional-mark.js';
import { declaredNameOf } from '../syntax/declared-name.js';
import { fileRunTable } from '../source-file/run-state.js';

const BINDINGS = new Set(['uniform', 'storage']);
const INITIALS = new Set(['u32', 'i32']);
const PREFIXES = new Set([
  SyntaxKind.MinusToken,
  SyntaxKind.PlusToken,
  SyntaxKind.TildeToken,
  SyntaxKind.ExclamationToken,
]);
const OPERATORS = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
  SyntaxKind.AmpersandToken,
  SyntaxKind.BarToken,
  SyntaxKind.CaretToken,
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
  SyntaxKind.GreaterThanGreaterThanGreaterThanToken,
  SyntaxKind.LessThanToken,
  SyntaxKind.LessThanEqualsToken,
  SyntaxKind.GreaterThanToken,
  SyntaxKind.GreaterThanEqualsToken,
  SyntaxKind.EqualsEqualsToken,
  SyntaxKind.ExclamationEqualsToken,
  SyntaxKind.EqualsEqualsEqualsToken,
  SyntaxKind.ExclamationEqualsEqualsToken,
  SyntaxKind.AmpersandAmpersandToken,
  SyntaxKind.BarBarToken,
]);

const declaredNamesMemo = fileRunTable<ReadonlySet<string>>();

function declaredNames(sourceFile: SourceFile): ReadonlySet<string> {
  const known = declaredNamesMemo.get(sourceFile);
  if (known !== undefined) return known;
  const names = new Set<string>();
  const walk = (n: Node): void => {
    const name = (n as { name?: Node }).name;
    if (!isPropertyAccessExpression(n) && name !== undefined && isIdentifier(name)) {
      names.add(name.text);
    }
    n.forEachChild(walk);
  };
  walk(sourceFile);
  declaredNamesMemo.set(sourceFile, names);
  return names;
}

const builtinCallee = (name: string, names: ReadonlySet<string>): boolean =>
  !names.has(name) &&
  (TYPED_BUILTIN.test(name) ||
    VALUE_BUILTINS.has(name) ||
    COUNTING_BUILTINS.has(name) ||
    name === 'select');

function namedType(type: TypeNode | undefined): string | undefined {
  return type !== undefined && isTypeReferenceNode(type) && isIdentifier(type.typeName)
    ? type.typeName.text
    : undefined;
}

function fieldType(
  type: TypeNode | undefined,
  field: string,
  sourceFile: SourceFile,
): TypeNode | undefined {
  const name = namedType(type);
  if (name === undefined || (type as TypeReferenceNode).typeArguments !== undefined) {
    return undefined;
  }
  const owners = sourceFile.statements.filter(
    (s): s is ClassDeclaration | InterfaceDeclaration =>
      (isClassDeclaration(s) || isInterfaceDeclaration(s)) && s.name?.text === name,
  );
  if (owners.length !== 1 || (owners[0]!.heritageClauses ?? []).length > 0) return undefined;
  const members = (owners[0]!.members as readonly (ClassElement | TypeElement)[]).filter((m) => {
    const name = declaredNameOf(m);
    return name !== undefined && isIdentifier(name) && name.text === field;
  });
  const m = members[0];
  if (members.length !== 1 || !(isPropertyDeclaration(m!) || isPropertySignatureDeclaration(m!))) {
    return undefined;
  }
  const isStatic = (m.getModifiers() ?? []).some((k) => k.kind === SyntaxKind.StaticKeyword);
  return isStatic || optionalMarkOf(m) !== undefined ? undefined : m.type;
}

function bindingArray(receiver: Expression, names: ReadonlySet<string>): boolean {
  const fields: string[] = [];
  let e: Expression = receiver;
  while (isPropertyAccessExpression(e) && isIdentifier(e.name) && !e.questionDotToken) {
    fields.unshift(e.name.text);
    e = e.expression;
  }
  if (!isIdentifier(e)) return false;
  const d = declarationOf(e.text, e);
  if (d === undefined || !isVariableDeclaration(d) || d.initializer !== undefined) return false;
  const list = d.parent;
  if (!isVariableDeclarationList(list) || (list.flags & NodeFlags.Const) === 0) return false;
  const binding = namedType(d.type);
  if (binding === undefined || !BINDINGS.has(binding) || names.has(binding)) return false;
  let type = (d.type as TypeReferenceNode).typeArguments?.[0];
  for (const field of fields) type = fieldType(type, field, e.getSourceFile());
  return namedType(type) === 'array' && !names.has('array');
}

function writtenInitial(initial: Expression | undefined, names: ReadonlySet<string>): boolean {
  return (
    initial !== undefined &&
    isCallExpression(initial) &&
    isIdentifier(initial.expression) &&
    INITIALS.has(initial.expression.text) &&
    !names.has(initial.expression.text) &&
    initial.typeArguments === undefined &&
    initial.arguments.length === 1 &&
    isNumericLiteral(initial.arguments[0]!) &&
    /^(0|[1-9][0-9]*)$/.test(initial.arguments[0].text)
  );
}

function plainCallback(callback: Expression | undefined): ArrowFunction | undefined {
  if (
    callback === undefined ||
    !isArrowFunction(callback) ||
    isBlock(callback.body) ||
    callback.modifiers !== undefined ||
    callback.typeParameters !== undefined ||
    callback.parameters.length < 2 ||
    callback.parameters.length > 4
  ) {
    return undefined;
  }
  const plainParameter = (p: ParameterDeclaration): boolean =>
    isIdentifier(p.name) &&
    p.initializer === undefined &&
    p.dotDotDotToken === undefined &&
    p.questionToken === undefined &&
    p.modifiers === undefined;
  return callback.parameters.every(plainParameter) ? callback : undefined;
}

function plainBody(
  e: Expression,
  parameters: ReadonlySet<string>,
  names: ReadonlySet<string>,
): boolean {
  const plain = (x: Expression): boolean => plainBody(x, parameters, names);
  if (isNumericLiteral(e)) return true;
  if (e.kind === SyntaxKind.TrueKeyword || e.kind === SyntaxKind.FalseKeyword) return true;
  if (isIdentifier(e)) return parameters.has(e.text);
  if (isParenthesizedExpression(e)) return plain(e.expression);
  if (isPropertyAccessExpression(e)) {
    return isIdentifier(e.name) && !e.questionDotToken && plain(e.expression);
  }
  if (isElementAccessExpression(e)) {
    return !e.questionDotToken && plain(e.expression) && plain(e.argumentExpression);
  }
  if (isPrefixUnaryExpression(e)) return PREFIXES.has(e.operator) && plain(e.operand);
  if (isBinaryExpression(e)) {
    return OPERATORS.has(e.operatorToken.kind) && plain(e.left) && plain(e.right);
  }
  if (isConditionalExpression(e)) {
    return plain(e.condition) && plain(e.whenTrue) && plain(e.whenFalse);
  }
  if (isCallExpression(e)) {
    const typeArguments = e.typeArguments ?? [];
    return (
      isIdentifier(e.expression) &&
      !e.questionDotToken &&
      builtinCallee(e.expression.text, names) &&
      typeArguments.every((t) => namedType(t) !== undefined) &&
      e.arguments.every(plain)
    );
  }
  return false;
}

export function reduceReads(
  call: Expression,
  receiverMember: Node | 'value' | undefined,
): readonly Expression[] | undefined {
  if (
    receiverMember !== undefined ||
    !isCallExpression(call) ||
    !isPropertyAccessExpression(call.expression) ||
    call.expression.name.text !== 'reduce' ||
    call.expression.questionDotToken !== undefined ||
    call.arguments.length !== 2
  ) {
    return undefined;
  }
  const names = declaredNames(call.getSourceFile());
  const receiver = call.expression.expression;
  const [callback, initial] = call.arguments;
  const f = plainCallback(callback);
  if (
    f === undefined ||
    names.has('reduce') ||
    !bindingArray(receiver, names) ||
    !writtenInitial(initial, names)
  ) {
    return undefined;
  }
  const parameters = new Set(f.parameters.map((p) => (p.name as Identifier).text));
  if (parameters.size !== f.parameters.length) return undefined;
  return plainBody(f.body as Expression, parameters, names)
    ? [f.body as Expression, receiver, initial!]
    : undefined;
}
