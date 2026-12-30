import { isKeyBesideNumber } from '../key-flow.js';
import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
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
import { retargetIntegerSelection } from '../retarget-integer-selection.js';
import { fullMask } from './classes.js';
import { withUnionTag } from './coerce.js';
import { numberKind } from './mix.js';
import { unionAbsence, unionMembers, unionSlotName, unionT, unionTagCount } from './registry.js';
import { tagIn } from './key-test.js';

const isThere = (union: Expr): Expr =>
  tagIn(union, fullMask(unionMembers(union.type)!.length), unionTagCount(union.type));

function sameTagIn(value: Expr, target: ShaderType): Expr {
  return {
    op: 'construct',
    type: target,
    args: [
      { op: 'member', type: u32T, base: value, field: 'tag' },
      ...unionMembers(target)!.map<Expr>((type, i) => ({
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
      if (typeKey(right.type) !== typeKey(read.type) || isKeyBesideNumber(right.type, read.type))
        return undefined;
      return scope.selectWithSetup(node, isThere(union), read, right, [], setup);
    },
    (made) => made !== undefined,
  );
  return chosen ?? 'not-a-union';
}

function integerMemberOf(union: ShaderType): ShaderType | undefined {
  const members = unionMembers(union)!;
  const named = (key: string): ShaderType | undefined => members.find((m) => numberKind(m) === key);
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
  const members = unionMembers(read.type)!;
  const present = unionT(members);
  const literal = absentLiteral(node.right) ?? 0;
  const keepsState =
    (literal !== 0 && (unionAbsence(read.type) & literal) === literal) ||
    (contextual !== undefined && typeKey(contextual) === typeKey(read.type));
  const target = keepsState ? read.type : literal ? unionT(members, literal) : present;
  const mark = scope.hoistMark();
  const said = diagnostics.length;
  const lowered = scope.lower.expression(node.right, sourceFile, scope, diagnostics, target);
  if (lowered === undefined) {
    if (diagnostics.length === said) refuse(present, present);
    return undefined;
  }
  const whole = integerMemberOf(present);
  const right = whole
    ? retargetIntLitCtx(retargetIntegerSelection(lowered, node.right, whole), node.right, whole)
    : lowered;
  const ofLeft = keepsState || typeKey(right.type) === typeKey(read.type);
  const wanted = ofLeft ? read.type : unionT(members, unionAbsence(right.type));
  const isPresent = ofLeft && typeKey(right.type) === typeKey(present);
  const tagged = isPresent ? once(right, node.right, sourceFile, scope, diagnostics) : right;
  const setup = scope.takeHoisted(mark);
  if (tagged === undefined) return undefined;
  const other = isPresent ? sameTagIn(tagged, wanted) : withUnionTag(tagged, wanted, scope)!;
  if (typeKey(other.type) !== typeKey(wanted)) {
    refuse(present, right.type);
    return undefined;
  }
  const held = ofLeft ? left : sameTagIn(left, wanted);
  return scope.selectWithSetup(node, isThere(left), held, other, [], setup);
}
