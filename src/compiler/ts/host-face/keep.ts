import { calleesOf, closureOf } from '../../../core/manifest/reach.js';
import type { FaceExport } from '../host-face-contracts.js';
import type { HostFaceOptions } from './contracts.js';
import { classCalls } from './class-calls.js';
import { holdsCpuTier } from './tiers.js';

export function keptFunctions(
  exports: readonly FaceExport[],
  callees: ReadonlyMap<string, ReadonlySet<string>>,
  declared: ReadonlySet<string>,
  cpuTier: boolean,
): Set<string> {
  const kept = new Set<string>();
  const addClosure = (root: string, over: ReadonlyMap<string, ReadonlySet<string>>): void => {
    for (const g of closureOf(root, over)) kept.add(g);
  };
  const ranges = exports.flatMap((e) => (e.kind === 'kernel' ? e.ranges : []));
  const rangeCallees = new Map(callees);
  const known = new Set([...declared, ...ranges.map((r) => r.name)]);
  for (const r of ranges) rangeCallees.set(r.name, calleesOf(r, known));
  for (const e of exports) {
    if (e.kind === 'function') addClosure(e.fn, callees);
    if (e.kind === 'class') for (const call of classCalls(e)) addClosure(call.fn, callees);
    if ((e.kind === 'compute' || e.kind === 'fragment') && e.entry.noCpu === undefined && cpuTier)
      addClosure(e.entry.fn, callees);
    if (e.kind === 'kernel') {
      if (cpuTier) addClosure(e.face.fn, callees);
      for (const r of e.ranges) {
        kept.add(r.name);
        if (!cpuTier) addClosure(r.name, rangeCallees);
      }
    }
  }
  return kept;
}

export function cpuFormOf(
  options: Pick<HostFaceOptions, 'cpuModule' | 'tiers'>,
  exports: readonly FaceExport[],
  callees: ReadonlyMap<string, ReadonlySet<string>>,
  declared: ReadonlySet<string>,
  kept: ReadonlySet<string>,
): ReadonlySet<string> | undefined {
  if (options.cpuModule === undefined || !holdsCpuTier(options.tiers)) return undefined;
  const host = keptFunctions(exports, callees, declared, false);
  return new Set([...kept].filter((name) => !host.has(name)));
}
