import { asOneUnit } from '../../sequence/moved.js';
import {
  skipParens,
  optionalBindingOf,
  isMemberPath,
  narrowedStateOf,
  rawRead,
} from './bindings.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { BinaryExpression, Identifier, SourceFile } from 'typescript/ast';
import { isElementAccessExpression, isPropertyAccessExpression } from 'typescript/ast/is';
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
import { pushDiag } from './diagnostic.js';
import { anOf } from './sentences.js';
import { bindIndexes } from '../statement/bind-indexes.js';
import { lowerOptionalOperand, narrowedScalarField, once } from './operands.js';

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

function heldOrRight(
  node: BinaryExpression,
  held: Expr,
  holder: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const said: TsCompilerDiagnostic[] = [];
  const lower = (): Expr | undefined => {
    const mark = scope.hoistMark();
    const right = scope.lower.expression(node.right, sourceFile, scope, said, held.type);
    const setup = scope.takeHoisted(mark);
    if (right === undefined || said.some((d) => d.category === 'error')) return undefined;
    const other = valueIn(right, held.type, scope);
    if (other === undefined) return undefined;
    return scope.selectWithSetup(node, presentFlagOf(holder), held, other, [], setup);
  };
  const chosen = scope.keepingIf(lower, (made) => made !== undefined);
  if (chosen !== undefined) diagnostics.push(...said);
  return chosen;
}

export function lowerNullish(
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual: ShaderType | undefined,
): Expr | undefined {
  const left = lowerOptionalOperand(node.left, sourceFile, scope, diagnostics);
  if (left === undefined) return undefined;
  const inner = optionalInner(left.type);
  if (inner === undefined) {
    const holder = narrowedScalarField(left, node.left);
    if (holder !== undefined)
      return heldOrRight(node, left, holder, sourceFile, scope, diagnostics) ?? left;
    scope.withoutTrace(() => scope.lower.expression(node.right, sourceFile, scope, [], left.type));
    return left;
  }
  const v = once(left, node.left, sourceFile, scope, diagnostics);
  if (v === undefined) return undefined;
  const rightMark = scope.hoistMark();
  const literal = absentLiteral(node.right);
  const rightCtx =
    literal !== undefined
      ? optionalT(inner, literal)
      : optionalInner(contextual) !== undefined
        ? contextual
        : inner;
  const rightName = optionalBindingOf(node.right, scope);
  let right =
    rightName !== undefined &&
    narrowedStateOf(sourceFile, skipParens(node.right) as Identifier, rightName.type) !== 'present'
      ? rawRead(rightName)
      : isMemberPath(node.right)
        ? scope.lower.expression(node.right, sourceFile, scope, diagnostics)
        : scope.lower.expression(node.right, sourceFile, scope, diagnostics, rightCtx);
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
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"??" gives ${authorTypeText(inner)} from "${node.left.getText(sourceFile)}" and ` +
      `${authorTypeText(right.type)} from "${node.right.getText(sourceFile)}", and a value has one type.`,
  );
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
