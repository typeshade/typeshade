import type { Expr, FuncDecl, StructDecl, StructField } from '../../ir/index.js';
import { shownNameOf } from '../../ir/shown-name.js';
import { ioAttrOf, retIoAttrOf } from '../../ir/entry-io.js';
import { u32T } from '../../ir/types.js';
import { UnsupportedFeatureError } from '../../backend.js';
import type { FreeNames } from './names.js';
import { markMade } from '../../ir/made.js';

export const ERROR_LOCATION = 1;

export interface FragmentOutput {
  readonly helper: FuncDecl;
  readonly entry: FuncDecl;
  readonly struct: StructDecl;
}

const field = (f: FuncDecl, structs: ReadonlyMap<string, StructDecl>): readonly StructField[] => {
  if (f.ret.kind === 'void') return [];
  if (f.ret.kind === 'struct') return structs.get(f.ret.name)?.fields ?? [];
  const io = retIoAttrOf(f);
  return [
    {
      name: '_value',
      type: f.ret,
      ...(f.retAttr !== undefined ? { attr: f.retAttr } : {}),
      ...(io.location !== undefined ? { location: io.location } : {}),
      ...(io.builtin !== undefined ? { builtin: io.builtin } : {}),
      ...(io.interpolate !== undefined ? { interpolate: io.interpolate } : {}),
    },
  ];
};

export function fragmentOutput(
  f: FuncDecl,
  body: FuncDecl['body'],
  structs: ReadonlyMap<string, StructDecl>,
  names: FreeNames,
): FragmentOutput {
  const name = names.fresh(`${f.name}_checked`);
  const fields = field(f, structs);
  if (fields.some((x) => ioAttrOf(x).location === ERROR_LOCATION))
    throw new UnsupportedFeatureError(
      `A run-time check in "${shownNameOf(f)}" (it writes @location(${ERROR_LOCATION}), the draw buffer of the record) is not supported yet (change 0161).`,
    );
  const struct: StructDecl = {
    name: names.fresh(`${names.of.struct}_${f.name}`),
    fields: [
      ...fields,
      {
        name: names.of.out,
        type: u32T,
        attr: `@location(${ERROR_LOCATION})`,
        location: ERROR_LOCATION,
      },
    ],
  };
  const result = names.of.outValue;
  const call: Expr = {
    op: 'call',
    type: f.ret,
    fn: name,
    args: f.params.map((p): Expr => ({ op: 'varref', type: p.type, name: p.name })),
  };
  const read = (s: StructField): Expr =>
    f.ret.kind === 'struct'
      ? {
          op: 'member',
          type: s.type,
          base: { op: 'varref', type: f.ret, name: result },
          field: s.name,
        }
      : { op: 'varref', type: f.ret, name: result };
  const word: Expr = { op: 'varref', type: u32T, name: names.of.word };
  const { retAttr: _a, retBuiltin: _b, ...rest } = f;
  void _a;
  void _b;
  return {
    helper: markMade({
      name,
      params: f.params.map((p) => ({ name: p.name, type: p.type })),
      ret: f.ret,
      body,
    }),
    entry: {
      ...rest,
      ret: { kind: 'struct', name: struct.name },
      body: [
        f.ret.kind === 'void' ? { s: 'call', expr: call } : { s: 'let', name: result, expr: call },
        {
          s: 'return',
          expr: {
            op: 'construct',
            type: { kind: 'struct', name: struct.name },
            args: [...fields.map(read), word],
          },
        },
      ],
    },
    struct,
  };
}
