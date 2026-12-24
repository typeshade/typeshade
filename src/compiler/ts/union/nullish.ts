import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { isMemberPath } from '../lower/optional-values/bindings.js';
import { once } from '../lower/optional-values/operands.js';
import { isStale, narrowingAt } from '../narrowing.js';
import { underAssertions } from '../narrowing/absent-sources.js';
import { absentLiteral } from '../optional.js';
import { fullMask } from './classes.js';
import { withUnionTag } from './coerce.js';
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

export function lowerUnionNullish(
  node: BinaryExpression,
  read: Expr,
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
  const context = absentLiteral(node.right) === undefined ? present : read.type;
  const mark = scope.hoistMark();
  const right = scope.lower.expression(node.right, sourceFile, scope, diagnostics, context);
  const setup = scope.takeHoisted(mark);
  if (right === undefined) return undefined;
  const ofLeft = typeKey(right.type) === typeKey(read.type);
  const other = ofLeft ? right : withUnionTag(right, present, scope)!;
  if (!ofLeft && typeKey(other.type) !== typeKey(present)) {
    refuse(present, other.type);
    return undefined;
  }
  const held = ofLeft ? left : withoutAbsence(left, present);
  return scope.selectWithSetup(node, isThere(left), held, other, [], setup);
}
