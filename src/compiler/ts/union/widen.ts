// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { boolT, typeKey, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { once } from '../lower/optional-values/operands.js';
import { isOptional, optionalAbsence, optionalInner } from '../optional.js';
import { presentFlagOf, valueOf, zeroOfInner } from '../optional/values.js';
import { tagOfValue } from './coerce.js';
import { tagsLeft } from './read.js';
import { absentTagOf, isUnion, unionMembers, unionSlotName, unionTagCount } from './registry.js';

function tagsIn(from: ShaderType, to: ShaderType, left: number): readonly number[] | undefined {
  const [members, wanted] = [unionMembers(from), unionMembers(to)];
  if (members === undefined || wanted === undefined || typeKey(from) === typeKey(to))
    return undefined;
  const tags = members.map((m) => tagOfValue(wanted, m));
  for (const kind of ['undefined', 'null'] as const) {
    const tag = absentTagOf(from, kind);
    if (tag !== undefined) tags[tag] = absentTagOf(to, kind) ?? -1;
  }
  return tags.some((to, tag) => to < 0 && (left & (1 << tag)) !== 0) ? undefined : tags;
}

const lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });

function ofOptional(held: Expr, wanted: ShaderType, scope: LoweringScope): Expr | undefined {
  const inner = optionalInner(held.type)!;
  const absence = optionalAbsence(held.type)!;
  const at = tagOfValue(unionMembers(wanted)!, inner);
  const [undefinedTag, nullTag] = [absentTagOf(wanted, 'undefined'), absentTagOf(wanted, 'null')];
  const taken = [(absence & 1) === 0 || undefinedTag, (absence & 2) === 0 || nullTag];
  if (at < 0 || taken.includes(undefined)) return undefined;
  const choose = (cond: Expr, ifTrue: Expr, ifFalse: Expr): Expr => ({
    op: 'select',
    type: u32T,
    cond,
    ifTrue,
    ifFalse,
  });
  const isNull: Expr = { op: 'member', type: boolT, base: held, field: 'isNull' };
  const absent =
    absence === 3
      ? choose(isNull, lit(nullTag!), lit(undefinedTag!))
      : lit(absence === 2 ? nullTag! : undefinedTag!);
  return {
    op: 'construct',
    type: wanted,
    args: [
      choose(presentFlagOf(held), lit(at), absent),
      ...unionMembers(wanted)!.map((type, i) =>
        i === at ? valueOf(held, type) : zeroOfInner(type, (name) => scope.structByName(name)),
      ),
    ],
  };
}

export function widenedUnion(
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
      : tagsIn(value.type, wanted, tagsLeft(value.type, node, scope) ?? ~0);
  if (tags === undefined) return value;
  const held = once(value, node, sourceFile, scope, diagnostics);
  if (held === undefined) return undefined;
  const tag: Expr = { op: 'member', type: u32T, base: held, field: 'tag' };
  const last = unionTagCount(value.type) - 1;
  const slots = unionMembers(wanted)!.map<Expr>((type, i) => {
    const from = tags.indexOf(i);
    return from < 0
      ? zeroOfInner(type, (name) => scope.structByName(name))
      : { op: 'member', type, base: held, field: unionSlotName(from) };
  });
  const cases = tags.slice(0, last).map((to, from) => [from, lit(Math.max(to, 0))] as const);
  return {
    op: 'construct',
    type: wanted!,
    args: [
      tags.every((to, from) => to === from)
        ? tag
        : {
            op: 'matchExpr',
            type: u32T,
            scrutinee: tag,
            cases,
            default: lit(Math.max(tags[last]!, 0)),
          },
      ...slots,
    ],
  };
}
