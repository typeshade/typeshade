import type { Expr } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import type { Call, TargetPlan } from './types.js';

export function planOf(c: Call): TargetPlan | undefined {
  if (/^(dpdx|dpdy|fwidth)/.test(c.fn)) return { kind: 'derivative' };
  const tex = c.args[0]?.type;
  switch (c.fn) {
    case 'textureSample':
      // Why: WGSL gives a texture_1d no textureSampleGrad (wgsl.txt, textureSampleGrad overloads).
      return tex?.kind === 'texture' && tex.dim === '1d'
        ? { kind: 'whole', what: '1d' }
        : { kind: 'grad', gradFn: 'textureSampleGrad', layered: false };
    case 'textureSampleArray':
      return { kind: 'grad', gradFn: 'textureSampleGradArray', layered: true };
    case 'textureSampleCubeArray':
      return { kind: 'grad', gradFn: 'textureSampleGradCubeArray', layered: true };
    case 'textureSampleBias':
      return { kind: 'grad', gradFn: 'textureSampleGrad', layered: false, bias: 3 };
    case 'textureSampleBiasArray':
      return { kind: 'grad', gradFn: 'textureSampleGradArray', layered: true, bias: 4 };
    case 'textureSampleBiasCubeArray':
      return { kind: 'grad', gradFn: 'textureSampleGradCubeArray', layered: true, bias: 4 };
    default:
      // Why: a depth texture has no gradient form in WGSL (§17.7.12 lists only the f32 texture types).
      return c.fn.startsWith('textureSampleCompare') ? { kind: 'whole', what: 'depth' } : undefined;
  }
}

export function operandsOf(c: Call, plan: TargetPlan): readonly Expr[] {
  switch (plan.kind) {
    case 'derivative':
      return [c.args[0]!];
    case 'grad':
      return [c.args[2]!];
    case 'whole':
      return c.args;
  }
}

export function handleTypes(c: Call, plan: TargetPlan): { base: string; type: ShaderType }[] {
  switch (plan.kind) {
    case 'derivative':
      return [{ base: 'hoist_d', type: c.type }];
    case 'grad': {
      const t = c.args[2]!.type;
      return [
        { base: 'hoist_gx', type: t },
        { base: 'hoist_gy', type: t },
      ];
    }
    case 'whole':
      return [{ base: 'hoist_r', type: c.type }];
  }
}

const f32: ShaderType = { kind: 'scalar', scalar: 'f32' };
const lit = (value: number): Expr => ({ op: 'lit', type: f32, value });

export function replacementOf(c: Call, plan: TargetPlan, handles: readonly Expr[]): Expr {
  switch (plan.kind) {
    case 'derivative':
    case 'whole':
      return handles[0]!;
    case 'grad': {
      let [gx, gy] = handles as [Expr, Expr];
      const args = [...c.args];
      if (plan.bias !== undefined) {
        // Why: WGSL clamps the bias to [-16.0, 15.99]; that a gradient scaled by 2^bias gives the same level of detail is an assumption to measure (change 0132).
        const bias = args.splice(plan.bias, 1)[0]!;
        const scale: Expr = {
          op: 'call',
          type: f32,
          fn: 'exp2',
          args: [{ op: 'call', type: f32, fn: 'clamp', args: [bias, lit(-16), lit(15.99)] }],
        };
        gx = { op: 'binop', type: gx.type, bop: '*', a: gx, b: scale } as Expr;
        gy = { op: 'binop', type: gy.type, bop: '*', a: gy, b: scale } as Expr;
      }
      return {
        op: 'call',
        type: c.type,
        fn: plan.gradFn,
        args: [...args, gx, gy],
        ...(c.span === undefined ? {} : { span: c.span }),
      };
    }
  }
}
