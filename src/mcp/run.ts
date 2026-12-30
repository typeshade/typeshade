import type { ConsoleEvent } from '../core/console.js';
import type { CpuValue } from '../core/cpu-runtime.js';
import { createValueFormatter } from '../core/debug/value.js';
import { stageOf, type ModuleDecl } from '../core/ir/index.js';
import { hostSymbolsUsed } from '../core/ir/host-functions.js';
import { listed } from '../core/host-refusal.js';
import { authoredOf } from '../core/host-spelling.js';
import { resolveBindings } from '../debug/config/bindings.js';
import { ToolError } from './errors.js';
import { checkArguments } from '../core/debug/arguments.js';
import { notStarted } from './run/not-started.js';
import { describeStop, describeTrace } from './run/report.js';
import { STOP_LIMIT, type RunRequest, type RunSource } from './run/request.js';
import { signatureOf } from '../core/debug/type-names.js';
import { startSession } from './run/start.js';

export function runOnCpu(
  module: ModuleDecl,
  request: RunRequest,
  options: { readonly maxSteps?: number; readonly source?: RunSource } = {},
): string {
  const decl = module.funcs.find((f) => f.name === request.function);
  if (decl === undefined) {
    const names = module.funcs.map(signatureOf).join('\n  ');
    throw new ToolError(
      `There is no function ${JSON.stringify(request.function)} in this module. It declares:\n  ` +
        (names || '(nothing)'),
    );
  }
  const structs = new Map(module.structs.map((s) => [s.name, s]));
  const problems: string[] = [];
  const supplied = hostSymbolsUsed(module, decl.name).map(authoredOf).sort();
  if (supplied.length > 0) {
    throw notStarted([
      `${decl.name} uses ${listed(supplied.map((n) => `"${n}"`))}, which the host supplies, and ` +
        'this tool does not take implementations of host symbols yet. Use ' +
        'compile(source, { externs }) from code.',
    ]);
  }
  const stage = stageOf(decl);

  let args: CpuValue[] | undefined;
  if (request.args !== undefined) {
    args = checkArguments(decl, request.args, structs, problems);
    if (request.invocation !== undefined) {
      problems.push('Pass either `args` or `invocation`, not both.');
    }
  } else if (stage === undefined) {
    if (request.invocation !== undefined) {
      problems.push(
        `\`invocation\` is for an entry point, and ${decl.name} is a helper: pass its ` +
          'arguments as `args`.',
      );
    } else if (decl.params.length > 0) {
      problems.push(`${signatureOf(decl)} needs its arguments, as \`args\`.`);
    }
  }
  const given = (request.bindings ?? {}) as Record<string, CpuValue>;
  const bindings =
    args === undefined ? undefined : resolveBindings(module, given, structs, problems, decl);
  if (problems.length > 0) throw notStarted(problems);

  const precision = request.precision ?? 'f32';
  const format = createValueFormatter(module, precision);
  const { source } = options;
  const stops: string[] = [];
  const logged: ConsoleEvent[] = [];
  const trace = (): string[] => describeTrace(logged, stops, format, source, request);
  let failure: string | undefined;
  try {
    const session = startSession({
      module,
      decl,
      args,
      given,
      bindings,
      precision,
      request,
      source,
      maxSteps: options.maxSteps,
      consoleSink: (e) => {
        logged.push(e);
      },
    });
    while (!session.done) {
      const pause = session.pause;
      if (pause?.reason === 'breakpoint') {
        stops.push(describeStop(pause, format));
        if (stops.length >= STOP_LIMIT) session.setBreakpoints([]);
      }
      session.continue();
    }
    const outcome = session.discarded
      ? `${decl.name} discarded the fragment (it reached \`discard\`).`
      : session.result === undefined
        ? `${decl.name} returned nothing.`
        : `${decl.name} returned ${format(session.result, decl.ret)}`;
    const out = [`${outcome}\nprecision: ${precision}`];
    if (session.stubbedIntrinsics.length > 0) {
      out.push(
        `Stand-ins: ${session.stubbedIntrinsics.join(', ')} returned placeholders, not what a ` +
          'GPU computes, and so does anything computed from them.',
      );
    }
    out.push(...trace());
    if (stops.length === 0 && (request.breakpoints ?? []).length > 0) {
      out.push('No breakpoint was reached: those lines hold no statement this run executed.');
    }
    return out.join('\n\n');
  } catch (error) {
    if (error instanceof ToolError) throw error;
    failure = error instanceof Error ? error.message : String(error);
  }
  throw new ToolError([`The run of ${decl.name} failed: ${failure}`, ...trace()].join('\n\n'));
}
