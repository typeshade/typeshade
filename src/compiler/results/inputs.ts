import { isResource, trialValues, type TrialScope } from '../../core/results/trial.js';
import { argumentsOf } from '../../core/results/function-inputs.js';
import { stageOf, type ModuleDecl } from '../../core/ir/index.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import { applyInvocation, invocationOf, type GivenInvocation } from './author-inputs.js';
import { overlay, type Report } from './author-values.js';
import type { Listed } from './functions.js';
import { plural } from './layout.js';
import type { AuthorInputs } from './record.js';
import type { WrittenNames } from './written-names.js';

export interface ModuleInputs {
  readonly unfit: ReadonlySet<string>;
  readonly unfitBindings: ReadonlySet<string>;
  args(f: Listed, run: number): CpuValue[];
  binding(name: string, trial: CpuValue): CpuValue;
}

export interface Matched {
  readonly bindings: Set<string>;
  readonly invocations: Set<string>;
  readonly args: Set<string>;
}

export interface Given {
  readonly inputs: AuthorInputs;
  readonly matched: Matched;
  readonly problems: string[];
  readonly saved: boolean;
}

const SILENT = (): Report => ({ problems: [], removed: [] });

export function moduleInputs(
  m: ModuleDecl,
  functions: readonly Listed[],
  names: WrittenNames,
  { inputs: given, matched, problems, saved }: Given,
  scope: TrialScope,
): ModuleInputs {
  const bindings = new Map<string, unknown>();
  const invocations = new Map<string, GivenInvocation[]>();
  const calls = new Map<string, readonly unknown[]>();
  const unfit = new Set<string>();
  const unfitBindings = new Set<string>();
  const trial = trialValues(scope, 0);
  const settle = (report: Report, spoil: () => void): boolean => {
    const wrong = saved ? report.problems : [...report.problems, ...report.removed];
    if (wrong.length === 0) return true;
    if (saved) spoil();
    else problems.push(...wrong);
    return false;
  };
  for (const [written, value] of Object.entries(given.bindings ?? {})) {
    const name = names.emitted(written);
    const b = m.bindings.find((x) => x.name === name);
    if (b === undefined) continue;
    matched.bindings.add(written);
    const start = trial(b.type, `binding:${written}`);
    const report = SILENT();
    if (isResource(start))
      report.problems.push(
        `"bindings": "${written}" is a texture or a sampler, which takes no value`,
      );
    else overlay(start, value, b.type, scope, `"bindings".${written}`, report);
    if (settle(report, () => unfitBindings.add(name))) bindings.set(name, value);
  }
  const byName = (name: string): readonly Listed[] =>
    functions.filter((f) => f.name === name || f.base === name);
  for (const [name, list] of Object.entries(given.invocations ?? {})) {
    for (const f of byName(name)) {
      matched.invocations.add(name);
      const spoil = (): void => void unfit.add(f.decl.name);
      const path = `"invocations".${name}`;
      const report = SILENT();
      if (stageOf(f.decl) === undefined)
        report.problems.push(
          `"invocations": "${name}" is not an entry; give its arguments under "args"`,
        );
      else if (!Array.isArray(list) || list.length === 0)
        report.problems.push(`${path}: expected a list of invocations`);
      if (report.problems.length > 0) {
        settle(report, spoil);
        continue;
      }
      const resolved = (list as readonly unknown[]).map((v) =>
        invocationOf(f.written, scope, v, path, report),
      );
      for (const one of resolved)
        applyInvocation(f.written, scope, argumentsOf(f.written, scope, 0), one, path, report);
      if (settle(report, spoil)) invocations.set(f.decl.name, resolved);
    }
  }
  for (const [name, list] of Object.entries(given.args ?? {})) {
    for (const f of byName(name)) {
      matched.args.add(name);
      const path = `"args".${name}`;
      const spoil = (): void => void unfit.add(f.decl.name);
      const report = SILENT();
      if (stageOf(f.decl) !== undefined)
        report.problems.push(`"args": "${name}" is an entry; give it under "invocations"`);
      else if (!Array.isArray(list) || list.length === 0)
        report.problems.push(`${path}: expected a list of argument lists`);
      else {
        const start = argumentsOf(f.written, scope, 0);
        for (const one of list) {
          if (!Array.isArray(one) || one.length !== start.length) {
            report.problems.push(
              `${path}: ${name} takes ${plural(start.length, 'argument')} in each list`,
            );
            continue;
          }
          f.written.params.forEach((p, i) =>
            overlay(start[i], one[i], p.type, scope, `${path}.${p.name}`, report),
          );
        }
      }
      if (settle(report, spoil)) calls.set(f.decl.name, list as readonly unknown[]);
    }
  }
  return {
    unfit,
    unfitBindings,
    args(f, run) {
      const entry = invocations.get(f.decl.name);
      if (entry !== undefined) {
        const one = entry[run % entry.length]!;
        const id = (name: string): CpuValue | undefined =>
          one.builtins.get(name) as CpuValue | undefined;
        const start = argumentsOf(f.written, scope, run, {
          global_invocation_id: id('global_invocation_id'),
          local_invocation_id: id('local_invocation_id'),
          workgroup_id: id('workgroup_id'),
          num_workgroups: id('num_workgroups') ?? (one.dispatch as CpuValue | undefined),
        });
        return applyInvocation(f.written, scope, start, one, f.name, SILENT());
      }
      const start = argumentsOf(f.written, scope, run);
      const list = calls.get(f.decl.name);
      if (list === undefined) return start;
      const one = list[run % list.length] as readonly unknown[];
      return f.written.params.map((p, i) =>
        overlay(start[i], one[i], p.type, scope, p.name, SILENT()),
      );
    },
    binding(name, start) {
      if (!bindings.has(name)) return start;
      const b = m.bindings.find((x) => x.name === name)!;
      return overlay(start, bindings.get(name), b.type, scope, name, SILENT());
    },
  };
}
