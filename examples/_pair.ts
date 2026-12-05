// ═══ The drawing of a module: its vertex stage, or the runtime's fullscreen vertex ═══
//
// The runtime draws a module that has a fragment entry and no vertex entry with a fullscreen
// vertex of its own (`src/runtime/host/draw-manifest.ts`). `src/core/fullscreen-vertex.ts` holds
// that vertex's text, and the registry, the goldens and the compile gate take it from there, so
// what they check is what runs. That vertex writes `@builtin(position)` and nothing else, so a
// fragment entry may read builtins only.

import { emitGlslModule } from '../src/index.js';
import type { ModuleDecl } from '../src/index.js';
import { FULLSCREEN_VERTEX_GLSL, FULLSCREEN_VERTEX_WGSL } from '../src/core/fullscreen-vertex.js';

const entriesOf = (module: ModuleDecl, stage: 'vertex' | 'fragment') =>
  module.funcs.filter((f) => f.stage === stage);

/** True when the module has a fragment entry and no vertex entry: the runtime supplies the vertex. */
export function isFragmentOnly(module: ModuleDecl): boolean {
  return entriesOf(module, 'vertex').length === 0 && entriesOf(module, 'fragment').length > 0;
}

/** Why the runtime's fullscreen vertex cannot draw this fragment-only module, or `null` when it can. */
export function suppliedVertexRefusal(module: ModuleDecl): string | null {
  const fragments = entriesOf(module, 'fragment');
  if (fragments.length !== 1)
    return `it has ${String(fragments.length)} fragment entries, and the runtime draws exactly one`;
  const located = fragments[0]!.params.find((p) => p.builtin === undefined);
  if (located !== undefined)
    return `its fragment entry reads "${located.name}", which is no builtin, and the fullscreen vertex writes only the position`;
  return null;
}

/** The two GLSL ES 3.00 stages a WebGL2 context links for this module. */
export function glslPair(module: ModuleDecl): {
  readonly vertex: string;
  readonly fragment: string;
} {
  return {
    vertex: isFragmentOnly(module) ? FULLSCREEN_VERTEX_GLSL : emitGlslModule(module, 'vertex'),
    fragment: emitGlslModule(module, 'fragment'),
  };
}

/** The WGSL module a render pipeline is made from: the module's own text, plus the runtime's
 *  vertex entry when the module has none. */
export function pipelineWgsl(module: ModuleDecl, wgsl: string): string {
  return isFragmentOnly(module) ? `${wgsl}\n${FULLSCREEN_VERTEX_WGSL}\n` : wgsl;
}
