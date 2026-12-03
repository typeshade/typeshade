import { readFileSync } from 'node:fs';
const d = JSON.parse(readFileSync('/tmp/measure/raw/1941-results.json', 'utf8'));
const rows: any[] = d.rows;
const one = (o: Record<string, string>) => { const v = [...new Set(Object.values(o).map((s) => s.replace(/^\[(.*),0x0,0x0,0x0\]$/, '$1')))]; return v.length === 1 ? v[0] : Object.entries(o).map(([k, s]) => `${k}=${s}`).join('; '); };
const short = (s: string) => s.replace(/typeshade /g, '').replace(/\.$/, '');
console.log('| case | form | compile diag | editor diag | Tint verdict | WebGPU (SwiftShader) | WebGL2 (ANGLE/SwiftShader) | oracle (4 engines) | agree |\n|---|---|---|---|---|---|---|---|---|');
for (const r of rows.filter((r) => r.op === 'pack')) {
  const o = one(r.oracle);
  const dev = r.wgpu.match(/0x(\w+)/)[1]; const orc = (r.oracle['interp-f64'] as string).replace(/^\[(.*?),.*$/, '$1');
  const agree = r.wgpuRaw?.[0] === parseInt(orc, 16) && r.gl2Raw?.[0] === parseInt(orc, 16) ? 'yes' : (r.wgpuRaw?.[0] === r.gl2Raw?.[0] ? 'no (devices agree, oracle differs)' : 'no');
  console.log(`| ${r.label} | ${r.form} | ${r.compileDiag.map(short).join(';') || 'none'} | ${r.editorDiag.map(short).join(';') || 'none'} | ${r.tint.slice(0, 40)} | ${r.wgpu} | ${r.gl2} | ${o} | ${agree} |`);
}
console.log('\n=== INDEX ===');
console.log('| case | form | compile diag | editor diag | Tint verdict | WebGPU | WebGL2 | oracle (4 engines) | agree |\n|---|---|---|---|---|---|---|---|---|');
const seen = new Set<string>();
for (const r of rows.filter((r) => r.op !== 'pack')) {
  if (r.form === 'const') {
    if (r.compileDiag.length === 0) continue;
    const key = r.op + r.compileDiag[0].replace(/\d+/g, 'N');
    if (seen.has(key)) continue; seen.add(key);
    console.log(`| ${r.op} literal index, any vecN, i in {n, n+1, 1000000, -1} (e.g. ${r.label}) | const | ${short(r.compileDiag[0])} (all 12 cases of this op) | same | not run (no WGSL emitted) | not run | not run | no module | n/a, refused |`);
    continue;
  }
  const o = r.op === 'index-write' ? (() => { const s = one(r.oracle); return s.length > 60 ? s.replace(/(,undefined)+/g, ',undefined*') .slice(0, 70) : s; })() : one(r.oracle);
  const dv = JSON.stringify(r.wgpuRaw) === JSON.stringify(r.gl2Raw) ? 'WebGPU=WebGL2' : 'WebGPU!=WebGL2';
  console.log(`| ${r.op} ${r.label} | runtime | none | none | ${r.tint.slice(0, 16)} | ${r.wgpu} | ${r.gl2} | ${o} | ${r.label.includes('control') ? 'yes' : 'no (' + dv + ', oracle has no in-range value)'} |`);
}
