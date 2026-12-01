import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { boolT, f32T, i32T, u32T } from '../../../../core/ir/types.js';
import { elementsOrStandIn } from '../../array-limits/stand-in.js';
import type { LoweringScope } from '../../context.js';

export function zeroExprOf(type: ShaderType, scope: LoweringScope): Expr | undefined {
  switch (type.kind) {
    case 'scalar': {
      const k = typeKey(type);
      if (k === 'bool') return { op: 'lit', type: boolT, value: false };
      if (k === 'f32') return { op: 'lit', type: f32T, value: 0 };
      if (k === 'i32') return { op: 'lit', type: i32T, value: 0 };
      if (k === 'u32') return { op: 'lit', type: u32T, value: 0 };
      return undefined;
    }
    case 'vec': {
      const elemT = type.elem === 'f32' ? f32T : type.elem === 'i32' ? i32T : u32T;
      const elem: Expr = { op: 'lit', type: elemT, value: 0 };
      return { op: 'construct', type, args: Array.from({ length: type.n }, () => elem) };
    }
    case 'array': {
      if (type.size === undefined) return undefined;
      const elem = zeroExprOf(type.elem, scope);
      if (!elem) return undefined;
      return elementsOrStandIn(type, elem);
    }
    case 'struct': {
      const decl = scope.structByName(type.name);
      if (!decl) return undefined;
      const args: Expr[] = [];
      for (const f of decl.fields) {
        const z = zeroExprOf(f.type, scope);
        if (!z) return undefined;
        args.push(z);
      }
      return { op: 'construct', type, args };
    }
    default:
      return undefined;
  }
}
