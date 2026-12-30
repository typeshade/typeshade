// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { afterTheArguments, forNoArgument } from '../sequence/moved.js';
import { peek } from './peek.js';
import { readonlyClassUpcast } from '../class-upcasts.js';
import { TS_CODES } from '../codes.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  absentLiteral,
  isOptional,
  optionalAbsence,
  knownPresence,
  logicalTypeKey as typeKey,
  optionalInner,
  optionalT,
  presentOf,
  valueOf,
} from '../optional.js';
import { optionalHelper } from '../optional/helpers.js';
import { refuseOptionalUse } from './optional-values.js';
import { readsOnce } from './optional-values/operands.js';
import { absentTagOf, unionAbsence, unionMembers, unionT, isUnion } from '../union/registry.js';
import { tagsLeft } from '../union/read.js';
import { underAssertions } from '../narrowing/absent-sources.js';
import { isPlainValue } from '../sequence/late-defaults.js';
import { definedPart } from '../union/widen.js';
import { pushDiag } from './push-diag.js';
import { authoredParamName } from './authored-param-name.js';
import { defaultInScope } from './default-readers.js';
import { holdsOp, refuseEarlyRead } from './early-default.js';
import { defaultReplacesUndefined, isHeld, isNotUndefined } from './undefined-argument.js';
import {
  absentRefusalOf,
  declaresParamDefault,
  noteFilledCall,
  paramDefault,
  unsupportedDefaultOf,
} from './param-defaults.js';

function takesDefault(decl: FuncDecl, index: number): boolean {
  const want = decl.params[index]?.type;
  if (want === undefined) return false;
  return isOptional(want)
    ? defaultReplacesUndefined(decl, index)
    : declaresParamDefault(decl, index);
}

const skipParens = (x: Expression): Expression =>
  isParenthesizedExpression(x) ? skipParens(x.expression) : x;

const armIsAbsent = (x: Expression): boolean => {
  const inner = skipParens(x);
  return isConditionalExpression(inner)
    ? armIsAbsent(inner.whenTrue) || armIsAbsent(inner.whenFalse)
    : absentLiteral(inner) === 1;
};

export function picksAValue(x: Expression): boolean {
  const inner = skipParens(x);
  if (isNonNullExpression(inner)) return picksAValue(inner.expression);
  if (isConditionalExpression(inner)) return !armIsAbsent(inner);
  return isBinaryExpression(inner) && inner.operatorToken.kind === SyntaxKind.QuestionQuestionToken;
}

const mayHoldOptional = (x: Expression): boolean =>
  isCallExpression(x) ||
  isConditionalExpression(x) ||
  isPropertyAccessExpression(x) ||
  isElementAccessExpression(x);

