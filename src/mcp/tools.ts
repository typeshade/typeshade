import { ToolError } from './errors.js';
import { runOnCpu } from './run.js';
import type { RunRequest } from './run/request.js';
import { check, type CheckInput } from './tools/check.js';
import { compileShader, type OutputKind } from './tools/compile.js';
import { createContext, type ToolContext } from './tools/context.js';
import { definition, hover, references, type LocationInput } from './tools/navigate.js';
import { outline } from './tools/outline.js';
import { compileProgram, problemsByFile, sourceOf, type SourceInput } from './tools/source.js';
import type { Workspace } from './workspace.js';

export class TypeshadeTools {
  private readonly context: ToolContext;

  constructor(workspace: Workspace) {
    this.context = createContext(workspace);
  }

  check(input: CheckInput): string {
    return check(this.context, input);
  }

  compile(input: SourceInput & { targets?: readonly OutputKind[] }): string {
    return compileShader(this.context, input);
  }

  hover(input: LocationInput): string {
    return hover(this.context, input);
  }

  definition(input: LocationInput): string {
    return definition(this.context, input);
  }

  references(input: LocationInput): string {
    return references(this.context, input);
  }

  outline(input: { file: string }): string {
    return outline(this.context, input);
  }

  docs(input: { name?: string }): string {
    return input.name === undefined || input.name.trim() === ''
      ? this.context.vocabulary().index()
      : this.context.vocabulary().lookup(input.name);
  }

  run(input: SourceInput & RunRequest): string {
    this.context.documents.beginRequest();
    const entry = sourceOf(this.context, input);
    const result = compileProgram(this.context, entry);
    if (result.diagnostics.some((d) => d.category === 'error')) {
      throw new ToolError(
        `${entry.display} does not compile, so nothing can run.\n\n` +
          problemsByFile(this.context, entry, result.diagnostics),
      );
    }
    return runOnCpu(result.module, input, {
      source: {
        file: entry.fileName,
        display: (file) => this.context.workspace.display(file),
      },
    });
  }
}
