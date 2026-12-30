import type { NameOf } from '../../compiler/explain/names.js';
import {
  DRIVER_COMPUTE,
  GLSL_REFUSED,
  type DriverLink,
  type DriverRecord,
  type DriverRow,
} from '../../compiler/explain/report.js';
import { fragmentNamed, vertexNamed } from '../../compiler/explain/text-driver.js';
import { visible } from '../../compiler/explain/visible.js';
import { renderPart } from '../../compiler/ts/render-part.js';
import { emitGlslStages } from '../../core/backends/glsl.js';
import type { EntryCost } from '../../core/explain/explain.js';
import { withOnly } from '../../core/explain/targets.js';
import { FULLSCREEN_VERTEX_GLSL } from '../../core/fullscreen-vertex.js';
import type { FuncDecl, ModuleDecl } from '../../core/ir/nodes.js';
import { linkedProgram, type LinkedHost, type LinkedStage } from '../host/link-program.js';
import { pairsOf } from './driver-pairs.js';
import type { LinkedRow } from './driver.js';
import { outputReader, READS_EACH_OUTPUT } from './output-reader.js';

const FULL_SCREEN = 'a full-screen vertex shader';

type Entries = Readonly<Record<'vertex' | 'fragment', FuncDecl | undefined>>;

function emitted(module: ModuleDecl, { vertex, fragment }: Entries) {
  const options = {
    ...(vertex && { vertexEntry: vertex.name }),
    ...(fragment && { fragmentEntry: fragment.name }),
  };
  const drawn = renderPart(module);
  const pair = drawn.funcs.filter((f) => f.name === vertex?.name || f.name === fragment?.name);
  const alone = () => emitGlslStages(withOnly(drawn, ...pair), options);
  if (fragment === undefined) return alone();
  try {
    return emitGlslStages(drawn, options);
  } catch {
    return alone();
  }
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export type PlannedRow = DriverRow | { readonly link: LinkedRow };

const refusal = (why: string): { readonly driver: DriverRecord } => ({
  driver: { notReported: why },
});

export function driverPlan(
  module: ModuleDecl,
  entries: readonly EntryCost[],
  nameOf: NameOf,
  given?: LinkedHost,
  file?: string,
): ReadonlyMap<EntryCost, PlannedRow> {
  const declared = new Map(module.funcs.map((f) => [f.name, f]));
  const declOf = (e: EntryCost): FuncDecl => declared.get(e.decl.name)!;
  const vertices = entries.filter((e) => e.stage === 'vertex');
  const fragments = entries.filter((e) => e.stage === 'fragment');
  const pairs = pairsOf(module, (fragment) => {
    try {
      return emitted(module, { vertex: undefined, fragment }).fragment;
    } catch {
      return '';
    }
  });
  const rows = new Map<EntryCost, PlannedRow>();

  const programOf = (vertex: EntryCost | undefined, fragment: EntryCost | undefined) => {
    const pair = { vertex: vertex && declOf(vertex), fragment: fragment && declOf(fragment) };
    const own = emitted(module, pair);
    const shaders = {
      vertex: vertex === undefined ? FULLSCREEN_VERTEX_GLSL : own.vertex,
      fragment:
        fragment === undefined
          ? outputReader(own.vertex, pairs.outputsOf(pair.vertex!).length)
          : own.fragment,
    };
    return linkedProgram(
      shaders,
      module,
      { vertex: vertex?.decl.name, fragment: fragment?.decl.name },
      given,
    );
  };

  const rowsOf = (vertex: EntryCost | undefined, fragment: EntryCost | undefined) => {
    const { vertex: v, fragment: f } = programOf(vertex, fragment);
    const program = { vertex: v.text, fragment: f.text };
    const row = (entry: EntryCost, stage: LinkedStage, linkedWith: string): LinkedRow => {
      const link: DriverLink = {
        linkedWith,
        ...(stage.host && { host: stage.host }),
        ...(stage.standIns.length > 0 && { standIns: stage.standIns }),
      };
      return {
        entry: nameOf(entry.decl),
        shown: `"${nameOf(entry.decl)}"${file === undefined ? '' : ` of ${visible(file)}`}`,
        stage: entry.stage as 'vertex' | 'fragment',
        program,
        link,
        fullScreenReads:
          vertex === undefined ? pairs.inputsOf(declOf(entry)).map((x) => `"${x.name}"`) : [],
      };
    };
    return {
      fragment:
        fragment &&
        row(fragment, f, vertex === undefined ? FULL_SCREEN : vertexNamed(nameOf(vertex.decl))),
      vertex:
        vertex &&
        row(
          vertex,
          v,
          fragment === undefined ? READS_EACH_OUTPUT : fragmentNamed(nameOf(fragment.decl)),
        ),
    };
  };

  const fits = (vertex: EntryCost, fragment: EntryCost): boolean =>
    pairs.fits(declOf(vertex), declOf(fragment));

  const attempt = (vertex: EntryCost | undefined, fragment: EntryCost | undefined) => {
    try {
      return rowsOf(vertex, fragment);
    } catch (e) {
      return refusal(`GLSL cannot hold this program: ${messageOf(e)}`);
    }
  };

  const whyNoneFits = (entry: EntryCost): string => {
    for (const vertex of vertices) {
      const other = pairs.otherInterpolation(declOf(vertex), declOf(entry));
      if (other !== undefined)
        return (
          `the @vertex entry "${nameOf(vertex.decl)}" writes each input that this entry reads, ` +
          `but with another interpolation: ${other.join(', ')}`
        );
    }
    return (
      'no @vertex entry of the file writes each input that this entry reads, with the same ' +
      `location, type and name: ${pairs.readBy(declOf(entry)).join(', ')}`
    );
  };

  const planFragment = (entry: EntryCost): PlannedRow => {
    if ('refused' in entry.glsl) return refusal(`${GLSL_REFUSED}: ${entry.glsl.refused}`);
    const fitting = vertices.filter((v) => fits(v, entry));
    if (fitting.length === 0 && vertices.length > 0) return refusal(whyNoneFits(entry));
    const held = fitting.filter((v) => !('refused' in v.glsl));
    const vertex = held[0] ?? fitting[0];
    const linked = attempt(vertex, entry);
    if ('driver' in linked) return linked;
    if (vertex !== undefined && !rows.has(vertex)) rows.set(vertex, { link: linked.vertex! });
    return { link: linked.fragment! };
  };

  const planVertex = (entry: EntryCost): PlannedRow => {
    if ('refused' in entry.glsl) return refusal(`${GLSL_REFUSED}: ${entry.glsl.refused}`);
    const fragment = fragments.find((f) => !('refused' in f.glsl) && fits(entry, f));
    const linked = fragment && attempt(entry, fragment);
    if (linked !== undefined && 'vertex' in linked) return { link: linked.vertex! };
    const own = attempt(entry, undefined);
    return 'vertex' in own ? { link: own.vertex! } : own;
  };

  for (const entry of fragments) rows.set(entry, planFragment(entry));
  for (const entry of vertices) if (!rows.has(entry)) rows.set(entry, planVertex(entry));
  return new Map(entries.map((e) => [e, rows.get(e) ?? { notYet: DRIVER_COMPUTE }]));
}
