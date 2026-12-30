import {
  RESULTS_VERSION,
  type AuthorInputs,
  type FileResults,
} from '../../compiler/results/record.js';
import type { CheckDiagnostic } from '../../language-service/check.js';
import type { HostText } from '../host/read-host.js';
import { RESULTS_KIND } from './saved-results.js';

export interface ResultsReport {
  readonly typeshade: string;
  readonly inputs: AuthorInputs;
  readonly host?: HostText | undefined;
  readonly files: readonly FileResults[];
  readonly diagnostics: readonly CheckDiagnostic[];
}

export const resultsJson = (report: ResultsReport): string =>
  `${JSON.stringify({ kind: RESULTS_KIND, version: RESULTS_VERSION, ...report })}\n`;
