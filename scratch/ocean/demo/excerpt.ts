import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../../../src/index.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const srcDir = resolve(here, '..', 'src');
const read = (p: string) => readFileSync(p, 'utf8');
const options = (file: string) =>
  ({
    fileName: file,
    readDocument: (p: string) => {
      try {
        return read(p);
      } catch {
        return undefined;
      }
    },
  }) as never;

const ENTRY_MODULES = ['sky', 'scene', 'water', 'shore', 'sim'].map((n) =>
  join(srcDir, `${n}.shade.ts`),
);

function closure(files: string[]): string[] {
  const seen = new Set<string>();
  const visit = (f: string) => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const m of read(f).matchAll(/from\s+"(\.[^"]+\.shade\.ts)"/g))
      visit(resolve(dirname(f), m[1]!));
  };
  files.forEach(visit);
  return [...seen].sort();
}

function functionBlock(text: string, name: string, keyword: 'function' | 'fn'): string {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^(export )?${keyword} ${name}\\b`).test(l));
  if (start < 0) throw new Error(`no function ${name}`);
  let end = start;
  while (lines[end] !== '}') end++;
  return lines.slice(start, end + 1).join('\n');
}

const glitter = join(srcDir, 'glitter.shade.ts');
const source = read(glitter);
const compiled = compile(source, options(glitter)) as unknown as {
  diagnostics: unknown[];
  wgsl: string;
};
if ((compiled.diagnostics as { category: string }[]).some((d) => d.category === 'error'))
  throw new Error('glitter.shade.ts: errors');

const ts = ['smithLambda', 'sunGlitter']
  .map((n) => functionBlock(source, n, 'function'))
  .join('\n\n');
const wgsl = ['smithLambda', 'sunGlitter']
  .map((n) => functionBlock(compiled.wgsl, n, 'fn'))
  .join('\n\n');

const files = closure(ENTRY_MODULES);
const sourceLines = files.reduce((n, f) => n + read(f).split('\n').length, 0);
let wgslBytes = 0;
let all = '';
for (const f of ENTRY_MODULES) {
  const r = compile(read(f), options(f)) as unknown as { diagnostics: unknown[]; wgsl: string };
  const errors = (r.diagnostics as { category: string }[]).filter((d) => d.category === 'error');
  if (errors.length) throw new Error(`${f}: ${JSON.stringify(r.diagnostics.slice(0, 2))}`);
  wgslBytes += Buffer.byteLength(r.wgsl);
  all += r.wgsl;
}
const count = (re: RegExp) => (all.match(re) ?? []).length;
const stats = {
  commit: process.env.COMMIT ?? '',
  shaderFiles: files.length,
  sourceLines,
  wgslBytes,
  computeEntries: count(/@compute/g),
  storageTextureTypes: count(/texture_storage_\w+/g),
  textureArrayTypes: count(/texture_(storage_)?2d_array/g),
  excerptSource: 'scratch/ocean/src/glitter.shade.ts',
  tsLines: ts.split('\n').length,
  wgslLines: wgsl.split('\n').length,
};
writeFileSync(
  join(here, 'page', 'excerpt.json'),
  JSON.stringify({ ts, wgsl, stats }, null, 2) + '\n',
);
console.log(JSON.stringify(stats, null, 2));
