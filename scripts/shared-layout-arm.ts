// The compile gate's shared layout leg (change 0210, milestone M2): two modules that import one
// layout file, drawn as a host draws them, with one explicit `GPUBindGroupLayout` and one bind group
// made from the joined `reflect()` rows of the two modules. WebGPU makes one render pipeline from
// the two shader modules and draws; WebGL2 links the two modules' GLSL in one program and draws.
// Both must give the pixels of the one-module program (a file that re-exports both stages), which
// are also computed here in JavaScript from the image and the camera. The layout file declares a
// binding between the camera and the image that no stage reads, so the layout and the bind group
// have a gap at slot 1.
//
// WHY IT CANNOT BE VACUOUSLY GREEN (AGENTS.md#gate-discipline):
//   1. Every texel of the image is different and the camera mirrors the picture, so a missing draw,
//      an unbound camera or another texel changes a pixel.
//   2. The same draw with a camera that does not mirror has no API error, and the comparison must
//      refuse its pixels.
//   3. The same draw with a fragment module that declares the image and the sampler itself, so
//      without the shared numbering (image 0, sampler 1, the slots before change 0210), must be
//      refused by `createRenderPipeline` at one of these two slots.

import { compile, reflect, type BindEntry, type Reflection } from '../src/index.js';

const SIZE = 4;

const HEAD = '"use typeshade";\n';
const LAYOUT = `${HEAD}export interface Camera { matrix: mat4x4; }
export interface Varyings { clip: builtin<"position">; uv: location<0, vec2>; }
export declare const camera: group<1, uniform<Camera>>;
export declare const spare: group<1, uniform<vec4>>;
export declare const image: group<1, texture_2d<f32>>;
export declare const imageSampler: group<1, sampler>;
`;
const VERTEX = `${HEAD}import { camera, Varyings } from "./layout.shade.ts";
@vertex export function vs(i: builtin<"vertex_index">): Varyings {
  const xs: array<f32, 3> = [-1., 3., -1.];
  const ys: array<f32, 3> = [-1., -1., 3.];
  const uv = vec2(xs[i] * 0.5 + 0.5, ys[i] * 0.5 + 0.5);
  return { clip: camera.matrix * vec4(xs[i], ys[i], 0., 1.), uv: uv };
}
`;
const sample = `@fragment export function fs(v: Varyings): location<0, vec4> {
  return textureSample(image, imageSampler, v.uv);
}
`;
const FILES: Readonly<Record<string, string>> = {
  '/shared/layout.shade.ts': LAYOUT,
  '/shared/vs.shade.ts': VERTEX,
  '/shared/fs.shade.ts': `${HEAD}import { image, imageSampler, Varyings } from "./layout.shade.ts";
${sample}`,
  '/shared/one.shade.ts': `${HEAD}export * from "./vs.shade.ts";
export * from "./fs.shade.ts";
`,
  '/shared/own.shade.ts': `${HEAD}import { Varyings } from "./layout.shade.ts";
declare const image: group<1, texture_2d<f32>>;
declare const imageSampler: group<1, sampler>;
${sample}`,
};

/** A shader module of the leg: its two emits and what a host reads of it. */
interface Built {
  readonly wgsl: string;
  readonly glsl: { readonly vertex: string; readonly fragment: string };
  readonly reflection: Reflection;
}

function build(file: string): Built {
  const fileName = `/shared/${file}.shade.ts`;
  const result = compile(FILES[fileName]!, { fileName, readDocument: (name) => FILES[name] });
  const errors = result.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0 || result.wgsl === undefined || result.glsl === undefined)
    throw new Error(`the shared layout module ${file} does not compile: ${errors[0]?.message}`);
  return { wgsl: result.wgsl, glsl: result.glsl, reflection: reflect(result.module) };
}

const rowsOf = (built: Built): BindEntry[] => built.reflection.bindGroups.flatMap((g) => g.entries);

const slot = (e: BindEntry): string =>
  `${e.name} ${String(e.group)}:${String(e.binding)} ${e.resourceKind}`;

const visibleSlot = (e: BindEntry): string => `${slot(e)} (${[...e.stages].sort().join(', ')})`;

