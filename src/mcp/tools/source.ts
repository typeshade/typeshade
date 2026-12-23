import { compile, type CompileResult } from '../../compiler/ts/compile.js';
import type { TsCompilerDiagnostic } from '../../compiler/ts/source-file.js';
import { ToolError } from '../errors.js';
import { formatProblems, fromCompilerDiagnostic } from '../format.js';
import type { ToolContext } from './context.js';

export interface SourceInput {
  readonly file?: string;
  readonly source?: string;
}

export interface Entry {
  readonly display: string;
  readonly fileName: string;
  readonly text: string;
}

export function sourceOf({ workspace }: ToolContext, input: SourceInput): Entry {
  if (input.file !== undefined && input.source !== undefined) {
    throw new ToolError('Pass `file` or `source`, not both.');
  }
  if (input.source !== undefined) {
    return {
      display: '<source>',
      fileName: `${workspace.uri(workspace.roots[0]!)}/typeshade-inline.shade.ts`,
      text: input.source,
    };
  }
  if (input.file === undefined) {
    throw new ToolError('Pass `file`, the path of a "use typeshade" file, or `source`, its text.');
  }
  const path = workspace.resolve(input.file);
  const display = workspace.display(path);
  if (workspace.isDirectory(path)) throw new ToolError(`${display} is a directory; name one file.`);
  const text = workspace.read(path);
  if (text === undefined) throw new ToolError(`${display} could not be read.`);
  return { display, fileName: workspace.uri(path), text };
}

export function compileProgram({ workspace }: ToolContext, entry: Entry): CompileResult {
  return compile(entry.text, {
    fileName: entry.fileName,
    readDocument: (fileName) => workspace.read(fileName),
  });
}

export function problemsByFile(
  { workspace }: ToolContext,
  entry: Entry,
  diagnostics: readonly TsCompilerDiagnostic[],
): string {
  const byFile = new Map<string, TsCompilerDiagnostic[]>([[entry.fileName, []]]);
  for (const d of diagnostics) {
    const list = byFile.get(d.fileName) ?? [];
    list.push(d);
    byFile.set(d.fileName, list);
  }
  const reports: string[] = [];
  for (const [fileName, list] of byFile) {
    if (list.length === 0) continue;
    const own = fileName === entry.fileName;
    reports.push(
      formatProblems(
        own ? entry.display : workspace.display(fileName),
        own ? entry.text : (workspace.read(fileName) ?? ''),
        list.map(fromCompilerDiagnostic),
      ),
    );
  }
  return reports.join('\n\n');
}
