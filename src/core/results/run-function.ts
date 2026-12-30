import { cloneValue, type CpuValue } from '../cpu-runtime.js';
import type { FuncDecl, ModuleDecl, ShaderType } from '../ir/index.js';
import type { Named } from './facts.js';
import { leavesOf, type Leaf, type LeafValue } from './leaves.js';
import type { Machine } from './machine.js';
import type { Shapes } from './shape.js';
import { isResource } from './trial.js';

export interface Prepared {
  readonly args: readonly CpuValue[];
  readonly bindings: Readonly<Record<string, CpuValue>>;
  readonly vars: Readonly<Record<string, CpuValue>>;
}

export interface Outcome {
  readonly returned: readonly Leaf[];
  readonly written: ReadonlyMap<string, Leaf>;
  readonly initial: (label: string) => Leaf | undefined;
  readonly initialGroup: (group: string) => readonly Leaf[];
  readonly discarded: boolean;
  readonly standIn: boolean;
}

function grouped(leaves: ReadonlyMap<string, Leaf>): Map<string, Leaf[]> {
  const out = new Map<string, Leaf[]>();
  for (const l of leaves.values()) {
    if (l.group === undefined) continue;
    const at = out.get(l.group);
    if (at === undefined) out.set(l.group, [l]);
    else at.push(l);
  }
  return out;
}

interface Root {
  readonly name: string;
  readonly type: ShaderType;
  readonly from: unknown;
  readonly now: () => unknown;
}

const copy = (v: CpuValue): CpuValue => {
  if (isResource(v) || v instanceof Set || v instanceof Map)
    return (v instanceof Set ? new Set(v) : v instanceof Map ? new Map(v) : v) as CpuValue;
  return cloneValue(v);
};

const keepsWrites = (type: ShaderType): boolean =>
  type.kind === 'struct' || type.kind === 'array' || type.kind === 'collection';

export function runFunction(
  machine: Machine,
  m: ModuleDecl,
  f: FuncDecl,
  prepared: Prepared,
  shapes: Shapes,
  named: Named,
): Outcome {
  const args = prepared.args.map(copy);
  const bindings = Object.fromEntries(
    Object.entries(prepared.bindings).map(([k, v]) => [k, copy(v)]),
  );
  const vars = Object.fromEntries(Object.entries(prepared.vars).map(([k, v]) => [k, copy(v)]));
  machine.set(bindings, vars);
  const finished = machine.run(f.name, args);
  const roots: Root[] = [];
  f.params.forEach((p, i) => {
    if (p.mode !== 'inout' && !keepsWrites(p.type)) return;
    const published = p.mode === 'inout' && finished.inout.length > 0;
    roots.push({
      name: `param:${p.name}`,
      type: p.type,
      from: prepared.args[i],
      now: () => (published ? finished.inout[i] : args[i]),
    });
  });
  for (const b of m.bindings) {
    if (b.space !== 'storage' || b.access === 'read' || !(b.name in bindings)) continue;
    roots.push({
      name: named.shared(b.name),
      type: b.type,
      from: prepared.bindings[b.name],
      now: () => machine.binding(b.name),
    });
  }
  for (const v of m.vars ?? []) {
    if (!(v.name in vars)) continue;
    roots.push({
      name: named.shared(v.name),
      type: v.type,
      from: prepared.vars[v.name],
      now: () => machine.variable(v.name),
    });
  }
  const written = new Map<string, Leaf>();
  const before = new Map<string, Leaf>();
  for (const root of roots) {
    const was = leavesOf(root.from, root.type, root.name, shapes);
    const is = leavesOf(root.now(), root.type, root.name, shapes);
    const byLabel = new Map(is.map((l) => [l.label, l]));
    for (const l of was) {
      before.set(l.label, l);
      const after = byLabel.get(l.label);
      if (after === undefined) written.set(l.label, { ...l, value: undefined as LeafValue });
      else if (!Object.is(after.value, l.value)) written.set(l.label, after);
      byLabel.delete(l.label);
    }
    for (const [label, l] of byLabel) written.set(label, l);
  }
  for (const s of finished.effects.stores.values()) {
    const value = s.value;
    const list = Array.isArray(value) ? value : [value];
    list.forEach((v, i) => {
      const label = list.length === 1 ? s.label : `${s.label}[${String(i)}]`;
      written.set(label, { label, value: v as LeafValue, float: s.float, group: s.label });
    });
  }
  let groups: Map<string, Leaf[]> | undefined;
  return {
    returned: finished.discarded ? [] : leavesOf(finished.value, f.ret, 'return', shapes),
    written,
    initial: (label) => before.get(label),
    initialGroup: (group) => (groups ??= grouped(before)).get(group) ?? [],
    discarded: finished.discarded,
    standIn: finished.effects.standIn,
  };
}
