import { renderPart } from '../../compiler/ts/render-part.js';
import { emitGlslStages } from '../../core/backends/glsl.js';
import type { EntryCost } from '../../core/explain/explain.js';
import { FULLSCREEN_VERTEX_GLSL } from '../../core/fullscreen-vertex.js';
import { entryIo } from '../../core/ir/entry-io.js';
import { stageOf, type ModuleDecl } from '../../core/ir/nodes.js';
import { reachFrom } from '../../core/passes/stage-bindings.js';
import type { Driver } from './driver.js';
import type { NameOf } from './names.js';
import {
  DRIVER_COMPUTE,
  DRIVER_SEVERAL_VERTICES,
  DRIVER_VERTEX_ALONE,
  type DriverRow,
  type TargetRecord,
} from './report.js';

const FULL_SCREEN = 'a full-screen vertex shader';

function emitted(module: ModuleDecl, fragment: string, vertex: string | undefined) {
  const options = {
    fragmentEntry: fragment,
    ...(vertex === undefined ? {} : { vertexEntry: vertex }),
  };
  const drawn = renderPart(module);
  try {
    return emitGlslStages(drawn, options);
  } catch {
    const pair = drawn.funcs.filter((f) => f.name === fragment || f.name === vertex);
    const { fns, bindings } = reachFrom(drawn, pair);
    return emitGlslStages(
      {
        ...drawn,
        funcs: drawn.funcs.filter((f) => fns.has(f.name)),
        bindings: drawn.bindings.filter((b) => bindings.has(b.name)),
      },
      options,
    );
  }
}

export function driverRows(
  driver: Driver,
  module: ModuleDecl,
  entries: readonly EntryCost[],
  nameOf: NameOf,
): (entry: EntryCost, glsl: TargetRecord) => DriverRow {
  const vertices = entries.filter((e) => e.stage === 'vertex');
  const hasFragment = entries.some((e) => e.stage === 'fragment');
  const structs = new Map(module.structs.map((s) => [s.name, s]));
  return (entry, glsl) => {
    if (entry.stage === 'compute') return { notYet: DRIVER_COMPUTE };
    if (entry.stage === 'vertex') return hasFragment ? {} : { notYet: DRIVER_VERTEX_ALONE };
    if (vertices.length > 1) return { driver: { notReported: DRIVER_SEVERAL_VERTICES } };
    if ('refused' in glsl)
      return {
        driver: { notReported: `GLSL cannot hold this entry: ${glsl.refused}` },
      };
    const vertex = vertices[0]?.decl;
    const fragment = module.funcs.find(
      (f) => stageOf(f) === 'fragment' && f.name === entry.decl.name,
    )!;
    let program: { readonly vertex: string; readonly fragment: string };
    try {
      program = emitted(module, fragment.name, vertex?.name);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      return {
        driver: { notReported: `GLSL cannot hold this program: ${why}` },
      };
    }
    return {
      driver: driver.measure({
        vertex: vertex === undefined ? FULLSCREEN_VERTEX_GLSL : program.vertex,
        fragment: program.fragment,
        linkedWith: vertex === undefined ? FULL_SCREEN : `the vertex entry "${nameOf(vertex)}"`,
        fullScreenReads:
          vertex === undefined
            ? entryIo(fragment, structs)
                .inputs.filter((x) => x.builtin === undefined)
                .map((x) => `"${x.name}"`)
            : [],
      }),
    };
  };
}
