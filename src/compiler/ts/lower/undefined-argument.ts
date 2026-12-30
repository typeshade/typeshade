// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { boolT, u32T, type ShaderType } from '../../../core/ir/types.js';
import { absentLiteral, optionalAbsence, presentFlagOf, valueOf } from '../optional.js';
import { absentTagOf } from '../union/registry.js';
import { defaultNodeOf } from './param-defaults.js';

export const takesUndefined = (type: ShaderType): boolean =>
  ((optionalAbsence(type) ?? 0) & 1) !== 0 || absentTagOf(type, 'undefined') !== undefined;

export const takesNull = (type: ShaderType): boolean =>
  ((optionalAbsence(type) ?? 0) & 2) !== 0 || absentTagOf(type, 'null') !== undefined;

export function defaultReplacesUndefined(decl: FuncDecl, index: number): boolean {
  const type = decl.params[index]?.type;
  const node = defaultNodeOf(decl, index);
  return (
    type !== undefined &&
    typeof node === 'object' &&
    absentLiteral(node) !== 1 &&
    takesUndefined(type)
  );
}

export function isNotUndefined(type: ShaderType, held: Expr): Expr | undefined {
  const tag = absentTagOf(type, 'undefined');
  if (tag !== undefined)
    return {
      op: 'compare',
      type: boolT,
      cop: '!=',
      a: { op: 'member', type: u32T, base: held, field: 'tag' },
      b: { op: 'lit', type: u32T, value: tag },
    };
  const absence = optionalAbsence(type);
  if (absence === 1) return presentFlagOf(held);
  return absence === 3
    ? {
        op: 'logical',
        type: boolT,
        lop: '||',
        a: presentFlagOf(held),
        b: { op: 'member', type: boolT, base: held, field: 'isNull' },
      }
    : undefined;
}

export function isHeld(want: ShaderType, value: Expr): Expr {
  const present = presentFlagOf(value);
  const defined = isNotUndefined(want, valueOf(value, want));
  return defined === undefined
    ? present
    : { op: 'logical', type: boolT, lop: '&&', a: present, b: defined };
}
