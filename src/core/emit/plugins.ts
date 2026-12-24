import type { ModuleDecl } from '../ir/index.js';
import type { EmitOptions } from '../emit.js';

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
