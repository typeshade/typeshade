import { declaredPaths, factsOf, type FunctionFacts } from '../../core/results/facts.js';
import { scopeOf } from '../../core/results/function-inputs.js';
import { leavesOf, type Leaf } from '../../core/results/leaves.js';
import { shapeOf, type Shapes } from '../../core/results/shape.js';
import { machineFor, type Machine } from '../../core/results/machine.js';
import { runFunction, type Outcome, type Prepared } from '../../core/results/run-function.js';
import { trialValues, type TrialScope } from '../../core/results/trial.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import { definedNames, type HostDefinitions } from '../../core/host-definitions.js';
import type { ModuleDecl, ShaderType } from '../../core/ir/index.js';
import { isWrittenSelect } from '../ts/sequence/ordered-select.js';
import { choicesOf } from './choices.js';
import { defaultsIn } from './defaults.js';
import { listedFunctions, type Listed } from './functions.js';
import { hostLines, hostUse, noDefinition } from './host-lines.js';
import { rootOf, sharedKeys, type Sources } from './linked-names.js';
import { moduleInputs, type Matched, type ModuleInputs } from './inputs.js';
import type { Declarations, NameOf } from './names.js';
import {
  FUNCTION_LIMIT,
  RUNS,
  type AuthorInputs,
  type Branch,
  UNFIT,
  type FileResults,
  type FunctionRecord,
  type RunRecord,
} from './record.js';
import { sourceFacts, type Uncompiled } from './source.js';
import { encode } from './values.js';
import { writtenNames, type WrittenNames } from './written-names.js';

export interface Computed {
  readonly record: FileResults;
  readonly outcomes: ReadonlyMap<FunctionRecord, readonly (Outcome | undefined)[]>;
  readonly inputsOf: (f: FunctionRecord, run: number) => readonly Shown[];
  readonly resultTypeOf: (f: FunctionRecord) => ShaderType;
  readonly shapes: Shapes;
  readonly startOf: (run: number) => ReadonlyMap<string, Leaf>;
  readonly isVariable: (label: string) => boolean;
  readonly display: (label: string) => string;
  readonly host: string;
}

export interface Shown {
  readonly name: string;
  readonly value: CpuValue;
  readonly type: ShaderType;
}

export interface Settings {
  readonly file: string;
  readonly path: string;
  readonly sources: Sources;
  readonly saved: boolean;
  readonly nameOf: NameOf;
  readonly declarations: Declarations;
  readonly shown: (path: string) => string;
  readonly inputs: AuthorInputs;
  readonly matched: Matched;
  readonly problems: string[];
  readonly host?: { readonly name: string; readonly definitions: HostDefinitions } | undefined;
}

const BARRIER = 'it waits at a barrier for the other invocations of its workgroup';
const UNBUILT = 'this command cannot build its CPU code';

const order = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function recordOf(o: Outcome, labels: readonly string[]): RunRecord {
  const own = o.returned.map((l) => l.label.slice('return'.length));
  const same = own.length === labels.length && own.every((l, i) => l === labels[i]);
  return {
    r: o.returned.map((l) => encode(l.value)),
    ...(same ? {} : { l: own }),
    ...(o.written.size === 0
      ? {}
      : {
          w: Object.fromEntries([...o.written].map(([k, l]) => [k, encode(l.value)])),
        }),
    ...(o.discarded ? { d: 1 as const } : {}),
  };
}

function reaches(
  name: string,
  facts: ReadonlyMap<string, FunctionFacts>,
  set: ReadonlySet<string>,
  seen = new Set<string>(),
): boolean {
  if (set.has(name)) return true;
  seen.add(name);
  return [...(facts.get(name)?.callees ?? [])].some(
    (c) => !seen.has(c) && reaches(c, facts, set, seen),
  );
}

function preparer(
  m: ModuleDecl,
  scope: TrialScope,
  machine: Machine,
  inputs: ModuleInputs,
  names: WrittenNames,
): (run: number, used: ReadonlySet<string>) => Omit<Prepared, 'args'> {
  return (run, used) => {
    const trial = trialValues(scope, run);
    const bindings = Object.fromEntries(
      m.bindings
        .filter((b) => used.has(b.name))
        .map((b) => [
          b.name,
          inputs.binding(b.name, trial(b.type, `binding:${names.shared(b.name)}`)),
        ]),
    );
    const fresh = Math.floor(run / 6) % 2 === 0;
    const initial = fresh ? machine.initialValues() : {};
    const vars = Object.fromEntries(
      (m.vars ?? [])
        .filter((v) => used.has(v.name))
        .map((v) => [
          v.name,
          fresh ? initial[v.name]! : trial(v.type, `var:${names.shared(v.name)}`),
        ]),
    );
    return { bindings, vars };
  };
}

