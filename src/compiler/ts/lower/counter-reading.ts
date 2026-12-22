// Implements: Rule 7.5, Rule 5.3 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  BinaryExpression,
  Expression,
  Identifier,
  PropertyAccessExpression,
  SourceFile,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isIdentifier,
  isNumericLiteral,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { BinOp, Expr } from '../../../core/ir/nodes.js';
import { isF64, type ShaderType } from '../../../core/ir/types.js';
import { abstractTreeOf } from '../abstract-const.js';
import { writeRules } from '../binding-model.js';
import { TS_CODES } from '../codes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { isIntegerWritten } from '../integer-written.js';
import { retargetLit } from '../numeric.js';
import { logicalTypeKey as typeKey, optionalInner, presentOf } from '../optional.js';
import { selectArmNodes, stripParens } from '../select-arms.js';
import { counterValueAs } from './counter-value.js';
import { hasEffect } from './hoist-order.js';
import { pushDiag } from './push-diag.js';
import { staticFieldRead, staticOwnerOf } from './static-field-access.js';

export interface CounterReading {
  readonly counters: readonly Identifier[];
  readonly quotient?: BinaryExpression;
}

const CARRIES: Readonly<Partial<Record<SyntaxKind, BinOp>>> = {
  [SyntaxKind.PlusToken]: '+',
  [SyntaxKind.MinusToken]: '-',
  [SyntaxKind.AsteriskToken]: '*',
};

const WRITTEN: CounterReading = { counters: [] };

function selectArms(node: Expression, scope: LoweringScope): readonly Expression[] | undefined {
  if (isConditionalExpression(node)) {
    return hasEffect(node.condition) ? undefined : [node.whenTrue, node.whenFalse];
  }
  return isCallExpression(node) &&
    isIdentifier(node.expression) &&
    node.expression.text === 'select' &&
    scope.resolveCallee('select') === undefined &&
    node.arguments.length === 3 &&
    !hasEffect(node.arguments[2]!)
    ? [node.arguments[0]!, node.arguments[1]!]
    : undefined;
}

function readsWrittenStatic(node: PropertyAccessExpression, scope: LoweringScope): boolean {
  const owner = staticOwnerOf(node.expression, scope);
  if (owner === undefined) return false;
  const read = staticFieldRead(owner, node.name.text, scope, node.getSourceFile());
  return read?.overridden !== true && read?.binding.abstract?.integerWritten === true;
}

function readingOf(node: Expression, scope: LoweringScope): CounterReading | undefined {
  const inner = stripParens(node);
  if (isNumericLiteral(inner)) return isIntegerWritten(inner) ? WRITTEN : undefined;
  if (isIdentifier(inner)) {
    const binding = scope.resolve(inner.text);
    if (binding === undefined) return undefined;
    if (writeRules(binding).untypedCounter !== undefined) return { counters: [inner] };
    return binding.abstract?.integerWritten === true ? WRITTEN : undefined;
  }
  if (isPropertyAccessExpression(inner)) {
    return readsWrittenStatic(inner, scope) ? WRITTEN : undefined;
  }
  if (isPrefixUnaryExpression(inner)) {
    return inner.operator === SyntaxKind.MinusToken ? readingOf(inner.operand, scope) : undefined;
  }
  const arms = selectArms(inner, scope);
  if (arms !== undefined) {
    return arms.every((arm) => readingOf(arm, scope)?.counters.length === 0) ? WRITTEN : undefined;
  }
  if (!isBinaryExpression(inner)) return undefined;
  const divides = inner.operatorToken.kind === SyntaxKind.SlashToken;
  if (!divides && CARRIES[inner.operatorToken.kind] === undefined) return undefined;
  const left = readingOf(inner.left, scope);
  const right = left === undefined ? undefined : readingOf(inner.right, scope);
  if (left === undefined || right === undefined) return undefined;
  const counters = [...left.counters, ...right.counters];
  const quotient =
    left.quotient ?? right.quotient ?? (divides && counters.length > 0 ? inner : undefined);
  return { counters, ...(quotient === undefined ? {} : { quotient }) };
}

function namesCounter(node: Expression, scope: LoweringScope): boolean {
  const inner = stripParens(node);
  if (isIdentifier(inner)) {
    const binding = scope.resolve(inner.text);
    return binding !== undefined && writeRules(binding).untypedCounter !== undefined;
  }
  if (isPrefixUnaryExpression(inner)) return namesCounter(inner.operand, scope);
  return (
    isBinaryExpression(inner) &&
    (namesCounter(inner.left, scope) || namesCounter(inner.right, scope))
  );
}

