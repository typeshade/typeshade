import { andGap, gap, na, raw, type Row, typed } from '../model.js';

export const INTROSPECTION_AND_EXTENSIONS_ROWS: readonly Row[] = [
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: 'Object queries and introspection: `isBuffer`, `isTexture`, `getActiveAttrib`, `getAttribLocation`, `getFragDataLocation`, `getIndexedParameter`, `getVertexAttrib`, `getUniformIndices`, `getActiveUniforms`, and the other `is*` and `get*Parameter` queries',
    covers: [
      'webgl:WebGL2RenderingContextBase.getActiveUniforms',
      'webgl:WebGL2RenderingContextBase.getFragDataLocation',
      'webgl:WebGL2RenderingContextBase.getIndexedParameter',
      'webgl:WebGL2RenderingContextBase.getSamplerParameter',
      'webgl:WebGL2RenderingContextBase.getUniformIndices',
      'webgl:WebGL2RenderingContextBase.isQuery',
      'webgl:WebGL2RenderingContextBase.isSampler',
      'webgl:WebGL2RenderingContextBase.isSync',
      'webgl:WebGL2RenderingContextBase.isTransformFeedback',
      'webgl:WebGL2RenderingContextBase.isVertexArray',
      'webgl:WebGLRenderingContextBase.getActiveAttrib',
      'webgl:WebGLRenderingContextBase.getAttachedShaders',
      'webgl:WebGLRenderingContextBase.getAttribLocation',
      'webgl:WebGLRenderingContextBase.getBufferParameter',
      'webgl:WebGLRenderingContextBase.getFramebufferAttachmentParameter',
      'webgl:WebGLRenderingContextBase.getShaderSource',
      'webgl:WebGLRenderingContextBase.getTexParameter',
      'webgl:WebGLRenderingContextBase.getVertexAttrib',
      'webgl:WebGLRenderingContextBase.getVertexAttribOffset',
      'webgl:WebGLRenderingContextBase.isBuffer',
      'webgl:WebGLRenderingContextBase.isFramebuffer',
      'webgl:WebGLRenderingContextBase.isProgram',
      'webgl:WebGLRenderingContextBase.isShader',
      'webgl:WebGLRenderingContextBase.isTexture',
    ],
    evidence:
      'src/rhi/webgl2.ts (no object query outside the shader status checks); src/core/gl-compute.ts#compile~"isProgram" (isProgram)',
    note: 'introspection the manifest replaces (Rule 11.10)',
    webgpu: na('the manifest is the introspection (Rule 11.10)'),
    webgl2: na('the manifest is the introspection (Rule 11.10)'),
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: 'Drawing-buffer size: `drawingBufferWidth`, `drawingBufferHeight`',
    covers: [
      'webgl:WebGLRenderingContextBase.drawingBufferHeight',
      'webgl:WebGLRenderingContextBase.drawingBufferWidth',
    ],
    evidence:
      'docs/use-typeshade-surface.md:7961 (the pass draws into a texture of the drawing buffer\'s size); src/runtime/gl-draw/record-pass.ts#recordPass~"currentTexture"; src/rhi/webgl2.ts#GlState.screen~"drawingBufferWidth"',
    note: 'the host sets the canvas size and configures its canvas context',
    webgpu: raw(
      'createRuntime({ device })',
      'the canvas texture has the size of its canvas; the host configures the context',
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      "the pass draws into a texture of the drawing buffer's size",
    ),
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: '`drawingBufferColorSpace`, `canvas`',
    covers: [
      'webgl:WebGLRenderingContextBase.canvas',
      'webgl:WebGLRenderingContextBase.drawingBufferColorSpace',
    ],
    evidence:
      'src/rhi/webgl2.ts#GlDevice.fromNative~"gl.canvas" (the one read of gl.canvas); docs/use-typeshade-surface.md:7960 (a colour target is the runtime context for its canvas)',
    note: "colour space is the host's; the host makes its canvas and its context",
    webgpu: raw(
      'createRuntime({ device })',
      'GPUCanvasConfiguration.colorSpace: the host configures its canvas context',
    ),
    webgl2: andGap(
      raw(
        'createRuntime({ device })',
        'the host makes its canvas and context and passes the context in',
      ),
      8,
      'the canvas and its colour space have no typed form',
      639,
    ),
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: '`EXT_texture_mirror_clamp_to_edge`',
    covers: ['webgl:EXT_texture_mirror_clamp_to_edge'],
    evidence:
      'src/runtime/resources.ts#SamplerOptions|Sampler; src/runtime/sampler-impl.ts#ADDRESS',
    note: 'WebGPU has no mirror-clamp mode',
    webgpu: na('WebGPU has no mirror-clamp mode'),
    webgl2: gap(11, 'WebGL2-only, no portable meaning; no door yet (Rule 11.16)', 642),
    webgl2Only: { door: 'none' },
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: '`WEBGL_multi_draw`',
    covers: [
      'webgl:WEBGL_multi_draw.multiDrawArraysInstancedWEBGL',
      'webgl:WEBGL_multi_draw.multiDrawArraysWEBGL',
      'webgl:WEBGL_multi_draw.multiDrawElementsInstancedWEBGL',
      'webgl:WEBGL_multi_draw.multiDrawElementsWEBGL',
    ],
    evidence: 'src/runtime/geometry.ts#Geometry (one draw per call, from a Geometry)',
    note: 'WebGPU has no multi-draw; the nearest form is Geometry { indirect }, which draws one record (change 0185)',
    webgpu: gap(
      5,
      'no multi-draw in WebGPU; the nearest form is Geometry { indirect }, which draws one record (change 0185); issue 540 tracks indirect dispatch',
      636,
    ),
    webgl2: gap(
      5,
      'no typed form; the nearest form is Geometry { indirect }, which draws one record (change 0185); issue 540 tracks indirect dispatch',
      636,
    ),
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: '`WEBGL_draw_instanced_base_vertex_base_instance`, `WEBGL_multi_draw_instanced_base_vertex_base_instance`',
    covers: [
      'webgl:WEBGL_draw_instanced_base_vertex_base_instance',
      'webgl:WEBGL_multi_draw_instanced_base_vertex_base_instance',
    ],
    evidence: 'src/runtime/geometry.ts#Geometry',
    note: 'the base vertex of a direct draw uses the extension, then a rebased index buffer (OD-15); the extension is a draft that no CI browser has, so a fake context is the only test of its call',
    webgpu: gap(
      5,
      'a multi-draw has no WebGPU form; the firstInstance of an indirect record is covered by drawIndirect() and needs indirect-first-instance',
      636,
    ),
    webgl2: andGap(
      typed('src/rhi/webgl2-base-vertex.test.ts', 'the extension call on a fake context'),
      5,
      'WEBGL_multi_draw_instanced_base_vertex_base_instance has no caller in src/',
      636,
    ),
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: '`EXT_render_snorm`',
    covers: ['webgl:EXT_render_snorm'],
    evidence:
      'docs/use-typeshade-surface.md:4191-4192 (an rgba8snorm storage target is not supported yet on the WebGL2 tier); docs/use-typeshade-surface.md:7944-7946 (an rgba8snorm texture the entry writes is not supported yet on the WebGL2 tier)',
    note: 'the extension would lift the refusal',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no WebGPU test renders to or stores into rgba8snorm',
      645,
    ),
    webgl2: gap(10, 'the extension would lift the refusal of an rgba8snorm storage target', 641),
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: '`WEBGL_render_shared_exponent` (rgb9e5 render target)',
    covers: ['webgl:WEBGL_render_shared_exponent'],
    evidence:
      'src/rhi/webgl2.ts#NAMED (NAMED does not match rgb9e5ufloat); src/rhi/webgl2.ts#specOf (specOf: no rgb9e5 case); src/runtime/gl-draw/record-pass.ts#recordPass~"a colour target on WebGL2" (a colour target is a runtime Texture or the canvas context)',
    note: 'read, not measured: NAMED does not match rgb9e5ufloat, formatOf has no rgb9e5 case, and the extension is not turned on (`GlState` constructor of `src/rhi/webgl2.ts`)',
    webgpu: andGap(
      typed('src/runtime/runtime.test.ts'),
      14,
      'rg11b10ufloat-renderable as a target is not measured; the feature is not spellable',
      644,
    ),
    webgl2: gap(
      14,
      'not measured; not admitted: formatOf has no rgb9e5 case (`specOf` and `formatOf` of `src/rhi/webgl2.ts`), and a host WebGLTexture is refused as a colour target (`recordPass` of `src/runtime/gl-draw/record-pass.ts`)',
      644,
    ),
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: '`WEBGL_clip_cull_distance`',
    covers: ['webgl:WEBGL_clip_cull_distance'],
    evidence:
      'docs/use-typeshade-surface.md:5837 (clip_distances and its host feature clip-distances)',
    note: 'the extension would lower clip_distances',
    webgpu: typed('src/compiler/ts/builtin-values.test.ts'),
    webgl2: gap(10, 'the extension would lower clip_distances', 641),
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: 'Noperspective and multisample interpolation: `NV_shader_noperspective_interpolation`, `OES_shader_multisample_interpolation`',
    covers: [
      'webgl:NV_shader_noperspective_interpolation',
      'webgl:OES_shader_multisample_interpolation',
    ],
    evidence:
      'docs/use-typeshade-surface.md:6291 (the linear and sample forms of interpolate have no GLSL form)',
    note: '@interpolate(linear) and the sample form of interpolate would lower to these extensions',
    webgpu: typed('src/compiler/ts/entry-io-attributes.test.ts'),
    webgl2: gap(10, 'would lower @interpolate(linear) and @interpolate(…, sample)', 641),
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: '`EXT_conservative_depth`',
    covers: ['webgl:EXT_conservative_depth'],
    evidence:
      'docs/use-typeshade-surface.md:5892-5893 (the conservative-depth mode of frag_depth is refused at the comma)',
    note: 'the conservative depth modes of gl_FragDepth; the WGSL counterpart is wgsl:languageExtensions:fragment_depth (src/core/coverage/wgsl.ts), not established as the same mode',
    webgpu: gap(
      14,
      'to measure: the Tint of the Chromium the compile gate runs refuses @builtin("frag_depth", "less") (docs/use-typeshade-surface.md:5892)',
      644,
    ),
    webgl2: gap(
      14,
      'to measure: the same refusal (docs/use-typeshade-surface.md:5892); no source file names the GLSL depth-mode qualifier',
      644,
    ),
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: '`WEBGL_blend_equation_advanced_coherent` (advanced blend equations, draft)',
    covers: ['webgl:WEBGL_blend_equation_advanced_coherent'],
    evidence:
      'src/core/spec-conformance/fixtures/webgl-extensions.json:429 (draft, webgl2 inherits); node_modules/@webgpu/types/dist/index.d.ts:245 (GPUBlendOperation: add, subtract, reverse-subtract, min, max)',
    note: 'advanced blend equations have no WebGPU form; no use in src/',
    webgpu: na(
      'no WebGPU form: GPUBlendOperation has add, subtract, reverse-subtract, min and max',
    ),
    webgl2: gap(11, 'no spelling; WebGL2-only capability; no door yet (Rule 11.16)', 642),
    webgl2Only: { door: 'none' },
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: '`WEBGL_polygon_mode` (POINT and LINE fill modes)',
    covers: ['webgl:WEBGL_polygon_mode'],
    evidence:
      'src/core/spec-conformance/fixtures/webgl-extensions.json:704 (community-approved, webgl2 inherits); node_modules/@webgpu/types/dist/index.d.ts:1111 (GPUPrimitiveState: topology, no polygon mode)',
    note: 'no use in src/',
    webgpu: na('no WebGPU form: GPUPrimitiveState has no polygon mode'),
    webgl2: gap(11, 'no spelling; WebGL2-only capability; no door yet (Rule 11.16)', 642),
    webgl2Only: { door: 'none' },
  },
  {
    table: 'D',
    kind: 'WebGL2 capability',
    name: '`WEBGL_shader_pixel_local_storage` (draft)',
    covers: ['webgl:WEBGL_shader_pixel_local_storage'],
    evidence:
      'src/core/spec-conformance/fixtures/webgl-extensions.json:748 (draft, webgl2 applies)',
    note: 'no use in src/',
    webgpu: na('no WebGPU form: WebGPU has no pixel local storage'),
    webgl2: gap(11, 'no spelling; WebGL2-only capability; no door yet (Rule 11.16)', 642),
    webgl2Only: { door: 'none' },
  },
];
