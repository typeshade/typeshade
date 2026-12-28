import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sourceHash } from './source-hash.js';
import { kernelPrograms, loadKernels } from './corpus-kernels.js';
import { emitVariants } from './corpus-variants.js';
import { DEFAULT_VARIANT, type Corpus, type GlProgram, type Program } from './types.js';
import type { Unmeasured } from './types.js';

const [rootArg, outFile, variants] = process.argv.slice(2);
const root = resolve(rootArg!);
const load = async <T>(path: string): Promise<T> =>
  (await import(pathToFileURL(join(root, path)).href)) as T;

const registry = await load<typeof import('../../examples/index.js')>('examples/index.ts');
const shade = await load<typeof import('../../examples/_shade.js')>('examples/_shade.ts');
const pair = await load<typeof import('../gate-render-pipeline.js')>(
  'scripts/gate-render-pipeline.ts',
);
const emitter = await emitVariants(load, variants === 'passes');
const kernelApi = await loadKernels(emitter);

const examplesDir = join(root, 'examples');
const read = (path: string): string | undefined => {
  const at = join(examplesDir, path);
  return existsSync(at) && path.endsWith('.ts') ? readFileSync(at, 'utf8') : undefined;
};
const definitions = readdirSync(examplesDir).filter(
  (f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.startsWith('_') && f !== 'index.ts',
);
const definitionOf = (id: string): string => {
  const file = definitions.find((f) => new RegExp(`\\bid:\\s*'${id}'`).test(read(f)!));
  if (file === undefined) throw new Error(`no file of examples/ defines ${id}`);
  return file;
};

const attributeStage = (attrs: readonly string[] | undefined): string | undefined =>
  /^@(vertex|fragment|compute)/.exec(
    attrs?.find((a) => /^@(vertex|fragment|compute)/.test(a)) ?? '',
  )?.[1];

const programs: Program[] = [];
const gl: GlProgram[] = [];
const unmeasured: Unmeasured[] = [];
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 300);

for (const example of [...registry.examples, ...shade.shadeExamples]) {
  const file = example.file ?? definitionOf(example.id);
  const source = sourceHash([file, ...(example.passes?.map((p) => p.file) ?? [])], read);
  const modules = [
    ...(example.passes ?? []).map((p) => ({
      id: `${example.id}.${p.name}`,
      module: p.module,
      renderable: true,
    })),
    { id: example.id, module: example.module, renderable: example.renderable },
  ];
  for (const { id, module, renderable } of modules) {
    try {
      const wgsl = emitter.defaultWgsl(module);
      const derived = pair.renderPairOf(module, renderable, wgsl);
      if (derived.glsl !== null) gl.push({ id, ...derived.glsl });
      const spec = derived.pipeline;
      const emits = emitter.all(module, (text) => ({
        wgsl: text,
        ...(derived.pipelineWgsl === undefined
          ? {}
          : {
              renderWgsl: pair.renderPairOf(module, renderable, text).pipelineWgsl!,
            }),
      }));
      programs.push({
        id,
        source,
        emits,
        ...(spec === null ? {} : { render: spec }),
      });
      const stages = module.funcs.flatMap((f) => {
        const stage = f.stage ?? attributeStage(f.attrs);
        return stage === undefined ? [] : [{ name: f.name, stage }];
      });
      for (const f of stages)
        if (
          f.stage !== 'compute' &&
          (spec === null || (f.name !== spec.vertexEntry && f.name !== spec.fragmentEntry))
        )
          unmeasured.push({
            id: `${id}:${f.name}`,
            reason: spec === null ? derived.pipelineSkip : 'not in the render pair of the module',
          });
      if (stages.length === 0 && kernelApi.prove(module).length === 0)
        unmeasured.push({ id, reason: 'the module has no entry point' });
    } catch (e) {
      unmeasured.push({ id, reason: `not emitted: ${message(e)}` });
    }
    try {
      const kernels = kernelPrograms(id, source, module, emitter, kernelApi);
      programs.push(...kernels.programs);
      gl.push(...kernels.gl);
      unmeasured.push(...kernels.unmeasured);
    } catch (e) {
      unmeasured.push({
        id: `${id}#kernels`,
        reason: `not lowered: ${message(e)}`,
      });
    }
  }
}

const corpus: Corpus = {
  programs,
  gl,
  unmeasured,
  passes: emitter.variants.filter((v) => v !== DEFAULT_VARIANT),
};
writeFileSync(outFile!, JSON.stringify(corpus));
process.exit(0);
