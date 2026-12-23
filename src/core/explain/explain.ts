import type { FuncDecl, ModuleDecl } from '../ir/index.js';
import { stageOf } from '../ir/index.js';
import { byPlace, type Count, type Place } from './count.js';
import { loopsInTarget, type LoopInTarget } from './loop-forms.js';
import { markOrigins, placeOf, type MarkedProgram } from './origins.js';
import { runsOf, type FunctionRuns, type LoopRuns } from './runs.js';
import { glslPrograms, wgslPrograms, type TargetProgram } from './targets.js';

export interface LoopCost extends Omit<LoopRuns, 'key'>, LoopInTarget {}

export interface TargetCost {
  readonly loops: readonly LoopCost[];
  readonly functions: readonly FunctionRuns[];
}

export type TargetReport =
  TargetCost | { readonly refused: string } | { readonly notReported: string };

export interface EntryCost {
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

interface Ranked {
  readonly atMostInOneRun: Count;
}

function mostFirst<T extends Ranked>(rows: readonly T[], placeIn: (row: T) => Place): readonly T[] {
  const size = (row: T): number => row.atMostInOneRun.value ?? Infinity;
  return [...rows].sort((a, b) => {
    if (size(a) !== size(b)) return size(b) > size(a) ? 1 : -1;
    return byPlace(placeIn(a), placeIn(b));
  });
}

const spanKey = (f: FuncDecl): string => `${f.span?.file ?? ''}:${String(f.span?.start)}`;

function notIn(entries: readonly EntryCost[], funcs: readonly FuncDecl[]): readonly FuncDecl[] {
  const seen = new Set(entries.flatMap((e) => e.reached.map(spanKey)));
  return funcs.filter((f) => {
    if (f.span === undefined || f.kernel === true || seen.has(spanKey(f))) return false;
    seen.add(spanKey(f));
    return true;
  });
}

export function explainModule(
  authored: ModuleDecl,
  renderPart: (m: ModuleDecl) => ModuleDecl,
): ModuleCost {
  const program: MarkedProgram = markOrigins(authored);
  const wgsl = wgslPrograms(program);
  const glsl = glslPrograms(program, renderPart);
  const entries = program.module.funcs.flatMap((entry): EntryCost[] => {
    const stage = stageOf(entry);
    if (stage === undefined) return [];
    const runs = runsOf(
      program,
      program.written.find((f) => f.name === entry.name)!,
    );
    const functions = mostFirst(runs.functions, (f) => placeOf((f.decl.nameSpan ?? f.decl.span)!));
    const report = (target: TargetProgram): TargetReport => {
      if (!('module' in target)) return target;
      const inTarget = loopsInTarget(program, target.module, target.functions);
      const loops = mostFirst(
        runs.loops.map(({ key, ...loop }): LoopCost => ({ ...loop, ...inTarget(key) })),
        (l) => l.at[0]!,
      );
      return { loops, functions };
    };
    const decl = program.originOf(entry)!.fn;
    return [
      {
        decl,
        stage,
        reached: functions.map((f) => f.decl),
        wgsl: report(wgsl(entry)),
        glsl: report(glsl(entry)),
      },
    ];
  });
  const kernels = authored.funcs.filter((f) => f.kernel === true);
  const written = program.cycles.flatMap((c) => c.members);
  return { entries, kernels, unreached: notIn(entries, [...authored.funcs, ...written]) };
}
