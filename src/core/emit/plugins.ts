import type { ModuleDecl } from '../ir/index.js';
import type { EmitOptions, EmitPlugin } from '../emit.js';

export function applyIRPlugins(lowered: ModuleDecl, opts?: EmitOptions): ModuleDecl {
  let m = lowered;
  for (const p of opts?.plugins ?? []) if (p.transformIR) m = p.transformIR(m);
  return m;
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
