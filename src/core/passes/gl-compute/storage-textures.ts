import type { BindingDecl, Expr, FuncDecl, ModuleDecl, StructDecl } from '../../ir/nodes.js';
import {
  boolT,
  f32T,
  i32T,
  storageTexel,
  u32T,
  vec2iT,
  vec2uT,
  vec3iT,
  vec3uT,
  vec4uT,
  type ShaderType,
} from '../../ir/types.js';
import { typeKey } from '../../ir/types.js';
import { namesInModule } from '../fresh-names.js';
import { reachFrom } from '../stage-bindings.js';
import { GlComputeError, type GlStorageTexture } from './constants.js';
import { lit, ref, bin, call, member, index, assign, cmp } from './expr.js';
import { deepMap } from './legalize.js';

export function storageTexturesAsRoots(
  m: ModuleDecl,
  entry: string,
  authoredBindings: ReadonlyMap<string, string>,
): { module: ModuleDecl; storage: GlStorageTexture[] } {
  const decl = m.funcs.find((f) => f.name === entry);
  if (decl === undefined) return { module: m, storage: [] };
  const reach = reachFrom(m, [decl]);
  const textures = m.bindings.filter(
    (b) => reach.bindings.has(b.name) && b.type.kind === 'storage-texture',
  );
  if (textures.length === 0) return { module: m, storage: [] };
  for (const f of m.funcs)
    for (const p of f.params)
      if (p.type.kind === 'storage-texture')
        throw new GlComputeError(
          `it passes the ${typeKey(p.type)} "${p.name}" to the function "${f.name}", and the WebGL2 tier reads a storage texture only by its binding's name`,
        );
  const storage: GlStorageTexture[] = [];
  const sizes: StructDecl[] = [];
  const helpers: FuncDecl[] = [];
  const replaced = new Map<string, BindingDecl[]>();
  const taken = new Set([...namesInModule(m), ...authoredBindings.values()]);
  const fresh = (base: string): string => {
    let name = base;
    while (taken.has(name)) name += '_';
    taken.add(name);
    return name;
  };
  const coordName = fresh('_phx_c');
  const layerName = fresh('_phx_l');
  const valueName = fresh('_phx_v');
  const accessors: { store: string; load: string }[] = [];
  for (const b of textures) {
    const t = b.type as Extract<ShaderType, { kind: 'storage-texture' }>;
    if (t.access !== 'read' && t.format === 'rgba8snorm')
      throw new GlComputeError(
        `it reaches the ${typeKey(t)} "${b.name}", a format that is not supported yet on the WebGL2 tier (Rule 10.5)`,
      );
    const elem = storageTexel(t.format);
    const texelT: ShaderType = { kind: 'vec', n: 4, elem };
    const arrayT: ShaderType = { kind: 'array', elem: texelT };
    const k = storage.length;
    const size = fresh(`_phx_size${String(k)}`);
    const sizeT: ShaderType = { kind: 'struct', name: `_PhSize${String(k)}` };
    const layered = t.dim === '2d-array';
    const coordT = { '2d': vec2iT, '2d-array': vec2iT, '3d': vec3iT }[t.dim];
    const S = (j: number): Expr => member(member(ref(size, sizeT), 's', vec4uT), 'xyzw'[j]!, u32T);
    const c = ref(coordName, coordT);
    const cx = member(c, 'x', i32T);
    const cy = member(c, 'y', i32T);
    const l = ref(layerName, i32T);
    const slice = { '2d': undefined, '2d-array': l, '3d': member(c, 'z', i32T) }[t.dim];
    const toI = (e: Expr): Expr => call('i32', i32T, [e]);
    const toU = (e: Expr): Expr => call('u32', u32T, [e]);
    const and = (a: Expr, b2: Expr): Expr => ({
      op: 'logical',
      type: boolT,
      lop: '&&',
      a,
      b: b2,
    });
    const inside = (v: Expr, n: Expr): Expr =>
      and(cmp('>=', v, lit(0, i32T)), {
        op: 'compare',
        type: boolT,
        cop: '<',
        a: v,
        b: toI(n),
      });
    const at = (x: Expr, y: Expr, z: Expr): Expr =>
      bin('+', bin('*', bin('+', bin('*', z, S(1)), y), S(0)), x);
    const params = [
      { name: coordName, type: coordT },
      ...(layered ? [{ name: layerName, type: i32T }] : []),
    ];
    const channels = /^rgba|^bgra/.test(t.format) ? 4 : /^rg/.test(t.format) ? 2 : 1;
    const one = lit(1, elem === 'f32' ? f32T : elem === 'i32' ? i32T : u32T);
    const zero = lit(0, one.type);
    const v = ref(valueName, texelT);
    const kept: Expr =
      channels === 4
        ? v
        : {
            op: 'construct',
            type: texelT,
            args: [0, 1, 2, 3].map((j) =>
              j < channels ? member(v, 'xyzw'[j]!, one.type) : j === 3 ? one : zero,
            ),
          };
    const clampTo = (e: Expr, n: Expr): Expr =>
      toU(call('clamp', i32T, [e, lit(0, i32T), bin('-', toI(n), lit(1, i32T), i32T)]));
    const store = fresh(`_phx_st${String(k)}`);
    const load = fresh(`_phx_ld${String(k)}`);
    accessors.push({ store, load });
    if (t.access !== 'read')
      helpers.push({
        name: store,
        params: [...params, { name: valueName, type: texelT }],
        ret: { kind: 'void' },
        body: [
          {
            s: 'if',
            arms: [
              {
                cond: [inside(cy, S(1)), ...(slice ? [inside(slice, S(2))] : [])].reduce(
                  and,
                  inside(cx, S(0)),
                ),
                body: [
                  assign(
                    index(
                      ref(b.name, arrayT),
                      at(toU(cx), toU(cy), slice ? toU(slice) : lit(0)),
                      texelT,
                    ),
                    kept,
                  ),
                ],
              },
            ],
          },
        ],
      });
    if (t.access !== 'write')
      helpers.push({
        name: load,
        params,
        ret: texelT,
        body: [
          {
            s: 'return',
            expr: index(
              ref(b.name, arrayT),
              at(clampTo(cx, S(0)), clampTo(cy, S(1)), slice ? clampTo(slice, S(2)) : lit(0)),
              texelT,
            ),
          },
        ],
      });
    replaced.set(b.name, [
      {
        group: b.group,
        binding: b.binding,
        name: b.name,
        space: 'storage',
        access: t.access === 'read' ? 'read' : 'read_write',
        type: arrayT,
      },
      { group: 3, binding: k, name: size, space: 'uniform', type: sizeT },
    ]);
    sizes.push({ name: sizeT.name, fields: [{ name: 's', type: vec4uT }] });
    storage.push({
      name: b.name,
      format: t.format,
      access: t.access,
      ...(t.dim === '2d' ? {} : { dim: t.dim }),
      texel: elem === 'f32' ? 'float' : elem === 'i32' ? 'sint' : 'uint',
      size,
    });
  }
  const isTex = (e: unknown): e is Expr & { op: 'varref'; name: string } =>
    typeof e === 'object' &&
    e !== null &&
    (e as Expr).op === 'varref' &&
    replaced.has((e as { name: string }).name);
  const funcs = m.funcs.map(
    (f) =>
      deepMap(f, (o) => {
        if (o['op'] !== 'call' || !isTex((o['args'] as Expr[])[0])) return o;
        const args = o['args'] as Expr[];
        const name = (args[0] as { name: string }).name;
        const k = storage.findIndex((x) => x.name === name);
        const size = member(
          ref(storage[k]!.size, { kind: 'struct', name: `_PhSize${String(k)}` }),
          's',
          vec4uT,
        );
        const layered = storage[k]!.dim === '2d-array';
        const coord = (e: Expr): Expr => ({
          op: 'construct',
          type: storage[k]!.dim === '3d' ? vec3iT : vec2iT,
          args: [e],
        });
        const rest = layered ? [coord(args[1]!), call('i32', i32T, [args[2]!])] : [coord(args[1]!)];
        switch (o['fn']) {
          case 'textureStore':
            return { ...o, fn: accessors[k]!.store, args: [...rest, args[layered ? 3 : 2]!] };
          case 'textureLoad':
            return { ...o, fn: accessors[k]!.load, args: rest };
          case 'textureDimensions':
            return {
              op: 'construct',
              type: vec2uT,
              args: [member(size, 'x', u32T), member(size, 'y', u32T)],
            };
          case 'textureDimensions3d':
            return {
              op: 'construct',
              type: vec3uT,
              args: [member(size, 'x', u32T), member(size, 'y', u32T), member(size, 'z', u32T)],
            };
          case 'textureNumLayersStorage':
            return member(size, 'z', u32T);
          default:
            throw new GlComputeError(
              `it calls ${String(o['fn'])} on the storage texture "${name}", which is not supported yet on the WebGL2 tier (Rule 11.8)`,
            );
        }
      }) as FuncDecl,
  );
  return {
    module: {
      ...m,
      structs: [...m.structs, ...sizes],
      bindings: m.bindings.flatMap((b) => replaced.get(b.name) ?? [b]),
      funcs: [...helpers, ...funcs],
    },
    storage,
  };
}
