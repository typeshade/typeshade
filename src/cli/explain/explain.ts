import { namesFrom } from '../../compiler/explain/names.js';
import { fileRecord, NOT_LISTED, type FileRecord } from '../../compiler/explain/report.js';
import { explainText } from '../../compiler/explain/text.js';
import { renderPart } from '../../compiler/ts/render-part.js';
import { explainModule, type EntryCost, type ModuleCost } from '../../core/explain/explain.js';
import {
  checkAndCompile,
  type CheckDiagnostic,
  type CheckReport,
} from '../../language-service/check.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { formatCheckReport } from '../format.js';
import { relativeTo, resolvePath } from '../paths.js';
import type { CliHost } from '../run.js';
import type { ExplainFormat } from './formats.js';
import { driverPlan, type PlannedRow } from './driver-rows.js';
import type { Driver } from './driver.js';
import { comparisonText } from './comparison-text.js';
import type { EarlierReport } from './earlier-report.js';
import { explainJson } from './json.js';

const FUNCTIONS_SHOWN = 12;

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

export interface ExplainRequest {
  readonly format: ExplainFormat;
  readonly typeshade: string;
  readonly driver?: Driver | undefined;
  readonly earlier?: EarlierReport | undefined;
}

export function explain(
  files: readonly string[],
  host: CliHost,
  { format, typeshade, driver, earlier }: ExplainRequest,
): number {
  const readDocument = (uri: string): string | undefined =>
    host.kind(uri) === 'file' ? host.readFile(uri) : undefined;
  const service = createTypeshadeLanguageService({ readDocument });
  const nameOf = namesFrom(readDocument);
  const shown = (path: string): string => relativeTo(host.cwd, path);
  const costs: {
    readonly file: string;
    readonly cost: ModuleCost;
    readonly plan: ReadonlyMap<EntryCost, PlannedRow> | undefined;
  }[] = [];
  const read = new Set<string>();
  const diagnostics: CheckDiagnostic[] = [];
  for (const path of files) {
    const text = host.readFile(path);
    if (text === undefined) {
      host.stderr(`typeshade: cannot read ${shown(path)}.\n`);
      return 2;
    }
    const { report: checked, compiled } = checkAndCompile(
      service,
      { path: shown(path), uri: path, text },
      { readDocument },
    );
    for (const file of checked.files) read.add(file);
    for (const d of checked.diagnostics)
      if (!diagnostics.some((e) => sameDiagnostic(d, e))) diagnostics.push(d);
    if (checked.errors > 0) continue;
    const { module } = compiled;
    const cost = explainModule(module, renderPart);
    const plan = driver && driverPlan(module, cost.entries, nameOf);
    costs.push({ file: shown(path), cost, plan });
  }
  const links = costs.flatMap((c) => [...(c.plan?.values() ?? [])]).filter((r) => 'link' in r);
  let asked = 0;
  const records: FileRecord[] = costs.map(({ file, cost, plan }) =>
    fileRecord(file, cost, nameOf, shown, (entry) => {
      const row = plan?.get(entry);
      if (row === undefined || !('link' in row)) return row ?? {};
      return { driver: driver!.measure(row.link, ++asked, links.length) };
    }),
  );
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  if (format === 'json') host.stdout(explainJson({ typeshade, files: records, diagnostics }));
  else {
    if (earlier !== undefined)
      host.stdout(comparisonText(earlier, records, files.map(shown), typeshade));
    else for (const record of records) host.stdout(explainText(record, FUNCTIONS_SHOWN));
    if (earlier === undefined && records.length > 0) host.stdout(`${NOT_LISTED}\n\n`);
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
