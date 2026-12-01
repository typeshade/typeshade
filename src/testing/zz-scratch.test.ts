import { it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CORPUS_FILES } from '../../examples/_example-file.js';
import { createTypeshadeLanguageService } from '../language-service/service.js';
import { compile } from '../compiler/ts/compile.js';
import { mutate } from './source-mutation.js';

it('sweep', () => {
  const dir = join(process.cwd(), 'examples');
  const files = CORPUS_FILES.filter((f) => !/^import /m.test(readFileSync(join(dir, f), 'utf8')));
  const svc = createTypeshadeLanguageService();
  const out: unknown[] = [];
  let v = 1; let n = 0;
  const t0 = Date.now();
  const SEEDS = Number(process.env.SEEDS ?? 20);
  for (const f of files) {
    const src = readFileSync(join(dir, f), 'utf8');
    for (let seed = 1; seed <= SEEDS; seed++) {
      const m = mutate(src, seed);
      if (!m) continue;
      n++;
      let c: string[] = [], e: string[] = [], thrown = '', wgsl = false, glsl = false, render = false;
      try {
        const r = compile(m.source, { fileName: 'a.shade.ts' });
        c = r.diagnostics.map((d) => `${d.category} ${d.code}: ${d.message}`);
        wgsl = r.wgsl !== undefined; glsl = r.glsl !== undefined;
        render = r.module.funcs.some((f) => f.stage === 'vertex' || f.stage === 'fragment');
      } catch (x) { thrown += 'compile: ' + String((x as Error).stack).split('\n').slice(0, 4).join(' | '); }
      try {
        svc.openDocument('a.shade.ts', m.source, ++v);
        e = svc.getDiagnostics('a.shade.ts').map((d) => `${d.severity} ${d.source} ${d.code}: ${d.message}`);
      } catch (x) { thrown += ' editor: ' + String((x as Error).stack).split('\n').slice(0, 4).join(' | '); }
      out.push({ f, seed, kind: m.kind, d: m.description, before: m.before, after: m.after, c, e, wgsl, glsl, render, thrown });
    }
  }
  console.log('ms', Date.now() - t0, n);
  writeFileSync(process.env.OUT!, JSON.stringify(out, null, 1));
}, 900000);
