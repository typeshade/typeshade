import { kernelQueue, type ResidentArrayState } from '../../core/resident.js';
import type { ComputePipeline } from '../program.js';
import type { Frame, PassTargets, RenderPass } from '../runtime.js';
import { GlDrawing } from '../gl-draw/drawing.js';
import { recordPass } from '../gl-draw/record-pass.js';
import { GlTextureImpl } from '../gl-draw/texture.js';
import type { Texture } from '../resources.js';
import { mipmapTexture } from '../texture-mipmaps.js';
import { checkMipmaps, recordMipmaps } from '../../rhi/mipmaps/generate.js';

export class GlFrameImpl implements Frame {
  readonly #runs: (() => Promise<void> | void)[] = [];
  readonly #written = new Set<ResidentArrayState>();
  #submitted = false;

  constructor(private readonly drawing: GlDrawing) {}

  get encoder(): object {
    throw new TypeError('A frame on WebGL2 has no GPUCommandEncoder.');
  }

  record(run: () => Promise<void> | void, written: readonly ResidentArrayState[]): void {
    if (this.#submitted)
      throw new TypeError('This frame was submitted already; make a new one with rt.frame().');
    this.#runs.push(written.length === 0 ? run : this.drawing.guarded(written, run));
    for (const s of written) this.#written.add(s);
  }

  dispatch<B>(
    pipeline: ComputePipeline<B>,
    bindings: NoInfer<B>,
    workgroups: number | readonly number[],
  ): void {
    pipeline.dispatch(this, bindings, workgroups);
  }

  pass(targets: PassTargets, record: (pass: RenderPass) => void): void {
    this.record(recordPass(this.drawing, targets, record), []);
  }

  generateMipmaps(texture: Texture): void {
    const rhi = this.drawing.rhi;
    const own = mipmapTexture(
      'generateMipmaps()',
      texture,
      rhi,
      (t): t is GlTextureImpl => t instanceof GlTextureImpl,
    );
    checkMipmaps(rhi, own.handle);
    this.record(async () => {
      const encoder = rhi.createCommandEncoder();
      recordMipmaps(rhi, encoder, own.handle);
      await rhi.submit([encoder]);
    }, []);
  }

  async runNow(): Promise<void> {
    this.#submitted = true;
    for (const run of this.#runs) await run();
  }

  submit(): ReturnType<Frame['submit']> {
    if (this.#submitted)
      return Promise.reject(
        new TypeError('This frame was submitted already; make a new one with rt.frame().'),
      );
    this.#submitted = true;
    const runs = this.#runs;
    const written = [...this.#written];
    const done = kernelQueue.run(async () => {
      for (const run of runs) await run();
      return { console: [] };
    });
    done.then(
      () => written.forEach((s) => (s.error = undefined)),
      (err: unknown) => written.forEach((s) => (s.error = err)),
    );
    return done;
  }
}
