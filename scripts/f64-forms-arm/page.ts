// What the f64 arm runs in the page: one dispatch for each WebGPU job, one draw for each WebGL2 job.

import type { Page } from 'playwright';

export interface WebgpuJob {
  readonly code: string;
  readonly input: readonly number[];
  readonly given: number;
  readonly samples: number;
  readonly bindings: { readonly args: number; readonly results: number; readonly guard?: number };
  readonly texel: number;
}
export interface WebglJob {
  readonly code: string;
  readonly input: readonly number[];
  readonly taken: number;
  readonly samples: number;
  readonly rows: number;
  readonly texel: number;
}
export interface Answer {
  readonly words: readonly number[];
  readonly error?: string;
}

export const dispatched = (page: Page, jobs: readonly WebgpuJob[]): Promise<readonly Answer[]> =>
  page.evaluate(async (list) => {
    const adapter = await navigator.gpu.requestAdapter();
    const device = await adapter!.requestDevice();
    const run = async (job: (typeof list)[number]): Promise<Answer> => {
      const module = device.createShaderModule({ code: job.code });
      const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === 'error');
      if (errors.length > 0) throw new Error(errors.map((m) => m.message).join('; '));
      const pipeline = await device.createComputePipelineAsync({
        layout: 'auto',
        compute: { module, entryPoint: 'run_forms' },
      });
      const input = new Uint32Array(job.input);
      const args = device.createBuffer({
        size: input.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      device.queue.writeBuffer(args, 0, input);
      const size = 4 * job.given;
      const results = device.createBuffer({
        size,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
      });
      const back = device.createBuffer({
        size,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      const entries: GPUBindGroupEntry[] = [
        { binding: job.bindings.args, resource: { buffer: args } },
        { binding: job.bindings.results, resource: { buffer: results } },
      ];
      if (job.bindings.guard !== undefined) {
        const texture = device.createTexture({
          size: [1, 1],
          format: 'r32float',
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
        });
        device.queue.writeTexture({ texture }, new Float32Array([job.texel]), {}, [1, 1]);
        entries.push({ binding: job.bindings.guard, resource: texture.createView() });
      }
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(
        0,
        device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }),
      );
      pass.dispatchWorkgroups(job.samples);
      pass.end();
      encoder.copyBufferToBuffer(results, 0, back, 0, size);
      device.queue.submit([encoder.finish()]);
      await back.mapAsync(GPUMapMode.READ);
      return { words: [...new Uint32Array(back.getMappedRange())] };
    };
    return Promise.all(
      list.map((job) => run(job).catch((e: unknown) => ({ words: [], error: String(e) }))),
    );
  }, jobs);

export const drawn = (page: Page, jobs: readonly WebglJob[]): Promise<readonly Answer[]> =>
  page.evaluate((list) => {
    const gl = document.createElement('canvas').getContext('webgl2')!;
    const shader = (kind: number, code: string): WebGLShader => {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, code);
      gl.compileShader(s);
      if (gl.getShaderParameter(s, gl.COMPILE_STATUS) !== true)
        throw new Error(gl.getShaderInfoLog(s) ?? 'the shader did not compile');
      return s;
    };
    const texture = (
      unit: number,
      [internal, format, type]: readonly [number, number, number],
      [width, height]: readonly [number, number],
      data: ArrayBufferView | null,
    ): WebGLTexture => {
      const t = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return t;
    };
    const run = (job: (typeof list)[number]): Answer => {
      const program = gl.createProgram()!;
      gl.attachShader(
        program,
        shader(
          gl.VERTEX_SHADER,
          '#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }',
        ),
      );
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, job.code));
      gl.linkProgram(program);
      if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true)
        throw new Error(gl.getProgramInfoLog(program) ?? 'the program did not link');
      gl.useProgram(program);
      const words = [gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT] as const;
      const guard = [gl.R32F, gl.RED, gl.FLOAT] as const;
      const lanes = [gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT] as const;
      texture(0, words, [job.taken, job.samples], new Uint32Array(job.input));
      texture(1, guard, [1, 1], new Float32Array([job.texel]));
      const target = texture(2, lanes, [job.samples, job.rows], null);
      gl.uniform1i(gl.getUniformLocation(program, 'args'), 0);
      gl.uniform1i(gl.getUniformLocation(program, '_fp64'), 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
      gl.viewport(0, 0, job.samples, job.rows);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const out = new Uint32Array(4 * job.samples * job.rows);
      gl.readPixels(0, 0, job.samples, job.rows, gl.RGBA_INTEGER, gl.UNSIGNED_INT, out);
      const code = gl.getError();
      if (code !== gl.NO_ERROR) throw new Error(`the draw left the GL error ${String(code)}`);
      return { words: [...out] };
    };
    return list.map((job) => {
      try {
        return run(job);
      } catch (e) {
        return { words: [], error: String(e) };
      }
    });
  }, jobs);
