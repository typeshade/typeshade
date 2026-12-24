import { asOneUnit } from '../../sequence/moved.js';
import {
  skipParens,
  optionalBindingOf,
  isMemberPath,
  narrowedStateOf,
  rawRead,
} from './bindings.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isElementAccessExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, refusesWrite, writeRules, type LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import {
  absentLiteral,
  presentOf,
  isOptional,
  notOf,
  optionalInner,
  optionalT,
  presentFlagOf,
  valueOf,
} from '../../optional.js';
import { intElemOf, wrapInt } from '../../../../core/passes/opt/expr-utils.js';
import { foldConstNumber } from '../../loop-bound/fold-const.js';
import { retargetIntLitCtx } from '../../lit-coerce.js';
import { refuseReadonlyWrite } from '../class-access.js';
import { storesAt } from '../../narrowing/clearing.js';
import { pushDiag } from './diagnostic.js';
import { anOf } from './sentences.js';
import { bindIndexes } from '../statement/bind-indexes.js';
import {
  lowerOptionalOperand,
  isNumberOrBool,
  narrowedScalarField,
  once,
  staleField,
} from './operands.js';

function valueIn(value: Expr, type: ShaderType, scope: LoweringScope): Expr | undefined {
  if (typeKey(value.type) === typeKey(type)) return value;
  const int = intElemOf(type);
  if (int === undefined || typeKey(value.type) !== 'f32') return undefined;
  if (value.op === 'select') {
    const ifTrue = valueIn(value.ifTrue, type, scope);
    const ifFalse = valueIn(value.ifFalse, type, scope);
    return ifTrue && ifFalse && { ...value, type, ifTrue, ifFalse };
  }
  const known = foldConstNumber(value, scope);
  if (known === undefined) return undefined;
  const whole = wrapInt(known, int);
  return whole === known ? { op: 'lit', type, value: whole } : undefined;
}

function refuseWrittenIndex(
  node: BinaryExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  let at: Node = node;
  for (let up = at.parent; ; at = up, up = up.parent) {
    if (isElementAccessExpression(up) && up.expression === at) {
      if (!storesAt(up.argumentExpression, sourceFile).inside) continue;
      const chosen = node.getText(sourceFile);
      const index = up.argumentExpression.getText(sourceFile);
      pushDiag(
        diagnostics,
        sourceFile,
        up,
        `"${index}" may write into the value that "${chosen}" gives, and a call may have ` +
          `cleared "${node.left.getText(sourceFile)}" since it was tested or assigned. That is ` +
          `not supported yet: take the index in a const on a line of its own first.`,
        TS_CODES.UNSUPPORTED,
      );
      return true;
    }
    if (!isParenthesizedExpression(up) && !isPropertyAccessExpression(up)) return false;
  }
}

function takesTheState(node: BinaryExpression, contextual: ShaderType | undefined): boolean {
  if (optionalInner(contextual) !== undefined) return true;
  let at: Node = node;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const up = at.parent;
  return (
    isBinaryExpression(up) &&
    up.operatorToken.kind === SyntaxKind.QuestionQuestionToken &&
    up.left === at
  );
}

function lowerRight(
  node: BinaryExpression,
  inner: ShaderType,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const { right } = node;
  const name = optionalBindingOf(right, scope);
  if (
    name !== undefined &&
    narrowedStateOf(sourceFile, skipParens(right) as Identifier, name.type) !== 'present'
  )
    return rawRead(name);
  if (isMemberPath(right)) {
    const read = scope.lower.expression(right, sourceFile, scope, diagnostics);
    if (read === undefined || !takesTheState(node, contextual)) return read;
    return staleField(read, right, sourceFile) ?? read;
  }
  const literal = absentLiteral(right);
  const context =
    literal !== undefined
      ? optionalT(inner, literal)
      : optionalInner(contextual) !== undefined
        ? contextual
        : inner;
  return scope.lower.expression(right, sourceFile, scope, diagnostics, context);
}

