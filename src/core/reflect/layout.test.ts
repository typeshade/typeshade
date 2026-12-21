// Verifies: Rule 6.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import {
  arrayT,
  atomicI32T,
  atomicU32T,
  boolT,
  f32T,
  f64T,
  i32T,
  mat2f64T,
  matT,
  samplerComparisonT,
  samplerT,
  structT,
  texture2dfT,
  u32T,
  vec2bT,
  vec2f64T,
  vec2fT,
  vec2iT,
  vec2uT,
  vec3fT,
  vec3iT,
  vec3uT,
  vec4fT,
  vec4iT,
  vec4uT,
  type ShaderType,
  type StructDecl,
} from '../ir/index.js';
import {
  hasValidLayout,
  typeLayout,
  wgslLayout,
  type FieldLayout,
  type LayoutKind,
  type StructLayout,
} from './layout.js';
import type { FieldShape } from './field-shape.js';

const RULES: readonly LayoutKind[] = ['std140', 'std430'];

const SHAPES: readonly ShaderType[] = [
  f32T,
  i32T,
  u32T,
  vec2fT,
  vec3fT,
  vec4fT,
  vec2iT,
  vec3iT,
  vec4iT,
  vec2uT,
  vec3uT,
  vec4uT,
  ...[2, 3, 4].flatMap((c) => [3, 4].map((r) => matT(c as 2 | 3 | 4, r as 3 | 4))),
  atomicU32T,
  atomicI32T,
  arrayT(f32T, 4),
  arrayT(vec2fT, 3),
  arrayT(vec3fT, 2),
  arrayT(vec4iT, 8),
  arrayT(matT(3, 3), 2),
  arrayT(arrayT(f32T, 3), 2),
  arrayT(structT('Inner'), 3),
  arrayT(f32T),
  arrayT(structT('Inner')),
  structT('Inner'),
  structT('Outer'),
];

const INNER: StructDecl = {
  name: 'Inner',
  fields: [
    { name: 'a', type: f32T },
    { name: 'v', type: vec3fT },
    { name: 'w', type: arrayT(f32T, 3) },
  ],
};
const OUTER: StructDecl = {
  name: 'Outer',
  fields: [
    { name: 'i', type: structT('Inner') },
    { name: 'm', type: matT(3, 4) },
    { name: 'x', type: f32T },
  ],
};
const STRUCTS = new Map([INNER, OUTER].map((s) => [s.name, s]));

interface Placed {
  readonly key: string;
  readonly size: number;
  readonly align: number;
}

const place = (
  shape: FieldShape,
  rule: LayoutKind,
  laid: ReadonlyMap<string, StructLayout>,
): Placed => {
  const roundUp = (x: number, a: number) => Math.ceil(x / a) * a;
  switch (shape.kind) {
    case 'scalar':
      return { key: shape.type, size: 4, align: 4 };
    case 'atomic':
      return { key: `atomic<${shape.type}>`, size: 4, align: 4 };
    case 'vector': {
      const align = shape.size === 2 ? 8 : 16;
      return {
        key: `vec${shape.size}<${shape.type}>`,
        size: shape.size === 3 ? 12 : align,
        align,
      };
    }
    case 'matrix': {
      const column = shape.rows === 2 ? 8 : 16;
      expect(shape.columnStride).toBe(column);
      return {
        key: `mat${shape.columns}x${shape.rows}<f32>`,
        size: shape.columnStride * shape.columns,
        align: column,
      };
    }
    case 'struct': {
      const s = laid.get(shape.name)!;
      return { key: `struct:${shape.name}`, size: s.size, align: s.align };
    }
    case 'array': {
      const el = place(shape.element, rule, laid);
      expect(shape.stride).toBe(
        roundUp(el.size, rule === 'std140' ? Math.max(el.align, 16) : el.align),
      );
      return {
        key: `array<${el.key}${shape.length === null ? '' : `,${shape.length}`}>`,
        size: (shape.length ?? 0) * shape.stride,
        align: rule === 'std140' ? Math.max(el.align, 16) : el.align,
      };
    }
  }
};

const walk = (field: FieldLayout, rule: LayoutKind, laid: ReadonlyMap<string, StructLayout>) => {
  expect(field.shape, `${field.name}: ${field.type}`).toBeDefined();
  const p = place(field.shape!, rule, laid);
  expect({ key: p.key, size: p.size, align: p.align }, `${field.name}: ${field.type}`).toEqual({
    key: field.type,
    size: field.size,
    align: field.align,
  });
};

