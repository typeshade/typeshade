import type { FuncDecl, ModuleDecl } from '../ir/nodes.js';
import type { PackGlCompute } from '../manifest-types.js';
import { buildGlCompute } from '../passes/gl-compute.js';

export function glComputeOf(m: ModuleDecl, f: FuncDecl): PackGlCompute | { none: string } {
  try {
    return buildGlCompute(m, f.name);
  } catch (e) {
    return { none: e instanceof Error ? e.message : String(e) };
  }
}
