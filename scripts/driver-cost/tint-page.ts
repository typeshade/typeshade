import type { Job } from './types.js';

export async function pipelineInPage({
  job,
  done,
}: {
  job: Job;
  done: string;
}): Promise<string | null> {
  let device: GPUDevice | undefined;
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (adapter === null) return 'no WebGPU adapter';
    const requiredLimits: Record<string, number> = {};
    for (const name in adapter.limits) {
      const value = (adapter.limits as unknown as Record<string, unknown>)[name];
      if (typeof value === 'number') requiredLimits[name] = value;
    }
    device = await adapter.requestDevice({
      requiredFeatures: [...adapter.features] as GPUFeatureName[],
      requiredLimits,
    });
    const module = device.createShaderModule({ code: job.wgsl });
    const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === 'error');
    if (errors.length > 0) return errors[0]!.message.slice(0, 300);
    if (job.kind === 'compute')
      await device.createComputePipelineAsync({
        layout: 'auto',
        compute: { module, entryPoint: job.entry },
      });
    else
      await device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: {
          module,
          entryPoint: job.vertexEntry,
          buffers: job.buffers as GPUVertexBufferLayout[],
        },
        fragment: {
          module,
          entryPoint: job.fragmentEntry,
          targets: job.targets as GPUColorTargetState[],
        },
      });
    return null;
  } catch (error) {
    return String(error).slice(0, 300);
  } finally {
    console.log(done);
    device?.destroy();
  }
}
