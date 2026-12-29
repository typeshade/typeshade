import {
  skipParens,
  optionalBindingOf,
  isMemberPath,
  optionalPathOf,
  narrowedStateOf,
  rawRead,
} from './optional-values/bindings.js';
// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { logicalTypeKey as typeKey } from '../optional.js';
import { SyntaxKind } from 'typescript/ast';
import type {
  Block,
  CallExpression,
  ElementAccessExpression,
  Expression,
  Identifier,
  Node,
  NonNullExpression,
  PropertyAccessExpression,
  SourceFile,
  Statement,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
  isCallExpression,
  isDefaultClause,
  isElementAccessExpression,
  isExpressionStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isIfStatement,
  isPropertyAccessExpression,
  isReturnStatement,
  isSwitchStatement,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import { keepsAbsent } from '../binding-model.js';
import { isFunctionValue } from '../function-values/registry.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { boolT } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, type Binding, type LoweringScope } from '../context.js';
import { TS_CODES } from '../codes.js';
import {
  absentOf,
  absentLiteral,
  absentRemedyValue,
  presentOf,
  isOptional,
  optionalInner,
  optionalAbsence,
  type Absence,
  optionalT,
  presentFlagOf,
  presenceTest,
  valueOf,
} from '../optional.js';
import { optionalHelper } from '../optional/helpers.js';
import { narrowingAt } from '../narrowing.js';
import { readOnReceiver } from '../sequence/moved.js';
import { placeOf } from './place-of.js';
import { pushDiag } from './optional-values/diagnostic.js';
import { refuseOtherKeys } from './expression/key-operands.js';
import { readKeptLocal } from './optional-values/kept-read.js';
import { takenAlone } from './optional-values/taken-alone.js';
import { chainReceiver } from './optional-values/cleared-chain.js';
import { unionHolds } from '../union/widen.js';
import { noteValueType } from './optional-values/value-types.js';
import { unnarrowedReadSentence } from './optional-values/sentences.js';
import { flagOf, objectInPlace } from './optional-values/object-in-place.js';
import { lowerOptionalOperand, once, readsOnce } from './optional-values/operands.js';

export function refuseOptionalWhereInnerWanted(
  value: Expr | undefined,
  node: Expression,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (value === undefined || contextual === undefined) return false;
  const inner = optionalInner(value.type);
  if (inner === undefined || isOptional(contextual) || typeKey(inner) !== typeKey(contextual))
    return false;
  pushDiag(
    diagnostics,
    sourceFile,
    placeOf(node),
    unnarrowedReadSentence(node, value.type, sourceFile),
  );
  return true;
}

export function lowerOptionalMember(
  node: PropertyAccessExpression,
  member: Expr,
  sourceFile: SourceFile,
): Expr {
  const inner = optionalInner(member.type);
  if (inner === undefined || !isMemberPath(node)) return member;
  return narrowedStateOf(sourceFile, node, member.type) === 'present'
    ? takenAlone(valueOf(member, inner), node)
    : narrowOptional(member, narrowingAt(sourceFile, node));
}

export function refuseOptionalUse(
  value: Expr | undefined,
  node: Expression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (value === undefined || !isOptional(value.type)) return false;
  pushDiag(diagnostics, sourceFile, node, unnarrowedReadSentence(node, value.type, sourceFile));
  return true;
}

const bothFunctions = (a: ShaderType, b: ShaderType): boolean =>
  isFunctionValue(a) && isFunctionValue(b);

export function lowerOptionalRead(
  id: Identifier,
  b: Binding,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (keepsAbsent(b)) return readKeptLocal(id, b, scope);
  const inner = optionalInner(b.type)!;
  if (narrowedStateOf(sourceFile, id, b.type) === 'present')
    return takenAlone(valueOf(rawRead(b), inner), id);
  const narrowed = narrowOptional(rawRead(b), narrowingAt(sourceFile, id));
  const into = optionalInner(contextual);
  const isSame = into && (typeKey(into) === typeKey(inner) || bothFunctions(into, inner));
  if (isSame || unionHolds(contextual, narrowed, scope)) return narrowed;
  pushDiag(diagnostics, sourceFile, placeOf(id), unnarrowedReadSentence(id, b.type, sourceFile));
  return undefined;
}

export function lowerUndefinedValue(
  node: Expression,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const inner = optionalInner(contextual);
  const absence = skipParens(node).kind === SyntaxKind.NullKeyword ? 2 : 1;
  if (inner !== undefined && (optionalAbsence(contextual)! & absence) !== 0)
    return absentOf(contextual!, inner, (n) => scope.structByName(n), absence);
  if (absence === 2) {
    pushDiag(
      diagnostics,
      sourceFile,
      placeOf(node),
      '"null" needs a context whose type includes null (Rule 7.10).',
    );
    return undefined;
  }
  pushDiag(
    diagnostics,
    sourceFile,
    placeOf(node),
    `"undefined" is the absent value of an optional type, "T | undefined", and nothing here ` +
      `declares one (Rule 7.10). Write it where a "T | undefined" is expected: a result, a ` +
      `local or a parameter declared so.`,
  );
  return undefined;
}

export function continuesOptionalChain(e: Expression): boolean {
  let x: Expression = e;
  for (;;) {
    if (isPropertyAccessExpression(x) || isElementAccessExpression(x)) {
      if (x.questionDotToken !== undefined) return true;
      x = x.expression;
      continue;
    }
    if (isCallExpression(x)) {
      if (x.questionDotToken !== undefined) return true;
      x = x.expression;
      continue;
    }
    return false;
  }
}

export function lowerOptionalChain(
  node: PropertyAccessExpression | ElementAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  read: () => Expr | undefined,
): Expr | undefined {
  const receiver = lowerOptionalOperand(node.expression, sourceFile, scope, diagnostics);
  if (receiver === undefined) return undefined;
  const { obj, answer } = chainReceiver(receiver, node, sourceFile, scope);
  const inner = optionalInner(obj.type);
  if (inner === undefined) {
    return scope.withChainAlias(node.expression, () => obj, read);
  }
  const place = objectInPlace(obj, inner);
  const o = place === undefined ? once(obj, node.expression, sourceFile, scope, diagnostics) : obj;
  if (o === undefined) return undefined;
  const mark = scope.hoistMark();
  const member = scope.withChainAlias(node.expression, () => place ?? valueOf(o, inner), read);
  const setup = scope.takeHoisted(mark);
  if (member === undefined) return undefined;
  const memberInner = optionalInner(member.type);
  if (memberInner !== undefined) {
    const out = optionalT(memberInner, (optionalAbsence(member.type)! | 1) as Absence);
    const converted = convertOptional(member, out, node, sourceFile, scope, diagnostics);
    if (converted === undefined) return undefined;
    const absent = absentOf(out, memberInner, (n) => scope.structByName(n), 1);
    return scope.readBehindReceiver(node, flagOf(o), converted, absent, setup);
  }
  const out = optionalT(member.type);
  const absent = absentOf(out, member.type, (n) => scope.structByName(n), 1);
  const there = flagOf(o);
  if (setup.length > 0)
    return answer(scope.readBehindReceiver(node, there, presentOf(out, member), absent, setup));
  return answer(readOnReceiver({ op: 'construct', type: out, args: [member, there] }, absent));
}

export function optionalConditionSentence(
  node: Expression,
  scope: LoweringScope,
  sourceFile: SourceFile,
): string | undefined {
  const b = optionalPathOf(node, scope, sourceFile);
  if (b === undefined) return undefined;
  const inner = optionalInner(b.type)!;
  const name = b.text;
  const remedy =
    typeKey(inner) === 'bool'
      ? `"${name} === true", or "${name} ?? false"`
      : `"${presenceTest(name, b.type)}"`;
  return `A condition is a bool, and "${name}" is "${authorTypeText(b.type)}". Write ${remedy}.`;
}

export function refuseNonNull(
  node: NonNullExpression,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const b = optionalPathOf(node.expression, scope, sourceFile);
  if (b === undefined) return false;
  const inner = optionalInner(b.type)!;
  const name = b.text;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${name}!" asserts that "${name}" is there, which a shader cannot check. Test it, ` +
      `"if (${presenceTest(name, b.type)})", or give the absent case a value, ` +
      `"${name} ?? ${absentRemedyValue(inner, authorTypeText)}".`,
  );
  return true;
}

