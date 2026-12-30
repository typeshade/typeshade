import { factsFrom } from '../../compiler/explain/names.js';
import { fileRecord, NOT_LISTED, type FileRecord } from '../../compiler/explain/report.js';
import { explainText } from '../../compiler/explain/text.js';
import { renderPart } from '../../compiler/ts/render-part.js';
import { writtenForms } from '../../compiler/explain/written-forms.js';
import { explainModule, type EntryCost, type ModuleCost } from '../../core/explain/explain.js';
import { checkAndCompile, type CheckDiagnostic } from '../../language-service/check.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { printDiagnostics, sameDiagnostic } from '../diagnostics.js';
import { relativeTo } from '../paths.js';
import type { CliHost } from '../run.js';
import type { ExplainFormat } from './formats.js';
import { driverPlan, type PlannedRow } from './driver-rows.js';
import type { Driver } from './driver.js';
import type { HostFile } from '../host/host-file.js';
import { comparisonText } from './comparison-text.js';
import type { EarlierReport } from './earlier-report.js';
import { explainJson } from './json.js';

const FUNCTIONS_SHOWN = 12;

export interface ExplainRequest {
  readonly format: ExplainFormat;
  readonly typeshade: string;
  readonly driver?: Driver | undefined;
  readonly earlier?: EarlierReport | undefined;
  readonly host?: HostFile | undefined;
}

export function explain(
  files: readonly string[],
  host: CliHost,
  { format, typeshade, driver, earlier, host: hostFile }: ExplainRequest,
): number {
  const readDocument = (uri: string): string | undefined =>
    host.kind(uri) === 'file' ? host.readFile(uri) : undefined;
  const service = createTypeshadeLanguageService({ readDocument });
  const facts = factsFrom(readDocument);
  const shown = (path: string): string => relativeTo(host.cwd, path);
  const costs: {
    readonly file: string;
    readonly cost: ModuleCost;
    readonly plan: ReadonlyMap<EntryCost, PlannedRow> | undefined;
  }[] = [];
  const several = files.length > 1;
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
    const match = hostFile?.match(path, module);
    if (match !== undefined && match.problems.length > 0) {
      host.stderr(match.problems.map((p) => `typeshade explain: ${p}\n`).join(''));
      return 2;
    }
    const cost = explainModule(module, renderPart, writtenForms);
    const linked = match && { name: hostFile!.name, definitions: match.definitions };
    const plan =
      driver &&
      driverPlan(module, cost.entries, facts.nameOf, linked, several ? shown(path) : undefined);
    costs.push({ file: shown(path), cost, plan });
  }
  const measured = driver?.measure(
    costs
      .flatMap((c) => [...(c.plan?.values() ?? [])])
      .flatMap((r) => ('link' in r ? [r.link] : [])),
  );
  const records: FileRecord[] = costs.map(({ file, cost, plan }) =>
    fileRecord(file, cost, facts, shown, (entry) => {
      const row = plan?.get(entry);
      if (row === undefined || !('link' in row)) return row ?? {};
      return { driver: measured!.get(row.link)! };
    }),
  );
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  if (format === 'json') host.stdout(explainJson({ typeshade, files: records, diagnostics }));
  else {
    if (earlier !== undefined)
      host.stdout(comparisonText(earlier, records, files.map(shown), typeshade));
    else for (const record of records) host.stdout(explainText(record, FUNCTIONS_SHOWN));
    if (earlier === undefined && records.length > 0) host.stdout(`${NOT_LISTED}\n\n`);
    if (diagnostics.length > 0) printDiagnostics(host, [...read], diagnostics);
  }
  if (errors === 0)
    for (const note of hostFile?.notes() ?? []) host.stderr(`typeshade explain: ${note}.\n`);
  return errors > 0 ? 1 : 0;
}
