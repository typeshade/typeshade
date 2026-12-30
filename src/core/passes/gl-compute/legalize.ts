import type { Expr, ModuleDecl, StructDecl } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { isGlslReserved } from '../../backends/glsl-sanitize.js';
import { CAS_RESULT_STRUCTS } from '../../ir/types.js';
import { member } from './expr.js';
import { wrapsBareUniform } from './uniform-blocks.js';
import { mapFreeRefs } from '../free-refs.js';

export function deepMap(x: unknown, f: (o: Record<string, unknown>) => unknown): unknown {
  if (x === null || typeof x !== 'object') return x;
  if (Array.isArray(x)) return x.map((y) => deepMap(y, f));
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x))
    o[k] = k === 'declRef' || k === 'span' ? v : deepMap(v, f);
  return f(o);
}

export function renameSamplers(m: ModuleDecl, names: ReadonlyMap<string, string>): ModuleDecl {
  if (names.size === 0) return m;
  const renamed = (name: string): string => names.get(name) ?? name;
  return {
    ...m,
    bindings: m.bindings.map((b) => ({ ...b, name: renamed(b.name) })),
    funcs: m.funcs.map((f) =>
      mapFreeRefs(f, (e) => (names.has(e.name) ? { ...e, name: renamed(e.name) } : e)),
    ),
  };
}

export function legalize(m: ModuleDecl, blockNames: ReadonlyMap<string, string>): ModuleDecl {
  const wrapped = new Map<string, ShaderType>();
  const structs: StructDecl[] = [...m.structs];
  const bindings = m.bindings.map((b) => {
    if (!wrapsBareUniform(b)) return b;
    const name = blockNames.get(b.name)!;
    wrapped.set(b.name, b.type);
    structs.push({ name, fields: [{ name: 'v', type: b.type }] });
    return { ...b, type: { kind: 'struct' as const, name } };
  });
  const cas = new Map(CAS_RESULT_STRUCTS.map((c) => [c.name, `_PhCas_${c.name.slice(-3)}`]));
  for (const c of CAS_RESULT_STRUCTS) structs.push({ name: cas.get(c.name)!, fields: c.fields });
  const renamed = new Map<string, Map<string, string>>();
  const fixed = structs.map((s) => {
    const names = new Map<string, string>();
    for (const f of s.fields) if (isGlslReserved(f.name)) names.set(f.name, `_phx_f_${f.name}`);
    if (names.size === 0) return s;
    renamed.set(s.name, names);
    return { ...s, fields: s.fields.map((f) => ({ ...f, name: names.get(f.name) ?? f.name })) };
  });
  const block = (e: Expr & { op: 'varref' }): Expr => {
    const t = wrapped.get(e.name);
    if (t === undefined) return e;
    const base: ShaderType = { kind: 'struct', name: blockNames.get(e.name)! };
    return member({ ...e, type: base }, 'v', t);
  };
  const funcs = m.funcs.map((f) => mapFreeRefs(f, block));
  const out = deepMap({ ...m, structs: fixed, bindings, funcs }, (o) => {
    if (o['kind'] === 'struct' && typeof o['name'] === 'string' && cas.has(o['name'])) {
      return { ...o, name: cas.get(o['name']) };
    }
    if (o['op'] === 'member') {
      const base = o['base'] as Expr;
      const names = base.type.kind === 'struct' ? renamed.get(base.type.name) : undefined;
      const field = o['field'] as string;
      if (names?.has(field)) return { ...o, field: names.get(field) };
    }
    return o;
  }) as ModuleDecl;
  return out;
}
