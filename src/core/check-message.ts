import type { Expr } from './ir/index.js';
import type { CheckStmt } from './ir/nodes/check-stmt.js';
import { UnsupportedFeatureError } from './backend.js';

const errorName = (s: CheckStmt): string => (s.code === 1 ? 'RangeError' : 'TypeError');

const wording = (s: CheckStmt): [string, string] => [
  'a value of class ',
  ` is not a ${s.expected}${s.span === undefined ? '' : ` (${s.span.file}:${s.span.line + 1})`}`,
];

export function checkOrThrow(s: CheckStmt, fail: unknown, tag: unknown): void {
  if (!fail) return;
  const [head, tail] = wording(s);
  const message = head + s.classes[tag as number] + tail;
  throw s.code === 1 ? new RangeError(message) : new TypeError(message);
}

export const checkUnsupported = (target: string): UnsupportedFeatureError =>
  new UnsupportedFeatureError(
    `An unproved "as" cast is not supported yet on the ${target} target (change 0161).`,
  );

export function checkSource(s: CheckStmt, emit: (e: Expr) => string): string {
  const [head, tail] = wording(s);
  const found = `${JSON.stringify(s.classes)}[${emit(s.tag)}]`;
  const message = `${JSON.stringify(head)} + ${found} + ${JSON.stringify(tail)}`;
  return `if (${emit(s.fail)}) { throw new ${errorName(s)}(${message}); }`;
}
