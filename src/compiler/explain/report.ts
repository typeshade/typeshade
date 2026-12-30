import { byPlace, eachReasonOnce, type Place, type Unknown } from '../../core/explain/count.js';
import type {
  EntryCost,
  FunctionCost,
  LoopCost,
  ModuleCost,
  TargetReport,
} from '../../core/explain/explain.js';
import { ownerFor } from '../../core/explain/owners.js';
import type { OperationCount, Operations } from '../../core/explain/operations.js';
import type { LoopForm } from '../../core/explain/loop-forms.js';
import { placeOf } from '../../core/explain/origins.js';
import type { FuncDecl } from '../../core/ir/index.js';
import { branchRows, type BranchRow, type ForText } from './branch-rows.js';
import type { SourceFacts } from './names.js';

export interface LoopRow extends Place {
  readonly inFunction: number | null;
  readonly depth: number;
  readonly alsoAt: readonly Place[];
  readonly byCompiler: boolean;
  readonly turns: number | null;
  readonly atMostInOneRun: number | null;
  readonly unknown: readonly Unknown[];
  readonly form: LoopForm;
  readonly copies: number;
  readonly why: string | null;
  readonly operationsInOneTurn: Operations | null;
}

export interface FunctionRow extends Place {
  readonly id: number;
  readonly name: string;
  readonly calledAt: readonly Place[];
  readonly atMostInOneRun: number | null;
  readonly unknown: readonly Unknown[];
  readonly characters: number;
  readonly emittedFunctions: number;
  readonly inRecursion: boolean;
  readonly callSitesInlined: number;
  readonly operations: Operations;
}

export interface TextureReadsRow {
  readonly atLeast: number;
  readonly atMost: number | null;
  readonly unknown: readonly Unknown[];
  readonly includes: readonly string[];
}

export interface TargetTable {
  readonly characters: number;
  readonly noSourceLine: number;
  readonly textureReads: TextureReadsRow;
  readonly loops: readonly LoopRow[];
  readonly functions: readonly FunctionRow[];
  readonly operations: Operations;
  readonly noSourceLineOperations: Operations;
}

export type TargetRecord =
  TargetTable | { readonly refused: string } | { readonly notReported: string };

export const GLSL_REFUSED = 'GLSL cannot hold this entry';
export const DRIVER_NOT_YET = 'FXC for ';
export const DRIVER_COMPUTE = `${DRIVER_NOT_YET}the WebGL2 pass program of a @compute entry`;

export interface HostRecord {
  readonly file: string;
  readonly functions: readonly string[];
  readonly values: readonly string[];
}

export interface StandIn {
  readonly name: string;
  readonly kind: 'function' | 'void function' | 'value';
}

export interface DriverLink {
  readonly linkedWith: string;
  readonly host?: HostRecord;
  readonly standIns?: readonly StandIn[];
}

export interface DriverFailure extends Partial<DriverLink> {
  readonly notReported: string;
  readonly log?: string;
}

export interface DriverNumbers extends DriverLink {
  readonly compiler: string | null;
  readonly browser: string;
  readonly renderer: string;
  readonly linkMilliseconds: number;
  readonly instructionSlots: number | null;
  readonly notReported?: string;
}

export type DriverRecord = DriverFailure | DriverNumbers;

export interface DriverRow {
  readonly driver?: DriverRecord;
  readonly notYet?: string;
}

export interface EntryRecord extends Place {
  readonly id: number;
  readonly name: string;
  readonly stage: 'vertex' | 'fragment' | 'compute';
  readonly wgsl: TargetRecord;
  readonly glsl: TargetRecord;
  readonly driver?: DriverRecord;
  readonly writtenOperations: Operations;
  readonly writtenBranches: readonly BranchRow[] | null;
  readonly forText: ForText;
}

export interface NotReported extends Place {
  readonly name: string;
  readonly what: string;
}

export interface NamedPlace extends Place {
  readonly name: string;
}

export interface FileRecord {
  readonly file: string;
  readonly entries: readonly EntryRecord[];
  readonly notReported: readonly NotReported[];
  readonly reachedByNoEntry: readonly NamedPlace[];
}

export const NOT_LISTED =
  'A generic function, a member of a generic class and a function that takes a function are ' +
  'not listed when nothing calls them, because the compiled program does not hold them.';

