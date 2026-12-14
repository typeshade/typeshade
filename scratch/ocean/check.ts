import { bothHalves } from '../../src/testing/both-halves.ts';
import { readFileSync } from 'node:fs';
for (const f of process.argv.slice(2)) {
  const src = readFileSync(f, 'utf8');
  const r = bothHalves(src, { fileName: f, compile: { readDocument: (p: string) => { try { return readFileSync(p.startsWith('/') ? p : p, 'utf8'); } catch { return undefined; } } } as never });
  console.log(`== ${f}\ncompile: ${r.result.diagnostics.length === 0 ? 'ok' : ''}`);
  for (const d of r.result.diagnostics) console.log(`  [${d.category}] ${d.code} L${(d as any).line ?? ''}: ${d.message}`);
  console.log(`editor: ${r.editor.length === 0 ? 'ok' : ''}`);
  for (const d of r.editor) console.log('  ' + d);
}