/** The rows of several modules as one host binds them: one row for each slot, with the stages of
 *  every module that names it, and a conflict for each slot that two names claim. */
function join(modules: readonly Built[]): { rows: BindEntry[]; conflicts: string[] } {
  const rows = new Map<string, BindEntry>();
  const conflicts: string[] = [];
  for (const entry of modules.flatMap(rowsOf)) {
    const key = `${String(entry.group)}:${String(entry.binding)}`;
    const held = rows.get(key);
    if (held !== undefined && slot(held) !== slot(entry))
      conflicts.push(`${slot(held)} and ${slot(entry)}`);
    else
      rows.set(key, { ...entry, stages: [...new Set([...(held?.stages ?? []), ...entry.stages])] });
  }
  return { rows: [...rows.values()].sort((a, b) => a.binding - b.binding), conflicts };
}

/** One program a host draws: its two shader modules, their entries and their GLSL stages. */
interface Program {
  readonly vertex: string;
  readonly fragment: string;
  readonly glsl: { readonly vertex: string; readonly fragment: string };
}

export interface SharedLayoutInput {
  /** The joined rows of the two modules: the one layout and the one bind group are made of these. */
  readonly rows: readonly BindEntry[];
  readonly conflicts: readonly string[];
  /** The slots and the stages of the one-module program, which the joined rows must equal. */
  readonly oneSlots: readonly string[];
  /** The slots of the control, and what joining it with the vertex module finds. */
  readonly controlSlots: readonly string[];
  readonly controlConflicts: readonly string[];
  /** The uniform block of the camera and the combined sampler of the image, as GLSL names them. */
  readonly glslBlock: string;
  readonly glslSampler: string;
  readonly two: Program;
  readonly one: Program;
  readonly control: Program;
  readonly size: number;
  readonly texels: readonly number[];
  readonly camera: readonly number[];
}

export function sharedLayoutInput(): SharedLayoutInput {
  const vs = build('vs');
  const fs = build('fs');
  const one = build('one');
  const own = build('own');
  const { rows, conflicts } = join([vs, fs]);
  const program = (vertex: Built, fragment: Built): Program => ({
    vertex: vertex.wgsl,
    fragment: fragment.wgsl,
    glsl: { vertex: vertex.glsl.vertex, fragment: fragment.glsl.fragment },
  });
  const texels: number[] = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++)
      texels.push(40 + 50 * x, 30 + 60 * y, 10 + 15 * (x + SIZE * y), 255);
  return {
    rows,
    conflicts,
    oneSlots: rowsOf(one).map(visibleSlot),
    controlSlots: rowsOf(own).map(slot),
    controlConflicts: join([vs, own]).conflicts,
    glslBlock: rows.find((r) => r.glslBlock !== undefined)?.glslBlock ?? '',
    glslSampler: fs.reflection.samplerPairs[0]?.glsl ?? '',
    two: program(vs, fs),
    one: program(one, one),
    control: program(vs, own),
    size: SIZE,
    texels,
    // Column-major: x is mirrored.
    camera: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  };
}

/** The pixels of a draw as RGBA bytes, the bottom row first, and the errors of the API. */
export interface Drawn {
  readonly pixels: readonly number[];
  readonly errors: readonly string[];
}

export interface SharedLayoutReport {
  readonly webgpu: {
    readonly two: Drawn;
    readonly one: Drawn;
    readonly unmirrored: Drawn;
    readonly control: Drawn;
  };
  readonly webgl2: { readonly two: Drawn; readonly one: Drawn };
}