function refuseTwoTypes(
  node: BinaryExpression,
  left: ShaderType,
  right: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"??" gives ${authorTypeText(left)} from "${node.left.getText(sourceFile)}" and ` +
      `${authorTypeText(right)} from "${node.right.getText(sourceFile)}", and a value has one type.`,
  );
}

function heldOrRight(
  node: BinaryExpression,
  contextual: ShaderType | undefined,
  held: Expr,
  holder: Expr,
  stale: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const said: TsCompilerDiagnostic[] = [];
  const lower = (): Expr | undefined => {
    const mark = scope.hoistMark();
    const right = stale
      ? lowerRight(node, held.type, contextual, sourceFile, scope, said)
      : scope.lower.expression(node.right, sourceFile, scope, said, held.type);
    const setup = scope.takeHoisted(mark);
    if (right === undefined || said.some((d) => d.category === 'error')) return undefined;
    const optional = stale ? optionalInner(right.type) : undefined;
    if (optional !== undefined && typeKey(optional) === typeKey(held.type)) {
      const present = presentOf(right.type, held);
      return scope.selectWithSetup(node, presentFlagOf(holder), present, right, [], setup);
    }
    const other = valueIn(right, held.type, scope);
    if (other === undefined) {
      if (stale) refuseTwoTypes(node, held.type, right.type, sourceFile, said);
      return undefined;
    }
    return scope.selectWithSetup(node, presentFlagOf(holder), held, other, [], setup);
  };
  const chosen = scope.keepingIf(lower, (made) => made !== undefined);
  if (chosen !== undefined || stale) diagnostics.push(...said);
  return chosen ?? (stale ? undefined : held);
}

export function lowerNullish(
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual: ShaderType | undefined,
): Expr | undefined {
  const read = lowerOptionalOperand(node.left, sourceFile, scope, diagnostics);
  if (read === undefined) return undefined;
  const stale = staleField(read, node.left, sourceFile);
  const holder = isNumberOrBool(read.type)
    ? (narrowedScalarField(read, node.left) ?? stale)
    : undefined;
  if (holder !== undefined)
    return heldOrRight(
      node,
      contextual,
      read,
      holder,
      stale !== undefined,
      sourceFile,
      scope,
      diagnostics,
    );
  if (stale !== undefined && refuseWrittenIndex(node, sourceFile, diagnostics)) return undefined;
  const left = stale ?? read;
  const inner = optionalInner(left.type);
  if (inner === undefined) {
    scope.withoutTrace(() => scope.lower.expression(node.right, sourceFile, scope, [], left.type));
    return left;
  }
  const v = once(left, node.left, sourceFile, scope, diagnostics);
  if (v === undefined) return undefined;
  const rightMark = scope.hoistMark();
  let right = lowerRight(node, inner, contextual, sourceFile, scope, diagnostics);
  const rightSetup = scope.takeHoisted(rightMark);
  if (right === undefined) return undefined;
  right = retargetIntLitCtx(right, node.right, inner);
  if (typeKey(right.type) === typeKey(inner)) {
    return scope.selectWithSetup(node, presentFlagOf(v), valueOf(v, inner), right, [], rightSetup);
  }
  if (isOptional(right.type) && typeKey(optionalInner(right.type)!) === typeKey(inner)) {
    const present =
      typeKey(right.type) === typeKey(v.type) ? v : presentOf(right.type, valueOf(v, inner));
    return scope.selectWithSetup(node, presentFlagOf(v), present, right, [], rightSetup);
  }
  refuseTwoTypes(node, inner, right.type, sourceFile, diagnostics);
  return undefined;
}

export function lowerNullishAssign(
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  const b = optionalBindingOf(node.left, scope);
  if (b === undefined) {
    const target = skipParens(node.left);
    const written =
      isPropertyAccessExpression(target) || isElementAccessExpression(target)
        ? scope.lower.lvalue(node.left, sourceFile, scope, diagnostics)
        : lowerOptionalOperand(node.left, sourceFile, scope, diagnostics);
    const indexes: Stmt[] = [];
    const place =
      written !== undefined && scope.runsCode(written)
        ? bindIndexes(written, scope, indexes)
        : written;
    if (
      place === undefined ||
      refuseReadonlyWrite(place, node.left, sourceFile, scope, diagnostics)
    )
      return undefined;
    const inner = optionalInner(place.type);
    if (inner === undefined) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"??=" assigns an optional local, parameter or field when it is absent, and ` +
          `"${node.left.getText(sourceFile)}" is ${anOf(authorTypeText(place.type))}.`,
      );
      return undefined;
    }
    const mark = scope.hoistMark();
    const value = scope.lower.expression(node.right, sourceFile, scope, diagnostics, place.type);
    const setup = scope.takeHoisted(mark);
    if (value === undefined) return undefined;
    if (typeKey(value.type) !== typeKey(place.type)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node.right,
        `Type mismatch in assign: ${authorTypeText(value.type)} to ${authorTypeText(place.type)}.`,
      );
      return undefined;
    }
    const store: Stmt = {
      s: 'if',
      arms: [
        {
          cond: notOf(presentFlagOf(place)),
          body: asOneUnit(setup, [{ s: 'assign', target: place, expr: value }]),
        },
      ],
    };
    return indexes.length === 0 ? store : [...indexes, store];
  }
  if (refusesWrite(writeRules(b), false)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.left,
      `Cannot assign to "${node.left.getText(sourceFile)}": it is a const.`,
      TS_CODES.CONST_ASSIGN,
    );
    return undefined;
  }
  const mark = scope.hoistMark();
  const right = scope.lower.expression(node.right, sourceFile, scope, diagnostics, b.type);
  const setup = scope.takeHoisted(mark);
  if (right === undefined) return undefined;
  if (typeKey(right.type) !== typeKey(b.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.right,
      `Type mismatch in assign: ${authorTypeText(right.type)} to ${authorTypeText(b.type)}.`,
    );
    return undefined;
  }
  const target = rawRead(b);
  return {
    s: 'if',
    arms: [
      {
        cond: notOf(presentFlagOf(target)),
        body: asOneUnit(setup, [{ s: 'assign', target, expr: right }]),
      },
    ],
  };
}
