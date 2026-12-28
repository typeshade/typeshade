// Implements: Rule 1.3 (docs/language-design.md; traced in reqs/).

import type { ModuleDecl } from '../ir/nodes.js';
import type { EmitOptions, EmitPlugin } from '../emit.js';
import { typeConstantFloats } from '../backends/wgsl/typed-constants.js';
import { inheritSpellings } from '../spelling-plan.js';

export function applyIRPlugins(
  lowered: ModuleDecl,
  opts?: EmitOptions,
  target?: string,
): ModuleDecl {
  let m = lowered;
  for (const p of opts?.plugins ?? []) if (p.transformIR) m = inheritSpellings(p.transformIR(m), m);
  return target === 'wgsl' && m !== lowered ? typeConstantFloats(m) : m;
}

export function applyTextPlugins(code: string, opts?: EmitOptions): string {
  let c = code;
  for (const p of opts?.plugins ?? []) if (p.transformText) c = p.transformText(c);
  return c;
}

export interface EmitSite {
  readonly target: string;
  readonly fragment: boolean;
}

export interface FinishingPlugin extends EmitPlugin {
  readonly finishIR?: (m: ModuleDecl, site: EmitSite, plugins: readonly EmitPlugin[]) => ModuleDecl;
  readonly finished?: (m: ModuleDecl) => void;
}

export function finishIRPlugins(
  lowered: ModuleDecl,
  opts: EmitOptions | undefined,
  site: EmitSite,
): ModuleDecl {
  const plugins: readonly FinishingPlugin[] = opts?.plugins ?? [];
  let m = lowered;
  for (const p of plugins) if (p.finishIR) m = p.finishIR(m, site, plugins);
  for (const p of plugins) p.finished?.(m);
  return m;
}

export function runIRPlugins(
  lowered: ModuleDecl,
  opts: EmitOptions | undefined,
  site: EmitSite,
): ModuleDecl {
  return finishIRPlugins(applyIRPlugins(lowered, opts, site.target), opts, site);
}

export interface DeclaringPlugin extends EmitPlugin {
  readonly declared?: (lowered: ModuleDecl) => ModuleDecl;
}

export function declaredModule(lowered: ModuleDecl, opts?: EmitOptions): ModuleDecl {
  let m = lowered;
  for (const p of (opts?.plugins ?? []) as readonly DeclaringPlugin[])
    m = inheritSpellings(p.declared?.(m) ?? m, m);
  return m;
}
