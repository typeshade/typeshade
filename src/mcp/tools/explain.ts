import { factsFrom } from '../../compiler/explain/names.js';
import { fileRecord, NOT_LISTED } from '../../compiler/explain/report.js';
import { explainText } from '../../compiler/explain/text.js';
import { renderPart } from '../../compiler/ts/render-part.js';
import { writtenForms } from '../../compiler/explain/written-forms.js';
import { isTypeshadeSource } from '../../compiler/ts/source-file.js';
import { explainModule } from '../../core/explain/explain.js';
import { checkAndCompile, type CheckDiagnostic } from '../../language-service/check.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { formatProblems, fromCheckDiagnostic } from '../format.js';
import type { ToolContext } from './context.js';
import { notAShader } from './shaders.js';
import { sourceOf, type SourceInput } from './source.js';

const IN_THE_COMMAND = 'the command "typeshade explain --format json" gives all';

export function explainShader(context: ToolContext, input: SourceInput): string {
  const { workspace } = context;
  const entry = sourceOf(context, input);
  if (!isTypeshadeSource(entry.text)) {
    return notAShader(input.source === undefined ? entry.display : 'The source');
  }
  const readDocument = (uri: string): string | undefined =>
    uri === entry.fileName ? entry.text : workspace.read(uri);
  const holders = new Map([[entry.display, entry.fileName]]);
  const shown = (uri: string): string => {
    if (uri === entry.fileName) return entry.display;
    const name = workspace.display(uri);
    if (!holders.has(name)) holders.set(name, uri);
    return holders.get(name) === uri ? name : uri;
  };
  const problems = (found: readonly CheckDiagnostic[]): string[] =>
    [...new Set(found.map((d) => d.file))].map((uri) =>
      formatProblems(
        shown(uri),
        readDocument(uri) ?? '',
        found.filter((d) => d.file === uri).map(fromCheckDiagnostic),
      ),
    );

  const { report, compiled } = checkAndCompile(
    createTypeshadeLanguageService({ readDocument }),
    { path: entry.fileName, uri: entry.fileName, text: entry.text },
    { readDocument },
  );
  const { diagnostics, errors } = report;
  if (errors > 0) {
    return ['No report: the shader has errors.', ...problems(diagnostics)].join('\n\n');
  }
  const cost = explainModule(compiled.module, renderPart, writtenForms);
  const record = fileRecord(entry.display, cost, factsFrom(readDocument), shown);
  return [
    explainText(record, Infinity, IN_THE_COMMAND).trimEnd(),
    NOT_LISTED,
    ...problems(diagnostics),
  ].join('\n\n');
}
