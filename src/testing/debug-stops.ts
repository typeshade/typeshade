import type { CpuValue } from '../core/cpu-runtime.js';
import { bothHalves, bothTake, type BothHalvesOptions } from './both-halves.js';
import { startDebugSession } from '../debug/session.js';
import type { DebugSession, DebugSessionOptions } from '../debug/session/types.js';

const USED_EARLY = "typescript 2448: Block-scoped variable 'x' used before its declaration.";
export const NOT_YET = (fn: string, name: string): string =>
  `typeshade/debug: "${name}" is declared in ${fn} but not yet assigned at this pause`;
export const UNKNOWN = (name: string): string =>
  `typeshade/debug: cannot evaluate watch "${name}": Unknown identifier "${name}".`;

export interface Stop {
  readonly mark: string;
  readonly frames: readonly Record<string, CpuValue>[];
  readonly watch: Record<string, CpuValue | string>;
}

interface Run {
  readonly entry?: string;
  readonly args?: readonly CpuValue[];
  readonly watch?: readonly string[];
  readonly session?: DebugSessionOptions;
  readonly halves?: BothHalvesOptions;
  readonly usedEarly?: true;
}

function answer(s: DebugSession, text: string): CpuValue | string {
  try {
    return s.evaluate(text).value;
  } catch (e) {
    return (e as Error).message;
  }
}

function moduleOf(source: string, run: Run) {
  if (run.usedEarly !== true) return bothTake(source, run.halves).result.module;
  const halves = bothHalves(source, run.halves);
  const read = [...halves.compiler, ...halves.editor].join('\n');
  if (read !== USED_EARLY) throw new Error(`the two halves read:\n${read}`);
  return halves.result.module;
}

export function start(body: string, run: Run = {}) {
  const source = `"use typeshade";\n${body}`;
  const lines = source.split('\n');
  const breakpoints = lines.flatMap((l, line) => (/\/\/ \w+$/.test(l) ? [{ line }] : []));
  const session = startDebugSession(moduleOf(source, run), run.entry ?? 'f', run.args ?? [2], {
    ...run.session,
    breakpoints,
    stopOnEntry: false,
  });
  return { session, lines };
}

export function stops(body: string, run: Run = {}): Stop[] {
  const { session: s, lines } = start(body, run);
  const out: Stop[] = [];
  while (s.pause) {
    out.push({
      mark: lines[s.pause.span.line]!.match(/\/\/ (\w+)$/)![1]!,
      frames: s.pause.frames.map((f) => Object.fromEntries(f.locals)),
      watch: Object.fromEntries((run.watch ?? ['x']).map((w) => [w, answer(s, w)])),
    });
    s.continue();
  }
  return out;
}

export const at = (all: Stop[]) => all.map((s) => [s.mark, s.frames[0], s.watch]);
