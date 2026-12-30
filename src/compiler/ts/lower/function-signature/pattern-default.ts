import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  Node,
  ParameterDeclaration,
  SourceFile,
  TypeNode,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isClassDeclaration,
  isConditionalExpression,
  isElementAccessExpression,
  isEnumDeclaration,
  isGetAccessorDeclaration,
  isIdentifier,
  isLiteralExpression,
  isLiteralTypeNode,
  isModuleBlock,
  isModuleDeclaration,
  isNonNullExpression,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isSatisfiesExpression,
  isShorthandPropertyAssignment,
  isSourceFile,
  isStringLiteral,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { familyOf } from '../../../../core/builtins/overlay.js';
import { isResourceCall } from '../../bindings.js';
import { writtenStaticFields } from '../../class-names.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { declarationOf } from '../closures.js';
import { MAT_CTOR, VEC_CTOR } from '../constructors.js';
import { TS_CODES } from '../../codes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { pushDiag } from '../push-diag.js';
import { freeName, patternText } from './pattern-parameter.js';
import { isObjectOrList } from '../../object-type.js';

const CONSTRUCTORS: ReadonlySet<string> = new Set([
  'array',
  'bool',
  'f32',
  'f64',
  'i32',
  'u32',
  ...Object.keys(VEC_CTOR),
  ...Object.keys(MAT_CTOR),
]);

function isPureBuiltin(name: string): boolean {
  if (CONSTRUCTORS.has(name)) return true;
  const family = familyOf('fn', name);
  if (family === 'math') return true;
  return family === 'derivatives, bits and packing' && !/^(dpd|fwidth)/.test(name);
}

function isReadOnlyResource(
  type: TypeNode | undefined,
  sourceFile: SourceFile,
  seen = new Set<string>(),
): boolean {
  if (type === undefined || !isTypeReferenceNode(type) || !isIdentifier(type.typeName))
    return false;
  const wrapper = type.typeName.text;
  const [first, second] = type.typeArguments ?? [];
  if (wrapper === 'uniform' || wrapper === 'override') return true;
  if (wrapper === 'group') return isReadOnlyResource(second, sourceFile, seen);
  if (wrapper === 'storage')
    return (
      second !== undefined &&
      isLiteralTypeNode(second) &&
      second.literal.getText(sourceFile).slice(1, -1) === 'read'
    );
  if (seen.has(wrapper) || first !== undefined) return false;
  seen.add(wrapper);
  const alias = sourceFile.statements.find(
    (s) => isTypeAliasDeclaration(s) && s.name.text === wrapper,
  );
  return (
    alias !== undefined &&
    isTypeAliasDeclaration(alias) &&
    isReadOnlyResource(alias.type, sourceFile, seen)
  );
}

function constantDeclaration(d: VariableDeclaration, sourceFile: SourceFile): boolean {
  const list = d.parent;
  if (!isVariableDeclarationList(list) || (list.flags & NodeFlags.Const) === 0) return false;
  const statement = list.parent;
  if (!isVariableStatement(statement)) return false;
  if (!isSourceFile(statement.parent) && !isModuleBlock(statement.parent)) return false;
  const value = d.initializer;
  if (value !== undefined) return !isResourceCall(value);
  return isReadOnlyResource(d.type, sourceFile);
}

const hasGetter = (name: string, node: Node): boolean =>
  (isGetAccessorDeclaration(node) && isIdentifier(node.name) && node.name.text === name) ||
  node.forEachChild((child) => hasGetter(name, child) || undefined) === true;

function constantMember(owner: Node, member: string, sourceFile: SourceFile): boolean {
  if (isEnumDeclaration(owner)) return true;
  if (isModuleDeclaration(owner)) {
    const body = owner.body;
    return (
      body !== undefined &&
      isModuleBlock(body) &&
      body.statements.some(
        (s) =>
          isVariableStatement(s) &&
          s.declarationList.declarations.some(
            (d) =>
              isIdentifier(d.name) && d.name.text === member && constantDeclaration(d, sourceFile),
          ),
      )
    );
  }
  if (!isClassDeclaration(owner)) return false;
  const field = owner.members.find(
    (m) => isPropertyDeclaration(m) && isIdentifier(m.name) && m.name.text === member,
  );
  return (
    field !== undefined &&
    isStaticMember(field) &&
    !writtenStaticFields(sourceFile).has(`${owner.name?.text ?? ''}.${member}`)
  );
}

