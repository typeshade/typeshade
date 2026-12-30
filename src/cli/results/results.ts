import { declarations, namesFrom } from '../../compiler/explain/names.js';
import { fileResults, type Computed } from '../../compiler/results/file-results.js';
import { NOT_PROOF } from '../../compiler/results/layout.js';
import type { AuthorInputs } from '../../compiler/results/record.js';
import type { Matched } from '../../compiler/results/inputs.js';
import { summaryText } from '../../compiler/results/summary-text.js';
import { checkAndCompile, type CheckDiagnostic } from '../../language-service/check.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { printDiagnostics, sameDiagnostic } from '../diagnostics.js';
import type { ExplainFormat } from '../explain/formats.js';
import type { HostFile } from '../host/host-file.js';
import { relativeTo } from '../paths.js';
import type { CliHost } from '../run.js';
import { resultsComparisonText } from './results-comparison.js';
import { resultsJson } from './results-json.js';
import { savedHostLine } from './saved-host.js';
import type { SavedResults } from './saved-results.js';

export interface ResultsRequest {
  readonly format: ExplainFormat;
  readonly typeshade: string;
  readonly saved?: SavedResults | undefined;
  readonly inputs?: { readonly name: string; readonly value: AuthorInputs } | undefined;
  readonly host?: HostFile | undefined;
}

function unknownNames(given: AuthorInputs, matched: Matched): string[] {
  const missing = (key: 'bindings' | 'invocations' | 'args', kind: string): string[] =>
    Object.keys(given[key] ?? {})
      .filter((name) => !matched[key].has(name))
      .map((name) => `"${key}": "${name}" is no ${kind} of these files`);
  return [
    ...missing('bindings', 'binding'),
    ...missing('invocations', 'function'),
    ...missing('args', 'function'),
  ];
}

export function results(
  files: readonly string[],
  host: CliHost,
  { format, typeshade, saved, inputs, host: hostFile }: ResultsRequest,
): number {
  const sources = new Map<string, string>();
  const readDocument = (uri: string): string | undefined => {
    const text = host.kind(uri) === 'file' ? host.readFile(uri) : undefined;
    if (text?.includes('use typeshade') === true) sources.set(uri, text);
    return text;
  };
  const service = createTypeshadeLanguageService({ readDocument });
  const nameOf = namesFrom(readDocument);
  const shown = (path: string): string => {
    const near = relativeTo(host.cwd, path);
    const installed = near === path ? near.lastIndexOf('/node_modules/') : -1;
    return installed < 0 ? near : near.slice(installed + 1);
  };
  const given = inputs?.value ?? saved?.inputs ?? {};
  const matched: Matched = {
    bindings: new Set(),
    invocations: new Set(),
    args: new Set(),
  };
  const problems: string[] = [];
  const computed: Computed[] = [];
  const read = new Set<string>();
  const diagnostics: CheckDiagnostic[] = [];
  for (const path of files) {
    const text = host.readFile(path);
    if (text === undefined) {
      host.stderr(`typeshade: cannot read ${shown(path)}.\n`);
      return 2;
    }
    const { report, compiled } = checkAndCompile(
      service,
      { path: shown(path), uri: path, text },
      { readDocument },
    );
    for (const file of report.files) read.add(file);
    const near = shown(path);
    const base = path.endsWith(near) ? path.slice(0, path.length - near.length) : '';
    const program = new Map([[path, text]]);
    for (const file of report.files) {
      const uri = sources.has(`${base}${file}`) ? `${base}${file}` : file;
      const imported = sources.get(uri);
      if (imported !== undefined) program.set(uri, imported);
    }
    for (const d of report.diagnostics)
      if (!diagnostics.some((e) => sameDiagnostic(d, e))) diagnostics.push(d);
    if (report.errors > 0) continue;
    const match = hostFile?.match(path, compiled.module);
    if (match !== undefined && match.problems.length > 0) {
      host.stderr(match.problems.map((p) => `typeshade results: ${p}\n`).join(''));
      return 2;
    }
    computed.push(
      fileResults(compiled.module, {
        file: shown(path),
        path,
        sources: program,
        saved: inputs === undefined,
        nameOf,
        declarations,
        shown,
        inputs: given,
        matched,
        problems,
        host: match && { name: hostFile!.name, definitions: match.definitions },
      }),
    );
  }
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  if (inputs !== undefined) {
    const wrong = [...problems, ...(errors > 0 ? [] : unknownNames(given, matched))];
    if (wrong.length > 0) {
      host.stderr(
        `typeshade results: --inputs ${inputs.name}: ${[...new Set(wrong)].join('; ')}.\n`,
      );
      return 2;
    }
  }
  const records = computed.map((c) => c.record);
  if (format === 'json')
    host.stdout(
      resultsJson({
        typeshade,
        inputs: given,
        ...(hostFile && { host: { name: hostFile.name, text: hostFile.text } }),
        files: records,
        diagnostics,
      }),
    );
  else {
    if (saved !== undefined) {
      if (saved.host !== undefined) host.stdout(savedHostLine(host, saved));
      host.stdout(resultsComparisonText(saved, computed, files.map(shown), typeshade));
    } else {
      for (const c of computed) host.stdout(summaryText(c.record, c.host));
      if (records.length > 0)
        host.stdout(
          `Write the results with --format json before an edit, and compare after it with --against.\n\n${NOT_PROOF}\n\n`,
        );
    }
    if (diagnostics.length > 0) printDiagnostics(host, [...read], diagnostics);
  }
  if (errors === 0)
    for (const note of hostFile?.notes() ?? []) host.stderr(`typeshade results: ${note}.\n`);
  return errors > 0 ? 1 : 0;
}
