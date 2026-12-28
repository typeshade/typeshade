import { writeFileSync } from 'node:fs';
import { shadeExamples } from '../../examples/_shade.js';
import { glslPair } from '../../examples/_pair.js';
import { glslEs300Backend } from '../../src/core/backends/glsl/backend.js';
import { DEFAULT_PASSES, fixpoint } from '../../src/core/passes/opt/optimize.js';

const { module } = shadeExamples.find((e) => e.id === 'capsule-corp-namek-class')!;
const backend = glslEs300Backend as { optimize: typeof glslEs300Backend.optimize };
const original = backend.optimize;
const without = (...names: string[]) => (m: Parameters<typeof original>[0]) =>
  fixpoint(m, DEFAULT_PASSES.filter((p) => !names.includes(p.name)));
const variants: Record<string, typeof original> = {
  default: original,
  'no-unroll': without('unrollLoops'),
  'no-cse': without('cse', 'cseLocal', 'gvn'),
  'no-licm': without('licm'),
  'no-ifconvert': without('ifConvert'),
  'no-final-pass': (m) => m,
};
const out: Record<string, { vertex: string; fragment: string }> = {};
for (const [name, optimize] of Object.entries(variants)) {
  backend.optimize = optimize;
  out[name] = glslPair(module);
  const f = out[name].fragment;
  console.log(name, 'chars', f.length, 'loops', f.match(/\bfor\s*\(/g)?.length ?? 0, 'hash12', f.match(/hash12\(/g)?.length ?? 0, 'same as default', f === out.default!.fragment);
}
writeFileSync(process.argv[2]!, JSON.stringify(out));
process.exit(0);