export function readsCounter(node: Expression, scope: LoweringScope): CounterReading | undefined {
  if (!namesCounter(node, scope)) return undefined;
  const reading = readingOf(node, scope);
  return reading !== undefined && reading.counters.length > 0 ? reading : undefined;
}

function refuseCounterQuotient(
  quotient: BinaryExpression,
  counters: readonly Identifier[],
  want: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const counter = counters.find((c) => c.pos >= quotient.pos && c.end <= quotient.end)!;
  const shown = (from: number, to: number): string => sourceFile.text.slice(from, to);
  const [start, end] = [quotient.getStart(sourceFile), quotient.getEnd()];
  const whole = shown(start, end);
  const cast =
    shown(start, counter.getStart(sourceFile)) +
    `${isF64(want) ? 'f64' : 'f32'}(${counter.text})` +
    shown(counter.getEnd(), end);
  pushDiag(
    diagnostics,
    sourceFile,
    quotient,
    `"${whole}" stands where a float is wanted, and the loop counter "${counter.text}" is an ` +
      `integer, so the "/" does not say which division it is. Write "${cast}" for the float ` +
      `division.`,
    TS_CODES.TYPE_MISMATCH,
  );
}

function writtenAs(
  node: Expression,
  want: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const lowered = scope.lower.expression(node, sourceFile, scope, diagnostics);
  if (lowered === undefined || typeKey(lowered.type) === typeKey(want)) return lowered;
  const arms = lowered.op === 'select' ? selectArmNodes(lowered, stripParens(node)) : undefined;
  if (lowered.op === 'select' && arms !== undefined) {
    const ifTrue = writtenAs(arms.whenTrue, want, sourceFile, scope, diagnostics);
    const ifFalse = writtenAs(arms.whenFalse, want, sourceFile, scope, diagnostics);
    return ifTrue && ifFalse && { ...lowered, type: want, ifTrue, ifFalse };
  }
  const read = retargetLit(lowered, node, want);
  if (typeKey(read.type) === typeKey(want)) return read;
  const value = abstractTreeOf(node)?.value;
  return value === undefined ? lowered : { op: 'lit', type: want, value };
}

function counterAs(
  node: Expression,
  want: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const part = (e: Expression) => counterAs(e, want, sourceFile, scope, diagnostics);
  const inner = stripParens(node);
  if (readsCounter(inner, scope) === undefined) {
    return writtenAs(inner, want, sourceFile, scope, diagnostics);
  }
  if (isPrefixUnaryExpression(inner)) {
    const a = part(inner.operand);
    return a && { op: 'unop', type: want, a };
  }
  if (isBinaryExpression(inner)) {
    const a = part(inner.left);
    const b = part(inner.right);
    return a && b && { op: 'binop', type: want, bop: CARRIES[inner.operatorToken.kind]!, a, b };
  }
  const read = scope.lower.expression(inner, sourceFile, scope, diagnostics);
  if (read === undefined) return undefined;
  const binding = isIdentifier(inner) ? scope.resolve(inner.text) : undefined;
  const mark = binding && writeRules(binding).untypedCounter;
  return counterValueAs(read, want, mark?.exactInF32 === true);
}

export function lowerCounterAs(
  node: Expression,
  want: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const reading = readsCounter(node, scope);
  if (reading?.quotient !== undefined) {
    refuseCounterQuotient(reading.quotient, reading.counters, want, sourceFile, diagnostics);
    return undefined;
  }
  return counterAs(node, want, sourceFile, scope, diagnostics);
}

const isFloatScalar = (type: ShaderType): boolean => isF64(type) || typeKey(type) === 'f32';

export function readsCounterAs(
  want: ShaderType | undefined,
  node: Expression,
  scope: LoweringScope,
): boolean {
  const place = optionalInner(want) ?? want;
  return place !== undefined && isFloatScalar(place) && readsCounter(node, scope) !== undefined;
}

export function lowerBeside(
  node: Expression,
  want: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  return want !== undefined && readsCounterAs(want, node, scope)
    ? lowerCounterAs(node, want, sourceFile, scope, diagnostics)
    : scope.lower.expression(node, sourceFile, scope, diagnostics);
}

export function lowerIntoPlace(
  node: Expression,
  want: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const inner = optionalInner(want);
  if (!readsCounterAs(want, node, scope)) {
    return scope.lower.expression(node, sourceFile, scope, diagnostics, want);
  }
  const value = lowerCounterAs(node, inner ?? want!, sourceFile, scope, diagnostics);
  return value === undefined || inner === undefined ? value : presentOf(want!, value);
}
