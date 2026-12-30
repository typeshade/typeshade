import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { optionalInner } from '../../optional.js';
import { runsAllThree } from '../../sequence/ordered-select.js';

export const givesNothing = (t: ShaderType): boolean => (optionalInner(t) ?? t).kind === 'void';

export function runForEffect(e: Expr, scope: LoweringScope): Stmt[] {
  if (e.op === 'call' && e.type.kind === 'void') return [{ s: 'call', expr: e }];
  if (e.op === 'construct') return e.args.flatMap((a) => runForEffect(a, scope));
  if (e.op === 'select' && !runsAllThree(e)) {
    const body = runForEffect(e.ifTrue, scope);
    const elseBody = runForEffect(e.ifFalse, scope);
    if (body.length + elseBody.length > 0)
      return [
        { s: 'if', arms: [{ cond: e.cond, body }], ...(elseBody.length > 0 ? { elseBody } : {}) },
      ];
    return runForEffect(e.cond, scope);
  }
  if (!scope.runsCode(e)) return [];
  return [{ s: 'let', name: scope.defineTemp('_unused', e.type), expr: e }];
}
