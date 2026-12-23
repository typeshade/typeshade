import type { CheckDiagnostic } from '../../language-service/check.js';
import { byPlace, eachReasonOnce, type Place, type Unknown } from '../../core/explain/count.js';
import type {
  FunctionCost,
  LoopCost,
  ModuleCost,
  TargetReport,
} from '../../core/explain/explain.js';
import type { LoopForm } from '../../core/explain/loop-forms.js';
import { placeOf } from '../../core/explain/origins.js';
import type { FuncDecl } from '../../core/ir/index.js';
import type { NameOf } from './names.js';

export const EXPLAIN_JSON_VERSION = 1;

export interface LoopRow extends Place {
  readonly alsoAt: readonly Place[];
  readonly byCompiler: boolean;
  readonly turns: number | null;
  readonly atMostInOneRun: number | null;
  readonly unknown: readonly Unknown[];
  readonly form: LoopForm;
  readonly copies: number;
  readonly why: string | null;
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
}

export type TargetRecord =
  TargetTable | { readonly refused: string } | { readonly notReported: string };

export interface EntryRecord extends Place {
  readonly id: number;
  readonly name: string;
  readonly stage: 'vertex' | 'fragment' | 'compute';
  readonly wgsl: TargetRecord;
  readonly glsl: TargetRecord;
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

export interface ExplainReport {
  readonly files: readonly FileRecord[];
  readonly diagnostics: readonly CheckDiagnostic[];
}

export const NOT_LISTED =
  'A generic function, a member of a generic class and a function that takes a function are ' +
  'not listed when nothing calls them, because the compiled program does not hold them.';

export const CALLED_BY_A_HOST = 'a function that a host calls as a kernel';

export function fileRecord(
  file: string,
  cost: ModuleCost,
  nameOf: NameOf,
  shown: (path: string) => string,
): FileRecord {
  const at = <P extends Place>(p: P): P => ({ ...p, file: shown(p.file) });
  const declared = (f: FuncDecl) => ({
    name: nameOf(f),
    ...at(placeOf((f.nameSpan ?? f.span)!)),
  });
  const ids = new Map<string, number>();
  const idOf = (owner: string): number => {
    if (!ids.has(owner)) ids.set(owner, ids.size + 1);
    return ids.get(owner)!;
  };
  const loopRow = (l: LoopCost): LoopRow => ({
    ...at(l.at[0]!),
    alsoAt: l.at.slice(1).map(at),
    byCompiler: l.byCompiler,
    turns: l.turns.value,
    atMostInOneRun: l.atMostInOneRun.value,
    unknown: eachReasonOnce([...l.turns.unknown, ...l.atMostInOneRun.unknown]).map(at),
    form: l.form,
    copies: l.copies,
    why: l.why.length === 0 ? null : l.why.join('; '),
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
  });
  const target = (t: TargetReport): TargetRecord =>
    'loops' in t
      ? {
          characters: t.characters,
          noSourceLine: t.noSourceLine,
          textureReads: {
            atLeast: t.textureReads.atLeast,
            atMost: t.textureReads.atMost.value,
            unknown: t.textureReads.atMost.unknown.map(at),
            includes: t.textureReads.includes,
          },
          loops: t.loops.map(loopRow),
          functions: t.functions.map(functionRow),
        }
      : t;
  const entries = cost.entries.map((e) => ({
    id: idOf(e.owner),
    ...declared(e.decl),
    stage: e.stage,
    wgsl: target(e.wgsl),
    glsl: target(e.glsl),
  }));
  return {
    file,
    entries,
    reachedByNoEntry: cost.unreached.map(declared).sort(byPlace),
    notReported: [
      ...cost.kernels.map((k) => ({ ...declared(k), what: CALLED_BY_A_HOST })),
      ...entries.flatMap(({ name, file: f, line, glsl }) =>
        'notReported' in glsl ? [{ name, file: f, line, what: glsl.notReported }] : [],
      ),
    ],
  };
}

export const explainJson = (report: ExplainReport): string =>
  `${JSON.stringify({ version: EXPLAIN_JSON_VERSION, ...report, notListed: NOT_LISTED }, null, 2)}\n`;
