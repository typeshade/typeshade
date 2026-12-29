import { pinOverrides, glslOverrideNames } from '../../core/gl-overrides.js';
import { glTablesOf, type GlTables } from '../../core/gl-tables.js';
import type { Layout } from '../../core/host-entry.js';
import {
  glslNameOf,
  layoutFromPack,
  type Pack,
  type PackBinding,
  type PackEntry,
  type PackGlDraw,
  type PackGlVertex,
} from '../../core/manifest-types.js';
import {
  at,
  entryOf,
  planOf,
  type RenderPipeline,
  type RenderPlan,
  type RenderState,
} from '../program.js';
import { STAGE, type RhiBindLayoutEntry, type RhiColorTarget } from '../../rhi/rhi.js';
import { GL_BLEND_FACTOR, GL_BLEND_OPERATION, GL_TOPOLOGY } from '../../rhi/webgl2/draw-state.js';
import { glReadBindings } from '../../rhi/webgl2/pipeline.js';
import type { GlDrawing } from './drawing.js';
import type { Slot, Built } from './pipeline-types.js';
import { GlRenderPipelineImpl } from './render-pipeline.js';

export class GlRenderPrograms {
  readonly #pipelines = new Map<string, Promise<GlRenderPipelineImpl>>();
  readonly #built = new Map<string, Promise<Built>>();
  readonly #bindings: ReadonlyMap<string, PackBinding>;

  constructor(
    readonly d: GlDrawing,
    readonly manifest: Pack,
  ) {
    this.#bindings = new Map(manifest.bindings.map((b) => [b.name, b]));
  }

  render(state: RenderState): Promise<RenderPipeline> {
    const m = this.manifest;
    const vs = entryOf(m, state.vertex, 'vertex');
    const fs =
      state.fragment === null ? undefined : entryOf(m, state.fragment ?? undefined, 'fragment');
    const plan = planOf(m, vs, fs, state);
    const hit = this.#pipelines.get(plan.key);
    if (hit !== undefined) return hit;
    let built = this.#built.get(plan.gpuKey);
    if (built === undefined) {
      built = this.#build(vs, fs, plan);
      this.#built.set(plan.gpuKey, built);
      built.catch(() => this.#built.delete(plan.gpuKey));
    }
    const p = built.then(
      (b) =>
        new GlRenderPipelineImpl(
          this.d,
          vs,
          fs,
          b,
          plan.blendConstant,
          fs?.outputs?.some((o) => o.builtin === 'frag_depth') ?? false,
          plan.depth,
          plan.depth?.stencil?.reference,
          plan.multisample.mask,
          plan.writes,
        ),
    );
    this.#pipelines.set(plan.key, p);
    p.catch(() => this.#pipelines.delete(plan.key));
    return p;
  }

  #build(vs: PackEntry, fs: PackEntry | undefined, plan: RenderPlan): Promise<Built> {
    const gl = glTablesOf(this.manifest);
    if (!(gl instanceof Promise)) return this.#compile(vs, fs, plan, gl);
    gl.catch(() => undefined);
    this.#checkPlan(vs, fs, plan);
    const kept = { ...plan, targets: plan.targets.map(ownTarget) };
    return gl.then((tables) => this.#compile(vs, fs, kept, tables));
  }

  #checkPlan(vs: PackEntry, fs: PackEntry | undefined, plan: RenderPlan): void {
    checkTier(plan, vs, fs, this.d.rhi.caps.hasFeature('EXT_polygon_offset_clamp'));
    checkState(plan, vs, fs);
  }

  #compile(
    vs: PackEntry,
    fs: PackEntry | undefined,
    plan: RenderPlan,
    gl: GlTables,
  ): Promise<Built> {
    const m = this.manifest;
    const rhi = this.d.rhi;
    const v = stageOf(gl?.vertices?.[vs.name], vs);
    const f = fs === undefined ? undefined : stageOf(gl?.draws?.[fs.name], fs);
    checkTier(plan, vs, fs, rhi.caps.hasFeature('EXT_polygon_offset_clamp'));
    const samplers: Record<string, string | null> = { ...v.samplers };
    for (const [texture, sampler] of Object.entries(f?.samplers ?? {})) {
      const previous = samplers[texture];
      if (previous != null && sampler !== null && previous !== sampler)
        throw new TypeError(
          `${prefixOf(vs, fs)}: it samples "${texture}" with "${previous}" and "${sampler}", and a texture with more than one sampler is not supported yet on the WebGL2 tier. Declare the texture twice, one binding per sampler.`,
        );
      samplers[texture] = previous ?? sampler;
    }
    checkState(plan, vs, fs);
    const pin = (src: string): string =>
      plan.constants === undefined ? src : pinOverrides(src, plan.constants, glslOverrideNames(m));
    const { entries, slots } = this.#layout(v as PackGlVertex, f, samplers);
    const layout = rhi.createBindGroupLayout(entries);
    const attributes = vs.vertex;
    return rhi
      .createRenderPipeline({
        label: `the render pipeline of "${vs.name}" and "${fs?.name ?? 'no fragment'}"`,
        layouts: [layout],
        module: rhi.createShaderModule(pin((v as PackGlVertex).vertex)),
        vertex: {
          entryPoint: 'main',
          buffers:
            attributes === undefined
              ? []
              : [
                  {
                    arrayStride: attributes.arrayStride,
                    attributes: attributes.attributes.map((a) => ({
                      shaderLocation: a.location,
                      offset: a.offset,
                      format: a.format,
                    })),
                  },
                ],
        },
        ...(f !== undefined
          ? {
              fragment: {
                entryPoint: 'main',
                targets: plan.targets as readonly RhiColorTarget[],
                module: rhi.createShaderModule(pin((f as PackGlDraw).fragment)),
              },
            }
          : {}),
        primitive: plan.primitive,
        ...(plan.depth !== undefined ? { depthStencil: plan.depth } : {}),
        multisample: plan.multisample,
      })
      .then((pipeline) => {
        const read = new Set(glReadBindings(pipeline)[0]);
        return { pipeline, layout, slots: slots.filter((s) => read.has(s.index)) };
      });
  }

