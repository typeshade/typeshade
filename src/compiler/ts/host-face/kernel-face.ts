import { emitModule } from '../../../core/backends/wgsl.js';
import type { EntryBinding, HandleBinding } from '../../../core/host-entry.js';
import type { KernelFace, KernelLoop, KernelParam } from '../../../core/host-kernel.js';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { kernelParams, withArgsFields } from './kernel-params.js';
import { lowerKernelFor, planFlags } from './made.js';
import { layoutOf } from '../../../core/manifest.js';
import { projectKernelInputs } from '../../../core/passes/kernel-project.js';
import { proveKernels } from '../../../core/passes/parallel-loop.js';
import { kernelGl } from './kernel-gl.js';
import { authorTypeText } from '../context.js';
import type { HostExport } from '../host-face-contracts.js';
import { hostTypeOf } from '../host-types.js';
import { pushedParams } from '../lower/kernel-push.js';
import type { FaceCtx } from './context.js';
import { guardOf } from './guard.js';
import { spell } from './spell.js';
import { wordBinding, wordBindings, heldVariant } from './kernel-words.js';
import { dispatched } from './kernel-facts.js';
import { never } from './never-export.js';
import { STORAGE_ACCESS } from './entry-vocabulary.js';
import { fuseRecord } from './kernel-fuse.js';

