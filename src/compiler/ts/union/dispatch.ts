// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../context.js';
import { identityKey } from '../optional/logical-key.js';
import { anOf } from '../lower/optional-values/sentences.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from '../lower/push-diag.js';
import { once } from '../lower/optional-values/operands.js';
import { EVERY_TAG, holdsTag } from './classes.js';
import { unionOf } from './coerce.js';
import { beforeChoice } from './ordered-operands.js';
import { tagsLeft } from './read.js';
import { mayBeUnionMember, unionMembers, unionSlotName, unionT } from './registry.js';

export interface TaggedOperand {
  readonly node: Expression;
  readonly value: Expr;
}

export interface CaseOperand {
  readonly node: Expression;
  readonly member: ShaderType | undefined;
  readonly value: Expr;
}

export interface CaseLowering {
  readonly prepare: (
    cases: readonly CaseOperand[],
    diagnostics: TsCompilerDiagnostic[],
  ) => readonly CaseOperand[] | undefined;
  readonly lower: (
    diagnostics: TsCompilerDiagnostic[],
    cases: readonly CaseOperand[],
  ) => Expr | undefined;
  readonly join?: (compared: Expr, valueOf: (node: Expression) => Expr | undefined) => Expr;
}

interface Settled {
  readonly operand: TaggedOperand;
  readonly members: readonly ShaderType[] | undefined;
  readonly tags: readonly number[];
  readonly value: Expr;
}

const tagOf = (value: Expr): Expr => ({ op: 'member', type: u32T, base: value, field: 'tag' });

function tagsOf(operand: TaggedOperand, scope: LoweringScope): readonly number[] {
  const all = (unionMembers(operand.value.type) ?? []).map((_, tag) => tag);
  const mask = tagsLeft(operand.value.type, operand.node, scope) ?? EVERY_TAG;
  const left = all.filter((tag) => holdsTag(mask, tag));
  return left.length === 0 ? all : left;
}

function combinations(counts: readonly number[]): number[][] {
  return counts.reduce<number[][]>(
    (acc, count) =>
      acc.flatMap((prefix) => Array.from({ length: count }, (_, t) => [...prefix, t])),
    [[]],
  );
}

function resultTypeOf(
  results: readonly Expr[],
  settled: readonly Settled[],
): { readonly type: ShaderType; readonly union: boolean } {
  const distinct = new Map<string, ShaderType>();
  for (const r of results) distinct.set(identityKey(r.type), r.type);
  if (distinct.size === 1) return { type: results[0]!.type, union: false };
  const declared = settled.flatMap((s) => s.members ?? []);
  const ordered = [
    ...declared.filter(
      (m, i) =>
        distinct.has(identityKey(m)) &&
        declared.findIndex((d) => identityKey(d) === identityKey(m)) === i,
    ),
    ...[...distinct.values()].filter(
      (t) => !declared.some((m) => identityKey(m) === identityKey(t)),
    ),
  ];
  return { type: unionT(ordered), union: true };
}

export const canHoldUnion = (types: readonly ShaderType[]): boolean =>
  types.every(mayBeUnionMember);

export function dispatchOnTags(
  site: Expression,
  operands: readonly TaggedOperand[],
  how: CaseLowering,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (!scope.canHoist()) {
    pushDiag(
      diagnostics,
      sourceFile,
      site,
      `"${site.getText(sourceFile)}" dispatches on the tag of a union, so it needs a statement of its ` +
        `own: take it in a const on a line of its own first, or, in a loop's condition, in a local the body assigns.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const settled: Settled[] = [];
  for (const operand of operands) {
    const members = unionMembers(operand.value.type);
    const value =
      members === undefined
        ? operand.value
        : once(operand.value, operand.node, sourceFile, scope, diagnostics);
    if (value === undefined) return undefined;
    settled.push({ operand, members, tags: tagsOf(operand, scope), value });
  }
  const tagged = settled.filter((s) => s.members !== undefined);
  const results: Expr[] = [];
  const found: TsCompilerDiagnostic[] = [];
  let failed = false;
  for (const combo of combinations(tagged.map((s) => s.tags.length))) {
    let at = 0;
    const cases = settled.map<CaseOperand>((s) => {
      if (s.members === undefined)
        return { node: s.operand.node, member: undefined, value: s.value };
      const tag = s.tags[combo[at++]!]!;
      const member = s.members[tag]!;
      const value: Expr = { op: 'member', type: member, base: s.value, field: unionSlotName(tag) };
      return { node: s.operand.node, member, value };
    });
    const here: TsCompilerDiagnostic[] = [];
    const lowered = lowerCaseWithin(cases, how, scope, here);
    for (const d of here) if (!found.some((f) => f.message === d.message)) found.push(d);
    if (lowered === undefined || here.length > 0) failed = true;
    else results.push(lowered);
  }
  diagnostics.push(...found);
  if (failed) return undefined;
  const { type, union } = resultTypeOf(results, settled);
  if (union && !canHoldUnion(results.map((r) => r.type))) return undefined;
  const wrap = (e: Expr): Expr =>
    union ? (unionOf(type, e, (n) => scope.structByName(n)) ?? e) : e;
  const build = (depth: number, prefix: readonly number[]): Expr => {
    if (depth === tagged.length)
      return wrap(
        results[
          indexOf(
            prefix,
            tagged.map((s) => s.tags.length),
          )
        ]!,
      );
    const { tags } = tagged[depth]!;
    const count = tags.length;
    const scrutinee = tagOf(tagged[depth]!.value);
    const inner = Array.from({ length: count }, (_, t) => build(depth + 1, [...prefix, t]));
    return {
      op: 'matchExpr',
      type,
      scrutinee,
      cases: inner.slice(0, -1).map((e, t) => [tags[t]!, e] as const),
      default: inner[count - 1]!,
    };
  };
  const built = build(0, []);
  const valueOf = (node: Expression): Expr | undefined =>
    settled.find((s) => s.operand.node === node)?.value;
  return beforeChoice(
    how.join?.(built, valueOf) ?? built,
    settled.map((s) => ({ node: s.operand.node, value: s.value })),
    scope,
  );
}

function indexOf(prefix: readonly number[], counts: readonly number[]): number {
  return prefix.reduce((acc, t, i) => acc * counts[i]! + t, 0);
}

function lowerCaseWithin(
  cases: readonly CaseOperand[],
  how: CaseLowering,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const prepared = how.prepare(cases, diagnostics);
  if (prepared === undefined) return undefined;
  for (const c of prepared) scope.setChainAlias(c.node, () => c.value);
  try {
    const mark = diagnostics.length;
    const lowered = how.lower(diagnostics, prepared);
    const where = cases
      .filter((c) => c.member !== undefined)
      .map((c) => `"${c.node.getText()}" is ${anOf(authorTypeText(c.member!))}`)
      .join(' and ');
    for (let i = mark; i < diagnostics.length; i++)
      diagnostics[i] = {
        ...diagnostics[i]!,
        message: `${diagnostics[i]!.message} This is the case where ${where}.`,
      };
    return lowered;
  } finally {
    for (const c of prepared) scope.setChainAlias(c.node, undefined);
  }
}
