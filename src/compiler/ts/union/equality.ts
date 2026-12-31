// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { boolT } from '../../../core/ir/types.js';
import { keysOf } from '../key-types.js';
import { isEqualityOperator } from '../lower/expression/operators.js';
import { optionalInner } from '../optional/registry.js';
import { notOf } from '../optional/values.js';
import {
  fullMask,
  NO_TAG,
  onlyTag,
  typeofClassOf,
  type TagSet,
  type TypeofClass,
} from './classes.js';
import { absentTagOf, unionAbsence, unionMembers, unionTagCount } from './registry.js';
import { tagIn } from './key-test.js';

const isLoose = (operator: SyntaxKind): boolean =>
  operator === SyntaxKind.EqualsEqualsToken || operator === SyntaxKind.ExclamationEqualsToken;

const isNegated = (operator: SyntaxKind): boolean =>
  operator === SyntaxKind.ExclamationEqualsToken ||
  operator === SyntaxKind.ExclamationEqualsEqualsToken;

const bool = (value: boolean): Expr => ({ op: 'lit', type: boolT, value });
const both = (lop: '&&' | '||', a: Expr, b: Expr): Expr => ({
  op: 'logical',
  type: boolT,
  lop,
  a,
  b,
});
const classesOf = (type: ShaderType | 'number'): readonly TypeofClass[] => {
  if (type === 'number') return ['number'];
  if (optionalInner(type) !== undefined) return [];
  return (unionMembers(type) ?? [type]).map(typeofClassOf);
};

const holdsVector = (type: ShaderType | 'number'): boolean =>
  type !== 'number' && (unionMembers(type) ?? [type]).some((m) => m.kind === 'vec');

const isNoNumber = (type: ShaderType | 'number'): boolean =>
  type !== 'number' && keysOf(type)?.every((k) => Number.isNaN(Number(k))) === true;

export function unequalKinds(
  operator: SyntaxKind,
  left: ShaderType | 'number',
  right: ShaderType | 'number',
): (a: ShaderType | 'number', b: ShaderType | 'number') => Expr | undefined {
  const classes = classesOf(right);
  const mayBeEqual =
    isEqualityOperator(operator) &&
    !holdsVector(left) &&
    !holdsVector(right) &&
    classesOf(left).some((c) => classes.includes(c));
  return (a, b) =>
    mayBeEqual &&
    classesOf(a)[0] !== classesOf(b)[0] &&
    (!isLoose(operator) || isNoNumber(a) || isNoNumber(b))
      ? bool(isNegated(operator))
      : undefined;
}

export const comparesAbsent = (
  operator: SyntaxKind,
  left: ShaderType,
  right: ShaderType,
): boolean =>
  isEqualityOperator(operator) && (unionAbsence(left) !== 0 || unionAbsence(right) !== 0);

export function withAbsentStates(
  operator: SyntaxKind,
  left: Expr,
  right: Expr,
  compared: Expr,
): Expr {
  const holds = (e: Expr, mask: TagSet): Expr =>
    unionMembers(e.type) === undefined
      ? bool(mask !== NO_TAG)
      : tagIn(e, mask, unionTagCount(e.type));
  const membersOf = (e: Expr): TagSet => fullMask(unionMembers(e.type)?.length ?? 1);
  const absent = (e: Expr, kind: 'undefined' | 'null'): TagSet => {
    const tag = unionMembers(e.type) === undefined ? undefined : absentTagOf(e.type, kind);
    return onlyTag(tag);
  };
  const same = isNegated(operator) ? notOf(compared) : compared;
  const present = both(
    '&&',
    both('&&', holds(left, membersOf(left)), holds(right, membersOf(right))),
    same,
  );
  const [undefinedLeft, nullLeft] = [absent(left, 'undefined'), absent(left, 'null')];
  const [undefinedRight, nullRight] = [absent(right, 'undefined'), absent(right, 'null')];
  const pairs: readonly (readonly [TagSet, TagSet])[] = isLoose(operator)
    ? [[undefinedLeft | nullLeft, undefinedRight | nullRight]]
    : [
        [undefinedLeft, undefinedRight],
        [nullLeft, nullRight],
      ];
  const equal = pairs
    .filter(([l, r]) => l !== NO_TAG && r !== NO_TAG)
    .reduce((so, [l, r]) => both('||', so, both('&&', holds(left, l), holds(right, r))), present);
  return isNegated(operator) ? notOf(equal) : equal;
}
