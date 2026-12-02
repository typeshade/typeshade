import type { Expr } from './ir/index.js';
import type { SourceSpan } from './ir/span.js';
import { UnsupportedFeatureError } from './backend.js';

export const CHECK_FN = 'check.cast';

export const isCheckCall = (e: Expr): boolean =>
  e.op === 'call' && e.declRef === undefined && e.fn === CHECK_FN;

export interface CheckFacts {
  readonly code: 1 | 2;
  readonly site: number;
  readonly expected: string;
  readonly classes: readonly string[];
  readonly span?: SourceSpan;
}

export function checkFacts(call: Expr): CheckFacts {
  const e = call as Extract<Expr, { op: 'call' }>;
  const [code, site, expected, ...classes] = e.labels ?? [];
  return {
    code: code as 1 | 2,
    site: site as number,
    expected: expected as string,
    classes: classes as string[],
    ...(e.span === undefined ? {} : { span: e.span }),
  };
}

export function checkLabels(facts: CheckFacts): (string | number)[] {
  return [facts.code, facts.site, facts.expected, ...facts.classes];
}

const errorName = (f: CheckFacts): string => (f.code === 1 ? 'RangeError' : 'TypeError');

const wording = (f: CheckFacts): [string, string] => [
  'a value of class ',
  ` is not a ${f.expected}${f.span === undefined ? '' : ` (${f.span.file}:${f.span.line + 1})`}`,
];

export function checkOrThrow(f: CheckFacts, fail: unknown, tag: unknown): undefined {
  if (!fail) return undefined;
  const [head, tail] = wording(f);
  const message = head + f.classes[tag as number] + tail;
  throw f.code === 1 ? new RangeError(message) : new TypeError(message);
}

export const checkUnsupported = (target: string): UnsupportedFeatureError =>
  new UnsupportedFeatureError(
    `An unproved "as" cast is not supported yet on the ${target} target (change 0161).`,
  );

export function checkSource(f: CheckFacts, fail: string, tag: string): string {
  const [head, tail] = wording(f);
  const found = `${JSON.stringify(f.classes)}[${tag}]`;
  const message = `${JSON.stringify(head)} + ${found} + ${JSON.stringify(tail)}`;
  return `(${fail}) && ((() => { throw new ${errorName(f)}(${message}); })())`;
}
