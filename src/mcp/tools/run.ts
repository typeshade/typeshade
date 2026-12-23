import { ToolError } from '../errors.js';
import { runOnCpu } from '../run.js';
import type { RunRequest } from '../run/request.js';
import type { ToolContext } from './context.js';
import { compileProgram, problemsByFile, sourceOf, type SourceInput } from './source.js';

export function runShader(context: ToolContext, input: SourceInput & RunRequest): string {
  context.documents.beginRequest();
  const entry = sourceOf(context, input);
  const result = compileProgram(context, entry);
  if (result.diagnostics.some((d) => d.category === 'error')) {
    throw new ToolError(
      `${entry.display} does not compile, so nothing can run.\n\n` +
        problemsByFile(context, entry, result.diagnostics),
    );
  }
  return runOnCpu(result.module, input, {
    source: {
      file: entry.fileName,
      display: (file) => context.workspace.display(file),
    },
  });
}
