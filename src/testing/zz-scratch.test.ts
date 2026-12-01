import { it } from 'vitest';
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CORPUS_FILES } from '../../examples/_example-file.js';
import { createTypeshadeLanguageService } from '../language-service/service.js';
import { compile } from '../compiler/ts/compile.js';
import { mutate } from './source-mutation.js';

it('measure', () => {
  const dir = join(process.cwd(), 'examples');
  const files = CORPUS_FILES.filter((f) => !/^import /m.test(readFileSync(join(dir, f), 'utf8')) && statSync(join(dir,f)).size < 1900);
  console.log('files', files.length);
  const svc = createTypeshadeLanguageService();
  const out: unknown[] = [];
  let v = 1;
  const t0 = Date.now();
  for (const f of files) {
    const src = readFileSync(join(dir, f), 'utf8');
    for (let seed = 1; seed <= 6; seed++) {
      const m = mutate(src, seed);
      if (!m) continue;
      const r = compile(m.source, { fileName: 'a.shade.ts' });
      svc.openDocument('a.shade.ts', m.source, ++v);
      const ed = svc.getDiagnostics('a.shade.ts');
      out.push({ f, seed, kind: m.kind, d: m.description,
        c: r.diagnostics.map((d) => `${d.category} ${d.code}: ${d.message}`),
        e: ed.map((d) => `${d.severity} ${d.source} ${d.code}: ${d.message}`), wgsl: r.wgsl !== undefined, glsl: r.glsl !== undefined });
    }
  }
  console.log('ms', Date.now() - t0, out.length);
  writeFileSync(process.env.OUT!, JSON.stringify(out, null, 1));
}, 300000);
