import type { FuncDecl, ShaderType, StructDecl } from '../../ir/index.js';
import { UnsupportedFeatureError } from '../../backend.js';
import { ioAttrOf } from '../../ir/entry-io.js';
import { GL_FIRST_INSTANCE } from '../../gl-host-uniforms.js';
import { glslType } from './spelling.js';

const BUILTIN_IN: Readonly<Record<string, string>> = {
  // Why: gl_FragCoord's origin is bottom-left and WGSL's fragment position is top-left, so a read of `.y` differs between the targets.
  position: 'gl_FragCoord', // a readable @builtin(position) is a fragment input → gl_FragCoord
  vertex_index: 'gl_VertexID',
  instance_index: 'gl_InstanceID',
  front_facing: 'gl_FrontFacing',
  subgroup_invocation_id: '0u',
  subgroup_size: '1u',
};

const BUILTIN_IN_REMEDY: Readonly<Record<string, string>> = {
  frag_coord:
    "spell it @builtin(position) on the fragment input — the builtin vocabulary is WGSL's, and this writer reads that as gl_FragCoord",
};

const BUILTIN_OUT: Readonly<Record<string, string>> = {
  position: 'gl_Position',
  frag_depth: 'gl_FragDepth',
};

function builtinIn(b: string): string {
  const g = BUILTIN_IN[b];
  if (!g) {
    const remedy = BUILTIN_IN_REMEDY[b];
    throw new UnsupportedFeatureError(
      remedy !== undefined
        ? `glsl-es300: @builtin(${b}) ${remedy}`
        : `glsl-es300: unsupported input @builtin(${b}) — no readable gl_* mapping`,
    );
  }
  return g;
}

export function builtinOut(b: string): string {
  const g = BUILTIN_OUT[b];
  if (!g)
    throw new UnsupportedFeatureError(
      `glsl-es300: unsupported output @builtin(${b}) — no writable gl_* mapping`,
    );
  return g;
}

const INT_INPUT_BUILTINS: ReadonlySet<string> = new Set(['vertex_index', 'instance_index']);

export function builtinInRead(b: string, target: ShaderType): string {
  const g = builtinIn(b);
  if (b === 'instance_index') {
    return target.kind === 'scalar' && target.scalar === 'i32'
      ? `(${g} + int(${GL_FIRST_INSTANCE}))`
      : `(${glslType(target)}(${g}) + ${GL_FIRST_INSTANCE})`;
  }
  if (INT_INPUT_BUILTINS.has(b) && target.kind === 'scalar' && target.scalar !== 'i32') {
    return `${glslType(target)}(${g})`;
  }
  return g;
}

export function structByName(structs: ReadonlyMap<string, StructDecl>, name: string): StructDecl {
  const s = structs.get(name);
  if (!s) throw new UnsupportedFeatureError(`glsl-es300: struct '${name}' not found in module`);
  return s;
}

export function glslInterpolation(interpolate: string | undefined, isInt: boolean): string {
  if (isInt) return 'flat ';
  if (interpolate === undefined) return '';
  const [type, sampling] = interpolate.split(/\s*,\s*/);
  if (type === 'linear') {
    throw new UnsupportedFeatureError(
      'glsl-es300: @interpolate("linear") is not supported yet by the GLSL backend (Rule 10.3) — GLSL ES 3.00 has smooth, ' +
        'flat and centroid, and linear (desktop `noperspective`) is none of them. Use ' +
        '"perspective", or keep the shader WGSL-only.',
    );
  }
  if (sampling === 'sample') {
    throw new UnsupportedFeatureError(
      'glsl-es300: @interpolate(..., "sample") is not supported yet by the GLSL backend (Rule 10.3). ' +
        'GLSL ES 3.00 has no per-sample interpolation; it is in ES 3.2. Use "center" or "centroid".',
    );
  }
  const head = type === 'flat' ? 'flat ' : 'smooth ';
  return sampling === 'centroid' ? `${head}centroid ` : head;
}

export function readsInstanceIndex(
  params: readonly FuncDecl['params'][number][],
  structs: ReadonlyMap<string, StructDecl>,
): boolean {
  return params.some((p) =>
    p.type.kind === 'struct'
      ? structByName(structs, p.type.name).fields.some(
          (f) => ioAttrOf(f).builtin === 'instance_index',
        )
      : ioAttrOf(p).builtin === 'instance_index',
  );
}

export const FIRST_INSTANCE_DECLARATION = `uniform highp uint ${GL_FIRST_INSTANCE};`;
