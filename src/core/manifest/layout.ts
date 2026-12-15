import type { StructDecl } from '../ir/nodes.js';
import { typeKey, type ShaderType } from '../ir/types.js';
import { typeLayout } from '../reflect/layout.js';
import type { Layout } from '../host-entry.js';

export const roundUp = (x: number, a: number): number => Math.ceil(x / a) * a;

export function layoutOf(
  t: ShaderType,
  kind: 'std140' | 'std430',
  structs: ReadonlyMap<string, StructDecl>,
  spell: (t: ShaderType) => string = typeKey,
): Layout | { readonly none: string } {
  switch (t.kind) {
    case 'scalar':
      if (t.scalar === 'bool') return { none: 'a bool is not host-shareable' };
      return { k: 's', t: t.scalar };
    case 'atomic':
      return t.elem === 'vec2u' ? { k: 'v', n: 2, t: 'u32' } : { k: 's', t: t.elem };
    case 'vec':
      if (t.elem === 'bool') return { none: `a ${spell(t)} is not host-shareable` };
      return { k: 'v', n: t.n, t: t.elem };
    case 'mat': {
      if (t.elem === 'f64') return { none: `a ${spell(t)} has no host value yet` };
      if (kind === 'std140' && t.rows === 2)
        return { none: `a ${spell(t)} in a uniform has no one layout both targets share` };
      return { k: 'm', c: t.cols, r: t.rows, cs: t.rows === 2 ? 8 : 16 };
    }
    case 'array': {
      const e = layoutOf(t.elem, kind, structs, spell);
      if ('none' in e) return e;
      const el = typeLayout(t.elem, kind, structs);
      let st = roundUp(el.size, el.align);
      if (kind === 'std140') st = roundUp(st, 16);
      return { k: 'a', n: t.size ?? null, st, e };
    }
    case 'struct': {
      const decl = structs.get(t.name);
      if (decl === undefined) return { none: `struct ${t.name} is not declared` };
      const f: (readonly [string, number, Layout])[] = [];
      let cursor = 0;
      for (const field of decl.fields) {
        const fl = layoutOf(field.type, kind, structs, spell);
        if ('none' in fl) return { none: `field ${t.name}.${field.name}: ${fl.none}` };
        const { size, align } = typeLayout(field.type, kind, structs);
        cursor = roundUp(cursor, align);
        f.push([field.name, cursor, fl]);
        cursor += size;
      }
      return { k: 'o', f, sz: typeLayout(t, kind, structs).size };
    }
    // Why: an emulated `f64` is a `vec2<f32>` (hi, lo), and `vecN<f64>` a `DF64VecN` struct of a `hi`
    // and a `lo` plane of `vecN<f32>`, whose `lo` sits at the plane's aligned size.
    case 'f64':
      return { k: 's', t: 'f64' };
    case 'vec64':
      return { k: 'v', n: t.n, t: 'f64', lo: t.n === 2 ? 8 : 16 };
    default:
      return { none: `a ${spell(t)} has no host value` };
  }
}
