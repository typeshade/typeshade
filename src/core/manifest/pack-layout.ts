import type { Layout } from '../host-entry.js';
import type { PackLayout } from '../manifest-types.js';

export function packLayout(l: Layout): PackLayout {
  switch (l.k) {
    case 's':
      return { kind: 'scalar', type: l.t };
    case 'v':
      return { kind: 'vector', size: l.n, type: l.t, ...(l.lo !== undefined ? { lo: l.lo } : {}) };
    case 'm':
      return { kind: 'matrix', columns: l.c, rows: l.r, columnStride: l.cs };
    case 'a':
      return { kind: 'array', length: l.n, stride: l.st, element: packLayout(l.e) };
    case 'o':
      return {
        kind: 'struct',
        size: l.sz,
        fields: l.f.map(([name, offset, fl]) => ({ name, offset, layout: packLayout(fl) })),
      };
  }
}

export function layoutFromPack(l: PackLayout): Layout {
  switch (l.kind) {
    case 'scalar':
      return { k: 's', t: l.type };
    case 'vector':
      return { k: 'v', n: l.size, t: l.type, ...(l.lo !== undefined ? { lo: l.lo } : {}) };
    case 'matrix':
      return { k: 'm', c: l.columns, r: l.rows, cs: l.columnStride };
    case 'array':
      return { k: 'a', n: l.length, st: l.stride, e: layoutFromPack(l.element) };
    case 'struct':
      return {
        k: 'o',
        sz: l.size,
        f: l.fields.map((f) => [f.name, f.offset, layoutFromPack(f.layout)] as const),
      };
  }
}
