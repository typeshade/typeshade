import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import { isIdentifier, isPrefixUnaryExpression } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { retargetIntLitCtx } from '../lit-coerce.js';
import { isMemberPath } from '../lower/optional-values/bindings.js';
import { once } from '../lower/optional-values/operands.js';
import { isStale, narrowingAt } from '../narrowing.js';
import { underAssertions } from '../narrowing/absent-sources.js';
import { absentLiteral } from '../optional.js';
import { fullMask } from './classes.js';
import { peek } from '../lower/peek.js';
import { literalMemberOf, withUnionTag } from './coerce.js';
import { unionAbsence, unionMembers, unionSlotName, unionT, unionTagCount } from './registry.js';
import { tagIn } from './test.js';

const isThere = (union: Expr): Expr =>
  tagIn(union, fullMask(unionMembers(union.type)!.length), unionTagCount(union.type));

function withoutAbsence(value: Expr, present: ShaderType): Expr {
  return {
    op: 'construct',
    type: present,
    args: [
      { op: 'member', type: u32T, base: value, field: 'tag' },
      ...unionMembers(present)!.map<Expr>((type, i) => ({
        op: 'member',
        type,
        base: value,
        field: unionSlotName(i),
      })),
    ],
  };
}

function mayBeCleared(left: Expression, sourceFile: SourceFile): boolean {
  const place = underAssertions(left);
  if (!isIdentifier(place) && !isMemberPath(place)) return false;
  const narrowing = narrowingAt(sourceFile, place);
  return narrowing === undefined || isStale(narrowing);
}

function narrowedOrRight(
  node: BinaryExpression,
  read: Expr,
  union: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | 'not-a-union' {
  const chosen = scope.keepingIf(
    () => {
      const said: TsCompilerDiagnostic[] = [];
      const mark = scope.hoistMark();
      const right = scope.lower.expression(node.right, sourceFile, scope, said, read.type);
      const setup = scope.takeHoisted(mark);
      if (right === undefined || said.some((d) => d.category === 'error')) return undefined;
      if (typeKey(right.type) !== typeKey(read.type)) return undefined;
      return scope.selectWithSetup(node, isThere(union), read, right, [], setup);
    },
    (made) => made !== undefined,
  );
  return chosen ?? 'not-a-union';
}

function unsigned(node: Expression): Expression {
  const e = underAssertions(node);
  return isPrefixUnaryExpression(e) && e.operator === SyntaxKind.MinusToken
    ? underAssertions(e.operand)
    : e;
}

function integerMemberOf(union: ShaderType): ShaderType | undefined {
  const members = unionMembers(union)!;
  const named = (key: string): ShaderType | undefined => members.find((m) => typeKey(m) === key);
  return named('f32') === undefined ? (named('i32') ?? named('u32')) : undefined;
}

export function lowerUnionNullish(
  node: BinaryExpression,
  read: Expr,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  refuse: (left: ShaderType, right: ShaderType) => void,
): Expr | undefined | 'not-a-union' {
  if (read.op === 'member' && unionAbsence(read.base.type) !== 0 && read.field !== 'tag')
    return mayBeCleared(node.left, sourceFile)
      ? narrowedOrRight(node, read, read.base, sourceFile, scope)
      : 'not-a-union';
  if (unionAbsence(read.type) === 0) return 'not-a-union';
  const left = once(read, node.left, sourceFile, scope, diagnostics);
  if (left === undefined) return undefined;
  const present = unionT(unionMembers(read.type)!);
  const keepsState =
    absentLiteral(node.right) !== undefined ||
    (contextual !== undefined && typeKey(contextual) === typeKey(read.type));
  const target = keepsState ? read.type : present;
  const member = literalMemberOf(present, unsigned(node.right));
  const context = member ?? target;
  const mark = scope.hoistMark();
  const said = diagnostics.length;
  const lowered = scope.lower.expression(node.right, sourceFile, scope, diagnostics, context);
  const whole = member ?? integerMemberOf(present);
  const right = lowered && whole ? retargetIntLitCtx(lowered, node.right, whole) : lowered;
  const setup = scope.takeHoisted(mark);
  if (right === undefined) {
    const plain = diagnostics.length === said && peek(node.right, sourceFile, scope)?.type;
    if (plain) refuse(present, plain);
    return undefined;
  }
  const ofLeft = keepsState || typeKey(right.type) === typeKey(read.type);
  const other = withUnionTag(right, ofLeft ? read.type : present, scope)!;
  if (typeKey(other.type) !== typeKey(ofLeft ? read.type : present)) {
    refuse(present, right.type);
    return undefined;
  }
  const held = ofLeft ? left : withoutAbsence(left, present);
  return scope.selectWithSetup(node, isThere(left), held, other, [], setup);
}
