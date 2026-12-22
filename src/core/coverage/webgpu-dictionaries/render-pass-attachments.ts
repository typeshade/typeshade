import { andGap, gap, raw, refused, type Row, typed } from '../model.js';

export const RENDER_PASS_ATTACHMENTS_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderBundleEncoderDescriptor.depthReadOnly`',
    covers: ['GPURenderBundleEncoderDescriptor.depthReadOnly'],
    evidence: 'src/runtime/runtime.ts#SubmitResult; src/runtime/device/types.ts#Device.info',
    webgpu: andGap(
      raw('Device.native', 'a bundle is made on device.native and drawn through RenderPass.raw'),
      1,
      'read-only depth on a bundle has no typed spelling',
      632,
    ),
    webgl2: gap(
      1,
      'not supported yet on the WebGL2 tier: the runtime can record the draws of a bundle and replay them in each pass',
      2032,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderBundleEncoderDescriptor.stencilReadOnly`',
    covers: ['GPURenderBundleEncoderDescriptor.stencilReadOnly'],
    evidence: 'src/runtime/runtime.ts#SubmitResult; src/runtime/device/types.ts#Device.info',
    webgpu: andGap(
      raw('Device.native', 'a bundle is made on device.native and drawn through RenderPass.raw'),
      1,
      'read-only stencil on a bundle has no typed spelling',
      632,
    ),
    webgl2: gap(
      1,
      'not supported yet on the WebGL2 tier: the runtime can record the draws of a bundle and replay them in each pass',
      2032,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassColorAttachment.view`',
    covers: ['GPURenderPassColorAttachment.view'],
    evidence:
      'src/runtime/runtime.ts#PassTargets.color|FrameImpl.pass~"view: v.view"; src/rhi/webgl2.ts#GlRenderPass.constructor~"framebufferTexture2D"',
    webgpu: typed('scripts/compile-gate.ts', 'view, clear, load'),
    webgl2: typed('scripts/compile-gate.ts', 'view, clear, load'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassColorAttachment.depthSlice`',
    covers: ['GPURenderPassColorAttachment.depthSlice'],
    evidence:
      'src/runtime/runtime/frame.ts#FrameImpl.pass~"colorAttachments"; src/runtime/gl-draw/texture.ts#GlTextureImpl.constructor; src/runtime/program.ts#ComputePipeline.dispatch|RenderPipeline.vertex|RenderPipeline.fragment',
    webgpu: andGap(
      raw('RenderPipeline.draw(pass, …)', 'the host records its own pass with a slice'),
      6,
      'a slice of a 3D texture as a target (layered targets)',
      637,
    ),
    webgl2: refused(
      'Rule 11.11',
      'use a 2D texture; omit depthSlice',
      'a slice of a 3D texture; the `GlTextureImpl` constructor of `src/runtime/gl-draw/texture.ts` refuses a dimension other than 2d',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassColorAttachment.resolveTarget`',
    covers: ['GPURenderPassColorAttachment.resolveTarget'],
    evidence:
      'src/runtime/runtime/frame.ts#FrameImpl.pass~"colorAttachments"; src/runtime/program.ts#ComputePipeline.dispatch|RenderPipeline.vertex|RenderPipeline.fragment; src/runtime/gl-draw/render-programs.ts#GlRenderPrograms~"a multisampled target is not supported"; src/runtime/gl-draw/texture.ts#GlTextureImpl.constructor~"sampleCount"',
    webgpu: andGap(
      raw('RenderPipeline.draw(pass, …)', 'the host records its own pass with a resolve target'),
      3,
      'a multisampled target cannot be resolved through Frame.pass',
      634,
    ),
    webgl2: refused(
      'Rule 11.11',
      'none: a multisampled target is not supported yet on the WebGL2 tier',
      'the WebGL2 tier draws with one sample for now; a multisampled target is not supported yet (`GlRenderPrograms` of `src/runtime/gl-draw/render-programs.ts`); one sample is the default: omit resolveTarget',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassColorAttachment.clearValue`',
    covers: ['GPURenderPassColorAttachment.clearValue'],
    evidence:
      'src/runtime/runtime.ts#PassTargets.color|FrameImpl.pass~"clearValue: c.clear"; src/runtime/gl-draw/record-pass.ts#recordPass~"clearValue"; src/rhi/webgl2.ts#GlRenderPass.constructor~"clearBufferfv"',
    webgpu: typed('journeys/hdr-target/journey.mjs', 'view, clear, load'),
    webgl2: typed('journeys/hdr-target/journey.mjs', 'view, clear, load'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassColorAttachment.loadOp`',
    covers: ['GPURenderPassColorAttachment.loadOp'],
    evidence:
      'src/runtime/runtime.ts#PassTargets.color|FrameImpl.pass~"loadOp: c.load"; src/runtime/gl-draw/record-pass.ts#recordPass~"loadOp"; src/rhi/webgl2.ts#GlRenderPass.constructor~"loadOp"|blitScreen',
    webgpu: typed('scripts/compile-gate.ts', 'view, clear, load'),
    webgl2: typed('scripts/compile-gate.ts', 'view, clear, load'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassColorAttachment.storeOp`',
    covers: ['GPURenderPassColorAttachment.storeOp'],
    evidence:
      'src/runtime/runtime.ts#PassTargets.color|FrameImpl.pass~"storeOp: c.store" (FrameImpl.pass); src/runtime/program.ts#passOf~"const store = (c[\'store\']" (passOf); src/runtime/program.ts#checkPassFit (checkPassFit)',
    webgpu: typed(
      'journeys/pass-attachments',
      'PassTargets.color store; also src/runtime/runtime.test.ts',
    ),
    webgl2: typed(
      'journeys/pass-attachments',
      'PassTargets.color store, cleared to 0 at pass end; also src/runtime/gl-draw.test.ts',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassDepthStencilAttachment.view`',
    covers: ['GPURenderPassDepthStencilAttachment.view'],
    evidence:
      'src/runtime/runtime.ts#PassTargets.depth|DepthAttachment; src/runtime/program.ts#depthStencilAttachmentOf; src/rhi/webgl2.ts#GlRenderPass.constructor~"depthTex.native"; src/rhi/webgl2.ts#GlRenderPass.constructor~"DEPTH_ATTACHMENT"; src/runtime/gl-draw/record-pass.ts#recordPass~"depthStencilAttachmentOf"',
    webgpu: typed('scripts/compile-gate.ts', 'depth target, clear, load'),
    webgl2: typed('scripts/compile-gate.ts', 'depth target, clear, load'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassDepthStencilAttachment.depthClearValue`',
    covers: ['GPURenderPassDepthStencilAttachment.depthClearValue'],
    evidence:
      'src/runtime/runtime.ts#DepthAspect~"depthClearValue"; src/runtime/program.ts#depthStencilAttachmentOf; src/rhi/webgl2.ts#GlRenderPass.constructor~"depthClearValue"; src/runtime/gl-draw/record-pass.ts#recordPass~"depthStencilAttachmentOf"',
    webgpu: typed('scripts/compile-gate.ts', 'depth target, clear, load'),
    webgl2: typed('scripts/compile-gate.ts', 'depth target, clear, load'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassDepthStencilAttachment.depthLoadOp`',
    covers: ['GPURenderPassDepthStencilAttachment.depthLoadOp'],
    evidence:
      'src/runtime/runtime.ts#DepthAspect~"depthLoadOp"; src/runtime/program.ts#depthStencilAttachmentOf; src/rhi/webgl2.ts#GlRenderPass.constructor~"depthLoadOp"',
    webgpu: typed('scripts/compile-gate.ts', 'depth target, clear, load'),
    webgl2: typed('scripts/compile-gate.ts', 'depth target, clear, load'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassDepthStencilAttachment.depthStoreOp`',
    covers: ['GPURenderPassDepthStencilAttachment.depthStoreOp'],
    evidence:
      'src/runtime/program.ts#depthStencilAttachmentOf (depthStencilAttachmentOf); src/runtime/program.ts#passOf~"((spec[\'store\'] as" (passOf); src/runtime/program.ts#checkPassFit (checkPassFit); src/runtime/runtime.ts#PassTargets.depth (PassTargets); src/runtime/runtime.ts#DepthAspect~"depthStoreOp" (DepthAspect)',
    webgpu: typed(
      'journeys/pass-attachments',
      'DepthAttachment.store; also src/runtime/runtime.test.ts',
    ),
    webgl2: typed(
      'journeys/pass-attachments',
      'DepthAttachment.store, cleared to 0 at pass end; also src/runtime/gl-draw.test.ts',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassDepthStencilAttachment.depthReadOnly`',
    covers: ['GPURenderPassDepthStencilAttachment.depthReadOnly'],
    evidence:
      'src/runtime/program.ts#depthStencilAttachmentOf~"depthReadOnly: true" (depthStencilAttachmentOf); src/runtime/program.ts#passOf~"const readOnly = spec[\'readOnly\'] === true" (passOf); src/runtime/program.ts#checkPassFit (checkPassFit); src/runtime/gl-draw/pass.ts#GlPass.depthReadOnly|GlPass.readsOwnDepth; src/runtime/runtime.ts#PassTargets.depth (PassTargets); src/runtime/runtime.ts#DepthAspect~"depthReadOnly" (DepthAspect)',
    webgpu: typed(
      'journeys/pass-attachments',
      'DepthAttachment.readOnly; also src/runtime/runtime.test.ts',
    ),
    webgl2: andGap(
      typed(
        'journeys/pass-attachments',
        'DepthAttachment.readOnly; also src/runtime/gl-draw.test.ts',
      ),
      1,
      "a texture bound from the pass's own depth attachment is refused on WebGL2 (proposal 0064)",
      632,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassDepthStencilAttachment.stencilClearValue`',
    covers: ['GPURenderPassDepthStencilAttachment.stencilClearValue'],
    evidence:
      'src/runtime/program.ts#depthStencilAttachmentOf (depthStencilAttachmentOf); src/runtime/program.ts#passOf~"clear: stencilReadOnly ? 0" (passOf); src/runtime/program.ts#checkPassFit (checkPassFit); src/runtime/runtime.ts#PassTargets.depth (PassTargets); src/runtime/runtime.ts#StencilAspect~"stencilClearValue" (StencilAspect)',
    webgpu: typed(
      'journeys/pass-attachments',
      'DepthAttachment.stencil.clear; also src/runtime/runtime.test.ts',
    ),
    webgl2: typed(
      'journeys/pass-attachments',
      'DepthAttachment.stencil.clear; also src/runtime/gl-draw.test.ts',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassDepthStencilAttachment.stencilLoadOp`',
    covers: ['GPURenderPassDepthStencilAttachment.stencilLoadOp'],
    evidence:
      'src/runtime/program.ts#depthStencilAttachmentOf (depthStencilAttachmentOf); src/runtime/program.ts#passOf~"((s[\'load\'] as" (passOf); src/runtime/program.ts#checkPassFit (checkPassFit); src/runtime/runtime.ts#PassTargets.depth (PassTargets); src/runtime/runtime.ts#StencilAspect~"stencilLoadOp" (StencilAspect)',
    webgpu: typed(
      'journeys/pass-attachments',
      'DepthAttachment.stencil.load; also src/runtime/runtime.test.ts',
    ),
    webgl2: typed(
      'journeys/pass-attachments',
      'DepthAttachment.stencil.load; also src/runtime/gl-draw.test.ts',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassDepthStencilAttachment.stencilStoreOp`',
    covers: ['GPURenderPassDepthStencilAttachment.stencilStoreOp'],
    evidence:
      'src/runtime/program.ts#depthStencilAttachmentOf (depthStencilAttachmentOf); src/runtime/program.ts#passOf~"((s[\'store\'] as" (passOf); src/runtime/program.ts#checkPassFit (checkPassFit); src/runtime/runtime.ts#PassTargets.depth (PassTargets); src/runtime/runtime.ts#StencilAspect~"stencilStoreOp" (StencilAspect)',
    webgpu: typed(
      'journeys/pass-attachments',
      'DepthAttachment.stencil.store; also src/runtime/runtime.test.ts',
    ),
    webgl2: typed(
      'journeys/pass-attachments',
      'DepthAttachment.stencil.store, cleared to 0 at pass end; also src/runtime/gl-draw.test.ts',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPURenderPassDepthStencilAttachment.stencilReadOnly`',
    covers: ['GPURenderPassDepthStencilAttachment.stencilReadOnly'],
    evidence:
      'src/runtime/program.ts#depthStencilAttachmentOf~"stencilReadOnly: true" (depthStencilAttachmentOf); src/runtime/program.ts#passOf~"const stencilReadOnly = (s[\'readOnly\']" (passOf); src/runtime/program.ts#checkPassFit (checkPassFit); src/runtime/gl-draw/pass.ts#GlPass.stencilReadOnly|GlPass.readsOwnDepth; src/runtime/runtime.ts#PassTargets.depth (PassTargets); src/runtime/runtime.ts#StencilAspect~"stencilReadOnly" (StencilAspect)',
    webgpu: typed(
      'journeys/pass-attachments',
      'DepthAttachment.stencil.readOnly; also src/runtime/runtime.test.ts',
    ),
    webgl2: andGap(
      typed(
        'journeys/pass-attachments',
        'DepthAttachment.stencil.readOnly; also src/runtime/gl-draw.test.ts',
      ),
      1,
      "a texture bound from the pass's own depth attachment is refused on WebGL2 (proposal 0064)",
      632,
    ),
  },
];