export function kernelFace(name: string, f: FuncDecl, c: FaceCtx): HostExport {
  const m = c.entry.module;
  const pushedArrays = pushedParams(f.body);
  const params = kernelParams(name, f, c, pushedArrays);
  if (!Array.isArray(params)) return params;
  const result = hostTypeOf(f.ret, c.structs);
  if ('none' in result) return never(name, `its result: ${result.none}`);
  const face: KernelFace = { name, fn: f.name, params, result };
  const proof = proveKernels(m).find((p) => p.fn === f.name);
  const plan =
    proof === undefined
      ? { noGpu: 'it was not proved' }
      : lowerKernelFor(f, m, proof, { reservedNames: c.hostNames });
  if ('noGpu' in plan)
    return { kind: 'kernel', name, face: { ...face, noGpu: plan.noGpu }, ranges: [] };
  let wgsl: string;
  let wgslInteger: string | undefined;
  let wgslSubgroup: string | undefined;
  let wgslSubgroupInteger: string | undefined;
  try {
    wgsl = emitModule(plan.module);
    wgslInteger =
      guardOf(wgsl).guard !== undefined
        ? emitModule(plan.module, { fp64Flavor: 'integer' })
        : undefined;
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return {
      kind: 'kernel',
      name,
      face: { ...face, noGpu: `its WGSL did not emit: ${why}` },
      ranges: [],
    };
  }
  if (plan.subgroupModule !== undefined) {
    try {
      wgslSubgroup = emitModule(plan.subgroupModule);
      if (wgslInteger !== undefined)
        wgslSubgroupInteger = emitModule(plan.subgroupModule, { fp64Flavor: 'integer' });
    } catch {
      wgslSubgroup = undefined;
      wgslSubgroupInteger = undefined;
    }
  }
  const structs = new Map(plan.module.structs.map((x) => [x.name, x]));
  const argsLayout = layoutOf(
    { kind: 'struct', name: plan.argsStruct },
    'std140',
    structs,
    authorTypeText,
  );
  if ('none' in argsLayout)
    return { kind: 'kernel', name, face: { ...face, noGpu: argsLayout.none }, ranges: [] };
  const partNames = new Set([
    ...(plan.errorSlot === undefined ? [] : [plan.errorSlot]),
    ...plan.loops.flatMap((l) => (l.reduce?.vars ?? []).map((v) => v.binding)),
    ...plan.loops.flatMap((l) => (l.push !== undefined ? [l.push.binding] : [])),
    ...(plan.words ?? []).map((w) => w.binding),
    ...(plan.trips !== undefined ? [plan.trips.write, plan.trips.read] : []),
  ]);
  const handle = (t: ShaderType): boolean => t.kind === 'texture' || t.kind === 'storage-texture';
  const arrays = plan.module.bindings.filter(
    (b) => b.name !== plan.argsBinding && !partNames.has(b.name) && !handle(b.type),
  );
  const authored = new Map([...plan.bindingNames].map(([name, emitted]) => [emitted, name]));
  const loops: KernelLoop[] = [];
  for (const plain of plan.loops) {
    const l = dispatched(plain);
    if (l.push !== undefined) {
      const b = plan.module.bindings.find((x) => x.name === l.push!.binding)!;
      const layout = layoutOf(b.type, 'std430', structs, authorTypeText);
      if ('none' in layout)
        return { kind: 'kernel', name, face: { ...face, noGpu: layout.none }, ranges: [] };
      loops.push({
        ...(l as Omit<KernelLoop, 'push' | 'reduce'>),
        push: {
          count: l.push.count,
          scan: l.push.scan,
          binding: {
            name: b.name,
            group: b.group,
            binding: b.binding,
            space: 'storage',
            writes: true,
            rw: true,
            layout,
            s: spell(b.type),
          },
        },
      });
      continue;
    }
    if (l.reduce === undefined) {
      loops.push(l as Omit<KernelLoop, 'push' | 'reduce'>);
      continue;
    }
    const vars: NonNullable<KernelLoop['reduce']>['vars'][number][] = [];
    for (const v of l.reduce.vars) {
      const b = plan.module.bindings.find((x) => x.name === v.binding)!;
      const layout = layoutOf(b.type, 'std430', structs, authorTypeText);
      if ('none' in layout)
        return { kind: 'kernel', name, face: { ...face, noGpu: layout.none }, ranges: [] };
      const t = v.type;
      vars.push({
        name: v.name,
        op: v.op,
        scalar: (t.kind === 'f64' || t.kind === 'vec64'
          ? 'f64'
          : t.kind === 'vec'
            ? t.elem
            : (t as { scalar: string }).scalar) as 'f32',
        n: t.kind === 'vec' || t.kind === 'vec64' ? t.n : 1,
        binding: {
          name: b.name,
          group: b.group,
          binding: b.binding,
          space: 'storage',
          writes: true,
          rw: true,
          layout,
          s: spell(b.type),
        },
      });
    }
    loops.push({ ...(l as Omit<typeof l, 'push'>), reduce: { entry: l.reduce.entry, vars } });
  }
  const recordNames = new Set((plan.collections ?? []).map((c) => c.records));
  const collections: NonNullable<NonNullable<KernelFace['gpu']>['collections']>[number][] = [];
  for (const c of plan.collections ?? []) {
    const b = arrays.find((x) => x.name === c.records)!;
    const layout = layoutOf(b.type, 'std430', structs, authorTypeText);
    if ('none' in layout)
      return { kind: 'kernel', name, face: { ...face, noGpu: layout.none }, ranges: [] };
    collections.push({
      param: c.param,
      records: {
        name: b.name,
        group: b.group,
        binding: b.binding,
        space: 'storage',
        writes: true,
        rw: true,
        layout,
        s: spell(b.type),
      },
      loop: c.loop,
      perIteration: c.perIteration,
    });
  }
  const binding = (name: string): EntryBinding | { none: string } => {
    const b = arrays.find((x) => x.name === name)!;
    const layout = layoutOf(b.type, 'std430', structs, authorTypeText);
    if ('none' in layout) return layout;
    return {
      name: b.name,
      group: b.group,
      binding: b.binding,
      space: 'storage',
      writes: false,
      layout,
      s: spell(b.type),
    };
  };
  const lookups: NonNullable<NonNullable<KernelFace['gpu']>['lookups']>[number][] = [];
  for (const l of plan.lookups ?? []) {
    const keys = binding(l.keys);
    if ('none' in keys)
      return { kind: 'kernel', name, face: { ...face, noGpu: keys.none }, ranges: [] };
    recordNames.add(l.keys);
    let values: EntryBinding | undefined;
    if (l.values !== undefined) {
      const v = binding(l.values);
      if ('none' in v)
        return { kind: 'kernel', name, face: { ...face, noGpu: v.none }, ranges: [] };
      recordNames.add(l.values);
      values = v;
    }
    lookups.push({
      param: l.param,
      keys,
      ...(values !== undefined ? { values } : {}),
      loop: l.loop,
    });
  }
  const collected = params.find((p) => p.k === 'collection');
  const textured = params.some((p) => p.k === 'texture');
  const pushing = plan.loops.findIndex((l) => l.push !== undefined);
  const gl: ReturnType<typeof kernelGl> =
    plan.errors !== undefined
      ? {
          noWebgl2:
            'it reaches an unproved "as" cast, which is not supported yet on the WebGL2 tier for a kernel function (change 0161)',
        }
      : textured
        ? { noWebgl2: 'it takes a texture, which the WebGL2 tier does not bind yet (change 0077)' }
        : collected !== undefined
          ? {
              noWebgl2: `it takes the Map or Set "${collected.name}", which is not supported yet on the WebGL2 tier (Rule 11.8, change 0080)`,
            }
          : pushing >= 0
            ? {
                noWebgl2: `loop ${pushing + 1} pushes onto an array, which is not supported yet on the WebGL2 tier (Rule 11.8, change 0078)`,
              }
            : kernelGl(f, m, proof!, params);
  const projectedModule =
    collected === undefined && pushing < 0 && plan.trips === undefined && plan.errors === undefined
      ? projectKernelInputs(plan, f)
      : undefined;
  const projectedSubgroup =
    projectedModule === undefined || plan.subgroupModule === undefined
      ? undefined
      : projectKernelInputs({ ...plan, module: plan.subgroupModule }, f);
  const projected =
    projectedModule === undefined
      ? undefined
      : {
          wgsl: emitModule(projectedModule),
          ...(wgslInteger !== undefined
            ? { wgslInteger: emitModule(projectedModule, { fp64Flavor: 'integer' }) }
            : {}),
          ...(projectedSubgroup !== undefined
            ? {
                wgslSubgroup: emitModule(projectedSubgroup),
                ...(wgslInteger !== undefined
                  ? {
                      wgslSubgroupInteger: emitModule(projectedSubgroup, { fp64Flavor: 'integer' }),
                    }
                  : {}),
              }
            : {}),
          arrays: arrays
            .filter((b) => !recordNames.has(b.name))
            .map((b): EntryBinding => {
              const name = authored.get(b.name) ?? b.name;
              const p = params.find((x) => x.name === name) as KernelParam & { k: 'array' };
              const binding = projectedModule.bindings.find((x) => x.name === b.name)!;
              const layout = layoutOf(
                binding.type,
                'std430',
                new Map(projectedModule.structs.map((s) => [s.name, s])),
                authorTypeText,
              );
              if ('none' in layout) throw new Error(layout.none);
              return {
                name,
                group: b.group,
                binding: b.binding,
                space: 'storage',
                writes: p.writes,
                ...(b.access === 'read_write' ? { rw: true as const } : {}),
                layout,
                s: p.s,
              };
            }),
        };
  const words = wordBindings(plan, structs);
  if ('none' in words)
    return { kind: 'kernel', name, face: { ...face, noGpu: words.none }, ranges: [] };
  const trips =
    plan.trips === undefined
      ? undefined
      : {
          write: wordBinding(plan, structs, plan.trips.write, true),
          read: wordBinding(plan, structs, plan.trips.read, false),
        };
  const held =
    collected === undefined && words.length < pushedArrays.size
      ? heldVariant(f, m, proof!)
      : undefined;
  return {
    kind: 'kernel',
    name,
    face: {
      ...face,
      params: withArgsFields(params, plan.scalarFields),
      ...('noWebgl2' in gl ? { noWebgl2: gl.noWebgl2 } : { gl }),
      ...(c.fuse !== undefined &&
      !textured &&
      pushing < 0 &&
      collected === undefined &&
      plan.finish === undefined &&
      plan.trips === undefined &&
      plan.errors === undefined
        ? { fuse: fuseRecord(f, plan, proof!, c.fuse.origin) }
        : {}),
      gpu: {
        wgsl,
        ...planFlags(plan),
        ...(projected !== undefined ? { projected } : {}),
        ...(wgslInteger !== undefined ? { wgslInteger } : {}),
        ...(wgslSubgroup !== undefined ? { wgslSubgroup } : {}),
        ...(wgslSubgroupInteger !== undefined ? { wgslSubgroupInteger } : {}),
        args: {
          name: plan.argsBinding,
          group: 0,
          binding: 0,
          space: 'uniform',
          writes: false,
          layout: argsLayout,
          s: plan.argsStruct,
        },
        arrays: arrays
          .filter((b) => !recordNames.has(b.name))
          .map((b) => {
            const name = authored.get(b.name) ?? b.name;
            const p = params.find((x) => x.name === name) as KernelParam & { k: 'array' };
            return {
              name,
              group: b.group,
              binding: b.binding,
              space: 'storage' as const,
              writes: p.writes,
              ...(b.access === 'read_write' ? { rw: true as const } : {}),
              layout: p.layout,
              s: p.s,
            };
          }),
        ...(textured
          ? {
              textures: plan.module.bindings
                .filter((b) => handle(b.type))
                .map((b): HandleBinding => {
                  const name = authored.get(b.name) ?? b.name;
                  const t = b.type;
                  return {
                    name,
                    group: b.group,
                    binding: b.binding,
                    space: t.kind === 'storage-texture' ? 'storage-texture' : 'texture',
                    s: spell(t),
                    ...(t.kind === 'storage-texture'
                      ? { storage: { format: t.format, access: STORAGE_ACCESS[t.access] } }
                      : {}),
                  };
                }),
            }
          : {}),
        loops,
        ...(plan.tail !== undefined ? { tail: plan.tail } : {}),
        ...(plan.finish !== undefined ? { finish: plan.finish } : {}),
        ...(words.length > 0 ? { words } : {}),
        ...(trips !== undefined ? { trips } : {}),
        ...(held !== undefined ? { held } : {}),
        ...(collections.length > 0 ? { collections } : {}),
        ...(lookups.length > 0 ? { lookups } : {}),
        ...guardOf(wgsl),
      },
    },
    ranges: plan.ranges,
  };
}
