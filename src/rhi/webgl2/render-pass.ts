import { glUniformBytes } from '../../core/gl-uniform-bytes.js';
import type {
  RhiBindGroup,
  RhiBuffer,
  RhiColorAttachment,
  RhiDepthStencilAttachment,
  RhiRenderPass,
  RhiRenderPassDesc,
  RhiRenderPipeline,
} from '../rhi.js';
import type { GL, GlPassHost, GlTextureKind } from './types.js';
import type { GlState } from './state.js';
import { setState } from './draw-state.js';
import { blitScreen } from './screen-blit.js';
import type { GlPipeline, Slot } from './pipeline.js';
import type { GlBuffer, GlView, GlSampler, GlGroup, GlTexture } from './handles.js';
import { drawWithBaseVertex } from './base-vertex.js';
import { rebasedIndices } from './rebased-indices.js';
import { setFirstInstance } from './first-instance.js';
import { glVertexFormat } from './vertex-format.js';
import { levelSize } from './texture-ops.js';
import { refuseCompressedTarget } from '../compressed/blocks.js';

function bindTexture(gl: GL, unit: number, tex: WebGLTexture, sampler: WebGLSampler): void {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.bindSampler(unit, sampler);
}

function bindView(gl: GL, unit: number, view: GlView, sampler: WebGLSampler): void {
  bindTexture(gl, unit, view.texture.native!, sampler);
  const t = view.texture;
  if (t.fmt === undefined || t.mipLevelCount < 2) return;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, view.baseMipLevel);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, view.baseMipLevel + view.mipLevelCount - 1);
}

interface Attachment {
  readonly tex: WebGLTexture | 'screen';
  readonly kind: GlTextureKind;
  readonly a: RhiColorAttachment;
  readonly level: number;
}

function attachedLevel(view: GlView, role: string): number {
  refuseCompressedTarget(view.texture.format);
  if (view.texture.mipLevelCount > 1 && view.mipLevelCount !== 1)
    throw new TypeError(
      `A ${role} attachment of ${String(view.mipLevelCount)} mip levels is not supported yet on the WebGL2 tier: it renders into one level. Make the view with view({ baseMipLevel, mipLevelCount: 1 }).`,
    );
  return view.baseMipLevel;
}

export class GlRenderPass implements RhiRenderPass {
  readonly #gl: GL;
  readonly #colour: Attachment[];
  readonly #depth: RhiDepthStencilAttachment | undefined;
  readonly #stencil: boolean;
  readonly #host: { viewport: number[]; range: number[]; blend: number[] };
  #pipeline: GlPipeline | undefined;
  readonly #groups: (GlGroup | undefined)[] = [];
  readonly #vertices: (GlBuffer | undefined)[] = [];
  #index: { buffer: GlBuffer; type: number } | undefined;
  #reference = 0;
  #provoking: number | undefined;
  readonly #attached: { texture: GlTexture; level: number }[];

