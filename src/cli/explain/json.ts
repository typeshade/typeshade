import { NOT_LISTED, type FileRecord } from '../../compiler/explain/report.js';
import { visibleJson } from '../../compiler/explain/visible.js';
import type { CheckDiagnostic } from '../../language-service/check.js';

export const EXPLAIN_JSON_VERSION = 1;

export interface ExplainReport {
  readonly typeshade: string;
  readonly files: readonly FileRecord[];
  readonly diagnostics: readonly CheckDiagnostic[];
}

export function explainJson(report: ExplainReport): string {
  const all = { version: EXPLAIN_JSON_VERSION, ...report, notListed: NOT_LISTED };
  const json = `${JSON.stringify(all, null, 2)}\n`;
  const asked = report.files.some((f) => f.entries.some((e) => e.driver !== undefined));
  return asked ? visibleJson(json) : json;
}
