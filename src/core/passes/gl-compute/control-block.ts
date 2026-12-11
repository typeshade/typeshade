import type { Expr, StructDecl } from '../../ir/nodes.js';
import { u32T, vec4uT, type ShaderType } from '../../ir/types.js';
import { index, lit, member, ref } from './expr.js';

export const CTL = '_phx_ctl';
export const ctlT: ShaderType = { kind: 'struct', name: '_PhCtl' };
export const ctlStruct: StructDecl = {
  name: '_PhCtl',
  fields: [
    { name: 'nwg', type: { kind: 'vec', n: 4, elem: 'u32' } },
    { name: 'misc', type: { kind: 'vec', n: 4, elem: 'u32' } },
    { name: 'lens', type: { kind: 'array', elem: vec4uT, size: 4 } },
  ],
};
export const ctl = (field: 'nwg' | 'misc', k: number): Expr =>
  member(member(ref(CTL, ctlT), field, vec4uT), 'xyzw'[k]!, u32T);
export const lens = (r: number): Expr =>
  member(
    index(
      member(ref(CTL, ctlT), 'lens', { kind: 'array', elem: vec4uT, size: 4 }),
      lit(r >> 2),
      vec4uT,
    ),
    'xyzw'[r & 3]!,
    u32T,
  );
