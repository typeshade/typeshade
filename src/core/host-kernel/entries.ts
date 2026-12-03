import { KERNEL_TREE } from '../kernel-tree.js';
import type { Fp64Flavor } from '../passes/fp64-lower.js';
import type { ComputeEntry, DrawBinding } from '../host-entry.js';
import type { KernelFace, Variant } from '../host-kernel.js';
import type { KernelErrors } from '../check-sites.js';

const recordOf = (errors: KernelErrors | undefined, fn: string): { errors?: KernelErrors } =>
  errors?.entries.includes(fn) === true ? { errors } : {};

/** The compute entries of each loop, built once per kernel, flavor of the emulated double and
 *  WGSL text (a call that passes a held length runs the second, change 0094), since a pipeline is
 *  cached per entry object: the loop's, and the one that folds its partials when it reduces. */
const entries = new WeakMap<KernelFace, Map<string, LoopEntries[]>>();

/** The entries of one loop: its own, the fold of a reduction, the count and scan of a push, and
 *  the range entry of a loop whose range the device holds. */
export interface LoopEntries {
  loop: ComputeEntry;
  range?: ComputeEntry;
  fold?: ComputeEntry;
  count?: ComputeEntry;
  scan?: ComputeEntry;
}

/** What a call runs (change 0094): the function's own WGSL, or, for a call that passes a held
 *  length, the second text when the face has one. Its key names it in the caches of entries. */
export function variantOf(k: KernelFace, held: boolean): Variant & { readonly key: string } {
  const g = k.gpu!;
  if (held && g.held !== undefined) return { ...g.held, key: 'held' };
  return {
    wgsl: g.wgsl,
    ...(g.wgslInteger !== undefined ? { wgslInteger: g.wgslInteger } : {}),
    ...(g.wgslSubgroup !== undefined ? { wgslSubgroup: g.wgslSubgroup } : {}),
    ...(g.wgslSubgroupInteger !== undefined ? { wgslSubgroupInteger: g.wgslSubgroupInteger } : {}),
    args: g.args,
    words: g.words ?? [],
    ...(g.guard !== undefined ? { guard: g.guard } : {}),
    ...(g.errors !== undefined ? { errors: g.errors } : {}),
    key: '',
  };
}

const TREE_PARAMS = [
  'global_invocation_id',
  'num_workgroups',
  'local_invocation_index',
  'workgroup_id',
] as const;

function textOf(v: Variant, integer: boolean, subgroup: boolean): string {
  if (subgroup && v.wgslSubgroup !== undefined)
    return integer && v.wgslSubgroupInteger !== undefined ? v.wgslSubgroupInteger : v.wgslSubgroup;
  return integer ? v.wgslInteger! : v.wgsl;
}

/** The key a text's entries are cached under: the flavor, the variant and the held form. */
function underOf(
  v: Variant & { readonly key: string },
  integer: boolean,
  subgroup: boolean,
): string {
  return `${integer ? 'integer' : 'float'}${subgroup && v.wgslSubgroup !== undefined ? '+subgroup' : ''}${v.key}`;
}

