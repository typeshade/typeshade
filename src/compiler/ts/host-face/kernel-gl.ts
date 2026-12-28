import { emitGlslModule } from '../../../core/backends/glsl.js';
import { declaresGuard } from '../../../core/gl-compute/fp64-guard.js';
import type { KernelParam } from '../../../core/host-kernel.js';
import type { KernelGlLoop } from '../../../core/host-kernel-gl.js';
import type { FuncDecl, ModuleDecl } from '../../../core/ir/nodes.js';
import { lowerKernelGl } from '../../../core/passes/kernel-lower.js';
import type { KernelProof } from '../../../core/passes/parallel-loop.js';
import { emittedName, spellingsOf } from '../../../core/spelling-plan.js';

export function kernelGl(
  f: FuncDecl,
  m: ModuleDecl,
  proof: KernelProof,
  params: readonly KernelParam[],
): { loops: KernelGlLoop[] } | { noWebgl2: string } {
  const plan = lowerKernelGl(f, m, proof);
  if ('noWebgl2' in plan) return plan;
  const loops: KernelGlLoop[] = [];
  for (const l of plan.loops) {
    let glsl: string;
    try {
      glsl = emitGlslModule(l.module, 'fragment');
    } catch (e) {
      return { noWebgl2: `its GLSL did not emit: ${e instanceof Error ? e.message : String(e)}` };
    }
    loops.push({
      glsl,
      ...(declaresGuard(glsl, l.reads) ? { guard: true } : {}),
      out: l.out,
      outScalar: l.outScalar,
      reads: l.reads.map((r) => {
        const p = params.find((x) => x.name === r.param) as KernelParam & { k: 'array' };
        return {
          param: r.param,
          name: r.name,
          glsl: emittedName(spellingsOf(l.module).glsl.bindings, r.name),
          layout: p.layout,
        };
      }),
      uniforms: l.uniforms.map((u) => {
        return {
          name: u.name,
          glsl: u.glsl ?? emittedName(spellingsOf(l.module).glsl.bindings, u.name),
          scalar: (u.type.kind === 'vec'
            ? u.type.elem
            : (u.type as { scalar: string }).scalar) as 'f32',
          n: u.type.kind === 'vec' ? u.type.n : 1,
          ...(u.lengthOf !== undefined ? { lengthOf: u.lengthOf } : {}),
          ...(u.word !== undefined ? { word: u.word } : {}),
        };
      }),
    });
  }
  return { loops };
}
