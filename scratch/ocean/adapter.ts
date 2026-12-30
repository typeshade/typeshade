import { chromium } from 'playwright';
import { createServer } from 'node:http';

const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<html></html>'));
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as any).port;

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium',
  args: process.env.REALGPU
    ? ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-features=Vulkan', '--disable-gpu-sandbox']
    : ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--enable-features=Vulkan'],
});
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${port}/`);
  const info = await page.evaluate(async () => {
    const gpu = (navigator as any).gpu;
    const adapter = gpu ? await gpu.requestAdapter() : null;
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') as WebGL2RenderingContext | null;
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      webgpu: adapter && { info: { vendor: adapter.info.vendor, architecture: adapter.info.architecture, device: adapter.info.device, description: adapter.info.description }, isFallbackAdapter: adapter.isFallbackAdapter ?? adapter.info.isFallbackAdapter },
      webglRenderer: ext ? gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
    };
  });
  console.log(JSON.stringify(info, null, 1));
} finally {
  await browser.close();
  server.close();
}
