import type { ShaderType } from '../../core/ir/types.js';
import { isFunctionValue } from './function-values/registry.js';
import { optionalInner } from './optional.js';
import { unionMembers } from './union/registry.js';

export function isValueType(t: ShaderType): boolean {
  switch (t.kind) {
    case 'scalar':
    case 'f64':
    case 'vec':
    case 'vec64':
    case 'mat':
      return true;
    case 'struct': {
      const inner = optionalInner(t);
      if (inner !== undefined) return isValueType(inner);
      return unionMembers(t)?.every(isValueType) ?? isFunctionValue(t);
    }
    default:
      return false;
  }
}

export const isObjectOrList = (t: ShaderType): boolean =>
  (t.kind === 'struct' || t.kind === 'array') && !isValueType(t);

export function isObjectType(t: ShaderType): boolean {
  const held = optionalInner(t) ?? t;
  return isObjectOrList(held) && (held.kind !== 'array' || held.size !== undefined);
}