function initialLeaves(
  m: ModuleDecl,
  machine: Machine,
  names: WrittenNames,
  shapes: Shapes,
): Record<string, ReturnType<typeof encode>> {
  const initial = machine.initialValues();
  const out: Leaf[] = [];
  for (const v of m.vars ?? [])
    leavesOf(initial[v.name], v.type, names.shared(v.name), shapes, out);
  return Object.fromEntries(out.map((l) => [l.label, encode(l.value)]));
}

function reasonOf(
  m: ModuleDecl,
  f: Listed,
  facts: ReadonlyMap<string, FunctionFacts>,
  machine: Machine,
  unfit: boolean,
): string | undefined {
  const own = facts.get(f.decl.name)!;
  if (own.host.size > 0) return noDefinition(m, own.host);
  if (own.barrier) return BARRIER;
  if (reaches(f.decl.name, facts, machine.unbuilt)) return UNBUILT;
  return unfit ? UNFIT : undefined;
}

function refuseUncompiled(uncompiled: readonly Uncompiled[], settings: Settings): void {
  const { inputs, matched, problems, saved } = settings;
  for (const u of uncompiled)
    for (const key of ['invocations', 'args'] as const) {
      if (!Object.hasOwn(inputs[key] ?? {}, u.name)) continue;
      matched[key].add(u.name);
      if (!saved) problems.push(`"${key}": "${u.name}": ${u.why}`);
    }
}

function uncompiledRecord(u: Uncompiled, file: string): FunctionRecord {
  return {
    name: u.name,
    file,
    line: u.line,
    params: [],
    result: '',
    declared: {},
    reads: {},
    notChecked: u.why,
    labels: [],
    runs: [],
  };
}