// Serialized by Playwright: no closure over helpers/imports from this module.
export async function sharedLayoutInPage(input: SharedLayoutInput): Promise<SharedLayoutReport> {
  const { size, rows } = input;
  const texels = new Uint8Array(input.texels);
  const camera = new Float32Array(input.camera);

  const adapter = await navigator.gpu.requestAdapter();
  if (adapter === null) throw new Error('shared layout leg: requestAdapter returned null');
  const device = await adapter.requestDevice();
  let uncaptured: string[] = [];
  device.addEventListener('uncapturederror', (event) => void uncaptured.push(event.error.message));

  const webgpu = async (program: Program, matrix = camera): Promise<Drawn> => {
    uncaptured = [];
    device.pushErrorScope('validation');
    // One layout and one bind group for group 1, from the joined rows and nothing else.
    const layout = device.createBindGroupLayout({
      entries: rows.map((row): GPUBindGroupLayoutEntry => {
        const at = {
          binding: row.binding,
          visibility:
            (row.stages.includes('vertex') ? GPUShaderStage.VERTEX : 0) |
            (row.stages.includes('fragment') ? GPUShaderStage.FRAGMENT : 0),
        };
        if (row.resourceKind === 'uniform-buffer') return { ...at, buffer: { type: 'uniform' } };
        if (row.resourceKind === 'texture') return { ...at, texture: { sampleType: 'float' } };
        return { ...at, sampler: { type: 'filtering' } };
      }),
    });
    const buffer = device.createBuffer({
      size: matrix.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(buffer, 0, matrix);
    const texture = device.createTexture({
      size: [size, size],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture({ texture }, texels, { bytesPerRow: size * 4 }, [size, size]);
    const sampler = device.createSampler();
    const group = device.createBindGroup({
      layout,
      entries: rows.map((row) => ({
        binding: row.binding,
        resource:
          row.resourceKind === 'uniform-buffer'
            ? { buffer }
            : row.resourceKind === 'texture'
              ? texture.createView()
              : sampler,
      })),
    });
    // The shared group is group 1, so group 0 is an empty layout.
    const empty = device.createBindGroupLayout({ entries: [] });
    const pipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [empty, layout] }),
      vertex: { module: device.createShaderModule({ code: program.vertex }), entryPoint: 'vs' },
      fragment: {
        module: device.createShaderModule({ code: program.fragment }),
        entryPoint: 'fs',
        targets: [{ format: 'rgba8unorm' }],
      },
    });
    const target = device.createTexture({
      size: [size, size],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const read = device.createBuffer({
      size: 256 * size,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view: target.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' },
      ],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, device.createBindGroup({ layout: empty, entries: [] }));
    pass.setBindGroup(1, group);
    pass.draw(3);
    pass.end();
    encoder.copyTextureToBuffer({ texture: target }, { buffer: read, bytesPerRow: 256 }, [
      size,
      size,
    ]);
    device.queue.submit([encoder.finish()]);
    const invalid = await device.popErrorScope();
    await read.mapAsync(GPUMapMode.READ);
    const bytes = new Uint8Array(read.getMappedRange());
    const pixels: number[] = [];
    // Row 0 of a WebGPU target is the top one.
    for (let row = size - 1; row >= 0; row--)
      pixels.push(...bytes.subarray(256 * row, 256 * row + size * 4));
    read.unmap();
    return { pixels, errors: [...(invalid === null ? [] : [invalid.message]), ...uncaptured] };
  };

  const webgl2 = (program: Program): Drawn => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const gl = canvas.getContext('webgl2');
    if (gl === null) throw new Error('shared layout leg: WebGL2 is not reachable');
    const errors: string[] = [];
    const linked = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, program.glsl.vertex],
      [gl.FRAGMENT_SHADER, program.glsl.fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        errors.push(gl.getShaderInfoLog(shader) ?? 'compile failed with no log');
      gl.attachShader(linked, shader);
    }
    gl.linkProgram(linked);
    if (!gl.getProgramParameter(linked, gl.LINK_STATUS))
      errors.push(`link: ${gl.getProgramInfoLog(linked) ?? 'no log'}`);
    if (errors.length > 0) return { pixels: [], errors };
    gl.useProgram(linked);
    const block = gl.getUniformBlockIndex(linked, input.glslBlock);
    const location = gl.getUniformLocation(linked, input.glslSampler);
    if (block === gl.INVALID_INDEX || location === null)
      return { pixels: [], errors: ['the program has no camera block or no image sampler'] };
    gl.uniformBlockBinding(linked, block, 0);
    gl.bindBuffer(gl.UNIFORM_BUFFER, gl.createBuffer());
    gl.bufferData(gl.UNIFORM_BUFFER, camera, gl.STATIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, gl.getParameter(gl.UNIFORM_BUFFER_BINDING));
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, texels);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.uniform1i(location, 0);
    gl.viewport(0, 0, size, size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const pixels = new Uint8Array(size * size * 4);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const code = gl.getError();
    if (code !== gl.NO_ERROR) errors.push(`getError ${String(code)}`);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { pixels: Array.from(pixels), errors };
  };

  try {
    return {
      webgpu: {
        two: await webgpu(input.two),
        one: await webgpu(input.one),
        unmirrored: await webgpu(
          input.two,
          camera.map((v, i) => (i === 0 ? -v : v)),
        ),
        control: await webgpu(input.control),
      },
      webgl2: { two: webgl2(input.two), one: webgl2(input.one) },
    };
  } finally {
    device.destroy();
  }
}

