import type { ConsoleEvent } from '../../core/console.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import type { FuncDecl, ModuleDecl } from '../../core/ir/index.js';
import { DebugConfigError, startDebugSessionFromConfig } from '../../debug/config.js';
import type { resolveBindings } from '../../debug/config/bindings.js';
import type { DebugInvocation } from '../../debug/config/types.js';
import { startDebugSession, type DebugSession } from '../../debug/session.js';
import { notStarted } from './not-started.js';
import { STEP_LIMIT, type RunRequest, type RunSource } from './request.js';

export interface SessionStart {
  readonly module: ModuleDecl;
  readonly decl: FuncDecl;
  readonly args: CpuValue[] | undefined;
  readonly bindings: ReturnType<typeof resolveBindings> | undefined;
  readonly request: RunRequest;
  readonly maxSteps: number | undefined;
  readonly source: RunSource | undefined;
  readonly consoleSink: (event: ConsoleEvent) => void;
}

export function startSession(start: SessionStart): DebugSession {
  const { module, decl, args, bindings, request, source, consoleSink } = start;
  const precision = request.precision ?? 'f32';
  const breakpoints = (request.breakpoints ?? []).map((line) => ({
    line: line - 1,
    ...(source !== undefined ? { file: source.file } : {}),
  }));
  const maxSteps = start.maxSteps ?? STEP_LIMIT;
  if (args !== undefined) {
    return startDebugSession(module, decl.name, args, {
      consoleSink,
      precision,
      gpuStubs: request.gpuStubs === true,
      ...(bindings !== undefined ? { bindings } : {}),
      breakpoints,
      stopOnEntry: false,
      maxSteps,
    });
  }
  try {
    return startDebugSessionFromConfig(
      module,
      {
        entry: decl.name,
        stopOnEntry: false,
        maxSteps,
        precision,
        ...(request.gpuStubs === true ? { derivatives: 'zero' as const } : {}),
        invocation: (request.invocation ?? {}) as DebugInvocation,
        bindings: (request.bindings ?? {}) as Record<string, CpuValue>,
        breakpoints,
      },
      { consoleSink },
    );
  } catch (error) {
    if (error instanceof DebugConfigError) throw notStarted(error.problems);
    throw error;
  }
}