  #layout(
    v: PackGlVertex,
    f: PackGlDraw | undefined,
    samplers: Readonly<Record<string, string | null>>,
  ): { entries: RhiBindLayoutEntry[]; slots: Slot[] } {
    const visibility = STAGE.vertex | STAGE.fragment;
    const blocks = { ...v.blocks, ...f?.blocks };
    const data = [...new Set([...(v.data ?? []), ...(f?.data ?? [])])].sort();
    const entries: RhiBindLayoutEntry[] = [];
    const slots: Slot[] = [];
    const layoutOfBinding = (b: PackBinding): { layout?: Layout } =>
      b.layout !== undefined ? { layout: layoutFromPack(b.layout) } : {};
    for (const name of Object.keys(blocks).sort()) {
      const b = this.#bindings.get(name)!;
      const index = entries.length;
      entries.push({
        binding: index,
        visibility,
        name: blocks[name]!,
        label: name,
        buffer: { type: 'uniform' },
      });
      slots.push({ binding: b, index, kind: 'block', ...layoutOfBinding(b) });
    }
    const textures = Object.keys(samplers).sort();
    const samplerIndex = new Map<string, number>();
    for (const name of textures) {
      const sampler = samplers[name];
      if (sampler != null && !samplerIndex.has(sampler))
        samplerIndex.set(
          sampler,
          entries.length + textures.length + data.length + samplerIndex.size,
        );
    }
    for (const name of textures) {
      const b = this.#bindings.get(name)!;
      const index = entries.length;
      const sampler = samplers[name];
      const paired =
        sampler == null ? undefined : { name: sampler, index: samplerIndex.get(sampler)! };
      entries.push({
        binding: index,
        visibility,
        name: glslNameOf(b),
        label: name,
        ...(paired !== undefined ? { samplerBinding: paired.index } : {}),
        texture: {
          sampleType: 'float',
          viewDimension: b.resource.textureDim === '3d' ? '3d' : '2d',
          multisampled: false,
        },
      });
      slots.push({
        binding: b,
        index,
        kind: 'texture',
        ...(paired !== undefined ? { sampler: paired } : {}),
      });
    }
    for (const name of data) {
      const b = this.#bindings.get(name)!;
      const index = entries.length;
      entries.push({
        binding: index,
        visibility,
        name: glslNameOf(b),
        label: name,
        buffer: { type: 'read-only-storage' },
      });
      slots.push({ binding: b, index, kind: 'data', ...layoutOfBinding(b) });
    }
    for (const [name, index] of samplerIndex)
      entries.push({
        binding: index,
        visibility,
        label: name,
        sampler: { type: 'filtering' },
      });
    return { entries, slots };
  }
}

