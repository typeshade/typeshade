// Implements: Rule 4.8, Rule 6.8, Rule 11.10 (docs/language-design.md; traced in reqs/).

import { externVarsOf } from '../ir/host-functions.js';
import { withoutKernels } from '../ir/kernels.js';
import { emittedName, inheritSpellings, spellingsOf } from '../spelling-plan.js';
import {
  type ShaderType,
  type ModuleDecl,
  type AddressSpace,
  storageTextureLayoutAccess,
  type BindingDecl,
  typeKey,
  stageOf,
  workgroupShapeOf,
  type WorkgroupShape,
} from '../ir/index.js';
import { entryIo, type IoField } from '../ir/entry-io.js';
import { vertexLayouts } from '../vertex-attributes.js';
import { glslNamesOf, glslSourcesOf, type GlslOfModule } from '../manifest/glsl-entries.js';
import { interpolationOf } from './interpolation.js';
import {
  OPTIONAL_CAPABILITIES,
  requiredCaps,
  requiredLanguageFeatures,
} from '../passes/required-caps.js';
import { bindingStages } from '../passes/stage-bindings.js';
import { sampledTextures } from '../passes/texture-pairs.js';
import { samplerPairsOf } from './sampler-pairs.js';
import { fp64Lower, type Fp64Flavor } from '../passes/fp64-lower.js';
import { consoleBuffer } from '../passes/console-buffer.js';
import { glslDataTextureOf } from '../glsl-data-texture.js';
import { structLayout, type StructLayout } from './layout.js';
import { reflectedStructs } from './structs.js';
import type { ResourceKind, BindEntry, BindGroup } from './bind-entry.js';
import { glslBlockOf } from './glsl-block.js';
import { samplerStateOf } from './sampler-state.js';
import type {
  VertexAttr,
  VertexLayout,
  EntryIoField,
  EntryInfo,
  OverrideInfo,
} from './entry-types.js';
import type { Reflection, ReflectOptions } from './reflection.js';

const hasGlslUniform = (t: ShaderType): boolean =>
  t.kind !== 'sampler' && t.kind !== 'sampler-comparison';

const declaresUniform = (glsl: string, name: string): boolean =>
  new RegExp(`^uniform (?:\\w+ )*?${name};`, 'm').test(glsl);

function glslSpelled(name: string, glsl: ReadonlyMap<string, string>): { emittedGlsl: string } {
  return { emittedGlsl: emittedName(glsl, name) };
}

const ioField =
  (
    members: ReadonlyMap<string, string>,
    varying: boolean,
    glsl: readonly (string | undefined)[] | undefined,
  ) =>
  (f: IoField, i: number): EntryIoField => ({
    name: f.name,
    emitted: emittedName(members, f.name),
    type: typeKey(f.type),
    ...(f.location !== undefined ? { location: f.location } : {}),
    ...(f.builtin !== undefined ? { builtin: f.builtin } : {}),
    ...(varying && f.location !== undefined && f.builtin === undefined
      ? {
          interpolate: interpolationOf(f),
          ...(glsl?.[i] !== undefined ? { emittedGlsl: glsl[i] } : {}),
        }
      : {}),
  });

const resourceKind = (space: AddressSpace, t: ShaderType): ResourceKind =>
  // Why: WebGPU takes `texture`, `storageTexture` and `sampler` as different
  // GPUBindGroupLayoutEntry members, so a host must tell the three kinds apart.
  t.kind === 'texture' || t.kind === 'depth-texture'
    ? 'texture'
    : t.kind === 'storage-texture'
      ? 'storage-texture'
      : t.kind === 'sampler' || t.kind === 'sampler-comparison'
        ? 'sampler'
        : space === 'storage'
          ? 'storage-buffer'
          : 'uniform-buffer';

function bindingsIncludingInjected(
  m: ModuleDecl,
  flavor: Fp64Flavor | undefined,
): { readonly bindings: readonly BindingDecl[]; readonly lowered: ModuleDecl } {
  const lowered = fp64Lower(m, flavor !== undefined ? { flavor } : undefined);
  if (lowered === m) return { bindings: m.bindings, lowered };
  const declared = new Set(m.bindings.map((b) => b.name));
  const injected = lowered.bindings.filter((b) => !declared.has(b.name));
  return {
    bindings: injected.length === 0 ? m.bindings : [...m.bindings, ...injected],
    lowered,
  };
}

