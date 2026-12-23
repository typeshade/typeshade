import { asOneUnit, inTheUnitOf } from '../../sequence/moved.js';
import type { AsExpression, SatisfiesExpression, TypeAssertion } from 'typescript/ast';
import {
  isAsExpression,
  isNonNullExpression,
  isSatisfiesExpression,
  isTypeAssertion,
} from 'typescript/ast/is';
import { counterDefaultI32, inferredReadAt, readsUndecided } from '../../use-inference.js';
import { originOf, withReadTypes } from '../../abstract-const.js';
import { peeking } from '../peek.js';
import { copyOfStep } from './step-copies.js';
import type { AbstractConst } from '../../abstract-const/types.js';
import { localNumericInference } from '../../local-numeric-inference.js';
import { SyntaxKind } from 'typescript/ast';
import type {
  BinaryExpression,
  Expression,
  ForStatement,
  Identifier,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr } from '../../../../core/ir/visit.js';
import { i32T, type ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { cloneIr, irNameOf } from '../../context.js';
import { isIntScalar, markQuotientBinding } from '../../lit-coerce.js';
import { readsRefusedQuotient } from '../../refused-quotient.js';
import { mapTsTypeToShaderType } from '../../type-map.js';
import { numericMismatch } from '../../numeric.js';
import { withSpan } from '../../span.js';
import { TS_CODES } from '../../codes.js';
import { reportIntLitRange, retargetDeclaredIntLit } from '../../lit-coerce.js';
import { pushDiag } from '../push-diag.js';
import { isIntegerWritten } from '../../integer-written.js';
import { markUntypedBinding } from '../../chosen-f32/declared.js';

export function counterShown(node: ForStatement): string {
  const list = node.initializer;
  const decl = list && isVariableDeclarationList(list) ? list.declarations[0] : undefined;
  return decl && isIdentifier(decl.name) ? decl.name.text : '';
}

export function counterNamed(node: ForStatement, name: string): VariableDeclaration | undefined {
  const list = node.initializer;
  if (list === undefined || !isVariableDeclarationList(list)) return undefined;
  return list.declarations.find((d) => isIdentifier(d.name) && d.name.text === name);
}

export function headerText(node: ForStatement, sourceFile: SourceFile): string {
  const parts = [node.initializer, node.condition, node.incrementor].map(
    (n) => n?.getText(sourceFile) ?? '',
  );
  return parts.every((p) => p === '') ? ';;' : parts.join('; ').trimEnd();
}

export function lowerHeaderClause(
  clause: Expression,
  stamp: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] | undefined {
  const mark = scope.hoistMark();
  const lowered = scope.withHoisting(true, () =>
    scope.lower.expressionAsStatement(clause, clause, sourceFile, scope, diagnostics),
  );
  const hoisted = scope.takeHoisted(mark);
  if (lowered === undefined) return undefined;
  const list = asOneUnit(hoisted, Array.isArray(lowered) ? lowered : [lowered]);
  if (stamp) for (const s of list) withSpan(s, sourceFile, clause);
  return list;
}

function choosesAValue(init: Expr | undefined): boolean {
  let found = false;
  if (init !== undefined)
    eachExpr(init, (e) => {
      if (e.op === 'matchExpr') found = true;
    });
  return found;
}

type Start = Stmt & { s: 'var' };

export function startAhead(
  init: Start,
  scope: LoweringScope,
): { readonly ahead: readonly Stmt[]; readonly init: Start } {
  if (init.init === undefined || !choosesAValue(init.init)) return { ahead: [], init };
  const name = scope.defineTemp('_start', init.init.type);
  const held = inTheUnitOf(init, { s: 'let', name, expr: init.init });
  return { ahead: [held], init: { ...init, init: { op: 'varref', type: init.init.type, name } } };
}

export function openFor(
  pre: readonly Stmt[],
  cond: Expr,
  update: readonly Stmt[],
  body: readonly Stmt[],
  scope: LoweringScope,
): Stmt | Stmt[] {
  const first = pre[0];
  const step = update[0];
  if (
    pre.length === 1 &&
    first!.s === 'var' &&
    update.length === 1 &&
    (step!.s === 'assign' || step!.s === 'assignOp') &&
    step!.target.op === 'varref'
  ) {
    const { ahead, init } = startAhead(first as Start, scope);
    const loop: Stmt = { s: 'for', init, cond, update: step!, body };
    return ahead.length === 0 ? loop : [...ahead, loop];
  }
  const name = scope.defineTemp('_w', i32T, true);
  const w = { op: 'varref' as const, type: i32T, name };
  const loop: Stmt = {
    s: 'for',
    init: { s: 'var', name, type: i32T, init: { op: 'lit', type: i32T, value: 0 } },
    cond,
    update: {
      s: 'assign',
      target: w,
      expr: { op: 'binop', type: i32T, bop: '+', a: w, b: { op: 'lit', type: i32T, value: 1 } },
    },
    body: update.length === 0 ? body : withUpdates(body, update, true, scope),
  };
  return pre.length === 0 ? loop : [...pre, loop];
}

function withUpdates(
  body: readonly Stmt[],
  update: readonly Stmt[],
  atEnd: boolean,
  scope: LoweringScope,
): Stmt[] {
  const out: Stmt[] = [];
  for (const s of body) {
    switch (s.s) {
      case 'continue':
        out.push(...copyOfStep(update, scope), s);
        break;
      case 'if':
        out.push({
          ...s,
          arms: s.arms.map((a) => ({ ...a, body: withUpdates(a.body, update, false, scope) })),
          ...(s.elseBody !== undefined
            ? { elseBody: withUpdates(s.elseBody, update, false, scope) }
            : {}),
        });
        break;
      case 'switch':
        out.push({
          ...s,
          cases: s.cases.map((c) => ({ ...c, body: withUpdates(c.body, update, false, scope) })),
          ...(s.defaultBody !== undefined
            ? { defaultBody: withUpdates(s.defaultBody, update, false, scope) }
            : {}),
        });
        break;
      default:
        out.push(s);
    }
  }
  const last = out[out.length - 1];
  const leaves =
    last !== undefined &&
    (last.s === 'continue' || last.s === 'break' || last.s === 'return' || last.s === 'discard');
  if (atEnd && !leaves) out.push(...update.map((s) => cloneIr(s)));
  return out;
}

export function isHeaderCounter(decl: VariableDeclaration, sourceFile: SourceFile): boolean {
  if (!isIdentifier(decl.name) || decl.initializer === undefined) return false;
  if (decl.type === undefined) return true;
  const mapped = mapTsTypeToShaderType(decl.type, sourceFile, []);
  return mapped !== undefined && isIntScalar(mapped);
}

function comparedBound(node: ForStatement, name: string): Expression | undefined {
  const isCounter = (e: Expression): boolean => isIdentifier(e) && e.text === name;
  const compared = (e: Expression): BinaryExpression | undefined => {
    if (isParenthesizedExpression(e)) return compared(e.expression);
    if (!isBinaryExpression(e)) return undefined;
    if (e.operatorToken.kind === SyntaxKind.AmpersandAmpersandToken) {
      return compared(e.left) ?? compared(e.right);
    }
    const counted = isCounter(e.left) || isCounter(e.right);
    return isComparison(e.operatorToken.kind) && counted ? e : undefined;
  };
  const cond = node.condition && compared(node.condition);
  if (!cond) return undefined;
  return isCounter(cond.left) ? cond.right : cond.left;
}

function isComparison(kind: SyntaxKind): boolean {
  switch (kind) {
    case SyntaxKind.LessThanToken:
    case SyntaxKind.LessThanEqualsToken:
    case SyntaxKind.GreaterThanToken:
    case SyntaxKind.GreaterThanEqualsToken:
    case SyntaxKind.EqualsEqualsEqualsToken:
    case SyntaxKind.ExclamationEqualsEqualsToken:
      return true;
    default:
      return false;
  }
}

const COUNTER_TYPES: readonly string[] = ['i32', 'u32', 'f32', 'f64'];

const statesAType = (e: Expression): e is AsExpression | SatisfiesExpression | TypeAssertion =>
  isAsExpression(e) || isSatisfiesExpression(e) || isTypeAssertion(e);

function unwrapStart(start: Expression): Expression {
  if (
    isParenthesizedExpression(start) ||
    isNonNullExpression(start) ||
    (statesAType(start) && start.type.kind === SyntaxKind.NumberKeyword)
  ) {
    return unwrapStart(start.expression);
  }
  const plus = isPrefixUnaryExpression(start) && start.operator === SyntaxKind.PlusToken;
  return plus ? unwrapStart(start.operand) : start;
}

function statesItsType(
  start: Expression,
  builtin: (callee: string) => boolean,
  sourceFile: SourceFile,
): boolean {
  if (statesAType(start)) {
    const type = mapTsTypeToShaderType(start.type, sourceFile, []);
    return type !== undefined && COUNTER_TYPES.includes(typeKey(type));
  }
  return (
    isCallExpression(start) &&
    isIdentifier(start.expression) &&
    COUNTER_TYPES.includes(start.expression.text) &&
    builtin(start.expression.text)
  );
}

export function lowerHeaderCounter(
  node: ForStatement,
  decl: VariableDeclaration,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): (Stmt & { s: 'var' }) | undefined {
  const name = (decl.name as Identifier).text;
  const written = decl.initializer!;
  const annotated = decl.type
    ? mapTsTypeToShaderType(decl.type, sourceFile, diagnostics)
    : undefined;
  const first = scope.tentatively(() =>
    scope.lower.expression(written, sourceFile, scope, diagnostics),
  );
  let init = first.value;
  if (!init) return undefined;
  let start: Expression = written;
  while (isParenthesizedExpression(start)) start = start.expression;
  const bound = comparedBound(node, name);
  const boundExpr =
    bound === undefined
      ? undefined
      : peeking(scope, (unsaid) => scope.lower.expression(bound, sourceFile, scope, unsaid));
  const boundType = boundExpr?.type;
  const stated = unwrapStart(written);
  const floatWritten = isNumericLiteral(stated) && !isIntegerWritten(stated);
  const builtin = (callee: string): boolean =>
    scope.resolveCallee(callee) === undefined && scope.resolve(callee) === undefined;
  const origin = decl.type === undefined ? originOf(written, builtin) : undefined;
  const fromConstant = origin !== undefined && origin.reaches.length > 0;
  const onMain = fromConstant ? mainReadTypes(origin.reaches, sourceFile) : undefined;
  if (onMain !== undefined) {
    const again = (said: TsCompilerDiagnostic[]): Expr | undefined =>
      withReadTypes(onMain, () => scope.lower.expression(written, sourceFile, scope, said));
    if (peeking(scope, again) !== undefined) {
      first.drop();
      init = again([])!;
    }
  }
  const conversion = decl.type === undefined && statesItsType(stated, builtin, sourceFile);
  const quotient = annotated === undefined && readsRefusedQuotient(init);
  if (!fromConstant && !conversion && !quotient && (annotated !== undefined || !floatWritten)) {
    const hint =
      decl.type === undefined &&
      isNumericLiteral(start) &&
      isIntegerWritten(start) &&
      boundType !== undefined &&
      typeKey(boundType) === 'u32'
        ? boundType
        : undefined;
    const undecided =
      readsUndecided(init) || (boundExpr !== undefined && readsUndecided(boundExpr));
    const counterType = annotated ?? hint ?? (undecided ? counterDefaultI32 : i32T);
    init = retargetDeclaredIntLit(init, written, counterType);
    if (reportIntLitRange(init, written, counterType, sourceFile, diagnostics)) return undefined;
  }
  if (annotated && typeKey(annotated) !== typeKey(init.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl,
      numericMismatch(`for-init ${name}`, annotated, init.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const type: ShaderType = annotated ?? init.type;
  const read = decl.type === undefined && isIdentifier(start) ? inferredReadAt(start) : undefined;
  const startValue = read !== undefined && read.type === undefined ? read : undefined;
  const bound_ = scope.define({
    kind: 'local',
    name,
    type,
    mutable: true,
    constValue: init.op === 'lit' ? init.value : undefined,
    ...(fromConstant ? { carries: origin } : {}),
    ...(startValue !== undefined ? { inferred: startValue } : {}),
  });
  if (decl.type === undefined) markUntypedBinding(bound_, init, written, scope);
  if (quotient) markQuotientBinding(bound_);
  scope.recordDeclaration(sourceFile, decl.name, { name, kind: 'local', type, mutable: true });
  scope.bindDeclaration(decl, bound_);
  return { s: 'var', name: irNameOf(bound_), type, init };
}

export function mainReadTypes(
  reaches: readonly AbstractConst[],
  sourceFile: SourceFile,
): Map<AbstractConst, ShaderType> | undefined {
  const typeOf = (info: AbstractConst): ShaderType | undefined => {
    const decl = info.nameNode.parent;
    if (!isVariableDeclaration(decl) || info.nameNode.getSourceFile() !== sourceFile) {
      return undefined;
    }
    const own = localNumericInference(decl, sourceFile)?.type;
    if (own !== undefined) return own;
    const from = info.sources.map(typeOf);
    const first = from[0];
    return first !== undefined &&
      from.every((t) => t !== undefined && typeKey(t) === typeKey(first))
      ? first
      : undefined;
  };
  const types = new Map<AbstractConst, ShaderType>();
  for (const info of reaches) {
    const type = typeOf(info);
    if (type === undefined) return undefined;
    types.set(info, type);
  }
  return types.size > 0 ? types : undefined;
}