function stageOf<T>(p: T | { readonly none: string } | undefined, e: PackEntry): T {
  if (p === undefined)
    throw new TypeError(
      `The manifest carries no WebGL2 program for "${e.name}"${at(e)}; pack it again with this version of typeshade.`,
    );
  if (typeof p === 'object' && p !== null && 'none' in p)
    throw new TypeError(
      `"${e.name}"${at(e)} has no WebGL2 program: ${(p as { none: string }).none}.`,
    );
  return p as T;
}

const prefixOf = (vs: PackEntry, fs: PackEntry | undefined): string =>
  `The render pipeline of "${(fs ?? vs).name}"${at(fs ?? vs)}`;

function ownTarget(target: RenderPlan['targets'][number]): RenderPlan['targets'][number] {
  const blend = target.blend as { color?: object; alpha?: object } | undefined;
  if (blend === undefined) return { ...target };
  return { ...target, blend: { color: { ...blend.color }, alpha: { ...blend.alpha } } } as never;
}

function checkTier(
  plan: RenderPlan,
  vs: PackEntry,
  fs: PackEntry | undefined,
  clampExtension: boolean,
): void {
  const prefix = prefixOf(vs, fs);
  if (plan.multisample.count !== 1)
    throw new TypeError(
      `${prefix}: a multisampled target is not supported yet on the WebGL2 tier (Rule 10.5, Rule 11.11).`,
    );
  if (plan.depth !== undefined) refuseBias(prefix, plan.depth, clampExtension);
}

const BIASED_FORMATS: readonly string[] = ['depth24plus', 'depth32float', 'depth24plus-stencil8'];

function refuseBias(
  prefix: string,
  depth: NonNullable<RenderPlan['depth']>,
  clampExtension: boolean,
): void {
  const b = depth.bias;
  const biased = BIASED_FORMATS.includes(depth.format);
  if (b.constant !== 0 && !biased)
    throw new TypeError(
      `${prefix} sets depth.bias.constant on ${depth.format}; the WebGL2 tier takes a bias on depth24plus, depth32float and depth24plus-stencil8 only.`,
    );
  if (b.slopeScale !== 0 && !biased)
    throw new TypeError(
      `${prefix} sets depth.bias.slopeScale to ${b.slopeScale} on ${depth.format}; the WebGL2 tier takes a bias on depth24plus, depth32float and depth24plus-stencil8 only.`,
    );
  if (b.clamp !== 0 && !clampExtension)
    throw new TypeError(
      `${prefix} sets depth.bias.clamp to ${b.clamp}; a non-zero clamp is not supported yet on the WebGL2 tier without EXT_polygon_offset_clamp (Rule 11.11), and this context lacks it.`,
    );
}

interface BlendComponent {
  readonly srcFactor?: string;
  readonly dstFactor?: string;
  readonly operation?: string;
}

function checkState(plan: RenderPlan, vs: PackEntry, fs: PackEntry | undefined): void {
  const where = `The render pipeline of "${(fs ?? vs).name}"`;
  if (GL_TOPOLOGY[plan.primitive.topology] === undefined)
    throw new TypeError(
      `${where}: "${String(plan.primitive.topology)}" is not a topology; WebGPU's are ${Object.keys(GL_TOPOLOGY).join(', ')}.`,
    );
  const targets = plan.targets;
  const first = targets[0];
  for (const t of targets.slice(1))
    if (
      JSON.stringify(t.blend) !== JSON.stringify(first?.blend) ||
      (t.writeMask ?? 15) !== (first?.writeMask ?? 15)
    )
      throw new TypeError(
        `${where}: targets that blend or mask apart are not supported yet on the WebGL2 tier (Rule 11.11); give its targets one blend and one writeMask.`,
      );
  const blend = first?.blend as { color?: BlendComponent; alpha?: BlendComponent } | undefined;
  if (blend === undefined) return;
  for (const [f, d] of [
    [blend.color?.srcFactor, 'one'],
    [blend.alpha?.srcFactor, 'one'],
    [blend.color?.dstFactor, 'zero'],
    [blend.alpha?.dstFactor, 'zero'],
  ] as const)
    if (GL_BLEND_FACTOR[f ?? d] === undefined)
      throw new TypeError(`${where}: "${String(f)}" is not a blend factor.`);
  for (const o of [blend.color?.operation, blend.alpha?.operation])
    if (GL_BLEND_OPERATION[o ?? 'add'] === undefined)
      throw new TypeError(`${where}: "${String(o)}" is not a blend operation.`);
}