export const CALLED_BY_A_HOST = 'a function that a host calls as a kernel';

export function fileRecord(
  file: string,
  cost: ModuleCost,
  facts: SourceFacts,
  shown: (path: string) => string,
  rowOf?: (entry: EntryCost) => DriverRow,
): FileRecord {
  const at = <P extends Place>(p: P): P => ({ ...p, file: shown(p.file) });
  const declared = (f: FuncDecl) => ({
    name: facts.nameOf(f),
    ...at(placeOf((f.nameSpan ?? f.span)!)),
  });
  const ids = new Map<string, number>();
  const idOf = (owner: string): number => {
    if (!ids.has(owner)) ids.set(owner, ids.size + 1);
    return ids.get(owner)!;
  };
  const count = ({ value, countedOnce, unknown }: OperationCount): OperationCount => ({
    value,
    countedOnce: countedOnce.map(at),
    unknown: unknown.map(at),
  });
  const operations = (o: Operations): Operations => ({
    mathCalls: count(o.mathCalls),
    arithmetic: count(o.arithmetic),
  });
  const loopRow = (l: LoopCost): LoopRow => ({
    ...at(l.at[0]!),
    inFunction: l.inFunction === undefined ? null : idOf(ownerFor(l.inFunction)),
    depth: l.depth,
    alsoAt: l.at.slice(1).map(at),
    byCompiler: l.byCompiler,
    turns: l.turns.value,
    atMostInOneRun: l.atMostInOneRun.value,
    unknown: eachReasonOnce([...l.turns.unknown, ...l.atMostInOneRun.unknown]).map(at),
    form: l.form,
    copies: l.copies,
    why: l.why.length === 0 ? null : l.why.join('; '),
    operationsInOneTurn: l.operationsInOneTurn === null ? null : operations(l.operationsInOneTurn),
  });
  const functionRow = (f: FunctionCost): FunctionRow => ({
    id: idOf(f.owner),
    ...declared(f.decl),
    calledAt: f.calledAt.map(at),
    atMostInOneRun: f.atMostInOneRun.value,
    unknown: f.atMostInOneRun.unknown.map(at),
    characters: f.characters,
    emittedFunctions: f.emittedFunctions,
    inRecursion: f.inRecursion,
    callSitesInlined: f.callSitesInlined,
    operations: operations(f.operations),
  });
  const target = (t: TargetReport): TargetRecord => {
    if (!('loops' in t)) return t;
    const functions = t.functions.map(functionRow);
    return {
      characters: t.characters,
      noSourceLine: t.noSourceLine,
      textureReads: {
        atLeast: t.textureReads.atLeast,
        atMost: t.textureReads.atMost.value,
        unknown: t.textureReads.atMost.unknown.map(at),
        includes: t.textureReads.includes,
      },
      loops: t.loops.map(loopRow),
      functions,
      operations: operations(t.operations),
      noSourceLineOperations: operations(t.noSourceLineOperations),
    };
  };
  const notYet: NotReported[] = [];
  const entries = cost.entries.map((e): EntryRecord => {
    const id = idOf(e.owner);
    const head = declared(e.decl);
    const wgsl = target(e.wgsl);
    const glsl = target(e.glsl);
    const row = rowOf?.(e);
    if (row?.notYet !== undefined)
      notYet.push({
        name: head.name,
        file: head.file,
        line: head.line,
        what: row.notYet,
      });
    return {
      id,
      ...head,
      stage: e.stage,
      wgsl,
      glsl,
      ...(row?.driver === undefined ? {} : { driver: row.driver }),
      writtenOperations: operations(e.writtenOperations),
      ...branchRows(e, facts, { idOf, operations, shown }),
    };
  });
  return {
    file,
    entries,
    reachedByNoEntry: cost.unreached.map(declared).sort(byPlace),
    notReported: [
      ...cost.kernels.map((k) => ({ ...declared(k), what: CALLED_BY_A_HOST })),
      ...entries.flatMap(({ name, file: f, line, glsl }) =>
        'notReported' in glsl ? [{ name, file: f, line, what: glsl.notReported }] : [],
      ),
      ...notYet,
    ],
  };
}
