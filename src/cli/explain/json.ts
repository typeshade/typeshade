import { NOT_LISTED, type EntryRecord, type FileRecord } from '../../compiler/explain/report.js';
import type { CheckDiagnostic } from '../../language-service/check.js';

export const EXPLAIN_JSON_VERSION = 2;

const ONLY_FOR_TEXT: keyof EntryRecord = 'forText';

export interface ExplainReport {
  readonly typeshade: string;
  readonly files: readonly FileRecord[];
  readonly diagnostics: readonly CheckDiagnostic[];
}

export const explainJson = (report: ExplainReport): string =>
  `${JSON.stringify(
    { version: EXPLAIN_JSON_VERSION, ...report, notListed: NOT_LISTED },
    (key, value: unknown) => (key === ONLY_FOR_TEXT ? undefined : value),
    2,
  )}\n`;
