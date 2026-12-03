import type { FuncDecl, ModuleDecl, ShaderType } from '../src/index.js';
import {
  glslPair,
  isFragmentOnly,
  pipelineWgsl,
  suppliedVertexRefusal,
} from '../examples/_pair.js';
import { FULLSCREEN_VERTEX_NAME } from '../src/core/fullscreen-vertex.js';

/** Everything `createRenderPipeline` needs beyond the module, derived from the IR entries.
 *  `null` when this example is not a render pair, or when one of its IO types has no WebGPU
 *  format here — `skipped` then says which, so a silent `—` is never a silent hole. */
export interface PipelineSpec {
  readonly vertexEntry: string;
  readonly fragmentEntry: string;
  /** One buffer per `@location` vertex input, each its own array: the gate only validates the
   *  layout, and one attribute per buffer is the layout that needs no packing rules. */
  readonly buffers: {
    arrayStride: number;
    attributes: { shaderLocation: number; offset: number; format: string }[];
  }[];
  readonly targets: { format: string }[];
}

/** The `GPUVertexFormat` for a vertex attribute of this type, or `''` when there is none. */
function vertexFormat(t: ShaderType): string {
  if (t.kind === 'scalar') {
    return t.scalar === 'f32'
      ? 'float32'
      : t.scalar === 'i32'
        ? 'sint32'
        : t.scalar === 'u32'
          ? 'uint32'
          : '';
  }
  if (t.kind === 'vec' && t.n >= 2 && t.n <= 4) {
    const base =
      t.elem === 'f32' ? 'float32' : t.elem === 'i32' ? 'sint32' : t.elem === 'u32' ? 'uint32' : '';
    return base === '' ? '' : `${base}x${String(t.n)}`;
  }
  return '';
}

/** Bytes an attribute of this type occupies — every format above is four bytes per component. */
const vertexStride = (t: ShaderType): number => (t.kind === 'vec' ? t.n * 4 : 4);

/** A colour target whose format accepts this fragment output, or `''` when none does. */
function targetFormat(t: ShaderType): string {
  if (t.kind === 'scalar' && t.scalar === 'f32') return 'r32float';
  if (t.kind !== 'vec' || t.n !== 4) return '';
  return t.elem === 'f32'
    ? 'rgba8unorm'
    : t.elem === 'u32'
      ? 'rgba8uint'
      : t.elem === 'i32'
        ? 'rgba8sint'
        : '';
}

const stageOfFn = (f: FuncDecl): string =>
  f.stage ??
  (f.attrs?.some((a) => a.startsWith('@vertex')) === true
    ? 'vertex'
    : f.attrs?.some((a) => a.startsWith('@fragment')) === true
      ? 'fragment'
      : '');

/** The `@location` fields of an entry's IO, flattened: a bare parameter that carries one, or
 *  the located fields of the struct it takes (or returns). A `@builtin` carries no location
 *  and is supplied by the pipeline, so it is not listed. */
function locatedIo(
  m: ModuleDecl,
  type: ShaderType,
  location: number | undefined,
): { location: number; type: ShaderType }[] | null {
  if (location !== undefined) return [{ location, type }];
  if (type.kind !== 'struct') return [];
  const decl = m.structs.find((s) => s.name === type.name);
  if (decl === undefined) return null;
  return decl.fields.flatMap((f) =>
    f.location === undefined ? [] : [{ location: f.location, type: f.type }],
  );
}

/** The pipeline for a render pair, or `[null, reason]`. A module with no vertex entry is a pair
 *  only when it is registered renderable (`suppliedVertex`): the runtime then draws it with its
 *  fullscreen vertex. */
export function pipelineOf(m: ModuleDecl, suppliedVertex = false): [PipelineSpec | null, string] {
  const vs = m.funcs.find((f) => stageOfFn(f) === 'vertex');
  const fs = m.funcs.find((f) => stageOfFn(f) === 'fragment');
  if (fs === undefined || (vs === undefined && !(suppliedVertex && isFragmentOnly(m))))
    return [null, 'no vertex + fragment pair'];
  const refusal = vs === undefined ? suppliedVertexRefusal(m) : null;
  if (refusal !== null) return [null, refusal];

  const inputs: { location: number; type: ShaderType }[] = [];
  for (const p of vs?.params ?? []) {
    if (p.builtin !== undefined) continue;
    const located = locatedIo(m, p.type, p.location);
    if (located === null)
      return [null, `vertex input struct ${JSON.stringify(p.type)} is not declared`];
    inputs.push(...located);
  }
  const buffers = [];
  for (const input of inputs) {
    const format = vertexFormat(input.type);
    if (format === '')
      return [null, `no GPUVertexFormat for a @location(${String(input.location)}) input`];
    buffers.push({
      arrayStride: vertexStride(input.type),
      attributes: [{ shaderLocation: input.location, offset: 0, format }],
    });
  }

  const ret = fs.ret;
  const outputs = locatedIo(m, ret, ret.kind === 'struct' ? undefined : 0);
  if (outputs === null) return [null, 'fragment output struct is not declared'];
  if (outputs.length === 0) return [null, 'the fragment entry writes no @location output'];
  // A `@builtin(frag_depth)` output needs a depth attachment the gate does not describe.
  const retStruct =
    ret.kind === 'struct' ? m.structs.find((st) => st.name === ret.name) : undefined;
  if (retStruct?.fields.some((f) => f.builtin === 'frag_depth') === true) {
    return [null, 'the fragment entry writes @builtin(frag_depth), which needs a depth attachment'];
  }
  // Targets are POSITIONAL in WebGPU, so a gap in the `@location` numbering (0 and 2) would put
  // location 2's format at index 1 and validate the wrong thing. Refuse the module instead.
  const sorted = [...outputs].sort((a, b) => a.location - b.location);
  if (sorted.some((out, i) => out.location !== i)) {
    return [null, 'the fragment @location numbers have a gap, which a target list cannot express'];
  }
  const targets: { format: string }[] = [];
  for (const out of sorted) {
    const format = targetFormat(out.type);
    if (format === '')
      return [null, `no colour-target format for a @location(${String(out.location)}) output`];
    targets.push({ format });
  }
  return [
    { vertexEntry: vs?.name ?? FULLSCREEN_VERTEX_NAME, fragmentEntry: fs.name, buffers, targets },
    '',
  ];
}

/** What the gate hands the two compilers for a registered example: its GLSL stages and its
 *  render pipeline. A module with no vertex entry takes the runtime's fullscreen vertex in both,
 *  when it is registered renderable. */
export function renderPairOf(
  module: ModuleDecl,
  renderable: boolean,
  wgsl: string,
): {
  readonly glsl: { readonly vertex: string; readonly fragment: string } | null;
  readonly pipeline: PipelineSpec | null;
  readonly pipelineSkip: string;
  readonly pipelineWgsl?: string;
} {
  const [pipeline, pipelineSkip] = pipelineOf(module, renderable);
  return {
    glsl: renderable ? glslPair(module) : null,
    pipeline,
    pipelineSkip,
    ...(pipeline !== null && isFragmentOnly(module)
      ? { pipelineWgsl: pipelineWgsl(module, wgsl) }
      : {}),
  };
}
