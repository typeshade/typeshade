import type { ShaderType, ModuleDecl, BindingDecl, Expr, Stmt } from '../../ir/index.js';
import { texture2dfT, texture2duT, texture2diT, u32T, i32T, f32T } from '../../ir/index.js';
import { mapChildren, mapStmtExpr } from '../../ir/visit.js';
import { UnsupportedFeatureError } from '../../backend.js';
import { wgslLayout } from '../../reflect.js';
import { structHasIntegerLane } from '../../glsl-data-texture.js';

type StructField =
  | { lane: number; kind: 'scalar'; elem: 'f32' | 'u32' | 'i32' }
  | { lane: number; kind: 'vec'; n: number };

interface StructStorage {
  stride: number;
  fields: Map<string, StructField>;
  integer: boolean;
  single: boolean;
}

const SUPPORTED_STORAGE_SHAPES =
  'supported: array<f32>, array<u32>, array<i32>, array<vecN<f32>>, array<vecN<u32>>, array<vecN<i32>>, array<Struct of f32 / u32 / i32 / vecN<f32> fields>';

export function lowerStorageToDataTexture(m: ModuleDecl): ModuleDecl {
  const structsMap = new Map(m.structs.map((s) => [s.name, s]));
  const f32Names = new Set<string>();
  const vecStorage = new Map<string, { n: number; stride: number; elem: 'f32' | 'u32' | 'i32' }>();
  const structStorage = new Map<string, StructStorage>();
  const intStorage = new Map<string, 'u32' | 'i32'>();
  for (const b of m.bindings) {
    if (b.space !== 'storage') continue;
    if (b.access === 'read_write')
      throw new UnsupportedFeatureError(
        `glsl-es300 storage-emul: storage binding '${b.name}' is read_write — the data-texture emulation is read-only (gather); a compute kernel's output lowers via the compute→fragment path instead (declare the kernel { stage: 'compute', portable: true } — X-GIS #1812 — or pass the legacy emitGlslModule({ emulateCompute: true }) opt-in); a storage write here is not supported yet on the WebGL2 tier (Rule 10.5)`,
      );
    if (b.type.kind !== 'array' && b.type.kind !== 'struct')
      throw new UnsupportedFeatureError(
        `glsl-es300 storage-emul: storage binding '${b.name}' is not an array or a struct — ${SUPPORTED_STORAGE_SHAPES}`,
      );
    const single = b.type.kind === 'struct';
    const elem = b.type.kind === 'array' ? b.type.elem : b.type;
    if (elem.kind === 'scalar' && elem.scalar === 'f32') {
      f32Names.add(b.name);
      continue;
    }
    // Why: ES 3.00 §2.1.1 lets an implementation flush any denormal to zero, and small integers are denormal f32 bit patterns, so integer lanes do not go through the R32F texture.
    if (elem.kind === 'scalar' && (elem.scalar === 'u32' || elem.scalar === 'i32')) {
      intStorage.set(b.name, elem.scalar);
      continue;
    }
    if (
      elem.kind === 'vec' &&
      (elem.elem === 'f32' || elem.elem === 'u32' || elem.elem === 'i32')
    ) {
      vecStorage.set(b.name, { n: elem.n, stride: elem.n === 2 ? 2 : 4, elem: elem.elem });
      if (elem.elem !== 'f32') intStorage.set(b.name, elem.elem);
      continue;
    }
    if (elem.kind === 'struct') {
      const sd = structsMap.get(elem.name);
      if (!sd)
        throw new UnsupportedFeatureError(
          `glsl-es300 storage-emul: struct '${elem.name}' for binding '${b.name}' not in module`,
        );
      const layout = wgslLayout(sd, 'std430', structsMap);
      const fields = new Map<string, StructField>();
      for (const f of sd.fields) {
        const fl = layout.fields.find((x) => x.name === f.name)!;
        if (fl.offset % 4 !== 0) continue;
        const lane = fl.offset / 4;
        if (
          f.type.kind === 'scalar' &&
          (f.type.scalar === 'f32' || f.type.scalar === 'u32' || f.type.scalar === 'i32')
        ) {
          fields.set(f.name, { lane, kind: 'scalar', elem: f.type.scalar });
        } else if (f.type.kind === 'vec' && f.type.elem === 'f32') {
          fields.set(f.name, { lane, kind: 'vec', n: f.type.n });
        }
      }
      structStorage.set(b.name, {
        stride: layout.size / 4,
        fields,
        integer: structHasIntegerLane(sd),
        single,
      });
      continue;
    }
    throw new UnsupportedFeatureError(
      `glsl-es300 storage-emul: storage binding '${b.name}' has an unsupported element type — ${SUPPORTED_STORAGE_SHAPES}`,
    );
  }
  if (
    f32Names.size === 0 &&
    vecStorage.size === 0 &&
    structStorage.size === 0 &&
    intStorage.size === 0
  )
    return m;
  const allNames = new Set<string>([
    ...f32Names,
    ...vecStorage.keys(),
    ...structStorage.keys(),
    ...intStorage.keys(),
  ]);
  // Why: a data texture whose internal format does not match its sampler type (R32F, R32UI, R32I) is incomplete, and every texelFetch returns 0 with no error.
  const dataTexT = (name: string): ShaderType => {
    if (structStorage.get(name)?.integer) return texture2duT;
    const e = intStorage.get(name);
    return e === 'u32' ? texture2duT : e === 'i32' ? texture2diT : texture2dfT;
  };
  const bindings = m.bindings.map((b): BindingDecl =>
    allNames.has(b.name) ? { ...b, space: 'uniform', type: dataTexT(b.name) } : b,
  );
  const u32lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });
  const laneIndex = (idx: Expr): Expr => {
    const i = rE(idx);
    if (i.type.kind === 'scalar' && i.type.scalar === 'u32') return i;
    if (i.op === 'lit' && typeof i.value === 'number') return u32lit(i.value);
    return { op: 'construct', type: u32T, args: [i] };
  };
  const fetch = (name: string, lane: Expr): Expr => ({
    op: 'call',
    type: f32T,
    fn: 'storageFetchF32',
    args: [{ op: 'varref', type: texture2dfT, name }, lane],
  });
  const fetchInt = (name: string, lane: Expr): Expr => {
    const u = intStorage.get(name) === 'u32';
    return {
      op: 'call',
      type: u ? u32T : i32T,
      fn: u ? 'storageFetchU32' : 'storageFetchI32',
      args: [{ op: 'varref', type: u ? texture2duT : texture2diT, name }, lane],
    };
  };
  const rE = (e: Expr): Expr => {
    switch (e.op) {
      case 'member': {
        const b = e.base;
        const holder = b.op === 'index' ? b.base : b;
        const ss = holder.op === 'varref' ? structStorage.get(holder.name) : undefined;
        if (holder.op === 'varref' && ss !== undefined && (b.op === 'index') !== ss.single) {
          const name = holder.name;
          const fl = ss.fields.get(e.field);
          if (!fl)
            throw new UnsupportedFeatureError(
              `glsl-es300 storage-emul: field '${e.field}' of storage binding '${name}' — mat / vec<u32> / nested-struct fields not supported (only scalar + vecN<f32> lanes); ${SUPPORTED_STORAGE_SHAPES}`,
            );
          const baseLane: Expr =
            b.op === 'index'
              ? {
                  op: 'binop',
                  type: u32T,
                  bop: '+',
                  a: {
                    op: 'binop',
                    type: u32T,
                    bop: '*',
                    a: laneIndex(b.idx),
                    b: u32lit(ss.stride),
                  },
                  b: u32lit(fl.lane),
                }
              : u32lit(fl.lane);
          const floatLane = (lane: Expr): Expr =>
            ss.integer
              ? {
                  op: 'call',
                  type: f32T,
                  fn: 'bitcastF32',
                  args: [
                    {
                      op: 'call',
                      type: u32T,
                      fn: 'storageFetchU32',
                      args: [{ op: 'varref', type: texture2duT, name }, lane],
                    },
                  ],
                }
              : fetch(name, lane);
          if (fl.kind === 'scalar') {
            if (fl.elem === 'f32') return floatLane(baseLane);
            const u: Expr = {
              op: 'call',
              type: u32T,
              fn: 'storageFetchU32',
              args: [{ op: 'varref', type: texture2duT, name }, baseLane],
            };
            return fl.elem === 'u32' ? u : { op: 'construct', type: i32T, args: [u] };
          }
          const comps: Expr[] = [];
          for (let k = 0; k < fl.n; k++) {
            const lane: Expr =
              k === 0 ? baseLane : { op: 'binop', type: u32T, bop: '+', a: baseLane, b: u32lit(k) };
            comps.push(floatLane(lane));
          }
          return { op: 'construct', type: e.type, args: comps };
        }
        break;
      }
      case 'varref':
        if (structStorage.get(e.name)?.single === true)
          throw new UnsupportedFeatureError(
            `glsl-es300 storage-emul: storage struct '${e.name}' used without a .field access — a whole-struct read has no lane; read one field at a time (e.g. ${e.name}.someField)`,
          );
        break;
      case 'index':
        if (e.base.op === 'varref' && f32Names.has(e.base.name))
          return fetch(e.base.name, rE(e.idx));
        if (e.base.op === 'varref' && intStorage.has(e.base.name) && !vecStorage.has(e.base.name))
          return fetchInt(e.base.name, rE(e.idx));
        if (e.base.op === 'varref' && vecStorage.has(e.base.name)) {
          const vs = vecStorage.get(e.base.name)!;
          const baseLane: Expr = {
            op: 'binop',
            type: u32T,
            bop: '*',
            a: laneIndex(e.idx),
            b: u32lit(vs.stride),
          };
          const comps: Expr[] = [];
          for (let k = 0; k < vs.n; k++) {
            const lane: Expr =
              k === 0 ? baseLane : { op: 'binop', type: u32T, bop: '+', a: baseLane, b: u32lit(k) };
            comps.push(vs.elem === 'f32' ? fetch(e.base.name, lane) : fetchInt(e.base.name, lane));
          }
          return { op: 'construct', type: e.type, args: comps };
        }
        if (e.base.op === 'varref' && structStorage.has(e.base.name))
          throw new UnsupportedFeatureError(
            `glsl-es300 storage-emul: storage struct element '${e.base.name}[i]' used without a .field access — a whole-struct element read has no lane; read one field at a time (e.g. ${e.base.name}[i].someField)`,
          );
        break;
      default:
        break;
    }
    return mapChildren(e, rE);
  };
  const rS = (s: Stmt): Stmt => mapStmtExpr(s, rE);
  return { ...m, bindings, funcs: m.funcs.map((f) => ({ ...f, body: f.body.map(rS) })) };
}
