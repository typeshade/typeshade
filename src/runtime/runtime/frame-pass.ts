import type { RhiDevice, RhiRenderPass } from '../../rhi/rhi.js';
import {
  stencilReferenceOf,
  type Geometry,
  type PassFit,
  type PassHost,
  type PassState,
  type RenderPipeline,
} from '../program.js';
import { blendConstantOf, scissorOf, viewportOf } from '../program/pass-calls.js';
import { TextureImpl } from '../resources.js';
import { TextureViewImpl } from '../texture-view.js';
import type { RenderPass } from '../runtime.js';

export const passHost = (rhi: RhiDevice): PassHost => ({
  isTexture: (t) => t instanceof TextureImpl || t instanceof TextureViewImpl,
  isCanvas: (t) => rhi.fromNative('canvas', t) !== undefined,
  formatOf: (t) => (t as { format?: string }).format ?? (t as TextureViewImpl).texture?.format,
});

export class FramePass implements RenderPass {
  readonly passState: PassState;
  constructor(
    readonly rhiPass: RhiRenderPass,
    readonly raw: object,
    private readonly limit: number,
    private readonly size: { readonly width: number; readonly height: number } | undefined,
    fit: PassFit,
  ) {
    this.passState = { ...fit, blend: [0, 0, 0, 0], blendDeclared: false, stencilReference: 0 };
  }

  draw<B>(pipeline: RenderPipeline<B>, bindings: NoInfer<B>, geometry: Geometry): void {
    pipeline.draw(this, bindings, geometry);
  }
  setViewport(
    x: number,
    y: number,
    width: number,
    height: number,
    minDepth?: number,
    maxDepth?: number,
  ): void {
    const v = viewportOf(x, y, width, height, minDepth, maxDepth, this.limit);
    this.rhiPass.setViewport(...v.rect, v.minDepth, v.maxDepth);
  }
  setScissorRect(x: number, y: number, width: number, height: number): void {
    this.rhiPass.setScissorRect(...scissorOf(x, y, width, height, this.size));
  }
  setBlendConstant(color: ArrayLike<number>): void {
    const c = blendConstantOf(color);
    this.rhiPass.setBlendConstant(c);
    this.passState.blend = c;
    this.passState.blendDeclared = false;
  }
  setStencilReference(reference: number): void {
    const r = stencilReferenceOf(reference);
    this.rhiPass.setStencilReference(r);
    this.passState.stencilReference = r;
  }
}
