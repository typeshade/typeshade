// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { absentOf, optionalInner, optionalT, type Absence } from '../optional.js';
import type { StructLookup } from '../optional/values.js';
import { absentUnion } from './coerce.js';
import { unionAbsence, unionMembers, unionT } from './registry.js';

export function holdingAbsence(type: ShaderType, absence: number): ShaderType {
  const own = unionAbsence(type);
  return own === 0
    ? optionalT(type, absence as Absence)
    : unionT(unionMembers(type)!, own | absence);
}

export function absentAs(type: ShaderType, absence: 1 | 2, structs: StructLookup): Expr {
  return (
    absentUnion(type, absence === 1 ? 'undefined' : 'null', structs) ??
    absentOf(type, optionalInner(type)!, structs, absence)
  );
}