function peekedType(
  arg: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ShaderType | undefined {
  return scope.withHoisting(true, () => peek(arg, sourceFile, scope))?.type;
}

export function mayBeUndefined(
  arg: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  const written = underAssertions(arg);
  const literal = absentLiteral(written);
  if (literal !== undefined) return literal === 1;
  if (isConditionalExpression(written))
    return (
      mayBeUndefined(written.whenTrue, sourceFile, scope) ||
      mayBeUndefined(written.whenFalse, sourceFile, scope)
    );
  const own = peekedType(written, sourceFile, scope);
  if (own === undefined) return true;
  if (!isUnion(own)) return ((optionalAbsence(own) ?? 0) & 1) !== 0;
  const tag = absentTagOf(own, 'undefined');
  return tag !== undefined && ((tagsLeft(own, written, scope) ?? ~0) & (1 << tag)) !== 0;
}

export function optionalForDefault(
  arg: Expression,
  decl: FuncDecl,
  index: number,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ShaderType | undefined {
  if (!takesDefault(decl, index)) return undefined;
  const want = decl.params[index]!.type;
  if (isOptional(want)) return undefined;
  const written = skipParens(arg);
  if (isConditionalExpression(written) && armIsAbsent(written))
    return isUnion(want) ? unionT(unionMembers(want)!, unionAbsence(want) | 1) : optionalT(want, 1);
  let held: ShaderType | undefined;
  if (isIdentifier(written)) held = scope.resolve(written.text)?.type;
  else if (mayHoldOptional(written)) held = peekedType(arg, sourceFile, scope);
  if (held !== undefined && definedPart(held, want, arg, scope) !== undefined)
    return mayBeUndefined(arg, sourceFile, scope) ? held : undefined;
  const inner = optionalInner(held);
  return inner !== undefined && typeKey(inner) === typeKey(want) ? held : undefined;
}

export const reachesDefault = (value: Expr, at: Filling): boolean => {
  if (!takesDefault(at.decl, at.index)) return false;
  const want = at.decl.params[at.index]!.type;
  if (isOptional(want))
    return (
      typeKey(value.type) === typeKey(want) &&
      knownPresence(value) !== true &&
      mayBeUndefined(at.arg, at.sourceFile, at.scope)
    );
  const inner = optionalInner(value.type);
  return inner === undefined
    ? definedPart(value.type, want, at.arg, at.scope) !== undefined &&
        mayBeUndefined(at.arg, at.sourceFile, at.scope)
    : typeKey(inner) === typeKey(want);
};

export interface Filling {
  readonly decl: FuncDecl;
  readonly index: number;
  readonly arg: Expression;
  readonly value?: Expr | undefined;
  readonly later: readonly Expression[];
  readonly shown: string;
  readonly scope: LoweringScope;
  readonly sourceFile: SourceFile;
  readonly diagnostics: TsCompilerDiagnostic[];
}

const CALL_OPS: ReadonlySet<Expr['op']> = new Set(['call']);

function refuse(at: Filling, message: string): null {
  pushDiag(at.diagnostics, at.sourceFile, at.arg, message, TS_CODES.UNSUPPORTED);
  return null;
}

function staysInItsPlace(at: Filling): boolean {
  const { params } = at.decl;
  return isUnion(params[at.index]!.type) && !params.every((p) => isPlainValue(p.type));
}

export function writtenDefault(
  at: Filling,
  owner: FuncDecl | undefined,
  node: Node,
): Expr | null | undefined {
  if (at.value !== undefined && knownPresence(at.value) !== false) return undefined;
  if (absentLiteral(at.arg) !== 1 || !takesDefault(at.decl, at.index)) return undefined;
  const filled = paramDefault(at.decl, at.index, (n) => at.scope.structByName(n));
  if (filled === undefined) return undefined;
  refuseEarlyRead(at, filled);
  if (owner !== undefined) noteFilled(filled, owner, node);
  return forNoArgument(defaultInScope(at.decl, at.index, at.scope)!);
}

export function noteFilled(filled: Expr, owner: FuncDecl, node: Node): void {
  eachExpr(filled, (e) => {
    if (e.op === 'call' && e.declRef !== undefined) noteFilledCall(owner, e.fn, node);
  });
}

function refuseUnreadDefault(at: Filling): null | undefined {
  const node = unsupportedDefaultOf(at.decl, at.index);
  if (node === undefined) return undefined;
  const written = at.arg.getText(at.sourceFile);
  const read = node.getText(at.sourceFile);
  return refuse(
    at,
    `"${written}" may be undefined, and the default of "${authoredParamName(at.decl.params[at.index]!)}" of ` +
      `"${at.shown}" reads a local of the enclosing function, which a default of a local function ` +
      `cannot do yet. Write "${written} ?? ${read}".`,
  );
}

export function refusesDefaultedPlace(at: Filling): boolean {
  if (!isOptional(at.decl.params[at.index]!.type) || !takesDefault(at.decl, at.index)) return false;
  if (!mayBeUndefined(at.arg, at.sourceFile, at.scope)) return false;
  const written = at.arg.getText(at.sourceFile);
  const { type } = at.decl.params[at.index]!;
  const name = authoredParamName(at.decl.params[at.index]!);
  const remedy = isIdentifier(at.arg)
    ? `Test it first, "if (${written} !== undefined)", and call "${at.shown}" without it in the ` +
      'other branch.'
    : `Declare "${name}" as "${authorTypeText(optionalInner(type)!)}", without the default, and ` +
      `test "${written}" before the call.`;
  refuse(
    at,
    `"${written}" may be undefined, and "${at.shown}" writes the object of "${name}", which takes ` +
      `a default: that is not supported yet. ${remedy}`,
  );
  return true;
}

function chosenInside(value: Expr, at: Filling): Expr | undefined {
  const { type: want } = at.decl.params[at.index]!;
  const name = authoredParamName(at.decl.params[at.index]!);
  const params = [{ name: 'given', type: want }];
  const given: Expr = { op: 'param', ...params[0]! };
  const left = defaultInScope(at.decl, at.index, at.scope, params)!;
  const chooser = at.scope.buildFunction(
    `default-for-undefined:${at.decl.name}:${at.index}`,
    `${at.decl.name}_default_of_${name}`,
    `${at.shown}.${name}`,
    [],
    (built) => ({
      name: built,
      params,
      ret: want,
      body: [
        {
          s: 'if',
          arms: [{ cond: isNotUndefined(want, given)!, body: [{ s: 'return', expr: given }] }],
        },
        { s: 'return', expr: left },
      ],
    }),
  );
  return chooser && { op: 'call', type: want, fn: chooser.name, args: [value], declRef: chooser };
}

export function valueOrDefault(value: Expr, at: Filling): Expr | null | undefined {
  const want = at.decl.params[at.index]!.type;
  const fallback = paramDefault(at.decl, at.index, (n) => at.scope.structByName(n));
  if (fallback === undefined) return isOptional(want) ? refuseUnreadDefault(at) : undefined;
  const isKept = isOptional(want);
  const union = isKept ? undefined : definedPart(value.type, want, at.arg, at.scope);
  const picked = (v: Expr, d: Expr): Expr => ({
    op: 'select',
    type: want,
    cond: isKept ? isNotUndefined(want, v)! : union ? union.isDefined(v) : isHeld(want, v),
    ifTrue: isKept ? v : union ? union.value(v) : valueOf(v, want),
    ifFalse: d,
  });
  const read = defaultInScope(at.decl, at.index, at.scope)!;
  const isName = isIdentifier(at.arg) || value.op === 'param';
  const isHoisted = union === undefined ? isKept && at.scope.canHoist() : true;
  const isOrderedLater = union === undefined ? isName || isHoisted : !staysInItsPlace(at);
  if (!isOrderedLater) refuseEarlyRead(at, fallback);
  if (isName || readsOnce(value)) return afterTheArguments(picked(value, read));
  if (isHoisted && at.scope.canHoist()) {
    const held = at.scope.hoistTemp('_opt', value, at.arg);
    return afterTheArguments(picked(held, read));
  }
  if (holdsOp(fallback, CALL_OPS)) {
    const chosen = isKept ? chosenInside(value, at) : undefined;
    if (chosen !== undefined) return chosen;
    const written = at.arg.getText(at.sourceFile);
    return refuse(
      at,
      `"${written}" may be undefined, and the default of "${authoredParamName(at.decl.params[at.index]!)}" of ` +
        `"${at.shown}" calls a function: that is not supported yet (change 0162) for a value that ` +
        `is not a name. Take it in a const first, "const v = ${written};", and pass "v".`,
    );
  }
  const operation = isKept ? 'default' : 'or';
  return afterTheArguments(optionalHelper(operation, [value, read], ([v, d]) => picked(v!, d!)));
}

export function upcastArgument(
  value: Expr,
  want: ShaderType,
  arg: Node,
  scope: LoweringScope,
  sourceFile: SourceFile,
): Expr {
  const inner = optionalInner(want);
  if (inner === undefined || isOptional(value.type))
    return readonlyClassUpcast(value, want, arg, scope, sourceFile);
  const base = readonlyClassUpcast(value, inner, arg, scope, sourceFile);
  return typeKey(base.type) === typeKey(inner) ? presentOf(want, base) : value;
}

const isPresent = (e: Expr): boolean =>
  e.op === 'select' ? isPresent(e.ifTrue) && isPresent(e.ifFalse) : knownPresence(e) === true;

export function refusesAbsent(
  decl: FuncDecl,
  index: number,
  value: Expr,
  arg: Expression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (!isOptional(decl.params[index]!.type))
    return refuseOptionalUse(value, arg, sourceFile, diagnostics);
  const sentence = absentRefusalOf(decl, index);
  if (sentence === undefined || !isOptional(value.type) || isPresent(value)) return false;
  pushDiag(diagnostics, sourceFile, arg, sentence, TS_CODES.UNSUPPORTED);
  return true;
}
