import type { Node, SourceFile } from 'typescript/ast';
import { TS_CODES } from '../codes.js';
import { fileRunTable } from '../source-file/run-state.js';
import { classOfStruct, type LoweringScope } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { onlyReadsFields } from './field-only.js';
import { tagEligible } from './eligible.js';
import { hierarchyOf } from './hierarchy.js';
import { isTaggedBase, wantTagForLost } from './state.js';

interface Pick {
  readonly cls: string;
  readonly member: string;
  readonly role: 'method' | 'get' | 'set';
}

interface Step {
  readonly from: string;
  readonly to: string;
  readonly down: boolean;
  readonly fresh: boolean;
  readonly node: Node;
  readonly use: Node | 'any';
}

interface Lost {
  readonly below: Map<string, Step>;
}

interface ClassRecord {
  readonly steps: Step[];
  readonly upcast: Set<string>;
  readonly castDown: Set<string>;
  readonly leftOut: Set<string>;
  readonly lifted: Set<string>;
  readonly tested: Set<string>;
  readonly picks: Map<string, Pick>;
  scope: LoweringScope;
}

const upcastBefore = fileRunTable<ReadonlySet<string>>();
const records = fileRunTable<ClassRecord>();

function recordOf(sourceFile: SourceFile, scope: LoweringScope): ClassRecord {
  const record = records.get(sourceFile) ?? {
    steps: [],
    upcast: new Set(),
    castDown: new Set(),
    leftOut: new Set(),
    lifted: new Set(),
    tested: new Set(),
    picks: new Map(),
    scope,
  };
  record.scope = scope;
  records.set(sourceFile, record);
  return record;
}

export function classUpcast(from: string, sourceFile: SourceFile, scope: LoweringScope): void {
  recordOf(sourceFile, scope).upcast.add(from);
}

export function mayHold(cls: string, sourceFile: SourceFile, scope: LoweringScope): boolean {
  if (upcastBefore.get(sourceFile)?.has(cls) === true) return true;
  recordOf(sourceFile, scope).leftOut.add(cls);
  return false;
}

export function stepToUntagged(step: Step, sourceFile: SourceFile, scope: LoweringScope): void {
  if (isTaggedBase(sourceFile, step.to)) return;
  if (step.use !== 'any' && onlyReadsFields(step.use, step.to, scope)) return;
  recordOf(sourceFile, scope).steps.push(step);
}

export function liftedToTagged(from: string, sourceFile: SourceFile, scope: LoweringScope): void {
  recordOf(sourceFile, scope).lifted.add(from);
}

export function classTested(cls: string, sourceFile: SourceFile, scope: LoweringScope): void {
  recordOf(sourceFile, scope).tested.add(cls);
}

export function castDownFrom(cls: string, sourceFile: SourceFile, scope: LoweringScope): void {
  recordOf(sourceFile, scope).castDown.add(cls);
}

export function memberPicked(
  cls: string,
  member: string,
  role: Pick['role'],
  sourceFile: SourceFile,
  scope: LoweringScope,
): void {
  recordOf(sourceFile, scope).picks.set(`${cls} ${role} ${member}`, { cls, member, role });
}

const heldBelow = (cls: string, { upcast, scope }: ClassRecord): string[] =>
  hierarchyOf(cls, scope.classOrigins())
    .slice(1)
    .filter((name) => upcast.has(name));

function lostAt(
  { from, to, down, fresh }: Step,
  lost: ReadonlyMap<string, Lost>,
  record: ClassRecord,
  sourceFile: SourceFile,
): string[] {
  if (down) return heldBelow(to, record);
  if (fresh) return [from];
  const held = isTaggedBase(sourceFile, from) ? heldBelow(from, record) : [];
  return [from, ...held, ...(lost.get(from)?.below.keys() ?? [])];
}

function lostClasses(record: ClassRecord, sourceFile: SourceFile): Map<string, Lost> {
  const lost = new Map<string, Lost>();
  for (let grew = true; grew;) {
    grew = false;
    for (const step of record.steps)
      for (const one of lostAt(step, lost, record, sourceFile)) {
        const at = lost.get(step.to) ?? { below: new Map<string, Step>() };
        lost.set(step.to, at);
        if (at.below.has(one)) continue;
        at.below.set(one, step);
        grew = true;
      }
  }
  return lost;
}

function isAskedApart(cls: string, below: string, record: ClassRecord): boolean {
  const { scope, castDown, lifted, tested } = record;
  if (castDown.has(cls)) return true;
  const runsAnother = ({ member, role }: Pick): boolean =>
    memberFunctionOf(cls, member, role, scope)?.cf.node !==
    memberFunctionOf(below, member, role, scope)?.cf.node;
  const picks = [...record.picks.values()];
  if (picks.some((pick) => (pick.cls === cls || lifted.has(cls)) && runsAnother(pick))) return true;
  const passes = (name: string, one: string): boolean =>
    name === one || scope.extendsStruct(name, one);
  return lifted.has(cls) && [...tested].some((one) => passes(cls, one) !== passes(below, one));
}

const shown = (cls: string): string => classOfStruct(cls).written;

export function settleLostClasses(sourceFile: SourceFile): {
  readonly refusals: readonly TsCompilerDiagnostic[];
  readonly again: boolean;
} {
  const record = records.get(sourceFile);
  records.delete(sourceFile);
  if (record === undefined) return { refusals: [], again: false };
  const again = [...record.leftOut].some((cls) => record.upcast.has(cls));
  upcastBefore.set(
    sourceFile,
    new Set([...(upcastBefore.get(sourceFile) ?? []), ...record.upcast]),
  );
  const refusals: TsCompilerDiagnostic[] = [];
  const lost = lostClasses(record, sourceFile);
  const settled = new Set<string>();
  for (let grew = true; grew;) {
    grew = false;
    for (const [cls, { below }] of lost) {
      if (settled.has(cls)) continue;
      const hit = [...below].find(([one]) => isAskedApart(cls, one, record));
      if (hit === undefined) continue;
      const [missed, step] = hit;
      settled.add(cls);
      grew = true;
      if (tagEligible(cls, record.scope)) {
        wantTagForLost(sourceFile, cls, step);
        for (const { from, to, down, fresh } of record.steps)
          if (to === cls && !down && !fresh) record.lifted.add(from);
        continue;
      }
      refusals.push(
        makeDiagnostic(
          sourceFile,
          step.node,
          `A value typed "${shown(cls)}" can hold a "${shown(missed)}" here, and its class is asked ` +
            `for at run time. "${shown(cls)}" or a class below it has a setter, a method that ` +
            `returns "this" or a method that takes a function, so the value cannot keep its class ` +
            `yet. Keep the value typed "${shown(step.from)}" where its class is asked for (Rule 8.9).`,
          TS_CODES.UNSUPPORTED,
        ),
      );
    }
  }
  return { refusals, again };
}
