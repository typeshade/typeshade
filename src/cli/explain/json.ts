import { NOT_LISTED, type FileRecord } from '../../compiler/explain/report.js';
import type { CheckDiagnostic } from '../../language-service/check.js';

export const EXPLAIN_JSON_VERSION = 1;

export interface ExplainReport {
  readonly typeshade: string;
  readonly files: readonly FileRecord[];
  readonly diagnostics: readonly CheckDiagnostic[];
}

export const explainJson = (report: ExplainReport): string =>
  `${JSON.stringify({ version: EXPLAIN_JSON_VERSION, ...report, notListed: NOT_LISTED }, null, 2)}\n`;
