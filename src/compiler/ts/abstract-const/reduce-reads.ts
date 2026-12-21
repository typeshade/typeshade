import ts from 'typescript';
import { VALUE_BUILTINS } from './builtin-readings.js';
import { declarationOf } from './declaration-of.js';
import { TYPED_BUILTIN } from './written-conversion.js';
import { COUNTING_BUILTINS } from './written-syntax.js';

const BINDINGS = new Set(['uniform', 'storage']);
const INITIALS = new Set(['u32', 'i32']);
const PREFIXES = new Set([
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.TildeToken,
  ts.SyntaxKind.ExclamationToken,
]);
const OPERATORS = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
  ts.SyntaxKind.AmpersandToken,
  ts.SyntaxKind.BarToken,
  ts.SyntaxKind.CaretToken,
  ts.SyntaxKind.LessThanLessThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken,
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
]);

const declaredNamesMemo = new WeakMap<ts.SourceFile, ReadonlySet<string>>();

function declaredNames(sourceFile: ts.SourceFile): ReadonlySet<string> {
  const known = declaredNamesMemo.get(sourceFile);
  if (known !== undefined) return known;
  const names = new Set<string>();
  const walk = (n: ts.Node): void => {
    const name = (n as { name?: ts.Node }).name;
    if (!ts.isPropertyAccessExpression(n) && name !== undefined && ts.isIdentifier(name)) {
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

function namedType(type: ts.TypeNode | undefined): string | undefined {
  return type !== undefined && ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName)
    ? type.typeName.text
    : undefined;
}

function fieldType(
  type: ts.TypeNode | undefined,
  field: string,
  sourceFile: ts.SourceFile,
): ts.TypeNode | undefined {
  const name = namedType(type);
  if (name === undefined || (type as ts.TypeReferenceNode).typeArguments !== undefined) {
    return undefined;
  }
  const owners = sourceFile.statements.filter(
    (s): s is ts.ClassDeclaration | ts.InterfaceDeclaration =>
      (ts.isClassDeclaration(s) || ts.isInterfaceDeclaration(s)) && s.name?.text === name,
  );
  if (owners.length !== 1 || (owners[0]!.heritageClauses ?? []).length > 0) return undefined;
  const members = (owners[0]!.members as readonly (ts.ClassElement | ts.TypeElement)[]).filter(
    (m) => m.name !== undefined && ts.isIdentifier(m.name) && m.name.text === field,
  );
  const m = members[0];
  if (members.length !== 1 || !(ts.isPropertyDeclaration(m!) || ts.isPropertySignature(m!))) {
    return undefined;
  }
  const isStatic = (ts.getModifiers(m) ?? []).some((k) => k.kind === ts.SyntaxKind.StaticKeyword);
  return isStatic || m.questionToken !== undefined ? undefined : m.type;
}

function bindingArray(receiver: ts.Expression, names: ReadonlySet<string>): boolean {
  const fields: string[] = [];
  let e: ts.Expression = receiver;
  while (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.name) && !e.questionDotToken) {
    fields.unshift(e.name.text);
    e = e.expression;
  }
  if (!ts.isIdentifier(e)) return false;
  const d = declarationOf(e.text, e);
  if (d === undefined || !ts.isVariableDeclaration(d) || d.initializer !== undefined) return false;
  const list = d.parent;
  if (!ts.isVariableDeclarationList(list) || (list.flags & ts.NodeFlags.Const) === 0) return false;
  const binding = namedType(d.type);
  if (binding === undefined || !BINDINGS.has(binding) || names.has(binding)) return false;
  let type = (d.type as ts.TypeReferenceNode).typeArguments?.[0];
  for (const field of fields) type = fieldType(type, field, e.getSourceFile());
  return namedType(type) === 'array' && !names.has('array');
}

function writtenInitial(initial: ts.Expression | undefined, names: ReadonlySet<string>): boolean {
  return (
    initial !== undefined &&
    ts.isCallExpression(initial) &&
    ts.isIdentifier(initial.expression) &&
    INITIALS.has(initial.expression.text) &&
    !names.has(initial.expression.text) &&
    initial.typeArguments === undefined &&
    initial.arguments.length === 1 &&
    ts.isNumericLiteral(initial.arguments[0]!) &&
    /^(0|[1-9][0-9]*)$/.test(initial.arguments[0].text)
  );
}

function plainCallback(callback: ts.Expression | undefined): ts.ArrowFunction | undefined {
  if (
    callback === undefined ||
    !ts.isArrowFunction(callback) ||
    ts.isBlock(callback.body) ||
    callback.modifiers !== undefined ||
    callback.typeParameters !== undefined ||
    callback.parameters.length < 2 ||
    callback.parameters.length > 4
  ) {
    return undefined;
  }
  const plainParameter = (p: ts.ParameterDeclaration): boolean =>
    ts.isIdentifier(p.name) &&
    p.initializer === undefined &&
    p.dotDotDotToken === undefined &&
    p.questionToken === undefined &&
    p.modifiers === undefined;
  return callback.parameters.every(plainParameter) ? callback : undefined;
}

function plainBody(
  e: ts.Expression,
  parameters: ReadonlySet<string>,
  names: ReadonlySet<string>,
): boolean {
  const plain = (x: ts.Expression): boolean => plainBody(x, parameters, names);
  if (ts.isNumericLiteral(e)) return true;
  if (e.kind === ts.SyntaxKind.TrueKeyword || e.kind === ts.SyntaxKind.FalseKeyword) return true;
  if (ts.isIdentifier(e)) return parameters.has(e.text);
  if (ts.isParenthesizedExpression(e)) return plain(e.expression);
  if (ts.isPropertyAccessExpression(e)) {
    return ts.isIdentifier(e.name) && !e.questionDotToken && plain(e.expression);
  }
  if (ts.isElementAccessExpression(e)) {
    return !e.questionDotToken && plain(e.expression) && plain(e.argumentExpression);
  }
  if (ts.isPrefixUnaryExpression(e)) return PREFIXES.has(e.operator) && plain(e.operand);
  if (ts.isBinaryExpression(e)) {
    return OPERATORS.has(e.operatorToken.kind) && plain(e.left) && plain(e.right);
  }
  if (ts.isConditionalExpression(e)) {
    return plain(e.condition) && plain(e.whenTrue) && plain(e.whenFalse);
  }
  if (ts.isCallExpression(e)) {
    const typeArguments = e.typeArguments ?? [];
    return (
      ts.isIdentifier(e.expression) &&
      !e.questionDotToken &&
      builtinCallee(e.expression.text, names) &&
      typeArguments.every((t) => namedType(t) !== undefined) &&
      e.arguments.every(plain)
    );
  }
  return false;
}

export function reduceReads(
  call: ts.Expression,
  receiverMember: ts.Node | 'value' | undefined,
): readonly ts.Expression[] | undefined {
  if (
    receiverMember !== undefined ||
    !ts.isCallExpression(call) ||
    !ts.isPropertyAccessExpression(call.expression) ||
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
  const parameters = new Set(f.parameters.map((p) => (p.name as ts.Identifier).text));
  if (parameters.size !== f.parameters.length) return undefined;
  return plainBody(f.body as ts.Expression, parameters, names)
    ? [f.body as ts.Expression, receiver, initial!]
    : undefined;
}
