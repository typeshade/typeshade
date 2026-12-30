import {
  RESULTS_VERSION,
  type AuthorInputs,
  type FileResults,
  type FunctionRecord,
} from '../../compiler/results/record.js';
import type { HostText } from '../host/read-host.js';
import { printableStrings } from '../printable.js';
import type { CliHost } from '../run.js';
import { inputsProblem } from './inputs-file.js';
import { list, number, readSavedJson, record, recordOf, text, type Is } from '../saved-file.js';

export const RESULTS_KIND = 'results';

export interface SavedResults {
  readonly name: string;
  readonly typeshade: string;
  readonly inputs: AuthorInputs;
  readonly host?: HostText | undefined;
  readonly files: readonly FileResults[];
  readonly withErrors: ReadonlySet<string>;
}

const TEXTS = new Set(['NaN', 'Infinity', '-Infinity', '-0']);
const value: Is = (v) =>
  v === null || typeof v === 'number' || typeof v === 'boolean' || TEXTS.has(v as string);
const absent =
  (is: Is): Is =>
  (v) =>
    v === undefined || is(v);
const run: Is = (v) =>
  v === null ||
  (record({
    r: list(value),
    l: absent(list(text)),
    w: absent(recordOf(value)),
  })(v) as boolean);
const param: Is = (v) => Array.isArray(v) && v.length === 2 && v.every(text);
const fields = record({
  name: text,
  file: text,
  line: number,
  params: list(param),
  result: text,
  declared: recordOf(text),
  reads: recordOf(text),
  base: absent(text),
  defaults: absent(recordOf(text)),
  labels: list(text),
  notChecked: absent(text),
  runs: list(run),
});
const fn: Is = (v) => {
  if (!(fields(v) as boolean)) return false;
  const { labels, runs } = v as FunctionRecord;
  return runs.every((r) => r === null || r.r.length === (r.l ?? labels).length);
};
const file = record({
  file: text,
  declared: recordOf(text),
  initial: recordOf(value),
  functions: list(fn),
});
const saved = record({
  typeshade: text,
  inputs: (v) => inputsProblem(v, 'inputs') === undefined,
  host: absent(record({ name: (v) => text(v) && v !== '', text })),
  files: list(file),
  diagnostics: list(record({ file: text, severity: text })),
});

interface Head {
  readonly kind: unknown;
  readonly version: unknown;
}

interface Stored {
  readonly typeshade: string;
  readonly inputs: AuthorInputs;
  readonly host?: HostText;
  readonly files: readonly FileResults[];
  readonly diagnostics: readonly {
    readonly file: string;
    readonly severity: string;
  }[];
}

const isHead = (v: unknown): v is Head => record({ kind: (k) => k === RESULTS_KIND })(v);
const isStored = (v: unknown): v is Stored => saved(v);

export function readSavedResults(host: CliHost, name: string): SavedResults | string {
  const read = readSavedJson(host, name, 'results');
  if (typeof read === 'string') return read;
  const found = read.value;
  if (!isHead(found))
    return `${name} is no saved results. Write them with typeshade results --format json.`;
  if (found.version !== RESULTS_VERSION)
    return `${name} has version ${JSON.stringify(found.version)} of the results, and this command reads version ${String(RESULTS_VERSION)}. Write it again with this command.`;
  if (!isStored(found))
    return `${name} lacks a value that the comparison needs. Write it again with this command.`;
  const { host: given, ...rest } = found;
  const { typeshade, inputs, files, diagnostics } = printableStrings(rest);
  const withErrors = new Set(diagnostics.filter((d) => d.severity === 'error').map((d) => d.file));
  const kept = given && { name: printableStrings(given.name), text: given.text };
  return { name, typeshade, inputs, ...(kept && { host: kept }), files, withErrors };
}
