import { refuseCompressedPassTarget } from '../../rhi/compressed/blocks.js';
import type { RhiCommandEncoder, RhiDevice, RhiTextureView } from '../../rhi/rhi.js';
import { depthStencilAttachmentOf, passOf, type ComputePipeline } from '../program.js';
import { TextureImpl, type Texture } from '../resources.js';
import { mipmapTexture } from '../texture-mipmaps.js';
import { partFor } from '../parts.js';
import '../parts/all.js';
import { TextureViewImpl, checkViewTargets } from '../texture-view.js';
import { levelSize } from '../../core/texture-target.js';
import type { Frame, PassTargets, RenderPass, RuntimeImpl } from '../runtime.js';
import { frameScopes, type Recording } from './recording.js';
import { activeFramePasses, submittedEncoders } from '../program/host-pass-encoder.js';
import { FramePass, passHost } from './frame-pass.js';

type SubmitResult = Awaited<ReturnType<Frame['submit']>>;

export class FrameImpl implements Frame {
  readonly #enc: RhiCommandEncoder;
  readonly #own: Recording;
  readonly #errors: Promise<string | null>[] = [];
  #inside = false;
  #submitted = false;

  constructor(private readonly rt: RuntimeImpl) {
    this.#enc = rt.rhi.createCommandEncoder();
    this.#own = rt.recordingOf(this.encoder);
    this.#own.scope = (record) => this.scoped(record);
    frameScopes.set(this.encoder, { owner: rt, scope: this.#own.scope });
  }

  get encoder(): object {
    return this.rt.rhi.toNative(this.#enc);
  }

  dispatch<B>(
    pipeline: ComputePipeline<B>,
    bindings: NoInfer<B>,
    workgroups: number | readonly number[],
  ): void {
    this.scoped(() => pipeline.dispatch(this.#enc, bindings, workgroups));
  }

  private scoped<T>(record: () => T, reenter = true): T {
    if (this.#inside && reenter) return record();
    const rhi = this.rt.rhi;
    const outer = this.#inside;
    rhi.pushValidationScope();
    this.#inside = true;
    try {
      return record();
    } finally {
      this.#inside = outer;
      const error = rhi.popValidationScope();
      void error.catch(() => undefined);
      this.#errors.push(error);
    }
  }

  pass(targets: PassTargets, record: (pass: RenderPass) => void): void {
    this.scoped(() => {
      const rhi = this.rt.rhi;
      checkViewTargets(
        targets,
        (t) => t instanceof TextureImpl,
        (t) => t instanceof TextureImpl && t.rhi === rhi,
      );
      const plan = passOf(targets, passHost(rhi));
      let size: { width: number; height: number } | undefined;
      const colorAttachments = plan.color.map((c) => {
        const v = viewOf(rhi, c.target);
        size ??= v.size;
        return { view: v.view, loadOp: c.load, storeOp: c.store, clearValue: c.clear };
      });
      const d = plan.depth;
      const depthView = d === undefined ? undefined : viewOf(rhi, d.target);
      size ??= depthView?.size;
      const raw = this.#enc.beginRenderPass({
        colorAttachments,
        ...(d !== undefined && depthView !== undefined
          ? { depthStencilAttachment: depthStencilAttachmentOf(depthView.view, d) }
          : {}),
      });
      const limit = this.rt.limits['maxTextureDimension2D'] ?? 8192;
      const pass = new FramePass(raw, rhi.toNative(raw), limit, size, {
        depthFormat: d?.format,
        depthReadOnly: d?.depth.readOnly ?? false,
        stencilReadOnly: d?.stencil?.readOnly ?? false,
      });
      activeFramePasses.add(pass.raw);
      try {
        this.rt.recording(this.#own, () => record(pass));
      } finally {
        activeFramePasses.delete(pass.raw);
        raw.end();
      }
    });
  }

  generateMipmaps(texture: Texture): void {
    const rhi = this.rt.rhi;
    const own = mipmapTexture(
      'generateMipmaps()',
      texture,
      rhi,
      (t): t is TextureImpl => t instanceof TextureImpl,
    );
    const mipmaps = partFor('mipmaps', 'generateMipmaps()');
    this.scoped(() => mipmaps.record(rhi, this.#enc, own.handle));
  }

  async submit(): Promise<SubmitResult> {
    if (this.#submitted)
      throw new TypeError('This frame was submitted already; make a new one with device.frame().');
    this.#submitted = true;
    const read = this.rt.recording(this.#own, () => this.rt.takeConsole(this.#enc));
    const done = this.scoped(() => this.rt.rhi.submit([this.#enc]), false);
    frameScopes.delete(this.encoder);
    submittedEncoders.add(this.encoder);
    this.#own.scope = undefined;
    let readSettled!: () => void;
    const read$ = new Promise<void>((resolve) => (readSettled = resolve));
    this.rt.pool.release(
      read === undefined ? done : Promise.allSettled([done, read$]),
      this.#own.taken,
    );
    try {
      const e = (await Promise.all(this.#errors)).find((m) => m !== null);
      if (e !== undefined) {
        if (this.rt.rhi.backend === 'cpu') await done;
        throw new Error(`The frame did not validate: ${e}`);
      }
      const rows = read === undefined ? [] : await read();
      await done;
      return { console: rows };
    } finally {
      readSettled();
    }
  }
}

function viewOf(
  rhi: RhiDevice,
  t: object,
): { view: RhiTextureView; size?: { width: number; height: number } } {
  if (t instanceof TextureImpl) {
    refuseCompressedPassTarget(t.format);
    return { view: t.rhiView(), size: { width: t.width, height: t.height } };
  }
  if (t instanceof TextureViewImpl) {
    const level = t.baseMipLevel;
    const texture = t.texture as TextureImpl;
    refuseCompressedPassTarget(texture.format);
    return {
      view: texture.rhiView({ baseMipLevel: level, mipLevelCount: 1 }),
      size: { width: levelSize(texture.width, level), height: levelSize(texture.height, level) },
    };
  }
  const canvas = rhi.fromNative('canvas', t);
  if (canvas !== undefined) {
    const tex = rhi.currentTexture(canvas);
    return { view: rhi.createView(tex), size: { width: tex.width, height: tex.height } };
  }
  const host = rhi.fromNative('texture', t);
  if (host !== undefined) return { view: rhi.createView(host) };
  return { view: rhi.fromNative('view', t)! };
}
