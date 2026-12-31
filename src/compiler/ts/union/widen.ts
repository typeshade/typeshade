// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { boolT, typeKey, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { once } from '../lower/optional-values/operands.js';
import { isOptional, optionalAbsence, optionalInner } from '../optional.js';
import { presentFlagOf, presentOf, valueOf, zeroOfInner } from '../optional/values.js';
import { EVERY_TAG, holdsTag, onlyTag, type TagSet } from './classes.js';
import { tagOfValue, withUnionTag } from './coerce.js';
import { tagsLeft } from './read.js';
import { absentTagOf, isUnion, unionMembers, unionSlotName } from './registry.js';

function tagsIn(from: ShaderType, to: ShaderType, left: TagSet): readonly number[] | undefined {
  const [members, wanted] = [unionMembers(from), unionMembers(to)];
  if (members === undefined || wanted === undefined || typeKey(from) === typeKey(to))
    return undefined;
  const tags = members.map((m) => tagOfValue(wanted, m));
  for (const kind of ['undefined', 'null'] as const) {
    const tag = absentTagOf(from, kind);
    if (tag !== undefined) tags[tag] = absentTagOf(to, kind) ?? -1;
  }
  return tags.some((to, tag) => to < 0 && holdsTag(left, tag)) ? undefined : tags;
}

const lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });

const choose = (cond: Expr, ifTrue: Expr, ifFalse: Expr): Expr => ({
  op: 'select',
  type: u32T,
  cond,
  ifTrue,
  ifFalse,
});

const isTag = (tag: Expr, value: number): Expr => ({
  op: 'compare',
  type: boolT,
  cop: '==',
  a: tag,
  b: lit(value),
});

const mapped = (tag: Expr, tags: readonly number[]): Expr =>
  tags.reduce<Expr>(
    (rest, to, from) => (to === from || to < 0 ? rest : choose(isTag(tag, from), lit(to), rest)),
    tag,
  );

const tagOf = (union: Expr): Expr => ({ op: 'member', type: u32T, base: union, field: 'tag' });

const slotsOf = (union: Expr, wanted: ShaderType, tags: readonly number[], scope: LoweringScope) =>
  unionMembers(wanted)!.map<Expr>((type, i) => {
    const from = tags.indexOf(i);
    return from < 0
      ? zeroOfInner(type, (name) => scope.structByName(name))
      : { op: 'member', type, base: union, field: unionSlotName(from) };
  });

function ofOptional(held: Expr, wanted: ShaderType, scope: LoweringScope): Expr | undefined {
  const inner = optionalInner(held.type)!;
  const absence = optionalAbsence(held.type)!;
  const [undefinedTag, nullTag] = [absentTagOf(wanted, 'undefined'), absentTagOf(wanted, 'null')];
  const taken = [(absence & 1) === 0 || undefinedTag, (absence & 2) === 0 || nullTag];
  const value = valueOf(held, inner);
  const tags = isUnion(inner) ? tagsIn(inner, wanted, EVERY_TAG) : undefined;
  const at = tagOfValue(unionMembers(wanted)!, inner);
  if ((tags === undefined && at < 0) || taken.includes(undefined)) return undefined;
  const isNull: Expr = { op: 'member', type: boolT, base: held, field: 'isNull' };
  const absent =
    absence === 3
      ? choose(isNull, lit(nullTag!), lit(undefinedTag!))
      : lit(absence === 2 ? nullTag! : undefinedTag!);
  const present = tags === undefined ? lit(at) : mapped(tagOf(value), tags);
  const slots =
    tags === undefined
      ? unionMembers(wanted)!.map((type, i) =>
          i === at ? value : zeroOfInner(type, (name) => scope.structByName(name)),
        )
      : slotsOf(value, wanted, tags, scope);
  return {
    op: 'construct',
    type: wanted,
    args: [choose(presentFlagOf(held), present, absent), ...slots],
  };
}

function widenedUnion(
  value: Expr,
  wanted: ShaderType | undefined,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (isUnion(wanted) && isOptional(value.type)) {
    if (ofOptional(value, wanted!, scope) === undefined) return value;
    const held = once(value, node, sourceFile, scope, diagnostics);
    return held && ofOptional(held, wanted!, scope);
  }
  const tags =
    wanted === undefined
      ? undefined
      : tagsIn(value.type, wanted, tagsLeft(value.type, node, scope) ?? EVERY_TAG);
  if (tags === undefined) return value;
  const held = once(value, node, sourceFile, scope, diagnostics);
  return held && retagged(held, wanted!, tags, scope);
}

const retagged = (
  held: Expr,
  wanted: ShaderType,
  tags: readonly number[],
  scope: LoweringScope,
): Expr => ({
  op: 'construct',
  type: wanted,
  args: [mapped(tagOf(held), tags), ...slotsOf(held, wanted, tags, scope)],
});

export interface DefinedPart {
  readonly isDefined: (held: Expr) => Expr;
  readonly value: (held: Expr) => Expr;
}

export function definedPart(
  from: ShaderType,
  wanted: ShaderType,
  node: Expression,
  scope: LoweringScope,
): DefinedPart | undefined {
  const absent = absentTagOf(from, 'undefined');
  if (absent === undefined || !isUnion(wanted)) return undefined;
  const isSame = typeKey(from) === typeKey(wanted);
  const left = (tagsLeft(from, node, scope) ?? EVERY_TAG) & ~onlyTag(absent);
  const tags = isSame ? undefined : tagsIn(from, wanted, left);
  if (!isSame && tags === undefined) return undefined;
  return {
    isDefined: (held) => ({
      op: 'compare',
      type: boolT,
      cop: '!=',
      a: tagOf(held),
      b: lit(absent),
    }),
    value: (held) => (tags === undefined ? held : retagged(held, wanted, tags, scope)),
  };
}

export function intoUnion(
  value: Expr | undefined,
  wanted: ShaderType | undefined,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const tagged = withUnionTag(value, wanted, scope);
  return tagged && widenedUnion(tagged, wanted, node, sourceFile, scope, diagnostics);
}

export function intoOptionalUnion(
  value: Expr,
  wanted: ShaderType,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const inner = optionalInner(wanted);
  if (!isUnion(inner)) return value;
  const held = intoUnion(value, inner, node, sourceFile, scope, diagnostics);
  return held && typeKey(held.type) === typeKey(inner!) ? presentOf(wanted, held) : held;
}

export const unionHolds = (
  wanted: ShaderType | undefined,
  value: Expr,
  scope: LoweringScope,
): boolean =>
  isUnion(wanted) && isOptional(value.type) && ofOptional(value, wanted!, scope) !== undefined;