describe('FieldLayout.shape agrees with size, align and the type key', () => {
  for (const rule of RULES) {
    it(`on every field of the layout corpus under ${rule}`, () => {
      const laid = new Map(
        [INNER, OUTER].map((s) => [s.name, wgslLayout(s, rule, STRUCTS)] as const),
      );
      const fields = SHAPES.map((type, i): StructDecl['fields'][number] => ({
        name: `f${i}`,
        type,
      }));
      const bodies = fields.map((f) =>
        wgslLayout({ name: 'Corpus', fields: [f] }, rule, new Map([...STRUCTS])),
      );
      let walked = 0;
      for (const l of [...laid.values(), ...bodies])
        for (const f of l.fields) {
          walk(f, rule, laid);
          walked += 1;
        }
      expect(walked).toBeGreaterThan(SHAPES.length);
    });
  }

  it('publishes the stride typeLayout computes: 16 for an array of f32 under std140, 4 under std430', () => {
    const stride = (rule: LayoutKind) =>
      wgslLayout({ name: 'S', fields: [{ name: 'a', type: arrayT(f32T, 4) }] }, rule).fields[0]!
        .shape;
    expect(stride('std140')).toEqual({
      kind: 'array',
      length: 4,
      stride: 16,
      element: { kind: 'scalar', type: 'f32' },
    });
    expect(stride('std430')).toEqual({
      kind: 'array',
      length: 4,
      stride: 4,
      element: { kind: 'scalar', type: 'f32' },
    });
  });

  it('gives a runtime-sized array a null length', () => {
    const f = wgslLayout({ name: 'S', fields: [{ name: 'a', type: arrayT(vec4fT) }] }, 'std430')
      .fields[0]!;
    expect(f.shape).toEqual({
      kind: 'array',
      length: null,
      stride: 16,
      element: { kind: 'vector', type: 'f32', size: 4 },
    });
    expect(f.size).toBe(0);
  });

  it('names a nested struct and gives the column stride of a mat3', () => {
    const l = wgslLayout(OUTER, 'std430', STRUCTS);
    expect(l.fields[0]!.shape).toEqual({ kind: 'struct', name: 'Inner' });
    expect(l.fields[1]!.shape).toEqual({ kind: 'matrix', columns: 3, rows: 4, columnStride: 16 });
    const m3 = wgslLayout({ name: 'S', fields: [{ name: 'm', type: matT(3, 3) }] }, 'std430');
    expect(m3.fields[0]!.shape).toEqual({ kind: 'matrix', columns: 3, rows: 3, columnStride: 16 });
  });

  it('gives a field of an emulated-double type no shape, and an array of one none either', () => {
    const l = wgslLayout(
      {
        name: 'S',
        fields: [
          { name: 'd', type: f64T },
          { name: 'v', type: vec2f64T },
          { name: 'm', type: mat2f64T },
          { name: 'xs', type: arrayT(f64T, 2) },
          { name: 'ok', type: f32T },
        ],
      },
      'std430',
    );
    expect(l.fields.map((f) => f.shape !== undefined)).toEqual([false, false, false, false, true]);
  });

  it('gives a bool no shape, as the type key is all it has', () => {
    const l = wgslLayout({ name: 'S', fields: [{ name: 'b', type: boolT }] }, 'std430');
    expect(l.fields[0]!.shape).toBeUndefined();
  });

  it('leaves typeLayout returning the size and the alignment only', () => {
    expect(typeLayout(arrayT(f32T, 4), 'std140', new Map())).toEqual({ size: 64, align: 16 });
  });
});