export function isUnchanging(x: Expression, sourceFile: SourceFile): boolean {
  const all = (...parts: Expression[]): boolean =>
    parts.every((part) => isUnchanging(part, sourceFile));
  if (isLiteralExpression(x)) return true;
  if (
    x.kind === SyntaxKind.TrueKeyword ||
    x.kind === SyntaxKind.FalseKeyword ||
    x.kind === SyntaxKind.NullKeyword
  )
    return true;
  if (
    isParenthesizedExpression(x) ||
    isAsExpression(x) ||
    isSatisfiesExpression(x) ||
    isNonNullExpression(x)
  )
    return all(x.expression);
  if (isPrefixUnaryExpression(x))
    return (
      x.operator !== SyntaxKind.PlusPlusToken &&
      x.operator !== SyntaxKind.MinusMinusToken &&
      all(x.operand)
    );
  if (isPostfixUnaryExpression(x)) return false;
  if (isBinaryExpression(x)) {
    const op = x.operatorToken.kind;
    const assigns = op >= SyntaxKind.FirstAssignment && op <= SyntaxKind.LastAssignment;
    return !assigns && all(x.left, x.right);
  }
  if (isConditionalExpression(x)) return all(x.condition, x.whenTrue, x.whenFalse);
  if (isArrayLiteralExpression(x)) return all(...x.elements);
  if (isObjectLiteralExpression(x))
    return x.properties.every((p) => {
      if (isPropertyAssignment(p)) return all(p.initializer);
      return isShorthandPropertyAssignment(p) && all(p.name as Expression);
    });
  if (isCallExpression(x)) {
    const callee = x.expression;
    const isMath =
      isPropertyAccessExpression(callee) &&
      isIdentifier(callee.expression) &&
      callee.expression.text === 'Math' &&
      declarationOf(callee.expression) === undefined &&
      callee.name.text !== 'random';
    const isBuiltin =
      isIdentifier(callee) && declarationOf(callee) === undefined && isPureBuiltin(callee.text);
    return (isMath || isBuiltin) && all(...x.arguments);
  }
  if (isIdentifier(x)) {
    const declared = declarationOf(x);
    return (
      declared === undefined ||
      (isVariableDeclaration(declared) && constantDeclaration(declared, sourceFile))
    );
  }
  if (isElementAccessExpression(x))
    return !isStringLiteral(x.argumentExpression) && all(x.expression, x.argumentExpression);
  if (isPropertyAccessExpression(x)) {
    const root = x.expression;
    const isValue = (): boolean => !hasGetter(x.name.text, sourceFile);
    if (!isIdentifier(root)) return all(root) && isValue();
    const owner = declarationOf(root);
    if (owner === undefined) return root.text === 'Math';
    return isVariableDeclaration(owner)
      ? constantDeclaration(owner, sourceFile) && isValue()
      : constantMember(owner, x.name.text, sourceFile);
  }
  return false;
}

function writesInside(e: Node): boolean {
  const isWrite =
    isPostfixUnaryExpression(e) ||
    (isPrefixUnaryExpression(e) &&
      (e.operator === SyntaxKind.PlusPlusToken || e.operator === SyntaxKind.MinusMinusToken)) ||
    (isBinaryExpression(e) &&
      e.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      e.operatorToken.kind <= SyntaxKind.LastAssignment);
  return isWrite || e.forEachChild((child) => writesInside(child) || undefined) === true;
}

export function refuseDefaultAfterPattern(
  p: ParameterDeclaration,
  parameters: readonly ParameterDeclaration[],
  type: ShaderType,
  typeName: string,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const value = p.initializer;
  const index = parameters.indexOf(p);
  const pattern = parameters.slice(0, index).find((q) => !isIdentifier(q.name));
  if (value === undefined || pattern === undefined || isUnchanging(value, sourceFile)) return false;
  const name = isIdentifier(p.name) ? p.name.text : patternText(p.name, sourceFile);
  const written = value.getText(sourceFile);
  const followed = parameters
    .slice(index + 1)
    .some((q) => q.questionToken === undefined && q.initializer === undefined);
  const isObject = isObjectOrList(type);
  const grouped =
    isBinaryExpression(value) || isConditionalExpression(value) ? `(${written})` : written;
  const local = freeName(p, sourceFile, `${name}Value`);
  const instead =
    followed || isObject || writesInside(value)
      ? `Remove the default, and pass "${name}" at each call.`
      : `Write "${name}?: ${typeName}", and start the body with "let ${local} = ${name} ?? ${grouped};".`;
  pushDiag(
    diagnostics,
    sourceFile,
    value,
    `The default of "${name}", "${written}", is not built only from literals, constants, ` +
      `uniforms, storage declared "read", constructors of built-in types and built-in math functions: ` +
      `that is not supported yet after the destructured parameter ` +
      `"${patternText(pattern.name, sourceFile)}", since the pattern is read before this default ` +
      `is computed. ${instead}`,
    TS_CODES.FUNCTION_SHAPE,
  );
  return true;
}
