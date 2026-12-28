import { checkOpenDocument } from '../../language-service/check.js';
import type { OpenedFile } from '../documents.js';
import { ToolError } from '../errors.js';
import { formatProblems, fromCheckDiagnostic, plural, type Problem } from '../format.js';
import type { ToolContext } from './context.js';
import { notAShader, shadersUnder } from './shaders.js';

const CHECK_FILE_LIMIT = 200;

export interface CheckInput {
  file?: string;
  files?: readonly string[];
  source?: string;
}

export function check(context: ToolContext, input: CheckInput): string {
  const { workspace, documents } = context;
  documents.beginRequest();
  const given = [input.file, input.files, input.source].filter((x) => x !== undefined).length;
  if (given !== 1) {
    throw new ToolError('Pass exactly one of `file`, `files` or `source`.');
  }
  if (input.source !== undefined) {
    const source = input.source;
    return documents.withInline(source, (f) => {
      if (!f.isShader) return notAShader('The source');
      return formatProblems('<source>', source, problemsOf(context, f));
    });
  }

  const reports: string[] = [];
  const clean: string[] = [];
  let checked = 0;
  let truncated = false;
  for (const requested of input.files ?? [input.file ?? '']) {
    const path = workspace.resolve(requested);
    if (workspace.isDirectory(path)) {
      const shaders = shadersUnder(workspace, path);
      truncated ||= shaders.truncated;
      if (shaders.paths.length === 0) {
        reports.push(`${workspace.display(path)}: no "use typeshade" files under it.`);
      }
      for (const shader of shaders.paths) {
        if (checked >= CHECK_FILE_LIMIT) {
          truncated = true;
          break;
        }
        checked++;
        reportOn(context, documents.open(shader), reports, clean);
      }
    } else {
      checked++;
      const f = documents.open(path);
      if (!f.isShader) reports.push(notAShader(workspace.display(path)));
      else reportOn(context, f, reports, clean);
    }
  }
  const out: string[] = [];
  if (checked > 1) {
    out.push(`Checked ${plural(checked, 'shader file')}: ${reports.length} with problems.`);
  }
  out.push(...reports);
  if (clean.length > 0) out.push(`No problems: ${clean.join(', ')}`);
  if (truncated) {
    out.push(`Stopped at ${CHECK_FILE_LIMIT} files; name a smaller directory to see the rest.`);
  }
  return out.join('\n\n');
}

function problemsOf(context: ToolContext, f: OpenedFile): Problem[] {
  return checkOpenDocument(context.documents.shade, {
    path: f.uri,
    uri: f.uri,
    text: f.text,
  }).map(fromCheckDiagnostic);
}

function reportOn(context: ToolContext, f: OpenedFile, reports: string[], clean: string[]): void {
  const display = context.workspace.display(f.uri);
  const problems = problemsOf(context, f);
  if (problems.length === 0) clean.push(display);
  else reports.push(formatProblems(display, f.text, problems));
}