export function fileResults(m: ModuleDecl, settings: Settings): Computed {
  const { nameOf, shown } = settings;
  const { path, sources } = settings;
  const source = sourceFacts(path, sources.get(path)!, m.funcs, settings.declarations);
  const names = writtenNames(m, source.declaresReceiver, sharedKeys(path, sources));
  const scope = scopeOf(m, choicesOf(m));
  const defaultsOf = defaultsIn(sources, settings.declarations);
  const listed = listedFunctions(m, nameOf, names, scope);
  const definitions = settings.host?.definitions;
  const facts = factsOf(m, scope, names, definedNames(definitions));
  const machine = machineFor(m, isWrittenSelect, definitions);
  const inputs = moduleInputs(m, listed, names, settings, scope);
  refuseUncompiled(source.uncompiled, settings);
  const prepare = preparer(m, scope, machine, inputs, names);
  const preparedOf = (f: Listed, run: number): Prepared => ({
    args: inputs.args(f, run),
    ...prepare(run, facts.get(f.decl.name)!.used),
  });
  const outcomes = new Map<FunctionRecord, readonly (Outcome | undefined)[]>();
  const of = new Map<FunctionRecord, Listed>();
  const skipped = new Set<string>();
  const functions = listed.map((f): FunctionRecord => {
    const own = facts.get(f.decl.name)!;
    const bound = [...own.used].some((name) => inputs.unfitBindings.has(name));
    const notChecked = reasonOf(m, f, facts, machine, bound || inputs.unfit.has(f.decl.name));
    if (notChecked !== undefined) skipped.add(f.decl.name);
    const found: (Outcome | undefined)[] = [];
    let failure: string | undefined;
    let total = 0;
    let standIns = false;
    for (let run = 0; notChecked === undefined && run < RUNS && total < FUNCTION_LIMIT; run++) {
      const prepared = preparedOf(f, run);
      try {
        const outcome = runFunction(machine, m, f.written, prepared, scope, names);
        standIns ||= outcome.standIn;
        found.push(outcome);
      } catch (error) {
        failure ??= (error as Error).message;
        found.push(undefined);
      }
      total += machine.turns();
    }
    const declared = new Map<string, string>();
    for (const p of f.written.params) declaredPaths(p.type, `param:${p.name}`, scope, declared);
    const first = found.find((o) => o !== undefined && !o.discarded);
    const labels = first?.returned.map((l) => l.label.slice('return'.length)) ?? [];
    const defaults = defaultsOf(f.decl, f.written);
    const record: FunctionRecord = {
      name: f.name,
      ...(f.base === f.name ? {} : { base: f.base }),
      file: shown(f.path),
      line: f.line,
      params: f.written.params.map((p) => [p.name, shapeOf(p.type, scope)] as const),
      result: shapeOf(f.decl.ret, scope),
      declared: Object.fromEntries(declared),
      reads: Object.fromEntries(own.reads),
      ...(notChecked === undefined ? {} : { notChecked }),
      ...(standIns ? { standIns: true as const } : {}),
      ...(failure === undefined ? {} : { failure }),
      ...(Object.keys(defaults).length === 0 ? {} : { defaults }),
      labels,
      runs: found.map((o) => (o === undefined ? null : recordOf(o, labels))),
    };
    outcomes.set(record, found);
    of.set(record, f);
    return record;
  });
  const declared = new Map<string, string>();
  for (const b of m.bindings) declaredPaths(b.type, names.shared(b.name), scope, declared);
  for (const v of m.vars ?? []) declaredPaths(v.type, names.shared(v.name), scope, declared);
  const variables = new Set((m.vars ?? []).map((v) => names.shared(v.name)));
  const everything = new Set([...m.bindings, ...(m.vars ?? [])].map((d) => d.name));
  const starts = new Map<number, ReadonlyMap<string, Leaf>>();
  return {
    record: {
      file: settings.file,
      declared: Object.fromEntries(declared),
      initial: initialLeaves(m, machine, names, scope),
      functions: [
        ...functions,
        ...source.uncompiled.map((u) => uncompiledRecord(u, settings.file)),
      ],
      notReached: unreached(machine, listed, skipped, shown),
    },
    outcomes,
    shapes: scope,
    resultTypeOf: (record) => of.get(record)!.decl.ret,
    display: names.display,
    host:
      settings.host === undefined
        ? ''
        : hostLines(settings.host.name, hostUse(m, settings.host.definitions)),
    isVariable: (label) => variables.has(rootOf(label)),
    startOf(run) {
      let found = starts.get(run);
      if (found === undefined) {
        const start = prepare(run, everything);
        const out: Leaf[] = [];
        for (const b of m.bindings)
          leavesOf(start.bindings[b.name], b.type, names.shared(b.name), scope, out);
        for (const v of m.vars ?? [])
          leavesOf(start.vars[v.name], v.type, names.shared(v.name), scope, out);
        found = new Map(out.map((l) => [l.label, l]));
        starts.set(run, found);
      }
      return found;
    },
    inputsOf(record, run) {
      const f = of.get(record)!;
      const prepared = preparedOf(f, run);
      const params = f.written.params.map((p, i) => ({
        name: p.name,
        value: prepared.args[i]!,
        type: p.type,
      }));
      if (params.length > 0) return params;
      return m.bindings
        .filter((b) => b.name in prepared.bindings)
        .map((b) => ({
          name: names.display(names.shared(b.name)),
          value: prepared.bindings[b.name]!,
          type: b.type,
        }));
    },
  };
}

function unreached(
  machine: Machine,
  listed: readonly Listed[],
  skipped: ReadonlySet<string>,
  shown: (path: string) => string,
): readonly Branch[] {
  const names = new Map(listed.map((f) => [f.decl.name, f.name]));
  const found = new Map<string, Branch>();
  machine.marks.forEach((mark, id) => {
    const name = names.get(mark.fn);
    if (machine.reached.has(id) || mark.span === undefined || name === undefined) return;
    if (skipped.has(mark.fn)) return;
    const branch = {
      file: shown(mark.span.file),
      line: mark.span.line + 1,
      name,
    };
    found.set(`${branch.file}\0${String(branch.line)}\0${name}`, branch);
  });
  return [...found.values()].sort(
    (a, b) => order(a.file, b.file) || a.line - b.line || order(a.name, b.name),
  );
}
