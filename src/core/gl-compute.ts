import type { GlComputeProgram } from './passes/gl-compute.js';
import { runPassesAsync } from './phase-schedule.js';
import { gpuDone } from './gl-fence.js';
import { compile } from './gl-compute/program-cache.js';
import { wordTexture } from './gl-compute/word-textures.js';
import { renderable, imageIn, imageOut } from './gl-compute/storage-textures.js';
import { type PackBuffer } from './gl-compute/read-back.js';
import { NO_FRAGMENTS, scatterSources } from './gl-compute/scatter-program.js';
import { resolveInputs } from './gl-compute/inputs.js';
import { allocateRecordStore } from './gl-compute/record-store.js';
import { GlResources } from './gl-compute/resources.js';
import { uploadUniforms } from './gl-compute/uniform-buffers.js';
import { resolveAtomic } from './gl-compute/atomic-resolve.js';
import { drawPass } from './gl-compute/draw-pass.js';
import { beginPass, createInvocations } from './gl-compute/invocations.js';
import { flush, readMemory } from './gl-compute/memory-io.js';
import { readRecords } from './gl-compute/record-read.js';
import type { Inv, RunState } from './gl-compute/run-state.js';
import { scatterPass } from './gl-compute/scatter-pass.js';
import type { GlComputeInput, GlComputeReport } from './gl-compute/types.js';
export type { GlComputeInput, GlComputeReport } from './gl-compute/types.js';
export { compile } from './gl-compute/program-cache.js';

export { gpuDone };

export async function runGlCompute(
  gl: WebGL2RenderingContext,
  p: GlComputeProgram,
  input: GlComputeInput,
): Promise<GlComputeReport> {
  const { width: W, layerRows: LH } = p.layout;
  const [nx, ny, nz] = input.workgroups;
  const [sx, sy, sz] = p.workgroupSize;
  const perGroup = sx * sy * sz;
  const groups = nx * ny * nz;
  const n = perGroup * groups;
  const maxLayers = gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number;

  const { images, uniformValues, words, sampled, guarded } = resolveInputs(gl, p, input, groups);
  const resources = new GlResources(gl);
  try {
    const memory = words.map((w, k) =>
      wordTexture(gl, w, p.layout, `'${p.roots[k]!.name}'`, resources.texture),
    );

    const lens = new Uint32Array(16);
    p.roots.forEach((r, k) => {
      if (r.space === 'storage') lens[k] = (words[k]!.length - r.fixed) / r.stride;
    });
    const store = allocateRecordStore(gl, p, n, maxLayers, guarded, resources);

    const fbo = resources.framebuffer();
    const readFbo = resources.framebuffer();
    const packBuffer: PackBuffer = { buffer: resources.buffer(), bytes: 0 };
    const vao = resources.vertexArray();

    const passProgram = compile(
      gl,
      p.vertex,
      NO_FRAGMENTS,
      `${p.entry}'s pass program`,
      p.varyings,
    );
    const scatter = scatterSources(p);
    const scatterProgram = compile(gl, scatter.vs, scatter.fs, `${p.entry}'s scatter`);
    const ctl = resources.buffer();
    const uniformBuffers = uploadUniforms(gl, p, uniformValues, passProgram, resources);

    const s: RunState = {
      gl,
      p,
      W,
      LH,
      n,
      workgroups: input.workgroups,
      perGroup,
      head: Math.ceil((p.keysAt + 3) / 4),
      memory,
      words,
      sampled,
      uniformBuffers,
      chunks: store.chunks,
      invShape: store.invShape,
      invTex: store.invTex,
      guard: store.guard,
      perBatch: store.perBatch,
      tfo: store.tfo,
      tfBuffers: store.tfBuffers,
      fbo,
      readFbo,
      packBuffer,
      passProgram,
      scatterProgram,
      ctl,
      lens,
      slots: 0,
      keys: new Uint32Array(0),
      pending: false,
      first: true,
      dirty: new Set<number>(),
      resolving: new Map<number, Uint32Array>(),
      pcs: new Uint32Array(n).fill(record0(p)),
      counts: new Uint32Array(n),
      active: new Uint8Array(n),
      control: store.control,
      requests: new Uint32Array(Object.keys(p.requests).length > 0 ? n * 3 : 0),
      early: new Uint32Array(n * 3),
    };

    gl.bindVertexArray(vao);
    for (const t of images) {
      if (t.access !== 'read') renderable(gl, fbo, t);
      imageIn(gl, fbo, p, t, memory[t.root]!);
    }
    const report = await runPassesAsync<Inv>({
      invocations: createInvocations(input.workgroups, perGroup, n),
      perGroup,
      done: p.done,
      pcOf: (inv) => s.pcs[inv.index]!,
      cutAt: (pc) => p.cuts[pc],
      barrierAt: (pc) => p.barriers[pc] ?? { fn: 'barrier', line: 'a line without a span' },
      async pass(runnable) {
        flush(s);
        drawPass(s, beginPass(s, runnable));
        await readRecords(s);
        scatterPass(s, runnable);
      },
      resolve: (inv, pc) => resolveAtomic(s, inv, pc),
    });

    flush(s);
    for (const t of images) if (t.access !== 'read') imageOut(gl, fbo, p, t, memory[t.root]!);
    for (const [k, r] of p.roots.entries())
      if (r.space === 'storage' && s.dirty.has(k) && !images.some((t) => t.root === k))
        words[k]!.set(await readMemory(s, k));
    return report;
  } finally {
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    resources.release();
  }
}

function record0(p: GlComputeProgram): number {
  return p.init.find(([at]) => at === p.pcWord)?.[1][0] ?? 0;
}
