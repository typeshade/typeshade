import type { HostDefinitions } from '../../core/host-definitions.js';
import type { ModuleDecl } from '../../core/ir/nodes.js';
import type { HostRecord } from '../../compiler/explain/report.js';
import { linkedStage } from './link-text.js';

export interface LinkedHost {
  readonly name: string;
  readonly definitions: HostDefinitions;
}

export interface Program {
  readonly vertex: string;
  readonly fragment: string;
  readonly host?: HostRecord;
}

const union = (...lists: readonly (readonly string[])[]): readonly string[] =>
  [...new Set(lists.flat())].sort();

export function linkedProgram(
  program: Pick<Program, 'vertex' | 'fragment'>,
  m: ModuleDecl,
  entries: { readonly fragment: string; readonly vertex: string | undefined },
  given: LinkedHost | undefined,
): Program {
  if (given === undefined) return program;
  const fragment = linkedStage(program.fragment, m, entries.fragment, given.definitions);
  const vertex =
    entries.vertex === undefined
      ? { text: program.vertex, functions: [], values: [] }
      : linkedStage(program.vertex, m, entries.vertex, given.definitions);
  const functions = union(vertex.functions, fragment.functions);
  const values = union(vertex.values, fragment.values);
  return {
    vertex: vertex.text,
    fragment: fragment.text,
    ...(functions.length + values.length > 0 && {
      host: { file: given.name, functions, values },
    }),
  };
}
