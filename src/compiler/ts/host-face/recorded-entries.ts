import { emitModule } from '../../../core/backends/wgsl.js';
import type { ConsoleLog } from '../../../core/console.js';
import type { ModuleDecl } from '../../../core/ir/nodes.js';
import { calleesOf, closureOf } from '../../../core/manifest/reach.js';
import { CONSOLE_NAMES, consoleBuffer } from '../../../core/passes/console-buffer.js';
import { errorRecord } from '../../../core/passes/error-record.js';
import { fnEffectsOf, fnReads, fnWrites } from '../../../core/passes/effects.js';
import { inheritSpellings } from '../../../core/spelling-plan.js';
import type { FaceExport } from '../host-face-contracts.js';
import type { HostFaceOptions } from './contracts.js';

export interface RecordedEntries {
  readonly wgsl: string;
  readonly emitted: ModuleDecl;
  readonly logged: FaceExport[];
  readonly log?: ConsoleLog;
}

function reachingEntries(
  rm: ModuleDecl,
  binding: string,
  entries: FaceExport[],
  mark: (e: FaceExport & { kind: 'compute' | 'fragment' }) => FaceExport,
): FaceExport[] {
  const rDeclared = new Set(rm.funcs.map((f) => f.name));
  const rCallees = new Map(rm.funcs.map((f) => [f.name, calleesOf(f, rDeclared)]));
  const rTouched = new Map(
    rm.funcs.map((f) => [
      f.name,
      new Set([...(fnReads(rm).get(f.name) ?? []), ...fnEffectsOf(f.name, fnWrites(rm)).outside]),
    ]),
  );
  const reaches = (fn: string): boolean =>
    [...closureOf(fn, rCallees)].some((g) => rTouched.get(g)?.has(binding));
  return entries.map((e) =>
    (e.kind === 'compute' || e.kind === 'fragment') && reaches(e.entry.fn) ? mark(e) : e,
  );
}

export function recordedEntries(
  m: ModuleDecl,
  final: FaceExport[],
  options: Pick<HostFaceOptions, 'console'>,
  base: string,
): RecordedEntries {
  let wgsl = base;
  let emitted: ModuleDecl = m;
  let log: ConsoleLog | undefined;
  let logged = final;
  if (options.console === 'gpu') {
    const recorded = consoleBuffer(m);
    if (recorded.log !== undefined) {
      log = recorded.log;
      // Why: the recorded module takes the plan of `m`, so its entries keep the host's names.
      emitted = inheritSpellings(recorded.module, m);
      wgsl = emitModule(emitted);
      logged = reachingEntries(
        recorded.module,
        CONSOLE_NAMES.binding,
        final,
        (e) => ({ ...e, entry: { ...e.entry, console: true } }) as FaceExport,
      );
    }
  }
  const checked = errorRecord(emitted);
  if (checked.record !== undefined) {
    const table = checked.record;
    logged = reachingEntries(checked.module, checked.slot!, logged, (e) =>
      e.kind === 'compute' || e.kind === 'fragment'
        ? ({ ...e, entry: { ...e.entry, errors: table } } as unknown as FaceExport)
        : e,
    );
  }
  return { wgsl, emitted, logged, ...(log !== undefined ? { log } : {}) };
}
