import { compile } from '../../compiler/ts/compile.js';
import { renderPart } from '../../compiler/ts/render-part.js';
import { explainModule } from '../../core/explain/explain.js';
import {
  checkDocumentsIn,
  type CheckDiagnostic,
  type CheckReport,
} from '../../language-service/check.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { formatCheckReport } from '../format.js';
import { relativeTo, resolvePath } from '../paths.js';
import type { CliHost } from '../run.js';
import type { ExplainFormat } from './formats.js';
import { driverRows } from './driver-rows.js';
import type { Driver } from './driver.js';
import { namesFrom } from './names.js';
import { explainJson, fileRecord, NOT_LISTED, type FileRecord } from './report.js';
import { explainText } from './text.js';

const sameDiagnostic = (a: CheckDiagnostic, b: CheckDiagnostic): boolean =>
  a.file === b.file && a.offset === b.offset && a.code === b.code && a.message === b.message;

function printDiagnostics(host: CliHost, report: CheckReport): void {
  const texts = new Map<string, string>();
  for (const path of report.files) {
    const text = host.readFile(resolvePath(host.cwd, path));
    if (text !== undefined) texts.set(path, text);
  }
  host.stdout(formatCheckReport(report, 'text', texts));
}

export function explain(
  files: readonly string[],
  host: CliHost,
  format: ExplainFormat,
  driver?: Driver,
): number {
  const readDocument = (uri: string): string | undefined =>
    host.kind(uri) === 'file' ? host.readFile(uri) : undefined;
  const service = createTypeshadeLanguageService({ readDocument });
  const nameOf = namesFrom(readDocument);
  const shown = (path: string): string => relativeTo(host.cwd, path);
  const records: FileRecord[] = [];
  const read = new Set<string>();
  const diagnostics: CheckDiagnostic[] = [];
  for (const path of files) {
    const text = host.readFile(path);
    if (text === undefined) {
      host.stderr(`typeshade: cannot read ${shown(path)}.\n`);
      return 2;
    }
    const checked = checkDocumentsIn(service, [{ path: shown(path), uri: path, text }], {
      readDocument,
    });
    for (const file of checked.files) read.add(file);
    for (const d of checked.diagnostics)
      if (!diagnostics.some((e) => sameDiagnostic(d, e))) diagnostics.push(d);
    if (checked.errors > 0) continue;
    const { module } = compile(text, { fileName: path, readDocument });
    const cost = explainModule(module, renderPart);
    const rowOf = driver && driverRows(driver, module, cost.entries, nameOf);
    records.push(fileRecord(shown(path), cost, nameOf, shown, rowOf));
  }
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  if (format === 'json') host.stdout(explainJson({ files: records, diagnostics }));
  else {
    for (const record of records) host.stdout(explainText(record));
    if (records.length > 0) host.stdout(`${NOT_LISTED}\n\n`);
    if (diagnostics.length > 0)
      printDiagnostics(host, {
        files: [...read],
        diagnostics,
        errors,
        warnings: diagnostics.filter((d) => d.severity === 'warning').length,
      });
  }
  return errors > 0 ? 1 : 0;
}
