import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'results-realgpu');
const logs = join(res, 'logs');
const lines: string[] = [];
const say = (s: string) => { lines.push(s); console.log(s); };
const total: Record<string, { count: number; maxMs: number; over10: number; over25: number }> = {};
let runs = 0, pageSeconds = 0, waveBusyMs = 0;
for (const file of readdirSync(logs).filter((f) => f.startsWith('s15-') && f.endsWith('.log')).sort()) {
  const text = readFileSync(join(logs, file), 'utf8');
  const line = text.split(/\r?\n/).find((l) => l.startsWith('[page] census: '));
  if (!line) { say(`${file}: no census`); continue; }
  const census = JSON.parse(line.slice('[page] census: '.length));
  runs++;
  pageSeconds += Number(/, page ([\d.]+) s,/.exec(text)?.[1] ?? 0);
  for (const m of text.matchAll(/^\[page\] seed \d: .*?"busyMs":([\d.]+)/gm)) waveBusyMs += Number(m[1]);
  const parts: string[] = [];
  for (const [phase, row] of Object.entries(census.phases as typeof total)) {
    const t = (total[phase] ??= { count: 0, maxMs: 0, over10: 0, over25: 0 });
    t.count += row.count; t.maxMs = Math.max(t.maxMs, row.maxMs); t.over10 += row.over10; t.over25 += row.over25;
    parts.push(`${phase} ${row.count}/${row.maxMs}/${row.over10}`);
  }
  say(`${file}: ${parts.join(', ')}`);
}
say(`runs ${runs}, page time ${pageSeconds.toFixed(0)} s, wave busy ${(waveBusyMs / 1000).toFixed(0)} s`);
for (const [phase, t] of Object.entries(total)) say(`total ${phase}: submissions ${t.count}, max ${t.maxMs} ms, above 10 ms ${t.over10}, above 25 ms ${t.over25}`);
writeFileSync(join(res, 'submissions-s15.txt'), `per run: phase count/max ms/above 10 ms\n${lines.join('\n')}\n`);
