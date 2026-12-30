import type { FileRecord } from '../../compiler/explain/report.js';
import type { CliHost } from '../run.js';
import { list, number, orNull, readSavedJson, record, text, type Is } from '../saved-file.js';
import { EXPLAIN_JSON_VERSION, type ExplainReport } from './json.js';

export interface EarlierReport {
  readonly name: string;
  readonly typeshade: string;
  readonly files: readonly FileRecord[];
  readonly withErrors: ReadonlySet<string>;
}

const place = { file: text, line: number };
const operationCount = record({
  value: orNull(number),
  countedOnce: list(record(place)),
});
const operations = record({ mathCalls: operationCount, arithmetic: operationCount });
const loop = record({
  ...place,
  inFunction: orNull(number),
  depth: number,
  turns: orNull(number),
  atMostInOneRun: orNull(number),
  form: text,
  copies: number,
  operationsInOneTurn: orNull(operations),
});
const functionRow = record({
  ...place,
  id: number,
  name: text,
  atMostInOneRun: orNull(number),
  characters: number,
  operations,
});
const table = record({
  characters: number,
  noSourceLine: number,
  textureReads: record({ atLeast: number, atMost: orNull(number) }),
  loops: list(loop),
  functions: list(functionRow),
  operations,
  noSourceLineOperations: operations,
});
const refused = record({ refused: text });
const notReported = record({ notReported: text });
const target: Is = (v) => refused(v) || notReported(v) || table(v);
const entry = record({ ...place, name: text, stage: text, wgsl: target, glsl: target });
const report = record({
  typeshade: text,
  files: list(record({ file: text, entries: list(entry) })),
  diagnostics: list(record({ file: text, severity: text })),
});
const anyReport = record({ version: () => true, notListed: text });

const isAnyReport = (v: unknown): v is { readonly version: unknown } => anyReport(v);
const isReport = (v: unknown): v is ExplainReport => report(v);

export function readEarlierReport(host: CliHost, name: string): EarlierReport | string {
  const saved = readSavedJson(host, name, 'report');
  if (typeof saved === 'string') return saved;
  const earlier = saved.value;
  if (!isAnyReport(earlier))
    return `${name} is no report. Write one with typeshade explain --format json.`;
  if (earlier.version !== EXPLAIN_JSON_VERSION)
    return `${name} has version ${JSON.stringify(earlier.version)} of the report, and this command reads version ${String(EXPLAIN_JSON_VERSION)}. Write it again with this command.`;
  if (!isReport(earlier))
    return `${name} lacks a value that the comparison needs. Write it again with this command.`;
  const { typeshade, files, diagnostics } = earlier;
  const withErrors = new Set(diagnostics.filter((d) => d.severity === 'error').map((d) => d.file));
  return { name, typeshade, files, withErrors };
}
