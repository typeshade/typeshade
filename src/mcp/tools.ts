import type { RunRequest } from './run/request.js';
import { check, type CheckInput } from './tools/check.js';
import { compileShader, type OutputKind } from './tools/compile.js';
import { createContext, type ToolContext } from './tools/context.js';
import { docs } from './tools/docs.js';
import { explainShader } from './tools/explain.js';
import { definition, hover, references, type LocationInput } from './tools/navigate.js';
import { outline } from './tools/outline.js';
import { runShader } from './tools/run.js';
import type { SourceInput } from './tools/source.js';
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

  explain(input: SourceInput): string {
    return explainShader(this.context, input);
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
    return docs(this.context, input);
  }

  run(input: SourceInput & RunRequest): string {
    return runShader(this.context, input);
  }
}
