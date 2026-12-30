import { renderPart } from '../../compiler/ts/render-part.js';
import { emitGlslStages } from '../../core/backends/glsl.js';
import type { EntryCost } from '../../core/explain/explain.js';
import { withOnly } from '../../core/explain/targets.js';
import { FULLSCREEN_VERTEX_GLSL } from '../../core/fullscreen-vertex.js';
import { entryIo } from '../../core/ir/entry-io.js';
import { stageOf, type ModuleDecl } from '../../core/ir/nodes.js';
import type { LinkedPair } from './driver.js';
import { linkedProgram, type LinkedHost } from '../host/link-program.js';
import type { NameOf } from '../../compiler/explain/names.js';
import {
  DRIVER_COMPUTE,
  DRIVER_SEVERAL_VERTICES,
  DRIVER_VERTEX_ALONE,
  GLSL_REFUSED,
  type DriverRow,
} from '../../compiler/explain/report.js';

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
    return emitGlslStages(withOnly(drawn, ...pair), options);
  }
}

export type PlannedRow = DriverRow | { readonly link: LinkedPair };

export function driverPlan(
  module: ModuleDecl,
  entries: readonly EntryCost[],
  nameOf: NameOf,
  given?: LinkedHost,
): ReadonlyMap<EntryCost, PlannedRow> {
  const vertices = entries.filter((e) => e.stage === 'vertex');
  const hasFragment = entries.some((e) => e.stage === 'fragment');
  const structs = new Map(module.structs.map((s) => [s.name, s]));
  const rowOf = (entry: EntryCost): PlannedRow => {
    const { glsl } = entry;
    if (entry.stage === 'compute') return { notYet: DRIVER_COMPUTE };
    if (entry.stage === 'vertex') return hasFragment ? {} : { notYet: DRIVER_VERTEX_ALONE };
    if (vertices.length > 1) return { driver: { notReported: DRIVER_SEVERAL_VERTICES } };
    if ('refused' in glsl) return { driver: { notReported: `${GLSL_REFUSED}: ${glsl.refused}` } };
    const vertex = vertices[0]?.decl;
    const fragment = module.funcs.find(
      (f) => stageOf(f) === 'fragment' && f.name === entry.decl.name,
    )!;
    let program: ReturnType<typeof linkedProgram>;
    try {
      program = linkedProgram(
        emitted(module, fragment.name, vertex?.name),
        module,
        { fragment: fragment.name, vertex: vertex?.name },
        given,
      );
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      return {
        driver: { notReported: `GLSL cannot hold this program: ${why}` },
      };
    }
    return {
      link: {
        entry: nameOf(entry.decl),
        vertex: vertex === undefined ? FULLSCREEN_VERTEX_GLSL : program.vertex,
        fragment: program.fragment,
        ...(program.host && { host: program.host }),
        linkedWith: vertex === undefined ? FULL_SCREEN : `the vertex entry "${nameOf(vertex)}"`,
        fullScreenReads:
          vertex === undefined
            ? entryIo(fragment, structs)
                .inputs.filter((x) => x.builtin === undefined)
                .map((x) => `"${x.name}"`)
            : [],
      },
    };
  };
  return new Map(entries.map((e) => [e, rowOf(e)]));
}
