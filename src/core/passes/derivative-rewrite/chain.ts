import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { Uniformity, UniformityObservation } from '../uniformity.js';
import { refuse } from './refusal.js';
import type { Call, TargetPlan, Site, Level, Region } from './types.js';
import { walkExprs } from './walk.js';
import { findSite } from './site.js';

export function chainOf(
  m: ModuleDecl,
  fn: FuncDecl,
  target: Call,
  observe: UniformityObservation,
): Level[] {
  const below: Level[] = [];
  let f = fn;
  let call = target;
  for (let depth = 0; depth <= m.funcs.length; depth++) {
    const site = findSite(f.body, call);
    if (site === undefined) refuse({ kind: 'other' });
    const hoist = hoistOf(site!, observe);
    if (hoist !== undefined) {
      return [
        { fn: f, site: site!, startFrame: hoist.frame, startIndex: hoist.index, call },
        ...below,
      ];
    }
    below.unshift({ fn: f, site: site!, startFrame: 0, startIndex: 0, call });
    const name = f.name;
    let up: { fn: FuncDecl; call: Call } | undefined;
    for (const g of m.funcs) {
      walkExprs(g.body, (e) => {
        if (up === undefined && e.op === 'call' && e.fn === name) {
          const at = observe.call.get(e);
          if (at !== undefined && at !== 'uniform') up = { fn: g, call: e };
        }
      });
      if (up !== undefined) break;
    }
    if (up === undefined) refuse({ kind: 'other' });
    f = up!.fn;
    call = up!.call;
  }
  return refuse({ kind: 'other' });
}

function hoistOf(
  site: Site,
  observe: UniformityObservation,
): { frame: number; index: number } | undefined {
  const flow = (s: Stmt): Uniformity => observe.stmt.get(s) ?? 'unknown';
  for (let m = site.frames.length - 1; m >= 0; m--) {
    const { block, index } = site.frames[m]!;
    for (let j = index; j >= 0; j--)
      if (flow(block[j]!) === 'uniform') return { frame: m, index: j };
  }
  return undefined;
}

export function regionOf(level: Level): Region {
  const items: Stmt[] = [];
  const loops: { at: number; loop: Extract<Stmt, { s: 'for' }> }[] = [];
  const owners: { at: number; stmt: Stmt }[] = [];
  const { frames } = level.site;
  for (let k = level.startFrame; k < frames.length; k++) {
    const { block, index } = frames[k]!;
    const from = k === level.startFrame ? level.startIndex : 0;
    for (let j = from; j < index; j++) items.push(block[j]!);
    const owner = block[index]!;
    owners.push({ at: items.length, stmt: owner });
    const last = k === frames.length - 1;
    if (
      owner.s === 'for' &&
      (last ? level.site.inLoopHeader : frames[k + 1]!.block === owner.body)
    ) {
      if (k > level.startFrame || index >= from) loops.push({ at: items.length, loop: owner });
    }
  }
  return { items, owners, loops };
}

export const nameOf = (e: Expr | undefined): string | undefined =>
  e !== undefined && (e.op === 'varref' || e.op === 'param') ? e.name : undefined;

export function sameChain(a: readonly Level[], b: readonly Level[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((l, i) => {
    const o = b[i]!;
    if (l.fn !== o.fn) return false;
    if (i === 0) {
      const hl = l.site.frames[l.startFrame]!.block[l.startIndex];
      const ho = o.site.frames[o.startFrame]!.block[o.startIndex];
      if (hl !== ho) return false;
    }
    return i === a.length - 1 || l.call === o.call;
  });
}

export function linearGroup(
  chain: readonly Level[],
  group: readonly { call: Call; plan: TargetPlan; site: Site }[],
): { call: Call; plan: TargetPlan; site: Site }[] {
  const last = chain[chain.length - 1]!;
  const regionAt = (site: Site): Region => regionOf({ ...last, site });
  const withRegion = group.map((g) => ({ g, r: regionAt(g.site), stmt: holder(g.site) }));
  withRegion.sort((x, y) => x.r.items.length - y.r.items.length);
  const out = [withRegion[0]!];
  for (const w of withRegion.slice(1)) {
    const prev = out[out.length - 1]!;
    const fits =
      prev.r.items.every((s, i) => w.r.items[i] === s) &&
      prev.r.loops.length === w.r.loops.filter((l) => l.at <= prev.r.items.length).length &&
      (w.r.items[prev.r.items.length] === prev.stmt ||
        (w.r.items.length === prev.r.items.length && w.stmt === prev.stmt));
    if (fits) out.push(w);
  }
  const keep = out.map((o) => o.g);
  return keep.includes(group[0]!) ? keep : [group[0]!];
}

const holder = (site: Site): Stmt => {
  const f = site.frames[site.frames.length - 1]!;
  return f.block[f.index]!;
};