/** Print the leg's verdicts; the number of failures. */
export function sharedLayoutVerdicts(input: SharedLayoutInput, report: SharedLayoutReport): number {
  const { size, texels } = input;
  // The camera mirrors x: the pixel (x, y), counted from the bottom, shows the texel (size-1-x, y).
  const expected: number[] = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const at = 4 * (y * size + (size - 1 - x));
      expected.push(...texels.slice(at, at + 4));
    }
  const wrong = (drawn: Drawn): string[] => {
    const same =
      drawn.pixels.length === expected.length && drawn.pixels.every((v, i) => v === expected[i]);
    return [...drawn.errors, ...(same ? [] : [`pixels ${drawn.pixels.join(',') || '(none)'}`])];
  };
  let failures = 0;
  const say = (bad: readonly string[], what: string): void => {
    if (bad.length > 0) failures += 1;
    console.log(`${bad.length > 0 ? 'FAIL' : 'ok  '}  shared layout  ${what}`);
    for (const line of bad) console.log(`        ${line}`);
  };
  const slots = input.rows.map(visibleSlot);
  say(
    [
      ...input.conflicts,
      ...(slots.join() === input.oneSlots.join() && slots.length === 3
        ? []
        : [`joined ${slots.join(' · ')} · one module ${input.oneSlots.join(' · ')}`]),
    ],
    `the joined reflect() rows of the two modules are the one-module program's: ${slots.join(' · ')}`,
  );
  say(wrong(report.webgpu.two), 'WebGPU: two shader modules, one layout, one bind group, one draw');
  say(wrong(report.webgpu.one), 'WebGPU: the one-module program, the same pixels');
  say(wrong(report.webgl2.two), 'WebGL2: the GLSL of the two modules links and draws them');
  say(wrong(report.webgl2.one), 'WebGL2: the one-module program, the same pixels');
  const { unmirrored } = report.webgpu;
  const told = unmirrored.errors.length === 0 && wrong(unmirrored).length > 0;
  if (told) console.log('instrument: the comparison refuses a draw whose camera does not mirror');
  else {
    console.error(
      `FAIL instrument: the draw whose camera does not mirror passed, or it has an API error: ${unmirrored.errors.join(' · ')}`,
    );
    failures += 1;
  }
  const refusal = report.webgpu.control.errors.find(
    (e) => e.includes('CreateRenderPipeline') && /@group\(1\) @binding\([01]\)/.test(e),
  );
  if (refusal !== undefined && input.controlConflicts.length > 0)
    console.log(
      `instrument: without the shared numbering (${input.controlSlots.join(' · ')}) the joined rows ` +
        `collide and the pipeline is refused — ${refusal.split('\n')[0]!}`,
    );
  else {
    console.error(
      `FAIL instrument: the modules without the shared numbering (${input.controlSlots.join(' · ')}) ` +
        `were not refused at one of these slots: ${report.webgpu.control.errors.join(' · ') || 'no API error'}, ` +
        `${String(input.controlConflicts.length)} slot conflicts`,
    );
    failures += 1;
  }
  console.log(
    `shared layout: ${String(size * size)} pixels on WebGPU and WebGL2 · failures: ${String(failures)}`,
  );
  return failures;
}
