import { kernelQueue, type ResidentArrayState } from '../../core/resident.js';
import type { ComputePipeline } from '../program.js';
import type { Frame, PassTargets, RenderPass } from '../runtime.js';
import { GlDrawing } from '../gl-draw/drawing.js';
import { recordPass } from '../gl-draw/record-pass.js';
import { GlTextureImpl } from '../gl-draw/texture.js';
import type { Texture } from '../resources.js';
import { mipmapTexture } from '../texture-mipmaps.js';
import { partFor } from '../parts.js';
import '../parts/all.js';

const abandoned = new FinalizationRegistry<(() => void)[]>((releases) => {
  for (const release of releases) release();
});

export class GlFrameImpl implements Frame {
  readonly #runs: (() => Promise<void> | void)[] = [];
  readonly #written = new Set<ResidentArrayState>();
  readonly #releases: (() => void)[] = [];
  readonly #recorded = new Set<ResidentArrayState>();
  #submitted = false;

  constructor(
    private readonly drawing: GlDrawing,
    private readonly kept: () => boolean = () => true,
  ) {
    abandoned.register(this, this.#releases, this);
  }

  get encoder(): object {
    throw new TypeError('A frame on WebGL2 has no GPUCommandEncoder.');
  }

  record(run: () => Promise<void> | void, written: readonly ResidentArrayState[]): void {
    if (this.#submitted)
      throw new TypeError('This frame was submitted already; make a new one with device.frame().');
    if (written.length === 0) this.#runs.push(run);
    else {
      const release = this.drawing.mark(written);
      this.#releases.push(release);
      this.#runs.push(async () => {
        try {
          await run();
        } finally {
          release();
        }
      });
    }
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
    const { value, states } = this.drawing.collectingRecords(() =>
      recordPass(this.drawing, targets, record),
    );
    for (const s of states) this.#recorded.add(s);
    this.record(value, []);
  }

  generateMipmaps(texture: Texture): void {
    const rhi = this.drawing.rhi;
    const own = mipmapTexture(
      'generateMipmaps()',
      texture,
      rhi,
      (t): t is GlTextureImpl => t instanceof GlTextureImpl,
    );
    const mipmaps = partFor('mipmaps', 'generateMipmaps()');
    mipmaps.check(rhi, own.handle);
    this.record(async () => {
      const encoder = rhi.createCommandEncoder();
      mipmaps.record(rhi, encoder, own.handle);
      await rhi.submit([encoder]);
    }, []);
  }

  async #runAll(): Promise<void> {
    const check = (): void => {
      if (!this.kept())
        throw new TypeError(
          'The WebGL2 context of this frame was lost, and what the frame recorded and drew is lost with it. After "webglcontextrestored", record the frame again on a new Device.',
        );
    };
    for (const run of this.#runs) {
      check();
      try {
        await run();
      } finally {
        check();
      }
    }
  }

  async runNow(): Promise<void> {
    this.#submitted = true;
    this.drawing.sealRecords(this.#recorded);
    abandoned.unregister(this);
    try {
      await this.#runAll();
    } finally {
      for (const release of this.#releases) release();
    }
  }

  submit(): ReturnType<Frame['submit']> {
    if (this.#submitted)
      return Promise.reject(
        new TypeError('This frame was submitted already; make a new one with device.frame().'),
      );
    this.#submitted = true;
    this.drawing.sealRecords(this.#recorded);
    abandoned.unregister(this);
    const releases = this.#releases;
    const written = [...this.#written];
    let done: ReturnType<typeof kernelQueue.run<{ console: never[] }>>;
    try {
      done = kernelQueue.run(async () => {
        try {
          await this.#runAll();
        } finally {
          for (const release of releases) release();
        }
        return { console: [] };
      });
    } catch (err) {
      for (const release of releases) release();
      throw err;
    }
    done.then(
      () => written.forEach((s) => (s.error = undefined)),
      (err: unknown) => written.forEach((s) => (s.error = err)),
    );
    return done;
  }
}
