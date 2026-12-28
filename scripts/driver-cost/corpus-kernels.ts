import type { Emitter } from './corpus-variants.js';
import type { GlProgram, Program, Unmeasured } from './types.js';
import type { ModuleDecl } from '../../src/index.js';

const KERNEL_VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export interface Kernels {
  readonly prove: typeof import('../../src/core/passes/parallel-loop.js').proveKernels;
  readonly lower: typeof import('../../src/core/passes/kernel-lower.js');
  readonly glsl: typeof import('../../src/index.js').emitGlslModule;
}

export async function loadKernels(emitter: Emitter): Promise<Kernels> {
  const [loops, lower, api] = await Promise.all([
    emitter.load<typeof import('../../src/core/passes/parallel-loop.js')>(
      'src/core/passes/parallel-loop.ts',
    ),
    emitter.load<typeof import('../../src/core/passes/kernel-lower.js')>(
      'src/core/passes/kernel-lower.ts',
    ),
    emitter.load<typeof import('../../src/index.js')>('src/index.ts'),
  ]);
  return { prove: loops.proveKernels, lower, glsl: api.emitGlslModule };
}

export function kernelPrograms(
  id: string,
  source: string,
  module: ModuleDecl,
  emitter: Emitter,
  kernels: Kernels,
): { programs: Program[]; gl: GlProgram[]; unmeasured: Unmeasured[] } {
  const programs: Program[] = [];
  const gl: GlProgram[] = [];
  const unmeasured: Unmeasured[] = [];
  for (const proof of kernels.prove(module)) {
    const f = module.funcs.find((x) => x.name === proof.fn)!;
    const name = `${id}#${proof.fn}`;
    const plan = kernels.lower.lowerKernel(f, module, proof);
    if ('noGpu' in plan) {
      unmeasured.push({
        id: name,
        reason: `the kernel function runs on the CPU: ${plan.noGpu}`,
      });
      continue;
    }
    const held =
      plan.loops.some((l) => l.push !== undefined) &&
      plan.collections === undefined &&
      plan.lookups === undefined
        ? kernels.lower.lowerKernel(f, module, proof, { held: true })
        : undefined;
    const texts: [string, ModuleDecl | undefined][] = [
      [name, plan.module],
      [`${name}+subgroup`, plan.subgroupModule],
    ];
    if (held !== undefined && !('noGpu' in held))
      texts.push([`${name}+held`, held.module], [`${name}+held+subgroup`, held.subgroupModule]);
    for (const [textId, text] of texts)
      if (text !== undefined)
        programs.push({
          id: textId,
          source,
          emits: emitter.all(text, (wgsl) => ({ wgsl })),
        });
    const web = kernels.lower.lowerKernelGl(f, module, proof);
    if (!('noWebgl2' in web))
      web.loops.forEach((loop, i) =>
        gl.push({
          id: `${name}[${String(i)}]`,
          vertex: KERNEL_VERTEX,
          fragment: kernels.glsl(loop.module, 'fragment'),
        }),
      );
  }
  return { programs, gl, unmeasured };
}
