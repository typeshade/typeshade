import {
  skipParens,
  optionalBindingOf,
  isMemberPath,
  optionalPathOf,
  narrowedStateOf,
  rawRead,
} from './optional-values/bindings.js';
export {
  optionalBindingOf,
  isMemberPath,
  optionalPathOf,
  narrowedStateOf,
  rawRead,
} from './optional-values/bindings.js';
// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { logicalTypeKey as typeKey } from '../optional.js';
import ts from 'typescript';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { boolT } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, type Binding, type LoweringScope } from '../context.js';
import { TS_CODES } from '../codes.js';
import {
  absentOf,
  absentLiteral,
  presentOf,
  absentRemedyValue,
  isOptional,
  notOf,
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
import { retargetIntLitCtx } from '../lit-coerce.js';
import { placeOf } from './place-of.js';
import { pushDiag } from './optional-values/diagnostic.js';
import { noteValueType } from './optional-values/value-types.js';
import { unnarrowedReadSentence, anOf } from './optional-values/sentences.js';
import { lowerOptionalOperand, once, readsOnce } from './optional-values/operands.js';
export { lowerUndefinedTest, lowerOptionalEquality } from './optional-values/equality.js';
export { lowerOptionalOperand } from './optional-values/operands.js';
export { unnarrowedReadSentence } from './optional-values/sentences.js';
export {
  captureValueTypes,
  noteValueType,
  recordedValueType,
} from './optional-values/value-types.js';

export function refuseOptionalWhereInnerWanted(
  value: Expr | undefined,
  node: ts.Expression,
  contextual: ShaderType | undefined,
  sourceFile: ts.SourceFile,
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
  node: ts.PropertyAccessExpression,
  member: Expr,
  sourceFile: ts.SourceFile,
): Expr {
  const inner = optionalInner(member.type);
  if (inner === undefined || !isMemberPath(node)) return member;
  return narrowedStateOf(sourceFile, node, member.type) === 'present'
    ? valueOf(member, inner)
    : narrowOptional(member, narrowingAt(sourceFile, node));
}

export function refuseOptionalUse(
  value: Expr | undefined,
  node: ts.Expression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (value === undefined || !isOptional(value.type)) return false;
  pushDiag(diagnostics, sourceFile, node, unnarrowedReadSentence(node, value.type, sourceFile));
  return true;
}

export function lowerOptionalRead(
  id: ts.Identifier,
  b: Binding,
  contextual: ShaderType | undefined,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const inner = optionalInner(b.type)!;
  const state = narrowedStateOf(sourceFile, id, b.type);
  if (state === 'present') return valueOf(rawRead(b), inner);
  const narrowed = narrowOptional(rawRead(b), narrowingAt(sourceFile, id));
  if (isOptional(contextual) && typeKey(optionalInner(contextual)!) === typeKey(inner))
    return narrowed;
  pushDiag(diagnostics, sourceFile, placeOf(id), unnarrowedReadSentence(id, b.type, sourceFile));
  return undefined;
}

export function lowerUndefinedValue(
  node: ts.Expression,
  contextual: ShaderType | undefined,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const inner = optionalInner(contextual);
  const absence = skipParens(node).kind === ts.SyntaxKind.NullKeyword ? 2 : 1;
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

export function lowerNullish(
  node: ts.BinaryExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual: ShaderType | undefined,
): Expr | undefined {
  const left = lowerOptionalOperand(node.left, sourceFile, scope, diagnostics);
  if (left === undefined) return undefined;
  const inner = optionalInner(left.type);
  if (inner === undefined) {
    scope.lower.expression(node.right, sourceFile, scope, [], left.type);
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
    narrowedStateOf(sourceFile, skipParens(node.right) as ts.Identifier, rightName.type) !==
      'present'
      ? rawRead(rightName)
      : isMemberPath(node.right)
        ? scope.lower.expression(node.right, sourceFile, scope, diagnostics)
        : scope.lower.expression(node.right, sourceFile, scope, diagnostics, rightCtx);
  const rightSetup = scope.takeHoisted(rightMark);
  if (right === undefined) return undefined;
  right = retargetIntLitCtx(right, node.right, inner);
  if (typeKey(right.type) === typeKey(inner)) {
    return scope.selectWithSetup(presentFlagOf(v), valueOf(v, inner), right, [], rightSetup);
  }
  if (isOptional(right.type) && typeKey(optionalInner(right.type)!) === typeKey(inner)) {
    const present =
      typeKey(right.type) === typeKey(v.type) ? v : presentOf(right.type, valueOf(v, inner));
    return scope.selectWithSetup(presentFlagOf(v), present, right, [], rightSetup);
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
  node: ts.BinaryExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const b = optionalBindingOf(node.left, scope);
  if (b === undefined) {
    const place = isMemberPath(node.left)
      ? scope.lower.lvalue(node.left, sourceFile, scope, diagnostics)
      : lowerOptionalOperand(node.left, sourceFile, scope, diagnostics);
    if (place === undefined) return undefined;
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
    return {
      s: 'if',
      arms: [
        {
          cond: notOf(presentFlagOf(place)),
          body: [...setup, { s: 'assign', target: place, expr: value }],
        },
      ],
    };
  }
  if (!b.mutable) {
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
        body: [...setup, { s: 'assign', target, expr: right }],
      },
    ],
  };
}

export function continuesOptionalChain(e: ts.Expression): boolean {
  let x: ts.Expression = e;
  for (;;) {
    if (ts.isPropertyAccessExpression(x) || ts.isElementAccessExpression(x)) {
      if (x.questionDotToken !== undefined) return true;
      x = x.expression;
      continue;
    }
    if (ts.isCallExpression(x)) {
      if (x.questionDotToken !== undefined) return true;
      x = x.expression;
      continue;
    }
    return false;
  }
}

export function lowerOptionalChain(
  node: ts.PropertyAccessExpression | ts.ElementAccessExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  read: () => Expr | undefined,
): Expr | undefined {
  const obj = lowerOptionalOperand(node.expression, sourceFile, scope, diagnostics);
  if (obj === undefined) return undefined;
  const inner = optionalInner(obj.type);
  if (inner === undefined) {
    scope.setChainAlias(node.expression, () => obj);
    return read();
  }
  const o = once(obj, node.expression, sourceFile, scope, diagnostics);
  if (o === undefined) return undefined;
  scope.setChainAlias(node.expression, () => valueOf(o, inner));
  const member = read();
  if (member === undefined) return undefined;
  const memberInner = optionalInner(member.type);
  if (memberInner !== undefined) {
    const out = optionalT(memberInner, (optionalAbsence(member.type)! | 1) as Absence);
    const converted = convertOptional(member, out, node, sourceFile, scope, diagnostics);
    if (converted === undefined) return undefined;
    return {
      op: 'select',
      type: out,
      cond: presentFlagOf(o),
      ifTrue: converted,
      ifFalse: absentOf(out, memberInner, (n) => scope.structByName(n), 1),
    };
  }
  return { op: 'construct', type: optionalT(member.type), args: [member, presentFlagOf(o)] };
}

export function optionalConditionSentence(
  node: ts.Expression,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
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
  node: ts.NonNullExpression,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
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
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const callee = node.expression;
  const chained =
    node.questionDotToken !== undefined ||
    ((ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee)) &&
      callee.questionDotToken !== undefined);
  if (!chained) return false;
  const obj =
    ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee)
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

export function bodyReturnsAbsence(body: ts.Block): number {
  let absence = 0;
  let bare = false;
  let valued = false;
  const visit = (n: ts.Node): void => {
    if (ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n)) return;
    if (ts.isReturnStatement(n)) {
      if (n.expression === undefined) bare = true;
      else if (absentLiteral(n.expression) !== undefined) absence |= absentLiteral(n.expression)!;
      else valued = true;
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(body);
  return absence | ((valued || absence !== 0) && (bare || !blockAlwaysReturns(body)) ? 1 : 0);
}

function blockAlwaysReturns(block: ts.Block): boolean {
  return statementsAlwaysReturn(block.statements);
}

function statementsAlwaysReturn(statements: readonly ts.Statement[]): boolean {
  const last = statements[statements.length - 1];
  return last !== undefined && statementTerminates(last);
}

function statementTerminates(s: ts.Statement): boolean {
  if (ts.isReturnStatement(s)) return true;
  if (
    ts.isExpressionStatement(s) &&
    ts.isIdentifier(s.expression) &&
    s.expression.text === 'discard'
  )
    return true;
  if (ts.isBlock(s)) return statementsAlwaysReturn(s.statements);
  if (ts.isIfStatement(s)) {
    if (s.elseStatement === undefined) return false;
    return statementTerminates(s.thenStatement) && statementTerminates(s.elseStatement);
  }
  if (ts.isSwitchStatement(s)) {
    const clauses = s.caseBlock.clauses;
    if (!clauses.some((c) => ts.isDefaultClause(c))) return false;
    return clauses.every((c) => statementsAlwaysReturn(c.statements));
  }
  return false;
}

export function lowerOptionalInitializer(
  init: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const b = optionalBindingOf(init, scope);
  if (b === undefined) return undefined;
  const id = skipParens(init) as ts.Identifier;
  const inner = optionalInner(b.type)!;
  const value =
    narrowedStateOf(sourceFile, id, b.type) === 'present'
      ? valueOf(rawRead(b), inner)
      : narrowOptional(rawRead(b), narrowingAt(sourceFile, id));
  noteValueType(init, value.type);
  return value;
}

function narrowOptional(value: Expr, state: ReturnType<typeof narrowingAt>): Expr {
  const old = optionalAbsence(value.type)!;
  if (typeof state !== 'number' || old !== 3) return value;
  const remaining = old & state;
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
  node: ts.Expression,
  sourceFile: ts.SourceFile,
  _scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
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