describe('hasValidLayout', () => {
  const one = (type: ShaderType): StructDecl => ({ name: 'S', fields: [{ name: 'a', type }] });
  const valid = (decl: StructDecl, rule: LayoutKind, extra: StructDecl[] = []) =>
    hasValidLayout(decl, rule, new Map([decl, ...extra].map((s) => [s.name, s])));

  it('refuses a bool and a bool vector under both rules, where wgslLayout gives them four bytes', () => {
    for (const rule of RULES) {
      expect(valid(one(boolT), rule)).toBe(false);
      expect(valid(one(vec2bT), rule)).toBe(false);
      expect(valid(one(arrayT(boolT, 2)), rule)).toBe(false);
      expect(() => wgslLayout(one(boolT), rule)).not.toThrow();
    }
  });

  it('refuses a handle type under both rules, where wgslLayout throws', () => {
    for (const type of [samplerT, samplerComparisonT, texture2dfT])
      for (const rule of RULES) {
        expect(valid(one(type), rule)).toBe(false);
        expect(() => wgslLayout(one(type), rule)).toThrow(/not host-shareable/);
      }
  });

  it('refuses a two-row matrix under std140 only, where wgslLayout throws under std140', () => {
    for (const cols of [2, 3, 4] as const) {
      const decl = one(matT(cols, 2));
      expect(valid(decl, 'std140')).toBe(false);
      expect(valid(decl, 'std430')).toBe(true);
      expect(() => wgslLayout(decl, 'std140')).toThrow(/in std140 is not supported/);
    }
    expect(valid(one(matT(3, 4)), 'std140')).toBe(true);
  });

  it('refuses a runtime-sized array under std140, and takes it as the last field under std430', () => {
    const tail: StructDecl = {
      name: 'S',
      fields: [
        { name: 'n', type: u32T },
        { name: 'xs', type: arrayT(vec4fT) },
      ],
    };
    expect(valid(tail, 'std140')).toBe(false);
    expect(valid(tail, 'std430')).toBe(true);
    expect(() => wgslLayout(tail, 'std140')).not.toThrow();
  });

  it('refuses a runtime-sized array that is not the last field, is nested, or has a runtime-sized element', () => {
    const middle: StructDecl = {
      name: 'S',
      fields: [
        { name: 'xs', type: arrayT(f32T) },
        { name: 'n', type: u32T },
      ],
    };
    expect(valid(middle, 'std430')).toBe(false);
    const inner: StructDecl = { name: 'In', fields: [{ name: 'xs', type: arrayT(f32T) }] };
    const outer: StructDecl = { name: 'S', fields: [{ name: 'i', type: structT('In') }] };
    expect(valid(outer, 'std430', [inner])).toBe(false);
    expect(valid(inner, 'std430')).toBe(true);
    expect(valid(one(arrayT(arrayT(f32T))), 'std430')).toBe(false);
  });

  it('follows a nested struct, and refuses one that is not in the map', () => {
    const inner: StructDecl = { name: 'In', fields: [{ name: 'b', type: boolT }] };
    const outer: StructDecl = { name: 'S', fields: [{ name: 'i', type: structT('In') }] };
    expect(valid(outer, 'std430', [inner])).toBe(false);
    expect(valid(outer, 'std430')).toBe(false);
    expect(valid(outer, 'std430', [{ name: 'In', fields: [{ name: 'a', type: f32T }] }])).toBe(
      true,
    );
  });

  it('takes the host-shareable types and square emulated doubles under both rules', () => {
    for (const rule of RULES)
      for (const type of [f32T, vec3fT, matT(4, 4), f64T, vec2f64T, mat2f64T])
        expect(valid(one(type), rule)).toBe(true);
    expect(valid(one(matT(2, 3, 'f64')), 'std430')).toBe(false);
  });

  it('refuses an atomic under std140 and takes it under std430, directly, nested and in an array', () => {
    const holder: StructDecl = { name: 'H', fields: [{ name: 'n', type: atomicU32T }] };
    for (const decl of [
      one(atomicI32T),
      one(arrayT(atomicU32T, 4)),
      one(structT('H')),
      one(arrayT(structT('H'), 2)),
    ]) {
      expect(valid(decl, 'std140', [holder])).toBe(false);
      expect(valid(decl, 'std430', [holder])).toBe(true);
    }
  });

  it('refuses an array of arrays under std140 only, at any depth and inside a struct or an array', () => {
    const holder: StructDecl = {
      name: 'H',
      fields: [{ name: 'a', type: arrayT(arrayT(f32T, 2), 3) }],
    };
    for (const decl of [
      one(arrayT(arrayT(f32T, 2), 3)),
      one(arrayT(arrayT(vec4fT, 2), 3)),
      one(arrayT(arrayT(arrayT(f32T, 2), 2), 2)),
      one(structT('H')),
      one(arrayT(structT('H'), 2)),
    ]) {
      expect(valid(decl, 'std140', [holder])).toBe(false);
      expect(valid(decl, 'std430', [holder])).toBe(true);
    }
    expect(valid(one(arrayT(vec4fT, 3)), 'std140')).toBe(true);
    expect(
      valid(one(arrayT(structT('In'), 3)), 'std140', [
        { name: 'In', fields: [{ name: 'a', type: f32T }] },
      ]),
    ).toBe(true);
  });

  it('is true for an empty struct', () => {
    expect(valid({ name: 'S', fields: [] }, 'std140')).toBe(true);
  });
});
