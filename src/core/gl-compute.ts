import type { GlComputeProgram } from './passes/gl-compute.js';

const FIRST_PASS = 1;
const ALL_RUN = 2;
import { atomicStep } from './scalar-arith.js';
import { runPassesAsync, type PassInvocation } from './phase-schedule.js';
import { gpuDone } from './gl-fence.js';
import { compile } from './gl-compute/program-cache.js';
import { drawn } from './gl-compute/refused-draw-check.js';
import { wordTexture } from './gl-compute/word-textures.js';
import { renderable, imageIn, imageOut } from './gl-compute/storage-textures.js';
import { readBack, type Rect, type PackBuffer } from './gl-compute/read-back.js';
import { NO_FRAGMENTS, scatterSources } from './gl-compute/scatter-program.js';
import { GUARD } from './gl-compute/fp64-guard.js';
import { resolveInputs } from './gl-compute/inputs.js';
import { allocateRecordStore } from './gl-compute/record-store.js';
import { GlResources } from './gl-compute/resources.js';
import { uploadUniforms } from './gl-compute/uniform-buffers.js';
import type { GlComputeInput, GlComputeReport } from './gl-compute/types.js';
export type { GlComputeInput, GlComputeReport } from './gl-compute/types.js';
export { compile } from './gl-compute/program-cache.js';

export { gpuDone };

