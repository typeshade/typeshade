import type { HostDefinitions } from '../../core/host-definitions.js';
import type { ModuleDecl } from '../../core/ir/nodes.js';
import type { HostRecord, StandIn } from '../../compiler/explain/report.js';
import { hostText, placed } from './link-text.js';
import { standIns, standInStem } from './stand-ins.js';

export interface LinkedHost {
  readonly name: string;
  readonly definitions: HostDefinitions;
}

export interface LinkedStage {
  readonly text: string;
  readonly host?: HostRecord;
  readonly standIns: readonly StandIn[];
}

export interface Program {
  readonly vertex: LinkedStage;
  readonly fragment: LinkedStage;
}

type Stage = keyof Program;

const sorted = (names: readonly string[]): readonly string[] => [...new Set(names)].sort();

export function linkedProgram(
  program: Readonly<Record<Stage, string>>,
  m: ModuleDecl,
  entries: Readonly<Record<Stage, string | undefined>>,
  given: LinkedHost | undefined,
): Program {
  const bodies = (stage: Stage) => {
    const entry = entries[stage];
    return entry === undefined
      ? undefined
      : { entry, host: hostText(program[stage], m, entry, given?.definitions) };
  };
  const found = { vertex: bodies('vertex'), fragment: bodies('fragment') };
  const stem = standInStem(
    [
      program.vertex,
      program.fragment,
      found.vertex?.host.text ?? '',
      found.fragment?.host.text ?? '',
    ].join('\n'),
  );
  const linked = (stage: Stage): LinkedStage => {
    const shader = program[stage];
    const body = found[stage];
    if (body === undefined) return { text: shader, standIns: [] };
    const { entry, host } = body;
    const others = standIns(m, entry, given?.definitions, stem);
    const functions = sorted(host.functions);
    const values = sorted(host.values);
    return {
      text: placed(shader, `${others.text}${host.text}`),
      standIns: others.names,
      ...(given !== undefined &&
        functions.length + values.length > 0 && {
          host: { file: given.name, functions, values },
        }),
    };
  };
  return { vertex: linked('vertex'), fragment: linked('fragment') };
}
