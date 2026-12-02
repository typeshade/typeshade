import type { Expr } from './ir/index.js';
import type { CheckStmt } from './ir/nodes/check-stmt.js';
import { UnsupportedFeatureError } from './backend.js';

export function checkErrorName(s: CheckStmt): 'RangeError' | 'TypeError' {
  return s.code === 1 ? 'RangeError' : 'TypeError';
}

export function checkMessage(s: CheckStmt, tag: number): string {
  const found = s.detail?.classes[tag] ?? 'unknown';
  const where = s.span === undefined ? '' : ` (${s.span.file}:${s.span.line + 1})`;
  return s.detail === undefined
    ? `a run-time check failed${where}`
    : `a value of class ${found} is not a ${s.detail.expected}${where}`;
}

export function throwCheck(s: CheckStmt, tag: number): never {
  const message = checkMessage(s, tag);
  throw s.code === 1 ? new RangeError(message) : new TypeError(message);
}

export function checkThrowSource(s: CheckStmt, failJs: string, tagJs: string): string {
  const prefix = checkMessage(s, -1).split('unknown')[0] ?? '';
  const suffix = checkMessage(s, -1).slice(prefix.length + 'unknown'.length);
  const classes = JSON.stringify(s.detail?.classes ?? []);
  const message =
    s.detail === undefined
      ? JSON.stringify(checkMessage(s, 0))
      : `${JSON.stringify(prefix)} + (${classes}[${tagJs}] ?? "unknown") + ${JSON.stringify(suffix)}`;
  return `if (${failJs}) { throw new ${checkErrorName(s)}(${message}); }`;
}

export function checkOrThrow(s: CheckStmt, fail: unknown, tag: unknown): void {
  if (fail) throwCheck(s, typeof tag === 'number' ? tag : 0);
}

export function checkUnsupported(target: string): UnsupportedFeatureError {
  return new UnsupportedFeatureError(
    `A run-time check (an unproved "as" cast, change 0161) is not supported yet on the ${target} target: the error record has no mechanism there. Test the value with "instanceof" first.`,
  );
}

export function checkSource(s: CheckStmt, emit: (e: Expr) => string): string {
  return checkThrowSource(s, emit(s.fail), s.detail === undefined ? '0' : emit(s.detail.tag));
}