export const sampleTypeOf = (
  t: Extract<ShaderType, { kind: 'texture' }>,
  paired: boolean,
): 'float' | 'unfilterable-float' | 'sint' | 'uint' =>
  // Why: no sampler reads a multisampled texture, and WebGPU refuses one laid out 'float' (#414).
  t.elem === 'u32'
    ? 'uint'
    : t.elem === 'i32'
      ? 'sint'
      : paired && t.dim !== '2d-ms'
        ? 'float'
        : 'unfilterable-float';

export function reflectModule(
  m: ModuleDecl,
  opts: ReflectOptions | undefined,
  glsl?: GlslOfModule,
): Reflection {
  const given = m;
  m = inheritSpellings(withoutKernels(m), m);
  const plan = spellingsOf(m);
  if (opts?.console === 'gpu')
    return {
      ...reflectModule(inheritSpellings(consoleBuffer(m).module, m), { ...opts, console: 'cpu' }),
      structs: reflectedStructs(new Map(m.structs.map((s) => [s.name, s])), plan.wgsl),
    };
  const structs = new Map(m.structs.map((s) => [s.name, s]));
  const { bindings: allBindings, lowered } = bindingsIncludingInjected(m, opts?.fp64Flavor);
  const stages = bindingStages(lowered);
  const sampled = sampledTextures(lowered);
  const byGroup = new Map<number, BindEntry[]>();
  for (const b of allBindings) {
    const e: BindEntry = {
      group: b.group,
      binding: b.binding,
      name: b.name,
      emitted: emittedName(plan.wgsl.bindings, b.name),
      ...(hasGlslUniform(b.type) ? glslSpelled(b.name, plan.glsl.bindings) : {}),
      space: b.space,
      ...(b.access ? { access: b.access } : {}),
      resourceKind: resourceKind(b.space, b.type),
      owner: b.owner ?? 'module',
      ...(b.type.kind === 'struct' && b.owner === 'host'
        ? { glslSpelling: b.glsl ?? 'std140-block' }
        : {}),
      ...glslBlockOf(b, plan.glsl),
      ...(b.type.kind === 'struct' ? { structName: b.type.name } : {}),
      ...(b.type.kind === 'struct'
        ? { structEmitted: emittedName(plan.wgsl.structs, b.type.name) }
        : {}),
      ...(b.type.kind === 'texture'
        ? {
            textureDim: b.type.dim,
            textureElem: b.type.elem,
            sampleType: sampleTypeOf(b.type, sampled === undefined || sampled.has(b.name)),
          }
        : {}),
      ...(b.type.kind === 'depth-texture'
        ? { textureDim: b.type.dim, textureDepth: true, sampleType: 'depth' as const }
        : {}),
      ...(b.type.kind === 'sampler-comparison' ? { samplerComparison: true } : {}),
      ...(b.declaration?.format !== undefined &&
      (b.type.kind === 'texture' || b.type.kind === 'depth-texture')
        ? { textureFormat: b.declaration.format }
        : {}),
      ...(b.declaration !== undefined &&
      (b.type.kind === 'sampler' || b.type.kind === 'sampler-comparison')
        ? { samplerState: samplerStateOf(b.declaration) }
        : {}),
      ...(b.type.kind === 'storage-texture'
        ? {
            textureDim: b.type.dim,
            storageFormat: b.type.format,
            storageAccess: storageTextureLayoutAccess(b.type.access),
          }
        : {}),
      ...(b.space === 'storage' && glslDataTextureOf(b.type, structs) !== undefined
        ? { glslDataTexture: glslDataTextureOf(b.type, structs)! }
        : {}),
      stages: stages.get(b.name) ?? [],
    };
    (byGroup.get(b.group) ?? byGroup.set(b.group, []).get(b.group)!).push(e);
  }
  const bindGroups: BindGroup[] = [...byGroup.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([group, entries]) => ({ group, entries: entries.sort((a, b) => a.binding - b.binding) }));

  const uniforms: StructLayout[] = [];
  const storage: StructLayout[] = [];
  for (const b of allBindings) {
    if (b.type.kind !== 'struct') continue;
    const s = structs.get(b.type.name);
    if (!s) continue;
    if (b.space === 'uniform') uniforms.push(structLayout(s, 'std140', structs, plan.wgsl));
    else storage.push(structLayout(s, 'std430', structs, plan.wgsl));
  }

  const glslSources =
    glsl ??
    glslSourcesOf(
      given,
      opts?.fp64Flavor !== undefined ? { fp64Flavor: opts.fp64Flavor } : undefined,
      false,
    );
  const glslNames = glslNamesOf(glslSources);
  const entries: EntryInfo[] = [];
  for (const f of m.funcs) {
    const stage = stageOf(f);
    if (!stage) continue;
    const io = entryIo(f, structs);
    const shape: WorkgroupShape | undefined =
      stage === 'compute' ? (workgroupShapeOf(f) ?? [64, 1, 1]) : undefined;
    entries.push({
      name: f.name,
      emitted: emittedName(plan.wgsl.entries, f.name),
      stage,
      ...(shape !== undefined ? { workgroupSize: shape[0], workgroupShape: shape } : {}),
      ...(f.workgroupSizeOverrides !== undefined
        ? { workgroupSizeOverrides: f.workgroupSizeOverrides }
        : {}),
      inputs: f.params.map((p) => typeKey(p.type)),
      output: typeKey(f.ret),
      ...(f.portable === true ? { portable: true as const } : {}),
      io: {
        inputs: io.inputs.map(
          ioField(
            plan.wgsl.members,
            stage === 'fragment',
            stage === 'fragment' ? glslNames.get(f.name)?.varyings : undefined,
          ),
        ),
        outputs: io.outputs.map(
          ioField(
            plan.wgsl.members,
            stage === 'vertex',
            stage === 'vertex' ? glslNames.get(f.name)?.varyings : undefined,
          ),
        ),
      },
    });
  }

  const overrides: OverrideInfo[] = (m.overrides ?? []).map((o) => ({
    name: o.name,
    emitted: emittedName(plan.wgsl.overrides, o.name),
    ...glslSpelled(o.name, plan.glsl.overrides),
    type: typeKey(o.type),
    default: o.default,
  }));

  const textureGlsl = new Map(
    [...byGroup.values()]
      .flat()
      .flatMap((e) =>
        e.resourceKind === 'texture' && e.emittedGlsl !== undefined
          ? [[e.name, e.emittedGlsl] as const]
          : [],
      ),
  );
  const { pairs: samplerPairs, unknown: pairsUnknown } = samplerPairsOf(
    lowered,
    (entry, texture) => {
      const name = textureGlsl.get(texture);
      if (entry === undefined || name === undefined) return name;
      const text = glslSources.entries.get(entry)?.text;
      return typeof text === 'string' && declaresUniform(text, name) ? name : undefined;
    },
  );

  const caps = requiredCaps(m).sort();
  const requiredFeatures = caps.filter((c) => !OPTIONAL_CAPABILITIES.has(c));
  const optionalFeatures = caps.filter((c) => OPTIONAL_CAPABILITIES.has(c));
  const firstLayout = [...vertexLayouts(m, glslNames)][0]?.[1];
  const vertex: VertexLayout | undefined =
    firstLayout === undefined
      ? undefined
      : {
          attributes: firstLayout.attributes.map((a): VertexAttr => ({
            name: a.name,
            emitted: a.emitted,
            ...(a.emittedGlsl !== undefined ? { emittedGlsl: a.emittedGlsl } : {}),
            location: a.location,
            type: a.type,
            offset: a.offset,
          })),
          arrayStride: firstLayout.arrayStride,
        };

  return {
    bindGroups,
    uniforms,
    storage,
    structs: reflectedStructs(structs, plan.wgsl),
    ...(vertex ? { vertex } : {}),
    entries,
    overrides,
    samplerPairs,
    ...(pairsUnknown ? { pairsUnknown: true as const } : {}),
    requiredFeatures,
    optionalFeatures,
    requiredLanguageFeatures: requiredLanguageFeatures(m),
    requires: externVarsOf(m).map((e) => ({
      name: e.name,
      type: typeKey(e.type),
      wgsl: e.spelling?.wgsl ?? e.name,
      glsl: e.spelling?.glsl ?? e.name,
      ...(e.stage ? { stage: e.stage } : {}),
    })),
  };
}
