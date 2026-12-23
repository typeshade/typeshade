import type { ConsoleEvent } from '../../core/console.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import type { ShaderType } from '../../core/ir/index.js';
import type { DebugPause } from '../../debug/session.js';
import { LOG_LIMIT, STOP_LIMIT, type RunRequest, type RunSource } from './request.js';

function describeLog(
  logged: readonly ConsoleEvent[],
  format: (value: CpuValue, type?: ShaderType) => string,
  source: RunSource | undefined,
): string {
  const lines = logged.slice(0, LOG_LIMIT).map((e) => {
    const where = ['CPU'];
    if (e.span !== undefined) {
      const file = source?.display(e.span.file) ?? e.span.file.split(/[\\/]/).pop()!;
      where.push(`${file}:${e.span.line + 1}`);
    }
    if (e.invocation !== undefined) where.push(`[${e.invocation.join(', ')}]`);
    const head = where.join('  ');
    if (e.method === 'table' && e.args.length === 1 && typeof e.args[0] !== 'string') {
      return `${head}  table:\n${tableRows(e.args[0]!, format).join('\n')}`;
    }
    const text = e.args.map((a) => (typeof a === 'string' ? a : format(a))).join(' ');
    return `${head}  ${e.method === 'log' ? '' : `${e.method}: `}${text}`;
  });
  const heading = `Logged ${logged.length === 1 ? '1 line' : `${logged.length} lines`}:`;
  const more = logged.length > LOG_LIMIT ? `\n(${logged.length - LOG_LIMIT} more not shown)` : '';
  return `${heading}\n${lines.join('\n')}${more}`;
}

function tableRows(
  value: CpuValue,
  format: (value: CpuValue, type?: ShaderType) => string,
): string[] {
  if (Array.isArray(value)) {
    return (value as readonly CpuValue[]).map((row, i) => `  ${i}: ${format(row)}`);
  }
  if (typeof value === 'object') {
    return Object.entries(value).map(([field, v]) => `  ${field}: ${format(v as CpuValue)}`);
  }
  return [`  ${format(value)}`];
}

function stopsHeading(count: number, request: RunRequest): string {
  const lines = (request.breakpoints ?? []).join(', ');
  return count >= STOP_LIMIT
    ? `Stopped ${count} times at line ${lines}; later hits were run through without stopping.`
    : `Stopped ${count === 1 ? 'once' : `${count} times`} at line ${lines}:`;
}

export function describeTrace(
  logged: readonly ConsoleEvent[],
  stops: readonly string[],
  format: (value: CpuValue, type?: ShaderType) => string,
  source: RunSource | undefined,
  request: RunRequest,
): string[] {
  const trace: string[] = [];
  if (logged.length > 0) trace.push(describeLog(logged, format, source));
  if (stops.length > 0) trace.push(`${stopsHeading(stops.length, request)}\n${stops.join('\n')}`);
  return trace;
}

export function describeStop(
  pause: DebugPause,
  format: (value: CpuValue, type?: ShaderType) => string,
): string {
  const frame = pause.frames[0]!;
  const stack = pause.frames
    .map((f) => f.fnName)
    .reverse()
    .join(' > ');
  const locals = [...frame.locals].map(([name, value]) => {
    const stub = frame.stubbedLocals.has(name) ? ' (stand-in)' : '';
    return `${name} = ${format(value, frame.localTypes.get(name))}${stub}`;
  });
  return `line ${pause.span.line + 1}, in ${stack}: ${locals.length ? locals.join(', ') : '(no locals yet)'}`;
}
