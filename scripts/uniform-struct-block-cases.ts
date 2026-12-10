// Change 0178: two `uniform<P>` bindings of one struct link on ANGLE, and the std140 numbers the
// driver reports for each block are the numbers `reflect().uniforms` reports.
import { compile } from '../src/compiler/ts/compile.js';
import { reflect } from '../src/core/reflect.js';

export const UNIFORM_STRUCT_BLOCK_SOURCE = `"use typeshade";

interface Q {
  c: vec3;
  d: f32;
}

interface P {
  k: vec4;
  q: Q;
  qs: array<Q, 2>;
  w: array<f32, 3>;
}

declare const a: uniform<P>;
declare const b: uniform<P>;

interface VsOut {
  pos: builtin<"position">;
}

@vertex export function vs(idx: builtin<"vertex_index">): VsOut {
  const x = f32(idx & 1) * 4. - 1.;
  const y = f32(idx >> 1) * 4. - 1.;
  return { pos: vec4(x, y, 0., 1.) };
}

@fragment export function fs(): vec4 {
  const c = a.q.c + b.q.c + a.qs[0].c + a.qs[1].c + b.qs[0].c + b.qs[1].c;
  const d = a.q.d + b.q.d + a.qs[0].d + a.qs[1].d + b.qs[0].d + b.qs[1].d;
  const w = a.w[0] + a.w[1] + a.w[2] + b.w[0] + b.w[1] + b.w[2];
  return a.k + b.k + vec4(c, d + w);
}
`;

export interface UniformStructBlockInput {
  readonly vertex: string;
  readonly fragment: string;
  readonly blocks: readonly { readonly name: string; readonly block: string }[];
  readonly size: number;
  readonly offsets: Readonly<Record<string, number>>;
  readonly strides: Readonly<Record<string, number>>;
}

export interface UniformStructBlockReport {
  readonly errors: readonly string[];
  readonly rows: readonly {
    readonly block: string;
    readonly size: number;
    readonly offsets: Readonly<Record<string, number>>;
    readonly strides: Readonly<Record<string, number>>;
  }[];
}

export function uniformStructBlockInput(): UniformStructBlockInput {
  const result = compile(UNIFORM_STRUCT_BLOCK_SOURCE, { fileName: 'blocks.shade.ts' });
  const errors = result.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0 || result.glsl === undefined || result.module === undefined)
    throw new Error(
      `the uniform struct block source does not compile: ${errors[0]?.message ?? ''}`,
    );
  const reflection = reflect(result.module);
  const layout = (name: string) => reflection.structs.find((s) => s.name === name)!.uniform!;
  const p = layout('P');
  const q = layout('Q');
  const at = (s: typeof p, field: string) => s.fields.find((f) => f.name === field)!;
  const stride = (s: typeof p, field: string): number => {
    const shape = at(s, field).shape;
    return shape?.kind === 'array' ? shape.stride : 0;
  };
  const offsets: Record<string, number> = {
    k: at(p, 'k').offset,
    'q.c': at(p, 'q').offset + at(q, 'c').offset,
    'q.d': at(p, 'q').offset + at(q, 'd').offset,
    'qs[1].c': at(p, 'qs').offset + stride(p, 'qs') + at(q, 'c').offset,
    'w[0]': at(p, 'w').offset,
  };
  return {
    vertex: result.glsl.vertex,
    fragment: result.glsl.fragment,
    blocks: (reflection.bindGroups[0]?.entries ?? []).flatMap((e) =>
      e.glslBlock === undefined ? [] : [{ name: e.emittedGlsl ?? e.name, block: e.glslBlock }],
    ),
    size: reflection.uniforms.find((u) => u.name === 'P')!.size,
    offsets,
    strides: { qs: stride(p, 'qs'), w: stride(p, 'w') },
  };
}

/** Runs INSIDE the browser: links the program and reads what the driver reports. */
export function uniformStructBlocksInPage(
  input: UniformStructBlockInput,
): UniformStructBlockReport {
  const errors: string[] = [];
  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl === null) return { errors: ['getContext("webgl2") returned null'], rows: [] };
  const shader = (type: number, source: string): WebGLShader => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(sh) ?? 'compile failed');
    return sh;
  };
  try {
    const program = gl.createProgram()!;
    gl.attachShader(program, shader(gl.VERTEX_SHADER, input.vertex));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, input.fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program) ?? 'link failed');
    const rows = input.blocks.map(({ name, block }) => {
      const index = gl.getUniformBlockIndex(program, block);
      if (index === gl.INVALID_INDEX) throw new Error(`the block "${block}" is not active`);
      const size = gl.getActiveUniformBlockParameter(
        program,
        index,
        gl.UNIFORM_BLOCK_DATA_SIZE,
      ) as number;
      const keys = Object.keys(input.offsets);
      const found = [
        ...(gl.getUniformIndices(
          program,
          keys.map((k) => `${name}.${k}`),
        ) ?? []),
      ];
      const offsets: Record<string, number> = {};
      keys.forEach((key, i) => {
        const at = found[i];
        if (at === undefined || at === gl.INVALID_INDEX)
          throw new Error(`${name}.${key} is inactive`);
        offsets[key] = (gl.getActiveUniforms(program, [at], gl.UNIFORM_OFFSET) as number[])[0]!;
      });
      const strides: Record<string, number> = {};
      for (const [field, member] of [
        ['qs', 'qs[0].c'],
        ['w', 'w[0]'],
      ] as const) {
        const at = [...(gl.getUniformIndices(program, [`${name}.${member}`]) ?? [])][0];
        if (at === undefined || at === gl.INVALID_INDEX)
          throw new Error(`${name}.${member} is inactive`);
        strides[field] = (
          gl.getActiveUniforms(program, [at], gl.UNIFORM_ARRAY_STRIDE) as number[]
        )[0]!;
      }
      return { block, size, offsets, strides };
    });
    return { errors, rows };
  } catch (error) {
    return { errors: [error instanceof Error ? error.message : String(error)], rows: [] };
  }
}

export function uniformStructBlockFailures(
  input: UniformStructBlockInput,
  report: UniformStructBlockReport,
): string[] {
  const failures = report.errors.map((e) => `the driver refused it: ${e}`);
  if (input.blocks.length !== 2)
    failures.push(`reflect() names ${input.blocks.length} blocks, not 2`);
  if (new Set(input.blocks.map((b) => b.block)).size !== input.blocks.length)
    failures.push('two bindings share one block name');
  if (failures.length === 0 && report.rows.length !== input.blocks.length)
    failures.push('the driver reported no row for a block');
  for (const row of report.rows) {
    const wanted = Math.ceil(input.size / 16) * 16;
    if (row.size < input.size || row.size !== wanted)
      failures.push(
        `${row.block}: UNIFORM_BLOCK_DATA_SIZE ${row.size}, reflect() size ${input.size}`,
      );
    for (const [key, offset] of Object.entries(input.offsets))
      if (row.offsets[key] !== offset)
        failures.push(`${row.block}: ${key} offset ${row.offsets[key]}, reflect() ${offset}`);
    for (const [key, stride] of Object.entries(input.strides))
      if (row.strides[key] !== stride)
        failures.push(`${row.block}: ${key} stride ${row.strides[key]}, reflect() ${stride}`);
  }
  return failures;
}
