import { join } from 'node:path';
import { build } from 'vite';
import { typeshade } from 'typeshade/vite';

const CPU_MODULES = {
  'rhi/cpu': /\/rhi\/cpu(?:\.js|\/(?!format\.js|mipmaps\.js)[a-z-]+\.js)$/,
  libm: /\/core\/libm\//,
  'cpu-runtime builtin tables': /\/core\/cpu-runtime\/builtin-tables\.js$/,
  'cpu-codegen-full-runtime': /\/core\/cpu-codegen-full-runtime\.js$/,
};

async function bundle(options, splitting) {
  const out = await build({
    root: process.cwd(),
    configFile: false,
    logLevel: 'silent',
    plugins: [typeshade(options)],
    build: {
      write: false,
      minify: true,
      target: 'es2022',
      rollupOptions: {
        input: join(process.cwd(), 'src', 'tiers.ts'),
        output: { format: 'es', inlineDynamicImports: !splitting },
      },
    },
  });
  const chunks = (Array.isArray(out) ? out[0] : out).output.filter((o) => o.type === 'chunk');
  const modules = chunks.flatMap((c) => Object.keys(c.modules)).map((m) => m.replaceAll('\\', '/'));
  const held = Object.fromEntries(
    Object.entries(CPU_MODULES).map(([name, pattern]) => [
      name,
      modules.filter((m) => pattern.test(m)).length,
    ]),
  );
  return { chunks: chunks.length, modules: modules.length, held };
}

const result = {};
for (const [name, splitting] of [
  ['splitting', true],
  ['single chunk', false],
]) {
  result[name] = {
    default: await bundle({}, splitting),
    gpu: await bundle({ tiers: ['webgpu', 'webgl2'] }, splitting),
  };
}
console.log(JSON.stringify(result));
