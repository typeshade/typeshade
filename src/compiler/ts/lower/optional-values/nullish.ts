import { asOneUnit } from '../../sequence/moved.js';
import { branchWrittenAs } from '../../sequence/written-branch.js';
import {
  skipParens,
  optionalBindingOf,
  isMemberPath,
  narrowedStateOf,
  rawRead,
} from './bindings.js';
import { isKeyBesideNumber } from '../../key-flow.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, Identifier, SourceFile } from 'typescript/ast';
import {
  isElementAccessExpression,
  isIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { keepsAbsent } from '../../binding-model.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, refusesWrite, writeRules, type LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import {
  absentLiteral,
  presentOf,
  isOptional,
  notOf,
  optionalHolding,
  optionalInner,
  optionalT,
  presentFlagOf,
  valueOf,
} from '../../optional.js';
import { intElemOf, wrapInt } from '../../../../core/passes/opt/expr-utils.js';
import { isObjectType } from '../../object-type.js';
import { foldConstNumber } from '../../loop-bound/fold-const.js';
import { retargetIntLitCtx } from '../../lit-coerce.js';
import { peeking } from '../peek.js';
import { clearedLocalOf, dropsTheStateOfRight, takesTheChoice, valueAlone } from './kept-read.js';
import { absenceTaken } from './absence-taken.js';
import { isAskedAsItIs, mayTakeAbsent } from './asks.js';
import { refuseReadonlyWrite } from '../class-access.js';
import { isReplacedLater, refuseWrittenChoice } from './written-choice.js';
import { pushDiag } from './diagnostic.js';
import { anOf } from './sentences.js';
import { lowerUnionNullish } from '../../union/nullish.js';
import { underAssertions } from '../../narrowing/absent-sources.js';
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
  if (type.kind === 'f64') {
    const known = foldConstNumber(value, scope);
    return known === undefined ? undefined : { op: 'lit', type, value: known };
  }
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

const takesTheState = (node: BinaryExpression, contextual: ShaderType | undefined): boolean =>
  optionalInner(contextual) !== undefined || isAskedAsItIs(node);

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
    !keepsAbsent(name) &&
    narrowedStateOf(sourceFile, skipParens(right) as Identifier, name.type) !== 'present'
  )
    return rawRead(name);
  if (isMemberPath(right) || name !== undefined) {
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
        : isAskedAsItIs(node) && mayTakeAbsent(right, sourceFile)
          ? optionalT(inner, absenceTaken([right], sourceFile, scope))
          : inner;
  return scope.lower.expression(right, sourceFile, scope, diagnostics, context);
}

const isNamedPlace = (node: Expression): boolean => {
  let place = underAssertions(node);
  while (isPropertyAccessExpression(place) && place.questionDotToken === undefined)
    place = underAssertions(place.expression);
  return isIdentifier(place) || place.kind === SyntaxKind.ThisKeyword;
};

const presentValueOf = (e: Expr): Expr =>
  e.op === 'construct' && isOptional(e.type) && e.args[1]!.op === 'lit' && e.args[1]!.value === true
    ? e.args[0]!
    : e;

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
    const given = stale
      ? lowerRight(node, held.type, contextual, sourceFile, scope, said)
      : scope.lower.expression(node.right, sourceFile, scope, said, held.type);
    const setup = scope.takeHoisted(mark);
    if (given === undefined || said.some((d) => d.category === 'error')) return undefined;
    const right = presentValueOf(given);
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
  const chosen = lowerUnionNullish(
    node,
    read,
    contextual,
    sourceFile,
    scope,
    diagnostics,
    (left, right) => refuseTwoTypes(node, left, right, sourceFile, diagnostics),
  );
  if (chosen !== 'not-a-union') return chosen;
  const stale = staleField(read, node.left, sourceFile);
  const offeredBy = (inner: ShaderType): ShaderType | undefined =>
    peeking(scope, (unsaid) => {
      const right = lowerRight(node, inner, contextual, sourceFile, scope, unsaid);
      return unsaid.some((d) => d.category === 'error') ? undefined : right?.type;
    });
  const local = clearedLocalOf(node.left, sourceFile, scope);
  const type = optionalInner(read.type) ?? read.type;
  if (
    local !== undefined &&
    (dropsTheStateOfRight(node, local, contextual, sourceFile, scope) ||
      !takesTheChoice(node, contextual, offeredBy(type), scope))
  ) {
    const alone = valueAlone(local, sourceFile, scope);
    if (alone !== undefined) return alone;
  }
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
  const given = optionalInner(read.type) ?? read.type;
  const isCleared = stale !== undefined;
  const reread =
    stale ?? (isReplacedLater(node, given, sourceFile, scope) ? optionalHolding(read) : undefined);
  const left = reread ?? read;
  if (isOptional(left.type) && isNamedPlace(node.left) && (isCleared || isObjectType(given))) {
    if (refuseWrittenChoice(node, given, isCleared, sourceFile, scope, diagnostics))
      return undefined;
  }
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
  if (reread !== undefined) right = presentValueOf(right);
  right = retargetIntLitCtx(right, node.right, inner);
  if (isKeyBesideNumber(optionalInner(right.type) ?? right.type, inner)) {
    refuseTwoTypes(node, inner, right.type, sourceFile, diagnostics);
    return undefined;
  }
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

const absentBranch = (
  node: BinaryExpression,
  target: Expr,
  setup: readonly Stmt[],
  expr: Expr,
): Stmt =>
  branchWrittenAs<Stmt>(
    {
      s: 'if',
      arms: [
        {
          cond: notOf(presentFlagOf(target)),
          body: asOneUnit(setup, [{ s: 'assign', target, expr }]),
        },
      ],
    },
    node,
  );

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
    const store = absentBranch(node, place, setup, value);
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
  b.capture?.byRef();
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
  return absentBranch(node, target, setup, right);
}