export function refuseOptionalCall(
  node: CallExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const callee = node.expression;
  const chained =
    node.questionDotToken !== undefined ||
    ((isPropertyAccessExpression(callee) || isElementAccessExpression(callee)) &&
      callee.questionDotToken !== undefined);
  if (!chained) return false;
  const obj =
    isPropertyAccessExpression(callee) || isElementAccessExpression(callee)
      ? callee.expression.getText(sourceFile)
      : callee.getText(sourceFile);
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"?." before a call tests a function value, and a shader has none. Test the object first, ` +
      `"if (${obj} !== undefined)", and call it there.`,
    TS_CODES.UNSUPPORTED,
  );
  return true;
}

export function bodyReturnsAbsence(body: Block): number {
  let absence = 0;
  let bare = false;
  let valued = false;
  const visit = (n: Node): void => {
    if (isArrowFunction(n) || isFunctionExpression(n) || isFunctionDeclaration(n)) return;
    if (isReturnStatement(n)) {
      if (n.expression === undefined) bare = true;
      else if (absentLiteral(n.expression) !== undefined) absence |= absentLiteral(n.expression)!;
      else valued = true;
      return;
    }
    n.forEachChild(visit);
  };
  visit(body);
  return absence | ((valued || absence !== 0) && (bare || !blockAlwaysReturns(body)) ? 1 : 0);
}

function blockAlwaysReturns(block: Block): boolean {
  return statementsAlwaysReturn(block.statements);
}

function statementsAlwaysReturn(statements: readonly Statement[]): boolean {
  const last = statements[statements.length - 1];
  return last !== undefined && statementTerminates(last);
}

function statementTerminates(s: Statement): boolean {
  if (isReturnStatement(s)) return true;
  if (isExpressionStatement(s) && isIdentifier(s.expression) && s.expression.text === 'discard')
    return true;
  if (isBlock(s)) return statementsAlwaysReturn(s.statements);
  if (isIfStatement(s)) {
    if (s.elseStatement === undefined) return false;
    return statementTerminates(s.thenStatement) && statementTerminates(s.elseStatement);
  }
  if (isSwitchStatement(s)) {
    const clauses = s.caseBlock.clauses;
    if (!clauses.some((c) => isDefaultClause(c))) return false;
    return clauses.every((c) => statementsAlwaysReturn(c.statements));
  }
  return false;
}

export function lowerOptionalInitializer(
  init: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const b = optionalBindingOf(init, scope);
  if (b === undefined) return undefined;
  const id = skipParens(init) as Identifier;
  const inner = optionalInner(b.type)!;
  const value = keepsAbsent(b)
    ? readKeptLocal(id, b, scope)
    : narrowedStateOf(sourceFile, id, b.type) === 'present'
      ? takenAlone(valueOf(rawRead(b), inner), id)
      : narrowOptional(rawRead(b), narrowingAt(sourceFile, id));
  noteValueType(init, value.type);
  return value;
}

function narrowOptional(value: Expr, state: ReturnType<typeof narrowingAt>): Expr {
  const old = optionalAbsence(value.type)!;
  if (typeof state !== 'object' || !('states' in state) || old !== 3) return value;
  const remaining = old & state.states;
  if (remaining !== 1 && remaining !== 2) return value;
  return {
    op: 'construct',
    type: optionalT(optionalInner(value.type)!, remaining),
    args: [valueOf(value, optionalInner(value.type)!), presentFlagOf(value)],
  };
}

export function convertOptional(
  value: Expr,
  target: ShaderType,
  node: Expression,
  sourceFile: SourceFile,
  _scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (refuseOtherKeys(value, node, target, sourceFile, diagnostics)) return undefined;
  const from = optionalAbsence(value.type);
  const to = optionalAbsence(target);
  if (from === undefined || to === undefined || typeKey(value.type) === typeKey(target))
    return value;
  if (
    typeKey(optionalInner(value.type)!) !== typeKey(optionalInner(target)!) ||
    (from & to) !== from
  ) {
    pushDiag(
      diagnostics,
      sourceFile,
      placeOf(node),
      `Type mismatch: ${authorTypeText(value.type)} to ${authorTypeText(target)}.`,
    );
    return undefined;
  }
  const build = (v: Expr): Expr => ({
    op: 'construct',
    type: target,
    args: [
      valueOf(v, optionalInner(target)!),
      presentFlagOf(v),
      { op: 'lit', type: boolT, value: from === 2 },
    ],
  });
  return readsOnce(value) ? build(value) : optionalHelper('widen', [value], ([v]) => build(v!));
}
