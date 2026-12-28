// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../context.js';
import { anOf } from '../lower/optional-values/sentences.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from '../lower/push-diag.js';
import { once } from '../lower/optional-values/operands.js';
import { unionOf } from './coerce.js';
import { isFixedObject, isTheSameLater } from '../sequence/arguments.js';
import { runningFirst } from '../sequence/moved.js';
import { mustRunOnce } from '../sequence/runs-once.js';
import { beforeChoice } from './ordered-operands.js';
import { mayBeUnionMember, unionMembers, unionSlotName, unionT } from './registry.js';

export interface TaggedOperand {
  readonly node: Expression;
  readonly value: Expr;
  readonly isWhole?: boolean;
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
  readonly lower: (diagnostics: TsCompilerDiagnostic[]) => Expr | undefined;
  readonly runsOperandsFirst?: boolean;
}

interface Settled {
  readonly operand: TaggedOperand;
  readonly members: readonly ShaderType[] | undefined;
  readonly value: Expr;
}

const tagOf = (value: Expr): Expr => ({ op: 'member', type: u32T, base: value, field: 'tag' });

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
  for (const r of results) distinct.set(typeKey(r.type), r.type);
  if (distinct.size === 1) return { type: results[0]!.type, union: false };
  const declared = settled.flatMap((s) => s.members ?? []);
  const ordered = [
    ...declared.filter(
      (m, i) =>
        distinct.has(typeKey(m)) && declared.findIndex((d) => typeKey(d) === typeKey(m)) === i,
    ),
    ...[...distinct.values()].filter((t) => !declared.some((m) => typeKey(m) === typeKey(t))),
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
  const read: Settled[] = [];
  for (const operand of operands) {
    const members = operand.isWhole === true ? undefined : unionMembers(operand.value.type);
    const value =
      members === undefined
        ? operand.value
        : once(operand.value, operand.node, sourceFile, scope, diagnostics);
    if (value === undefined) return undefined;
    read.push({ operand, members, value });
  }
  const isHeldCall = how.runsOperandsFirst === true;
  const settled = isHeldCall ? operandsFirst(read, scope) : read;
  const tagged = settled.filter((s) => s.members !== undefined);
  const results: Expr[] = [];
  const found: TsCompilerDiagnostic[] = [];
  let failed = false;
  for (const combo of combinations(tagged.map((s) => s.members!.length))) {
    let at = 0;
    const cases = settled.map<CaseOperand>((s) => {
      if (s.members === undefined)
        return { node: s.operand.node, member: undefined, value: s.value };
      const tag = combo[at++]!;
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
            tagged.map((s) => s.members!.length),
          )
        ]!,
      );
    const count = tagged[depth]!.members!.length;
    const scrutinee = tagOf(tagged[depth]!.value);
    const inner = Array.from({ length: count }, (_, t) => build(depth + 1, [...prefix, t]));
    return {
      op: 'matchExpr',
      type,
      scrutinee,
      cases: inner.slice(0, -1).map((e, t) => [t, e] as const),
      default: inner[count - 1]!,
    };
  };
  const choice = build(0, []);
  if (isHeldCall)
    return runningFirst(
      choice,
      settled.filter((s, i) => s !== read[i]).map((s) => s.value),
    );
  return beforeChoice(
    choice,
    settled.map((s) => ({ node: s.operand.node, value: s.value })),
    scope,
  );
}

function operandsFirst(settled: readonly Settled[], scope: LoweringScope): readonly Settled[] {
  const runs = settled.some((s) => scope.runsCode(s.value));
  return settled.map((s) => {
    const { value } = s;
    const waits = runs && !isTheSameLater(value) && !isFixedObject(value);
    if (!waits && !mustRunOnce(value, scope)) return s;
    return { ...s, value: scope.hoistBeforeChoice('_arg', value, s.operand.node) };
  });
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
    const lowered = how.lower(diagnostics);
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
