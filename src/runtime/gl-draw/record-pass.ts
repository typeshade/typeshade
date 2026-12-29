import { describe } from '../../core/host-entry.js';
import { depthStencilAttachmentOf, passOf } from '../program.js';
import type { PassTargets, RenderPass } from '../runtime.js';
import type { RhiColorAttachment, RhiTexture } from '../../rhi/rhi.js';
import type { GlDrawing } from './drawing.js';
import { TextureViewImpl, checkViewTargets } from '../texture-view.js';
import { levelSize } from '../../core/texture-target.js';
import { refuseCompressedPassTarget } from '../../rhi/compressed/blocks.js';
import { GlTextureImpl } from './texture.js';
import { GlPass } from './pass.js';

const attached = (t: object): object => (t instanceof TextureViewImpl ? t.texture : t);
const levelAttached = (t: object): number => (t instanceof TextureViewImpl ? t.baseMipLevel : 0);
const rangeOf = (level: number) => ({ baseMipLevel: level, mipLevelCount: 1 });

export function recordPass(
  d: GlDrawing,
  targets: PassTargets,
  record: (pass: RenderPass) => void,
): () => Promise<void> {
  const rhi = d.rhi;
  checkViewTargets(
    targets,
    (t) => t instanceof GlTextureImpl,
    (t) => t instanceof GlTextureImpl && t.rhi === rhi,
  );
  const plan = passOf(targets, {
    isTexture: (t) => t instanceof GlTextureImpl || t instanceof TextureViewImpl,
    isCanvas: (t) => rhi.fromNative('canvas', t) !== undefined,
    formatOf: (t) =>
      attached(t) instanceof GlTextureImpl ? (attached(t) as GlTextureImpl).format : undefined,
  });
  const colour: { attachment: RhiColorAttachment; w: number; h: number }[] = plan.color.map(
    (c, i) => {
      const t = attached(c.target);
      const level = levelAttached(c.target);
      const common = { clearValue: c.clear, loadOp: c.load, storeOp: c.store } as const;
      if (t instanceof GlTextureImpl) {
        refuseCompressedPassTarget(t.format);
        if (t.viewDimension === '3d')
          throw new TypeError(
            `pass(): colour target ${i} is a 3D texture; a pass into a slice of one is not supported yet on the WebGL2 tier (Rule 11.11). Draw into a 2d texture, or write the 3D one in a compute entry.`,
          );
        if (t.kind === 'depth')
          throw new TypeError(
            `pass(): colour target ${i} is a ${t.format} texture, which holds depth.`,
          );
        return {
          attachment: { view: rhi.createView(t.handle, rangeOf(level)), ...common },
          w: levelSize(t.width, level),
          h: levelSize(t.height, level),
        };
      }
      const canvas = rhi.fromNative('canvas', t);
      if (canvas !== undefined) {
        const screen = rhi.currentTexture(canvas);
        return {
          attachment: { view: rhi.createView(screen), ...common },
          w: screen.width,
          h: screen.height,
        };
      }
      throw new TypeError(
        `pass(): a colour target on WebGL2 is a Texture of the runtime, or its context for the canvas; got ${describe(t)}.`,
      );
    },
  );
  const pd = plan.depth;
  let depth: { tex: RhiTexture; target: object; w: number; h: number; level: number } | undefined;
  if (pd !== undefined) {
    const t = attached(pd.target);
    if (t instanceof GlTextureImpl) refuseCompressedPassTarget(t.format);
    if (!(t instanceof GlTextureImpl) || t.kind !== 'depth')
      throw new TypeError(
        `pass(): the depth target on WebGL2 is a depth Texture of the runtime; got ${describe(t)}.`,
      );
    const level = levelAttached(pd.target);
    depth = {
      tex: t.handle,
      target: pd.target,
      w: levelSize(t.width, level),
      h: levelSize(t.height, level),
      level,
    };
  }
  const sizes = [...colour, ...(depth === undefined ? [] : [depth])];
  const w = sizes[0]?.w ?? 0;
  const h = sizes[0]?.h ?? 0;
  if (sizes.some((a) => a.w !== w || a.h !== h))
    throw new TypeError('pass(): every attachment of a pass has one size.');
  const pass = new GlPass({
    rhi,
    width: w,
    height: h,
    depthFormat: pd?.format,
    depthReadOnly: pd?.depth.readOnly ?? false,
    stencilReadOnly: pd?.stencil?.readOnly ?? false,
    depthTarget: depth?.target,
    depthTexture: depth?.tex,
    depthLevel: depth?.level,
  });
  record(pass);
  const steps = pass.steps;
  const colorAttachments = colour.map((c) => c.attachment);
  const depthStencilAttachment =
    pd === undefined || depth === undefined
      ? undefined
      : depthStencilAttachmentOf(rhi.createView(depth.tex, rangeOf(depth.level)), pd);
  return async () => {
    for (const step of steps)
      for (const state of step.residents)
        if (state.fresh === 'device' || state.host === undefined) await state.sync();
    const encoder = rhi.createCommandEncoder();
    const p = encoder.beginRenderPass({
      colorAttachments,
      ...(depthStencilAttachment !== undefined ? { depthStencilAttachment } : {}),
    });
    let whole = false;
    try {
      for (const step of steps) step.run(p);
      whole = true;
    } finally {
      p.end(whole);
    }
    await rhi.submit([encoder]);
  };
}