export function entriesOf(
  k: KernelFace,
  flavor: Fp64Flavor,
  held = false,
  subgroup = false,
): LoopEntries[] {
  const g = k.gpu!;
  const v = variantOf(k, held);
  // A module that emulates no `f64` has one WGSL, and the flavor changes nothing (change 0073).
  const integer = flavor === 'integer' && v.wgslInteger !== undefined;
  const text = textOf(v, integer, subgroup);
  const under = underOf(v, integer, subgroup);
  let per = entries.get(k);
  if (per === undefined) entries.set(k, (per = new Map()));
  let es = per.get(under);
  if (es === undefined) {
    es = g.loops.map((loop, j) => {
      const parts = [
        ...(loop.reduce?.vars ?? []).map((v) => v.binding),
        ...(loop.push !== undefined ? [loop.push.binding] : []),
      ];
      // The records of a Map or Set the loop adds to (change 0080), which only it binds, and the
      // keys and values of each one the loops read.
      const records = [
        ...(g.collections ?? []).filter((c) => c.loop === j).map((c) => c.records),
        // A lookup is uploaded before its first reading loop, and bound from it on.
        ...(g.lookups ?? [])
          .filter((l) => l.loop <= j)
          .flatMap((l) => (l.values !== undefined ? [l.keys, l.values] : [l.keys])),
      ];
      // The `_fp64` guard of a module that emulates `f64`, which the runtime binds under the
      // `'float'` flavor; the `'integer'` flavor declares none.
      const guard: DrawBinding[] =
        v.guard === undefined || integer
          ? []
          : [{ name: '_fp64', ...v.guard, space: 'texture', s: 'texture_2d<f32>', guard: true }];
      const entry = (fn: string, bindings: DrawBinding[], tree = false): ComputeEntry => ({
        name: k.name,
        fn,
        wgsl: text,
        wg: tree && loop.reduce === undefined ? [KERNEL_TREE, 1, 1] : [loop.wg, 1, 1],
        params: loop.reduce !== undefined || tree ? TREE_PARAMS : TREE_PARAMS.slice(0, 2),
        bindings: [...bindings, ...guard],
        workgroupZero: {},
        ...recordOf(v.errors, fn),
      });
      // A loop whose range the device holds reads its start and trip count from the trip buffer,
      // and the statements before it may read a pushed array's length word (change 0094).
      const device =
        loop.device !== undefined ? [g.trips!.read, ...v.words.map((w) => w.binding)] : [];
      return {
        loop: entry(loop.entry, [
          v.args,
          ...g.arrays.map((b) => ({ ...b, writes: loop.writes.includes(b.name) })),
          ...records,
          ...parts,
          ...(g.textures ?? []),
          ...device,
        ]),
        ...(loop.device !== undefined
          ? {
              range: {
                ...entry(loop.device.entry, [
                  v.args,
                  ...g.arrays.map((b) => ({ ...b, writes: false })),
                  g.trips!.write,
                  ...v.words.map((w) => w.binding),
                ]),
                wg: [1, 1, 1],
                params: TREE_PARAMS.slice(0, 2),
              },
            }
          : {}),
        ...(loop.reduce !== undefined
          ? { fold: entry(loop.reduce.entry, [v.args, ...parts]) }
          : {}),
        // A loop that pushes counts and scans before it stores (change 0078). Its scan reads the
        // array's length word, and writes the new length into it, when the array has one (change
        // 0094).
        ...(loop.push !== undefined
          ? {
              count: entry(loop.push.count, [
                v.args,
                ...g.arrays.map((b) => ({ ...b, writes: false })),
                ...records.map((b) => ({ ...b, writes: false })),
                ...parts,
                ...(g.textures ?? []),
              ]),
              scan: entry(
                loop.push.scan,
                [
                  v.args,
                  ...parts,
                  ...v.words.filter((w) => w.loops.includes(j)).map((w) => w.binding),
                ],
                true,
              ),
            }
          : {}),
      };
    });
    per.set(under, es);
  }
  return es;
}

/** The entry that runs the stores after the loops (change 0094), built once per kernel and flavor
 *  of the emulated double, as the loops' entries are. It binds the uniform, every array, and the
 *  partials of each loop that reduces, which it reads at the slot its uniform names. */
const finishEntries = new WeakMap<KernelFace, Map<string, ComputeEntry>>();

export function finishOf(
  k: KernelFace,
  flavor: Fp64Flavor,
  held = false,
  subgroup = false,
): ComputeEntry {
  const g = k.gpu!;
  const fin = g.finish!;
  const v = variantOf(k, held);
  const integer = flavor === 'integer' && v.wgslInteger !== undefined;
  const under = underOf(v, integer, subgroup);
  let per = finishEntries.get(k);
  if (per === undefined) finishEntries.set(k, (per = new Map()));
  const had = per.get(under);
  if (had !== undefined) return had;
  const guard: DrawBinding[] =
    v.guard === undefined || integer
      ? []
      : [{ name: '_fp64', ...v.guard, space: 'texture', s: 'texture_2d<f32>', guard: true }];
  const entry: ComputeEntry = {
    name: k.name,
    fn: fin.entry,
    wgsl: textOf(v, integer, subgroup),
    wg: [1, 1, 1],
    params: TREE_PARAMS.slice(0, 2),
    ...recordOf(v.errors, fin.entry),
    bindings: [
      v.args,
      ...g.arrays.map((b) => ({ ...b, writes: fin.writes.includes(b.name) })),
      ...g.loops.flatMap((l) =>
        (l.reduce?.vars ?? []).map((r) => ({ ...r.binding, writes: false })),
      ),
      // The length words, which a store of a pushed array's length reads (change 0094).
      ...v.words.map((w) => w.binding),
      ...guard,
    ],
    workgroupZero: {},
  };
  per.set(under, entry);
  return entry;
}
