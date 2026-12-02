import type { Expr, StructDecl } from '../../ir/index.js';
import type { ShaderType } from '../../ir/types.js';
import { UnsupportedFeatureError } from '../../backend.js';

export function zeroValue(t: ShaderType, structs: ReadonlyMap<string, StructDecl>): Expr {
  if (t.kind === 'scalar') return { op: 'lit', type: t, value: t.scalar === 'bool' ? false : 0 };
  if (t.kind === 'vec') {
    const elem: ShaderType = { kind: 'scalar', scalar: t.elem };
    return { op: 'construct', type: t, args: [zeroValue(elem, structs)] };
  }
  if (t.kind === 'struct') {
    const decl = structs.get(t.name);
    if (decl !== undefined)
      return {
        op: 'construct',
        type: t,
        args: decl.fields.map((f) => zeroValue(f.type, structs)),
      };
  }
  throw new UnsupportedFeatureError(
    'A run-time check in an entry that returns this type is not supported yet (change 0161).',
  );
}
