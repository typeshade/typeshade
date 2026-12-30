import type { Backend } from '../core/backend.js';
import { glslEs300Backend } from '../core/backends/glsl/backend.js';
import { wgslBackend } from '../core/backends/wgsl.js';
import { compile } from '../compiler/ts/compile.js';
import { renderPart } from '../compiler/ts/render-part.js';
import { writtenForms } from '../compiler/explain/written-forms.js';
import {
  explainModule,
  type EntryCost,
  type ModuleCost,
  type TargetCost,
} from '../core/explain/explain.js';
import type { Operations } from '../core/explain/operations.js';
import { branchKeyOf, markOrigins, type MarkedProgram } from '../core/explain/origins.js';
import { ownerFor, ownersIn } from '../core/explain/owners.js';
import { writesOneArm } from '../core/explain/target-text.js';
import { glslPrograms, wgslPrograms, type TargetProgram } from '../core/explain/targets.js';
import { turnsOf } from '../core/explain/turns.js';
import type { ModuleDecl } from '../core/ir/index.js';
import { fnWrites } from '../core/passes/effects.js';
import { intConsts } from '../core/passes/opt/unroll.js';
import { randomFrom, runOnce, type ForStmt, type OneRun, type RunProgram } from './random-arms.js';

export interface Compared {
  readonly what: string;
  readonly reported: number;
  readonly mostSeen: number;
}

type Made = Pick<OneRun, 'mathCalls' | 'arithmetic'>;

class Seen {
  private readonly all = new Map<string, { reported: number; mostSeen: number }>();

  add(what: string, reported: number | null, seen: number): void {
    if (reported === null) return;
    const mostSeen = Math.max(seen, this.all.get(what)?.mostSeen ?? 0);
    this.all.set(what, { reported, mostSeen });
  }

  both(what: string, reported: Operations, seen: Made): void {
    this.add(`${what}, math calls`, reported.mathCalls.value, seen.mathCalls);
    this.add(`${what}, arithmetic`, reported.arithmetic.value, seen.arithmetic);
  }

  list(): readonly Compared[] {
    return [...this.all].map(([what, numbers]) => ({ what, ...numbers }));
  }
}

function writtenProgram(program: MarkedProgram, name: string): RunProgram {
  const formOf = (node: Parameters<MarkedProgram['originOf']>[0]) => program.originOf(node)!.form;
  return {
    functions: program.written,
    entry: program.written.find((f) => f.name === name)!,
    turnsOf: (loop) => {
      const { turns } = program.loopOf(loop)!;
      return typeof turns === 'number' ? turns : undefined;
    },
    takesOneArm: (e) => e.cond.type.kind !== 'vec' && formOf(e).takesBothValues !== true,
    continuesItsIf: (s) => formOf(s).continuesItsIf === true,
    branchOf: (node) => {
      const { branch } = formOf(node);
      return branch && branchKeyOf(branch);
    },
    keyOfLoop: (loop) => program.loopOf(loop)?.key,
  };
}

function writtenRuns(
  program: MarkedProgram,
  cost: EntryCost,
  runs: number,
  random: () => number,
  seen: Seen,
): void {
  const written = writtenProgram(program, cost.decl.name);
  const table = 'loops' in cost.wgsl ? cost.wgsl : (cost.glsl as TargetCost);
  const name = cost.decl.name;
  for (let i = 0; i < runs; i++) {
    const run = runOnce(written, random);
    seen.both(`${name} as written`, cost.writtenOperations, run);
    for (const f of table.functions) {
      const calls = [...run.calls].filter(([d]) => ownerFor(program.originOf(d)!.fn) === f.owner);
      const all = calls.reduce((n, [, times]) => n + times, 0);
      seen.add(`${name}, runs of ${f.decl.name}`, f.atMostInOneRun.value, all);
    }
    for (const l of table.loops)
      seen.add(
        `${name}, turns of loop ${l.key}`,
        l.atMostInOneRun.value,
        run.turns.get(l.key) ?? 0,
      );
  }
  for (const { span, arms } of cost.writtenBranches ?? [])
    for (const [arm, reported] of arms.entries())
      for (let i = 0; i < runs && reported !== null; i++) {
        const run = runOnce(written, random, { branch: branchKeyOf(span), arm });
        const what = `${name}, line ${String(span.line + 1)}:${String(span.character)} arm ${String(arm)}`;
        if (run.reached) seen.both(what, reported, run);
      }
}

function targetRuns(
  program: MarkedProgram,
  target: TargetProgram,
  backend: Backend,
  cost: TargetCost,
  runs: number,
  random: () => number,
  seen: Seen,
): void {
  if (!('module' in target)) return;
  const { module, functions, entry } = target;
  const [writes, consts] = [fnWrites(module), intConsts(module)];
  const keyOfLoop = (loop: ForStmt): string | undefined => program.loopOf(loop)?.key;
  const run = {
    functions,
    entry,
    takesOneArm: writesOneArm(module, backend),
    continuesItsIf: () => false,
    keyOfLoop,
    turnsOf: (loop: ForStmt) => {
      const turns = [turnsOf(loop, writes, consts), program.loopOf(loop)?.turns];
      return turns.find((t) => typeof t === 'number');
    },
  };
  const name = `${entry.name} in ${backend.id}`;
  for (let i = 0; i < runs; i++) {
    const once = runOnce(run, random);
    seen.both(name, cost.operations, once);
    for (const l of cost.loops) {
      const turn = once.inOneTurn.get(l.key);
      if (l.operationsInOneTurn !== null && turn !== undefined)
        seen.both(`${name}, one turn of ${l.key}`, l.operationsInOneTurn, turn);
    }
  }
}

export function mostOfRunsIn(
  module: ModuleDecl,
  runs: number,
  seed: number,
  { entries }: ModuleCost = explainModule(module, renderPart, writtenForms),
): readonly Compared[] {
  const random = randomFrom(seed);
  const program = markOrigins(module, writtenForms);
  const owners = ownersIn(program);
  const targets = [
    ['wgsl', wgslPrograms(program, owners), wgslBackend],
    ['glsl', glslPrograms(program, owners, renderPart), glslEs300Backend],
  ] as const;
  const seen = new Seen();
  for (const cost of entries) {
    if (cost.writtenBranches !== null) writtenRuns(program, cost, runs, random, seen);
    const entry = program.module.funcs.find((f) => f.name === cost.decl.name)!;
    for (const [key, programOf, backend] of targets) {
      const table = cost[key];
      if ('loops' in table)
        targetRuns(program, programOf(entry), backend, table, runs, random, seen);
    }
  }
  return seen.list();
}

export function mostOfRuns(source: string, runs: number, seed = 1): readonly Compared[] {
  const { module, diagnostics } = compile(source, { fileName: '/p/a.shade.ts' });
  const errors = diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) throw new Error(errors.map((d) => d.message).join('\n'));
  return mostOfRunsIn(module, runs, seed);
}
