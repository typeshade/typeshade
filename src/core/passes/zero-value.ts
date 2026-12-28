import { UnsupportedFeatureError } from '../backend.js';
import type { Expr, StructDecl } from '../ir/index.js';
import { f32T, f64T, type ShaderType, typeKey } from '../ir/types.js';

export function zeroValue(type: ShaderType, structs: ReadonlyMap<string, StructDecl>): Expr {
  const made = (parts: readonly ShaderType[]): Expr => ({
    op: 'construct',
    type,
    args: parts.map((part) => zeroValue(part, structs)),
  });
  const same = (count: number, part: ShaderType): Expr => made(Array(count).fill(part));
  switch (type.kind) {
    case 'scalar':
      return { op: 'lit', type, value: type.scalar === 'bool' ? false : 0 };
    case 'f64':
      return { op: 'lit', type, value: 0 };
    case 'vec':
      return same(1, { kind: 'scalar', scalar: type.elem });
    case 'vec64':
      return same(1, f64T);
    case 'mat':
      return same(type.cols * type.rows, type.elem === 'f64' ? f64T : f32T);
    case 'array':
      if (type.size !== undefined) return same(type.size, type.elem);
      break;
    case 'struct': {
      const fields = structs.get(type.name)?.fields;
      if (fields !== undefined) return made(fields.map((f) => f.type));
    }
  }
  throw new UnsupportedFeatureError(`A value of type '${typeKey(type)}' has no zero value.`);
}