interface Inv extends PassInvocation {
  readonly index: number;
}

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
    const pcs = new Uint32Array(n).fill(record0(p));
    const { chunks, invShape, control, invTex, guard, perBatch, tfo, tfBuffers } =
      allocateRecordStore(gl, p, n, maxLayers, guarded, resources);

    const fbo = resources.framebuffer();
    const readFbo = resources.framebuffer();
    const packBuffer: PackBuffer = { buffer: resources.buffer(), bytes: 0 };
    const vao = resources.vertexArray();

    const pass = compile(gl, p.vertex, NO_FRAGMENTS, `${p.entry}'s pass program`, p.varyings);
    const scatter = scatterSources(p);
    const scatterProgram = compile(gl, scatter.vs, scatter.fs, `${p.entry}'s scatter`);
    const ctl = resources.buffer();
    const uniformBuffers = uploadUniforms(gl, p, uniformValues, pass, resources);

    const counts = new Uint32Array(n);
    const requests = new Uint32Array(Object.keys(p.requests).length > 0 ? n * 3 : 0);
    let slots = 0;
    let keys = new Uint32Array(0);
    const active = new Uint8Array(n);
    const readTexels = async (
      t0: number,
      t1: number,
      take: (i: number, data: Uint32Array, at: number) => void,
    ): Promise<void> => {
      const per = (t1 - t0) * 4;
      const rects: Rect[] = [];
      const firsts: number[] = [];
      for (const c of chunks) {
        for (let l = 0; l < c.layers; l++) {
          rects.push({
            tex: c.tex,
            layer: l,
            x: t0,
            w: t1 - t0,
            h: Math.min(LH, c.count - l * LH),
          });
          firsts.push(c.base + l * LH);
        }
      }
      const data = await readBack(gl, readFbo, packBuffer, rects);
      let at = 0;
      rects.forEach((r, k) => {
        for (let row = 0; row < r.h; row++, at += per) take(firsts[k]! + row, data, at);
      });
    };
    const head = Math.ceil((p.keysAt + 3) / 4);
    const early = new Uint32Array(n * 3);
    const readRecords = async (): Promise<void> => {
      const req = requests.length > 0;
      await readTexels(0, head, (i, px, at) => {
        if (active[i] === 0) return;
        pcs[i] = px[at + p.pcWord]!;
        counts[i] = px[at + p.countWord]!;
        if (req) {
          requests[i * 3] = px[at + p.requestAt]!;
          requests[i * 3 + 1] = px[at + p.requestAt + 1]!;
          requests[i * 3 + 2] = px[at + p.requestAt + 2]!;
        }
        early[i * 3] = px[at + p.keysAt]!;
        early[i * 3 + 1] = px[at + p.keysAt + 1]!;
        early[i * 3 + 2] = px[at + p.keysAt + 2]!;
      });
      slots = 0;
      for (let i = 0; i < n; i++) if (counts[i]! > slots) slots = counts[i]!;
      if (slots === 0) return;
      if (keys.length < n * slots) keys = new Uint32Array(n * slots);
      const k3 = Math.min(3, slots);
      for (let i = 0; i < n; i++)
        for (let s = 0; s < k3; s++) keys[i * slots + s] = early[i * 3 + s]!;
      const last = Math.ceil((p.keysAt + slots) / 4);
      if (last > head)
        await readTexels(head, last, (i, px, at) => {
          if (active[i] === 0) return;
          for (let s = 3; s < slots; s++) keys[i * slots + s] = px[at + p.keysAt + s - head * 4]!;
        });
    };
    const readMemory = async (r: number): Promise<Uint32Array> => {
      const { tex, h, layers } = memory[r]!;
      const m = new Uint32Array(words[r]!.length);
      const rects = Array.from({ length: layers }, (_, l) => ({ tex, layer: l, x: 0, w: W, h }));
      const data = await readBack(gl, readFbo, packBuffer, rects);
      for (let i = 0; i < m.length; i++) m[i] = data[i * 4]!;
      return m;
    };
    const writeMemory = (r: number, m: Uint32Array): void => {
      const { tex, h, layers } = memory[r]!;
      const data = new Uint32Array(W * h * layers);
      data.set(m);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        0,
        0,
        0,
        W,
        h,
        layers,
        gl.RED_INTEGER,
        gl.UNSIGNED_INT,
        data,
      );
    };
    const dirty = new Set<number>();

    const resolving = new Map<number, Uint32Array>();
    const flush = (): void => {
      for (const [r, m] of resolving) {
        writeMemory(r, m);
        dirty.add(r);
      }
      resolving.clear();
    };

    const invocations: Inv[] = Array.from({ length: n }, (_, index) => {
      const wl = Math.floor(index / perGroup);
      return {
        index,
        wid: [wl % nx, Math.floor(wl / nx) % ny, Math.floor(wl / (nx * ny))],
        waiting: false,
      };
    });
    const pcOf = (inv: Inv): number => pcs[inv.index]!;
    let first = true;
    let pending = false;

    gl.bindVertexArray(vao);
    for (const t of images) {
      if (t.access !== 'read') renderable(gl, fbo, t);
      imageIn(gl, fbo, p, t, memory[t.root]!);
    }
    const report = await runPassesAsync<Inv>({
      invocations,
      perGroup,
      done: p.done,
      pcOf,
      cutAt: (pc) => p.cuts[pc],
      barrierAt: (pc) => p.barriers[pc] ?? { fn: 'barrier', line: 'a line without a span' },
      async pass(runnable) {
        flush();
        const allRun = runnable.length === n && !pending;
        counts.fill(0);
        if (allRun) active.fill(1);
        else {
          active.fill(0);
          for (let i = 0; i < n; i++) control[i * 4] = 0;
          for (const inv of runnable) {
            control[inv.index * 4] = 1;
            active[inv.index] = 1;
          }
          pending = false;
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, invTex);
          gl.texSubImage3D(
            gl.TEXTURE_2D_ARRAY,
            0,
            0,
            0,
            0,
            W,
            invShape.h,
            invShape.layers,
            gl.RGBA_INTEGER,
            gl.UNSIGNED_INT,
            control,
          );
        }
        const passFlags = (first ? FIRST_PASS : 0) | (allRun ? ALL_RUN : 0);
        first = false;

        gl.useProgram(pass);
        // Why: the scatter leaves a memory layer attached and the pass reads memory, so WebGL
        // calls a draw with our framebuffer bound a feedback loop.
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.enable(gl.RASTERIZER_DISCARD);
        gl.uniformBlockBinding(pass, gl.getUniformBlockIndex(pass, '_PhCtl'), 1);
        let unit = 0;
        memory.forEach((m, r) => {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, m.tex);
          gl.uniform1i(gl.getUniformLocation(pass, `_phx_mem${String(r)}`), unit++);
        });
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, invTex);
        gl.uniform1i(gl.getUniformLocation(pass, '_phx_inv'), unit++);
        const recUnit = unit++;
        gl.uniform1i(gl.getUniformLocation(pass, '_phx_rec'), recUnit);
        if (guard !== undefined) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, guard);
          gl.bindSampler(unit, null);
          gl.uniform1i(gl.getUniformLocation(pass, GUARD), unit++);
        }
        const firstSampled = unit;
        try {
          sampled.forEach((t, k) => {
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(t.target, t.texture);
            gl.bindSampler(unit, t.sampler ?? null);
            gl.uniform1i(gl.getUniformLocation(pass, `_phx_tex${String(k)}`), unit++);
          });
          uniformBuffers.forEach((b, k) => gl.bindBufferBase(gl.UNIFORM_BUFFER, 2 + k, b));
          gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tfo);
          for (const c of chunks) {
            gl.activeTexture(gl.TEXTURE0 + recUnit);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, c.tex);
            for (let from = 0; from < c.count; from += perBatch) {
              const count = Math.min(perBatch, c.count - from);
              for (let g = 0; g < p.slices; g++) {
                gl.bindBuffer(gl.UNIFORM_BUFFER, ctl);
                gl.bufferData(
                  gl.UNIFORM_BUFFER,
                  new Uint32Array([nx, ny, nz, 0, g, n, c.base, passFlags, ...lens]),
                  gl.DYNAMIC_DRAW,
                );
                gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, ctl);
                gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, tfBuffers[g]!);
                gl.beginTransformFeedback(gl.POINTS);
                gl.drawArrays(gl.POINTS, c.base + from, count);
                gl.endTransformFeedback();
                gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
              }
              gl.bindTexture(gl.TEXTURE_2D_ARRAY, c.tex);
              for (let g = 0; g < p.slices; g++) {
                gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, tfBuffers[g]!);
                for (let r = 0; r < count; r += LH) {
                  gl.texSubImage3D(
                    gl.TEXTURE_2D_ARRAY,
                    0,
                    g * p.sliceTexels,
                    0,
                    (from + r) / LH,
                    p.sliceTexels,
                    Math.min(LH, count - r),
                    1,
                    gl.RGBA_INTEGER,
                    gl.UNSIGNED_INT,
                    r * p.sliceTexels * 16,
                  );
                }
              }
              gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
            }
          }
          drawn(gl, `${p.entry}'s pass program`);
        } finally {
          gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
          gl.disable(gl.RASTERIZER_DISCARD);
          for (let u = firstSampled; u < unit; u++) {
            gl.bindSampler(u, null);
            gl.activeTexture(gl.TEXTURE0 + u);
            gl.bindTexture(sampled[u - firstSampled]!.target, null);
          }
        }
        await readRecords();

        const written = p.roots.map(() => new Map<number, [number, number]>());
        for (const inv of runnable) {
          const i = inv.index;
          for (let s = 0; s < counts[i]!; s++) {
            const key = keys[i * slots + s]!;
            const layers = written[key >>> 28];
            if (layers === undefined) continue;
            const l = Math.floor((key & 0x0fffffff) / (W * LH));
            const range = layers.get(l);
            if (range === undefined) layers.set(l, [i, i]);
            else {
              range[0] = Math.min(range[0], i);
              range[1] = Math.max(range[1], i);
            }
          }
        }

        gl.useProgram(scatterProgram);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform1i(gl.getUniformLocation(scatterProgram, 'u_rec'), 0);
        gl.uniform1ui(gl.getUniformLocation(scatterProgram, 'u_slots'), slots);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
        memory.forEach((m, r) => {
          if (written[r]!.size === 0) return;
          dirty.add(r);
          gl.viewport(0, 0, W, m.h);
          gl.uniform1ui(gl.getUniformLocation(scatterProgram, 'u_root'), r);
          gl.uniform1ui(gl.getUniformLocation(scatterProgram, 'u_mh'), m.h);
          for (const [l, [lo, hi]] of written[r]!) {
            gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, m.tex, 0, l);
            gl.uniform1ui(gl.getUniformLocation(scatterProgram, 'u_layer'), l);
            for (const c of chunks) {
              const a = Math.max(lo, c.base);
              const b = Math.min(hi, c.base + c.count - 1);
              if (a > b) continue;
              gl.bindTexture(gl.TEXTURE_2D_ARRAY, c.tex);
              gl.uniform1ui(gl.getUniformLocation(scatterProgram, 'u_base'), c.base);
              gl.drawArrays(gl.POINTS, a * slots, (b - a + 1) * slots);
            }
          }
        });
        drawn(gl, `${p.entry}'s scatter`);
      },
      async resolve(inv, pc) {
        const rq = p.requests[pc]!;
        const o = inv.index * 3;
        let m = resolving.get(rq.root);
        if (m === undefined) resolving.set(rq.root, (m = await readMemory(rq.root)));
        const word = requests[o]!;
        const signed = (b: number): number => (rq.elem === 'i32' ? b | 0 : b >>> 0);
        const old = signed(m[word]!);
        const step = atomicStep(
          rq.fn,
          old,
          signed(requests[o + 1]!),
          rq.elem,
          signed(requests[o + 2]!),
        );
        if (rq.fn !== 'atomicLoad') m[word] = step.next >>> 0;
        if (rq.result === undefined) return;
        pending = true;
        const at = inv.index * 4 + 1;
        if (rq.pair) {
          const r = step.result as { old_value: number; exchanged: boolean };
          control[at] = r.old_value >>> 0;
          control[at + 1] = r.exchanged ? 1 : 0;
        } else control[at] = (step.result as number) >>> 0;
      },
    });

    flush();
    for (const t of images) if (t.access !== 'read') imageOut(gl, fbo, p, t, memory[t.root]!);
    for (const [k, r] of p.roots.entries())
      if (r.space === 'storage' && dirty.has(k) && !images.some((t) => t.root === k))
        words[k]!.set(await readMemory(k));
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
