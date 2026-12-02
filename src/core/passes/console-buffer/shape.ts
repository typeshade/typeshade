import type { StructDecl } from '../../ir/index.js';
import type { ShaderType } from '../../ir/types.js';
import type { ConsoleShape } from '../../console.js';

export const isReason = (
  s: ConsoleShape | { readonly reason: string },
): s is { readonly reason: string } => typeof s === 'object' && 'reason' in s;

export function consoleShapeOf(
  t: ShaderType,
  structs: ReadonlyMap<string, StructDecl>,
): ConsoleShape | { readonly reason: string } {
  switch (t.kind) {
    case 'scalar':
      return t.scalar;
    case 'f64':
      return 'f64';
    case 'vec':
      return { vec: t.n, of: t.elem };
    case 'vec64':
      return { vec: t.n, of: 'f64' };
    case 'mat':
      return { mat: [t.cols, t.rows], of: t.elem };
    case 'array': {
      if (t.size === undefined)
        return { reason: 'a runtime-sized array has no fixed size to write' };
      const elem = consoleShapeOf(t.elem, structs);
      return isReason(elem) ? elem : { array: elem, n: t.size };
    }
    case 'struct': {
      const decl = structs.get(t.name);
      if (!decl) return { reason: `struct "${t.name}" is not declared` };
      const fields: [string, ConsoleShape][] = [];
      for (const f of decl.fields) {
        const s = consoleShapeOf(f.type, structs);
        if (isReason(s)) return s;
        fields.push([f.name, s]);
      }
      return { struct: fields };
    }
    case 'atomic':
      return { reason: 'an atomic is a location, not a value' };
    default:
      return { reason: `a ${t.kind} is not a value` };
  }
}

export function consoleWordsOf(shape: ConsoleShape): number {
  if (typeof shape === 'string') return shape === 'f64' ? 2 : 1;
  if ('vec' in shape) return shape.vec * (shape.of === 'f64' ? 2 : 1);
  if ('mat' in shape) return shape.mat[0] * shape.mat[1] * (shape.of === 'f64' ? 2 : 1);
  if ('array' in shape) return shape.n * consoleWordsOf(shape.array);
  return shape.struct.reduce((n, [, s]) => n + consoleWordsOf(s), 0);
}
