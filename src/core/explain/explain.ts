import type { Backend } from '../backend.js';
import { glslEs300Backend } from '../backends/glsl/backend.js';
import { wgslBackend } from '../backends/wgsl.js';
import type { FuncDecl, ModuleDecl } from '../ir/index.js';
import { stageOf } from '../ir/index.js';
import { byPlace, type Count, type Place } from './count.js';
import { loopsInTarget, type LoopInTarget } from './loop-forms.js';
import { keyOf, markOrigins, placeOf, type MarkedProgram } from './origins.js';
import { NO_LINE, ownersIn, type Owner, type Owners } from './owners.js';
import { runsOf, type FunctionRuns, type LoopRuns } from './runs.js';
import { textureReadsOf, type TextureReads } from './texture-reads.js';
import { glslPrograms, wgslPrograms, type EntryProgram, type TargetProgram } from './targets.js';

export interface LoopCost extends Omit<LoopRuns, 'key'>, LoopInTarget {}

export interface FunctionCost extends FunctionRuns {
  readonly owner: Owner;
  readonly inRecursion: boolean;
  readonly characters: number;
  readonly emittedFunctions: number;
  readonly callSitesInlined: number;
}

export interface TargetCost {
  readonly textureReads: TextureReads;
  readonly characters: number;
  readonly unmarked: number;
  readonly noSourceLine: number;
  readonly loops: readonly LoopCost[];
  readonly functions: readonly FunctionCost[];
}

export type TargetReport =
  TargetCost | { readonly refused: string } | { readonly notReported: string };

export interface EntryCost {
  readonly owner: Owner;
  readonly decl: FuncDecl;
  readonly stage: 'vertex' | 'fragment' | 'compute';
  readonly reached: readonly FuncDecl[];
  readonly wgsl: TargetReport;
  readonly glsl: TargetReport;
}

export interface ModuleCost {
  readonly entries: readonly EntryCost[];
  readonly kernels: readonly FuncDecl[];
  readonly unreached: readonly FuncDecl[];
}

const runsIn = (row: { readonly atMostInOneRun: Count }): number =>
  row.atMostInOneRun.value ?? Infinity;

const declaredAt = ({ decl }: FunctionRuns): Place => placeOf((decl.nameSpan ?? decl.span)!);

function mostFirst<T>(
  rows: readonly T[],
  size: (row: T) => number,
  placeIn: (row: T) => Place,
): readonly T[] {
  return [...rows].sort((a, b) => {
    if (size(a) !== size(b)) return size(b) > size(a) ? 1 : -1;
    return byPlace(placeIn(a), placeIn(b));
  });
}

const ownerFor = (f: FuncDecl): Owner => (f.span === undefined ? NO_LINE : keyOf(f.span));

function notIn(entries: readonly EntryCost[], funcs: readonly FuncDecl[]): readonly FuncDecl[] {
  const seen = new Set(entries.flatMap((e) => e.reached.map(ownerFor)));
  return funcs.filter((f) => {
    if (f.span === undefined || f.kernel === true || seen.has(ownerFor(f))) return false;
    seen.add(ownerFor(f));
    return true;
  });
}

function charactersIn(
  { characters, functions, inlinedCalls }: EntryProgram,
  runs: readonly FunctionRuns[],
  owners: Owners,
  runInLoop: ReadonlySet<Owner>,
): Omit<TargetCost, 'loops' | 'textureReads'> {
  const rows = runs.map((f): FunctionCost => {
    const owner = ownerFor(f.decl);
    return {
      ...f,
      owner,
      inRecursion: runInLoop.has(owner),
      characters: characters.ofFunction.get(owner) ?? 0,
      emittedFunctions: functions.filter((e) => owners.ofFunction(e) === owner).length,
      callSitesInlined: inlinedCalls.get(owner) ?? 0,
    };
  });
  const inRows = rows.reduce((n, f) => n + f.characters, 0);
  return {
    characters: characters.total,
    unmarked: characters.unmarked,
    noSourceLine: characters.total - inRows,
    functions: mostFirst(rows, (f) => f.characters, declaredAt),
  };
}

export function explainModule(
  authored: ModuleDecl,
  renderPart: (m: ModuleDecl) => ModuleDecl,
): ModuleCost {
  const program: MarkedProgram = markOrigins(authored);
  const owners = ownersIn(program);
  const wgsl = wgslPrograms(program, owners);
  const glsl = glslPrograms(program, owners, renderPart);
  const entries = program.module.funcs.flatMap((entry): EntryCost[] => {
    const stage = stageOf(entry);
    if (stage === undefined) return [];
    const runs = runsOf(
      program,
      program.written.find((f) => f.name === entry.name)!,
    );
    const decl = program.originOf(entry)!.fn;
    const turns = new Map(runs.loops.map((l) => [l.key, l.turns]));
    const report = (target: TargetProgram, backend: Backend): TargetReport => {
      if (!('module' in target)) return target;
      const inTarget = loopsInTarget(program, target.module, target.functions);
      const loops = runs.loops.map(({ key, ...loop }): LoopCost => ({ ...loop, ...inTarget(key) }));
      const runInLoop = program.cycles
        .filter((c) => inTarget(c.loop.key).form === 'loop')
        .flatMap((c) => c.members.map(ownerFor));
      return {
        ...charactersIn(target, runs.functions, owners, new Set(runInLoop)),
        textureReads: textureReadsOf(
          backend,
          target,
          program,
          (loop) => turns.get(loop),
          placeOf((decl.nameSpan ?? decl.span)!),
        ),
        loops: mostFirst(loops, runsIn, (l) => l.at[0]!),
      };
    };
    return [
      {
        owner: ownerFor(decl),
        decl,
        stage,
        reached: runs.functions.map((f) => f.decl),
        wgsl: report(wgsl(entry), wgslBackend),
        glsl: report(glsl(entry), glslEs300Backend),
      },
    ];
  });
  const kernels = authored.funcs.filter((f) => f.kernel === true);
  const written = program.cycles.flatMap((c) => c.members);
  return { entries, kernels, unreached: notIn(entries, [...authored.funcs, ...written]) };
}
