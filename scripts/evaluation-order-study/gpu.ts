import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright';
import { gateBrowserSettings } from '../gate-browser.js';

export interface GpuJob {
  readonly wgsl: string;
  readonly fragment: string;
  readonly x: number;
}

export interface GpuAnswer {
  readonly webgpu: number | string;
  readonly webgl2: number | string;
}

export async function onGpu(jobs: readonly GpuJob[]): Promise<GpuAnswer[]> {
  const settings = gateBrowserSettings(process.env);
  const server = createServer((_, response) => response.end('<html></html>'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({
    ...(settings.launch.executablePath === undefined
      ? {}
      : { executablePath: settings.launch.executablePath }),
    args: [...settings.launch.args, '--no-sandbox'],
  });
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`);
    return await page.evaluate(async (list) => {
      const adapter = await navigator.gpu.requestAdapter();
      const device = await adapter!.requestDevice();
      const gl = document.createElement('canvas').getContext('webgl2')!;
      gl.getExtension('EXT_color_buffer_float');

      const onWebgpu = async (wgsl: string, x: number): Promise<number | string> => {
        const module = device.createShaderModule({ code: wgsl });
        const errors = (await module.getCompilationInfo()).messages.filter(
          (m) => m.type === 'error',
        );
        if (errors.length > 0) return `Tint: ${errors[0]!.message.split('\n')[0]!}`;
        const vertex = device.createShaderModule({
          code: `struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn main(@builtin(vertex_index) i: u32) -> V {
  return V(vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0., 1.), vec2f(${x.toFixed(1)}));
}`,
        });
        const format = 'rgba32float';
        device.pushErrorScope('validation');
        const pipeline = device.createRenderPipeline({
          layout: 'auto',
          vertex: { module: vertex },
          fragment: { module, entryPoint: 'fs', targets: [{ format }] },
        });
        const target = device.createTexture({ size: [1, 1], format, usage: 17 });
        const buffer = device.createBuffer({ size: 256, usage: 9 });
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store' }],
        });
        pass.setPipeline(pipeline);
        pass.draw(3);
        pass.end();
        encoder.copyTextureToBuffer({ texture: target }, { buffer, bytesPerRow: 256 }, [1, 1]);
        device.queue.submit([encoder.finish()]);
        const failed = await device.popErrorScope();
        if (failed) return `WebGPU: ${failed.message.split('\n')[0]!}`;
        await buffer.mapAsync(1);
        return new Float32Array(buffer.getMappedRange())[0]!;
      };

      const onWebgl2 = (fragment: string, x: number): number | string => {
        const varying = /\bin\s+(?:highp\s+)?vec2\s+(\w+)/.exec(fragment)?.[1];
        const vertex = `#version 300 es
${varying === undefined ? '' : `out vec2 ${varying};`}
void main() {
  gl_Position = vec4(float((gl_VertexID & 1) * 4 - 1), float((gl_VertexID >> 1) * 4 - 1), 0., 1.);
  ${varying === undefined ? '' : `${varying} = vec2(${x.toFixed(1)});`}
}`;
        const program = gl.createProgram();
        for (const [kind, text] of [
          [gl.VERTEX_SHADER, vertex],
          [gl.FRAGMENT_SHADER, fragment],
        ] as const) {
          const shader = gl.createShader(kind)!;
          gl.shaderSource(shader, text);
          gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
            return `WebGL2: ${(gl.getShaderInfoLog(shader) ?? '').split('\n')[0]!}`;
          gl.attachShader(program, shader);
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
          return `WebGL2 link: ${gl.getProgramInfoLog(program) ?? ''}`;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 1, 1);
        gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        gl.viewport(0, 0, 1, 1);
        gl.useProgram(program);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const pixel = new Float32Array(4);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, pixel);
        return pixel[0]!;
      };

      const answers: { webgpu: number | string; webgl2: number | string }[] = [];
      for (const job of list)
        answers.push({
          webgpu: await onWebgpu(job.wgsl, job.x),
          webgl2: onWebgl2(job.fragment, job.x),
        });
      return answers;
    }, jobs as GpuJob[]);
  } finally {
    await browser.close();
    server.close();
  }
}
