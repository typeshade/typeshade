import type { FuncDecl, ModuleDecl } from '../ir/index.js';
import { countSites } from '../passes/inline-small-plan.js';
import { inlineSmall, type InlineStep } from '../passes/inline-small.js';
import { withInliner } from '../passes/specialize-and-inline.js';
import { reachFrom } from '../passes/stage-bindings.js';
import type { MarkedProgram } from './origins.js';
import type { Owner, Owners } from './owners.js';

interface ReplacedCalls {
  readonly callee: Owner;
  readonly within: string;
  readonly sites: number;
}

export type InlinedCalls = (entry: FuncDecl) => ReadonlyMap<Owner, number>;

export function recordingInlinedCalls<T>(
  program: MarkedProgram,
  owners: Owners,
  lower: () => T,
): { readonly lowered: T; readonly inlinedCalls: InlinedCalls } {
  const replaced: ReplacedCalls[] = [];
  let whole: ModuleDecl = program.module;
  const onStep: InlineStep = (before, after, { name }) => {
    const callee = owners.ofFunction(before.funcs.find((f) => f.name === name)!);
    const left = new Map(after.funcs.map((f) => [f.name, f]));
    for (const f of before.funcs) {
      const now = left.get(f.name);
      if (now === undefined) continue;
      const sites = countSites([f], name) - countSites([now], name);
      if (sites > 0) replaced.push({ callee, within: f.name, sites });
    }
  };
  const inline = (m: ModuleDecl): ModuleDecl => {
    whole = m;
    return inlineSmall(m, onStep);
  };
  const lowered = withInliner(inline, lower);
  const inlinedCalls: InlinedCalls = (entry) => {
    const out = new Map<Owner, number>();
    const start = whole.funcs.find((f) => owners.ofFunction(f) === owners.ofFunction(entry));
    if (start === undefined) return out;
    const { fns } = reachFrom(whole, [start]);
    for (const { callee, within, sites } of replaced)
      if (fns.has(within)) out.set(callee, (out.get(callee) ?? 0) + sites);
    return out;
  };
  return { lowered, inlinedCalls };
}
