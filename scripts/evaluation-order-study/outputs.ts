import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile } from '../../src/compiler/ts/compile.js';
import {
  FORMS,
  orderedKernels,
  orderedPrograms,
} from '../../src/compiler/ts/written-order-differential/programs.js';
import { programsThatKeepAName } from '../../src/compiler/ts/written-order-differential/names.js';
import {
  diskReader,
  exampleSources,
  fixtureSources,
} from '../../src/language-service/parity-corpus/sources.js';

import { KERNELS, PROGRAMS } from './programs.js';

const root = resolve(import.meta.dirname, '../..');
const out = process.argv[2]!;
const texts: Record<string, { wgsl: string; glsl: string; said: string }> = {};
const readDocument = diskReader(root);
const take = (name: string, source: string, fileName?: string): void => {
  try {
    const r = compile(source, fileName === undefined ? {} : { fileName, readDocument });
    texts[name] = {
      wgsl: r.wgsl ?? '',
      glsl: (r.glsl?.vertex ?? '') + (r.glsl?.fragment ?? ''),
      said: r.diagnostics.map((d) => `${d.code} ${d.message}`).join('\n'),
    };
  } catch (error) {
    texts[name] = { wgsl: '', glsl: '', said: `throws ${(error as Error).message}` };
  }
};

const examples = exampleSources(root);
const takeExamples = (): void => {
  for (const e of examples) for (const d of e.documents) take(`example ${d.uri}`, d.text, d.uri);
};
takeExamples();
const start = performance.now();
takeExamples();
const compileMs = performance.now() - start;
for (const f of await fixtureSources(root))
  for (const d of f.documents) take(`fixture ${f.id} ${d.uri}`, d.text);
for (const form of Object.keys(FORMS))
  orderedPrograms(form, 14).forEach((source, i) => take(`order ${form} ${i}`, source));
take('order kernels', orderedKernels(12));
for (const { name, source } of programsThatKeepAName) take(`name ${name}`, source);

for (const { issue, form, source } of [...PROGRAMS, ...KERNELS])
  take(`study ${issue} ${form}`, source);

const bytes = (part: 'wgsl' | 'glsl'): number =>
  Object.entries(texts)
    .filter(([name]) => name.startsWith('example '))
    .reduce((sum, [, t]) => sum + t[part].length, 0);
console.log(
  `${Object.keys(texts).length} programs, examples ${examples.length}: wgsl ${bytes('wgsl')}, glsl ${bytes('glsl')}, compile ${compileMs.toFixed(0)} ms`,
);
writeFileSync(out, JSON.stringify(texts));
process.exit(0);
