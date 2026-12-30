import { byPlace, type Place } from '../../core/explain/count.js';
import type { EntryCost, TargetReport } from '../../core/explain/explain.js';
import { sizeOf, type Operations } from '../../core/explain/operations.js';
import { ownerFor } from '../../core/explain/owners.js';
import type { BranchCost } from '../../core/explain/written-cost.js';
import type { SourceSpan } from '../../core/ir/index.js';
import type { ArmKind, BranchKind, WordPlace, WrittenArm, WrittenBranch } from './branches.js';
import type { SourceFacts } from './names.js';

export interface ArmRow extends WordPlace {
  readonly kind: ArmKind;
  readonly operations: Operations | null;
}

export interface BranchRow extends Place, WordPlace {
  readonly function: number | null;
  readonly kind: BranchKind;
  readonly arms: readonly ArmRow[];
}

export interface ForText {
  readonly branchesWithOperations: number;
  readonly functionNames: ReadonlyMap<number, string>;
  readonly bothArms: { readonly wgsl: readonly Place[]; readonly glsl: readonly Place[] };
}

interface Written {
  readonly idOf: (owner: string) => number;
  readonly operations: (o: Operations) => Operations;
  readonly shown: (path: string) => string;
}

interface Placed {
  readonly cost: BranchCost;
  readonly written: WrittenBranch;
}

const inOrder = (a: Placed, b: Placed): number => {
  const [x, y] = [sizeOf(a.cost.inItsArms), sizeOf(b.cost.inItsArms)];
  if (x !== y) return y > x ? 1 : -1;
  const at = ({ cost, written }: Placed): Place => ({ file: cost.span.file, line: written.line });
  return byPlace(at(a), at(b)) || a.written.column - b.written.column;
};

const armRow = ({ kind, line, column }: WrittenArm, operations: Operations | null): ArmRow => ({
  kind,
  line,
  column,
  operations,
});

export function branchRows(
  { writtenBranches, wgsl, glsl }: EntryCost,
  { branchAt, nameOf }: SourceFacts,
  { idOf, operations, shown }: Written,
): { readonly writtenBranches: readonly BranchRow[] | null; readonly forText: ForText } {
  const placed = (writtenBranches ?? [])
    .flatMap((cost): Placed[] => {
      const written = branchAt(cost.span);
      return written === undefined ? [] : [{ cost, written }];
    })
    .sort(inOrder);
  const names = new Map<number, string>();
  const rows = placed.map(({ cost, written }): BranchRow => {
    const id = cost.fn === undefined ? null : idOf(ownerFor(cost.fn));
    if (id !== null) names.set(id, nameOf(cost.fn!));
    return {
      function: id,
      file: shown(cost.span.file),
      line: written.line,
      column: written.column,
      kind: written.kind,
      arms: written.arms.map((arm, i) => {
        const inOneRun = cost.arms[i] ?? null;
        return armRow(arm, inOneRun && operations(inOneRun));
      }),
    };
  });
  const placesOf = (spans: readonly SourceSpan[]): readonly Place[] => {
    const places = spans.flatMap((span): Place[] => {
      const written = branchAt(span);
      return written === undefined ? [] : [{ file: shown(span.file), line: written.line }];
    });
    const lines = new Map(places.map((p) => [`${p.file}:${String(p.line)}`, p]));
    return [...lines.values()].sort(byPlace);
  };
  const bothArms = (target: TargetReport): readonly Place[] =>
    'bothArmsOf' in target ? placesOf(target.bothArmsOf) : [];
  return {
    writtenBranches: writtenBranches === null ? null : rows,
    forText: {
      branchesWithOperations: placed.filter(({ cost }) => sizeOf(cost.inItsArms) > 0).length,
      functionNames: names,
      bothArms: { wgsl: bothArms(wgsl), glsl: bothArms(glsl) },
    },
  };
}