  constructor(
    private readonly device: GlPassHost,
    private readonly s: GlState,
    desc: RhiRenderPassDesc,
  ) {
    const gl = (this.#gl = s.gl);
    this.#colour = desc.colorAttachments.map((a) => {
      const t = (a.view as GlView).texture;
      return {
        tex: t.screen ? 'screen' : t.native!,
        kind: t.fmt?.kind ?? 'float',
        a,
        level: attachedLevel(a.view as GlView, 'colour'),
      };
    });
    const depthLevel =
      desc.depthStencilAttachment === undefined
        ? 0
        : attachedLevel(desc.depthStencilAttachment.view as GlView, 'depth');
    this.#attached = [
      ...desc.colorAttachments.map((a, i) => ({
        texture: (a.view as GlView).texture,
        level: this.#colour[i]!.level,
      })),
      ...(desc.depthStencilAttachment === undefined
        ? []
        : [{ texture: (desc.depthStencilAttachment.view as GlView).texture, level: depthLevel }]),
    ];
    const d = (this.#depth = desc.depthStencilAttachment);
    this.#stencil =
      d !== undefined && (d.stencilReadOnly === true || d.stencilLoadOp !== undefined);
    const depthTex = d === undefined ? undefined : (d.view as GlView).texture;
    const first = this.#colour[0];
    const [w, h] =
      first?.tex === 'screen'
        ? [gl.drawingBufferWidth, gl.drawingBufferHeight]
        : first !== undefined
          ? [
              levelSize((desc.colorAttachments[0]!.view as GlView).texture.width, first.level),
              levelSize((desc.colorAttachments[0]!.view as GlView).texture.height, first.level),
            ]
          : [
              levelSize(depthTex?.width ?? 0, depthLevel),
              levelSize(depthTex?.height ?? 0, depthLevel),
            ];
    const screen = this.#colour.some((c) => c.tex === 'screen') ? s.screen() : undefined;
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo);
    const buffers: number[] = [];
    this.#colour.forEach((c, i) => {
      const tex = c.tex === 'screen' ? screen!.tex : c.tex;
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0 + i,
        gl.TEXTURE_2D,
        tex,
        c.level,
      );
      buffers.push(gl.COLOR_ATTACHMENT0 + i);
    });
    for (let i = this.#colour.length; i < s.maxColorAttachments; i++)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, null, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, null, 0);
    if (depthTex !== undefined)
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        this.#stencil ? gl.DEPTH_STENCIL_ATTACHMENT : gl.DEPTH_ATTACHMENT,
        gl.TEXTURE_2D,
        depthTex.native!,
        depthLevel,
      );
    gl.disable(gl.SCISSOR_TEST);
    this.#colour.forEach((c, i) => {
      if (c.tex === 'screen' && c.a.loadOp === 'load') blitScreen(s, i, 'in');
    });
    this.#host = {
      viewport: Array.from(gl.getParameter(gl.VIEWPORT) as Int32Array),
      range: Array.from(gl.getParameter(gl.DEPTH_RANGE) as Float32Array),
      blend: Array.from(gl.getParameter(gl.BLEND_COLOR) as Float32Array),
    };
    gl.viewport(0, 0, w, h);
    gl.depthRange(0, 1);
    gl.blendColor(0, 0, 0, 0);
    gl.drawBuffers(buffers.length > 0 ? buffers : [gl.NONE]);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.stencilMask(0xffffffff);
    this.#colour.forEach((c, i) => {
      if (c.a.loadOp !== 'clear') return;
      if (c.kind === 'uint') gl.clearBufferuiv(gl.COLOR, i, new Uint32Array(c.a.clearValue));
      else if (c.kind === 'sint') gl.clearBufferiv(gl.COLOR, i, new Int32Array(c.a.clearValue));
      else gl.clearBufferfv(gl.COLOR, i, new Float32Array(c.a.clearValue));
    });
    if (d?.depthLoadOp === 'clear')
      gl.clearBufferfv(gl.DEPTH, 0, new Float32Array([d.depthClearValue ?? 1]));
    if (this.#stencil && d?.stencilLoadOp === 'clear')
      gl.clearBufferiv(gl.STENCIL, 0, new Int32Array([d.stencilClearValue ?? 0]));
  }

  setPipeline(pipeline: RhiRenderPipeline): void {
    this.#pipeline = pipeline as GlPipeline;
    this.#gl.useProgram(this.#pipeline.program);
  }

  setBindGroup(index: number, group: RhiBindGroup): void {
    this.#groups[index] = group as GlGroup;
  }

  setVertexBuffer(slot: number, buffer: RhiBuffer): void {
    this.#vertices[slot] = buffer as GlBuffer;
  }

  setIndexBuffer(buffer: RhiBuffer, format: 'uint16' | 'uint32'): void {
    const gl = this.#gl;
    this.#index = {
      buffer: buffer as GlBuffer,
      type: format === 'uint32' ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    };
  }

  draw(vertexCount: number, instanceCount = 1, firstVertex = 0, firstInstance = 0): void {
    this.#draw(vertexCount, instanceCount, false, firstVertex, firstInstance, 0);
  }

  drawIndexed(
    indexCount: number,
    instanceCount = 1,
    firstIndex = 0,
    baseVertex = 0,
    firstInstance = 0,
  ): void {
    this.#draw(indexCount, instanceCount, true, firstIndex, firstInstance, baseVertex);
  }

  #draw(
    count: number,
    instances: number,
    indexed: boolean,
    first: number,
    firstInstance: number,
    baseVertex: number,
  ): void {
    const gl = this.#gl;
    const p = this.#pipeline;
    if (p === undefined) throw new Error('webgl2: a draw before setPipeline()');
    setFirstInstance(gl, p.firstInstance, firstInstance);
    const ranges = new Map<GlTexture, GlView>();
    p.slots.forEach((slots, g) => this.#bind(slots, this.#groups[g], ranges));
    const index = indexed ? this.#index : undefined;
    if (indexed && index === undefined)
      throw new Error('webgl2: drawIndexed() with no index buffer');
    for (const b of this.#vertices) if (b !== undefined) this.device.upload(b, gl.ARRAY_BUFFER);
    if (index !== undefined) this.device.upload(index.buffer, gl.ELEMENT_ARRAY_BUFFER);
    const ext = this.s.provokingVertex;
    const mode = p.state.mode;
    const flat =
      p.flat && ext === null && (mode === gl.TRIANGLES || mode === gl.TRIANGLE_STRIP)
        ? this.device.firstVertexLast({
            strip: mode === gl.TRIANGLE_STRIP,
            count,
            first,
            baseVertex,
            index,
          })
        : undefined;
    const rebased =
      flat === undefined && index !== undefined && baseVertex !== 0 && this.s.baseVertex === null
        ? rebasedIndices(this.s, { count, first, baseVertex, index })
        : undefined;
    gl.bindVertexArray(p.vao);
    p.buffers.forEach((layout, slot) => {
      const b = this.#vertices[slot];
      if (b === undefined) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, b.native!);
      for (const a of layout.attributes) {
        const f = glVertexFormat(a.format);
        const type = gl[f.type];
        gl.enableVertexAttribArray(a.shaderLocation);
        if (f.integer)
          gl.vertexAttribIPointer(a.shaderLocation, f.size, type, layout.arrayStride, a.offset);
        else
          gl.vertexAttribPointer(
            a.shaderLocation,
            f.size,
            type,
            f.normalized,
            layout.arrayStride,
            a.offset,
          );
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    });
    if (index !== undefined) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index.buffer.native!);
    setState(gl, p.state, this.#reference, this.s.polygonOffsetClamp);
    // Why: WebGPU takes a flat value from the first vertex of a primitive and GLSL ES 3.00 from the last.
    if (p.flat && ext !== null && this.#provoking === undefined) {
      this.#provoking = gl.getParameter(ext.PROVOKING_VERTEX_WEBGL) as number;
      ext.provokingVertexWEBGL(ext.FIRST_VERTEX_CONVENTION_WEBGL);
    }
    if (flat !== undefined) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, flat.native);
      gl.drawElementsInstanced(gl.TRIANGLES, flat.count, gl.UNSIGNED_INT, 0, instances);
    } else if (index === undefined) gl.drawArraysInstanced(mode, first, count, instances);
    else if (baseVertex !== 0)
      drawWithBaseVertex(this.s, mode, instances, { count, first, baseVertex, index }, rebased);
    else {
      const width = index.type === gl.UNSIGNED_INT ? 4 : 2;
      gl.drawElementsInstanced(mode, count, index.type, first * width, instances);
    }
    gl.bindVertexArray(null);
  }

  #refuseFeedback(view: GlView): void {
    for (const a of this.#attached)
      if (
        a.texture === view.texture &&
        a.level >= view.baseMipLevel &&
        a.level < view.baseMipLevel + view.mipLevelCount
      )
        throw new TypeError(
          `A draw samples level ${String(a.level)} of a texture that it renders into: not supported yet on the WebGL2 tier (a feedback loop). Sample a view that leaves out the attached level.`,
        );
  }

  #refuseTwoRanges(view: GlView, ranges: Map<GlTexture, GlView>): void {
    const t = view.texture;
    if (t.fmt === undefined || t.mipLevelCount < 2) return;
    const first = ranges.get(t);
    if (first === undefined) ranges.set(t, view);
    else if (first.baseMipLevel !== view.baseMipLevel || first.mipLevelCount !== view.mipLevelCount)
      throw new TypeError(
        `A draw binds two different level ranges of one texture (levels ${String(first.baseMipLevel)}+${String(first.mipLevelCount)} and ${String(view.baseMipLevel)}+${String(view.mipLevelCount)}): not supported yet on the WebGL2 tier, because one texture has one level range.`,
      );
  }

  #bind(slots: readonly Slot[], group: GlGroup | undefined, ranges: Map<GlTexture, GlView>): void {
    const gl = this.#gl;
    for (const slot of slots) {
      const r = group?.entries.get(slot.binding);
      if (r === undefined) throw new Error(`webgl2: binding ${slot.binding} is not bound`);
      if (slot.kind === 'texture') {
        const view = 'view' in r ? (r.view as GlView) : undefined;
        if (view !== undefined) {
          this.#refuseFeedback(view);
          this.#refuseTwoRanges(view, ranges);
        }
        const sr = slot.sampler === undefined ? undefined : group!.entries.get(slot.sampler);
        const levels = view?.texture.mipLevelCount ?? 1;
        const sampler =
          sr === undefined
            ? this.s.nearest
            : 'sampler' in sr
              ? (sr.sampler as GlSampler).forLevels(levels)
              : ((sr as { native: object }).native as WebGLSampler);
        if (view !== undefined) bindView(gl, slot.unit, view, sampler);
        else bindTexture(gl, slot.unit, (r as { native: WebGLTexture }).native, sampler);
        continue;
      }
      const b = (r as { buffer: RhiBuffer }).buffer as GlBuffer;
      if (slot.kind === 'block') {
        if (b.bytes !== undefined && (b.staleBuffer || b.padded !== slot.minimum)) {
          gl.bindBuffer(gl.UNIFORM_BUFFER, b.native!);
          gl.bufferData(gl.UNIFORM_BUFFER, glUniformBytes(b.bytes, slot.minimum!), gl.STREAM_DRAW);
          gl.bindBuffer(gl.UNIFORM_BUFFER, null);
          b.staleBuffer = false;
          b.padded = slot.minimum!;
        }
        gl.bindBufferBase(gl.UNIFORM_BUFFER, slot.unit, b.native!);
        continue;
      }
      bindTexture(
        gl,
        slot.unit,
        this.device.dataTextureOf(b, (r as { size?: number }).size),
        this.s.nearest,
      );
    }
  }

  setViewport(
    x: number,
    y: number,
    width: number,
    height: number,
    minDepth: number,
    maxDepth: number,
  ): void {
    this.#gl.viewport(x, y, width, height);
    this.#gl.depthRange(minDepth, maxDepth);
  }

  setScissorRect(x: number, y: number, width: number, height: number): void {
    this.#gl.enable(this.#gl.SCISSOR_TEST);
    this.#gl.scissor(x, y, width, height);
  }

  setBlendConstant(color: readonly [number, number, number, number]): void {
    this.#gl.blendColor(color[0], color[1], color[2], color[3]);
  }

  setStencilReference(reference: number): void {
    this.#reference = reference;
  }

  end(): void {
    const gl = this.#gl;
    const s = this.s;
    const d = this.#depth;
    gl.useProgram(null);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.stencilMask(0xffffffff);
    this.#colour.forEach((c, i) => {
      if (c.a.storeOp !== 'discard') return;
      if (c.kind === 'uint') gl.clearBufferuiv(gl.COLOR, i, new Uint32Array(4));
      else if (c.kind === 'sint') gl.clearBufferiv(gl.COLOR, i, new Int32Array(4));
      else gl.clearBufferfv(gl.COLOR, i, new Float32Array(4));
    });
    if (d?.depthStoreOp === 'discard') gl.clearBufferfv(gl.DEPTH, 0, new Float32Array([0]));
    if (this.#stencil && d?.stencilStoreOp === 'discard')
      gl.clearBufferiv(gl.STENCIL, 0, new Int32Array([0]));
    this.#colour.forEach((c, i) => {
      if (c.tex === 'screen') blitScreen(s, i, 'out');
    });
    if (this.#provoking !== undefined) s.provokingVertex!.provokingVertexWEBGL(this.#provoking);
    const host = this.#host;
    gl.viewport(host.viewport[0]!, host.viewport[1]!, host.viewport[2]!, host.viewport[3]!);
    gl.depthRange(host.range[0]!, host.range[1]!);
    gl.blendColor(host.blend[0]!, host.blend[1]!, host.blend[2]!, host.blend[3]!);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
