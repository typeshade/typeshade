import { readFileSync } from 'node:fs';
const r = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const byRange = new Map(r.serverLog.map((e) => [e.range, e]));
const rows = r.requestLog.map((p) => {
  const s = byRange.get(p.range);
  return s ? { bytes: p.bytes, page: p.endMs, pageHead: p.headMs, server: s.doneAt - s.arrived, serverHead: s.headersAt - s.arrived, latency: s.latency } : null;
}).filter(Boolean);
const mean = (k) => rows.reduce((a, x) => a + x[k], 0) / rows.length;
console.log(`n=${rows.length} meanPageTotal=${mean('page').toFixed(0)} meanPageHead=${mean('pageHead').toFixed(0)} meanServerTotal=${mean('server').toFixed(0)} meanServerHead=${mean('serverHead').toFixed(0)}`);
console.log('first rows', rows.slice(0, 8).map((x) => `${x.bytes}B page ${x.page.toFixed(0)}/${x.pageHead.toFixed(0)} srv ${x.server.toFixed(0)}/${x.serverHead.toFixed(0)}`).join(' | '));
const big = rows.filter((x) => x.page - x.server > 100);
console.log('rows where page-server > 100 ms:', big.length);
