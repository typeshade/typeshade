import { namesFrom } from '../../compiler/explain/names.js';
import { fileRecord, NOT_LISTED } from '../../compiler/explain/report.js';
import { explainText } from '../../compiler/explain/text.js';
import { renderPart } from '../../compiler/ts/render-part.js';
import { isTypeshadeSource } from '../../compiler/ts/source-file.js';
import { explainModule } from '../../core/explain/explain.js';
import { checkDocumentsIn, type CheckDiagnostic } from '../../language-service/check.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { formatProblems, fromCheckDiagnostic } from '../format.js';
import type { ToolContext } from './context.js';
import { notAShader } from './shaders.js';
import { compileProgram, sourceOf, type SourceInput } from './source.js';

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

  const { diagnostics, errors } = checkDocumentsIn(
    createTypeshadeLanguageService({ readDocument }),
    [{ path: entry.fileName, uri: entry.fileName, text: entry.text }],
    { readDocument },
  );
  if (errors > 0) {
    return ['No report: the shader has errors.', ...problems(diagnostics)].join('\n\n');
  }
  const cost = explainModule(compileProgram(context, entry).module, renderPart);
  const record = fileRecord(entry.display, cost, namesFrom(readDocument), shown);
  return [explainText(record, Infinity).trimEnd(), NOT_LISTED, ...problems(diagnostics)].join(
    '\n\n',
  );
}
