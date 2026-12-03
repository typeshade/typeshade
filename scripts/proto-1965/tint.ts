import { chromium } from 'playwright';
import { gateBrowserSettings } from '../gate-browser.js';

const results = JSON.parse(await Bun.file('/tmp/measure/raw/1965-results.json').text()) as {
  label: string;
  compiler?: string[];
  source: string;
}[];
import { compile } from '../../src/compiler/ts/compile.js';

const items = results
  .filter((r) => r.compiler?.length === 0)
  .map((r) => ({ label: r.label, wgsl: compile(r.source, { fileName: 'a.shade.ts' }).wgsl ?? '' }));
const s = gateBrowserSettings(process.env);
const b = await chromium.launch(s.launch);
const p = await b.newPage();
await p.route('https://gate.test/', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
await p.goto('https://gate.test/');
const out = await p.evaluate(async (list) => {
  const adapter = await (navigator as any).gpu.requestAdapter();
  const d = await adapter.requestDevice();
  const lines: string[] = [];
  for (const it of list) {
    const ci = await d.createShaderModule({ code: it.wgsl }).getCompilationInfo();
    const e = ci.messages.filter((m: any) => m.type === 'error');
    lines.push(`${it.label} => ${e.length ? 'REFUSED ' + e.map((m: any) => m.message).join(' | ') : 'Tint accepts'}`);
  }
  return lines.join('\n');
}, items);
console.log(out);
await b.close();
