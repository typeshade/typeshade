import type ts from 'typescript';
import { TS_CODES } from '../codes.js';
import { classOfStruct, type LoweringScope } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { tagEligible } from './eligible.js';
import { madeBelow } from './made-classes.js';
import { isTaggedBase, wantTag } from './state.js';

type Role = 'method' | 'get' | 'set';

interface Step {
  readonly from?: string;
  readonly to: string;
  readonly node: ts.Node;
}

interface ClassRecord {
  readonly steps: Step[];
  readonly seen: Map<string, Set<string>>;
  readonly lifted: Set<string>;
  readonly tested: Set<string>;
  readonly picked: Map<string, { member: string; role: Role }>;
  scope: LoweringScope;
}

const records = new WeakMap<ts.SourceFile, ClassRecord>();

function recordOf(sourceFile: ts.SourceFile, scope: LoweringScope): ClassRecord {
  const record = records.get(sourceFile) ?? {
    steps: [],
    seen: new Map(),
    lifted: new Set(),
    tested: new Set(),
    picked: new Map(),
    scope,
  };
  record.scope = scope;
  records.set(sourceFile, record);
  return record;
}

const differ = (a: string, b: string, member: string, role: Role, scope: LoweringScope): boolean =>
  memberFunctionOf(a, member, role, scope)?.cf.node !==
  memberFunctionOf(b, member, role, scope)?.cf.node;

export function stepToUntagged(
  from: string | undefined,
  to: string,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): void {
  if (!isTaggedBase(sourceFile, to))
    recordOf(sourceFile, scope).steps.push({ to, node, ...(from === undefined ? {} : { from }) });
}

export function liftedToTagged(
  from: string,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): void {
  if (!isTaggedBase(sourceFile, from)) recordOf(sourceFile, scope).lifted.add(from);
}

export function classTested(cls: string, sourceFile: ts.SourceFile, scope: LoweringScope): void {
  recordOf(sourceFile, scope).tested.add(cls);
}

export function classAsked(cls: string, sourceFile: ts.SourceFile, scope: LoweringScope): void {
  if (isTaggedBase(sourceFile, cls)) return;
  const { seen } = recordOf(sourceFile, scope);
  seen.set(cls, new Set(madeBelow(cls, sourceFile, scope)));
}

export function memberPicked(
  cls: string,
  member: string,
  role: Role,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): void {
  const record = recordOf(sourceFile, scope);
  record.picked.set(`${role} ${member}`, { member, role });
  if (isTaggedBase(sourceFile, cls)) return;
  const known = record.seen.get(cls) ?? new Set<string>();
  for (const below of madeBelow(cls, sourceFile, scope))
    if (differ(cls, below, member, role, scope)) known.add(below);
  record.seen.set(cls, known);
}

function lostClasses(
  record: ClassRecord,
  sourceFile: ts.SourceFile,
): Map<string, { below: Set<string>; node: ts.Node }> {
  const lost = new Map<string, { below: Set<string>; node: ts.Node }>();
  for (let grew = true; grew;) {
    grew = false;
    for (const { from, to, node } of record.steps) {
      const at = lost.get(to) ?? { below: new Set<string>(), node };
      lost.set(to, at);
      const size = at.below.size;
      const source = from ?? to;
      if (from !== undefined) at.below.add(from);
      if (from === undefined || isTaggedBase(sourceFile, from))
        for (const below of madeBelow(source, sourceFile, record.scope)) at.below.add(below);
      for (const below of lost.get(source)?.below ?? []) at.below.add(below);
      grew ||= at.below.size > size;
    }
  }
  return lost;
}

function matters(cls: string, below: string, record: ClassRecord): boolean {
  const { scope } = record;
  if (record.seen.get(cls)?.has(below) === true) return true;
  if (!record.lifted.has(cls)) return false;
  const passes = (name: string, tested: string): boolean =>
    name === tested || scope.extendsStruct(name, tested);
  return (
    [...record.tested].some((tested) => passes(cls, tested) !== passes(below, tested)) ||
    [...record.picked.values()].some((p) => differ(cls, below, p.member, p.role, scope))
  );
}

const shown = (cls: string): string => classOfStruct(cls).written;

export function settleLostClasses(sourceFile: ts.SourceFile): TsCompilerDiagnostic[] {
  const record = records.get(sourceFile);
  records.delete(sourceFile);
  if (record === undefined) return [];
  const refusals: TsCompilerDiagnostic[] = [];
  for (const [cls, { below, node }] of lostClasses(record, sourceFile)) {
    const missed = [...below].find((one) => matters(cls, one, record));
    if (missed === undefined) continue;
    if (tagEligible(cls, record.scope)) {
      wantTag(sourceFile, cls);
      continue;
    }
    refusals.push(
      makeDiagnostic(
        sourceFile,
        node,
        `A value typed "${shown(cls)}" can hold a "${shown(missed)}" here, and its class is asked ` +
          `for at run time. "${shown(cls)}" or a class below it has a setter, a method that ` +
          `returns "this" or a method that takes a function, so the value cannot keep its class ` +
          `yet. Use the value as it was typed before this step (Rule 8.9).`,
        TS_CODES.UNSUPPORTED,
      ),
    );
  }
  return refusals;
}
