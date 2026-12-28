import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [file, outFile] = process.argv.slice(2);
const kits = 'C:/Program Files (x86)/Windows Kits/10/bin';
const fxc = readdirSync(kits)
  .filter((d) => /^10\./.test(d))
  .sort()
  .reverse()
  .map((d) => join(kits, d, 'x64/fxc.exe'))
  .find(existsSync);
const text = readFileSync(file, 'utf8');
const run = (name, source, level = '/O2') =>
  new Promise((done) => {
    const input = `${outFile}.${name}.hlsl`;
    writeFileSync(input, source);
    const t = performance.now();
    const p = spawn(fxc, [
      '/nologo',
      '/T',
      'ps_5_0',
      '/E',
      'main',
      level,
      '/Fc',
      `${input}.asm`,
      input,
    ]);
    let log = '';
    p.stderr.on('data', (d) => (log += d));
    p.stdout.on('data', (d) => (log += d));
    const timer = setTimeout(() => p.kill(), 120_000);
    p.on('close', (status) => {
      clearTimeout(timer);
      const asm = status === 0 ? readFileSync(`${input}.asm`, 'utf8') : '';
      done({
        name,
        level,
        ms: Math.round(performance.now() - t),
        instructions: Number(/Approximately (\d+)/.exec(asm)?.[1] ?? NaN),
        error: status === 0 ? null : log.slice(0, 300) || 'stopped at 120 s',
      });
    });
  });
const bodies = [];
for (const m of text.matchAll(/^(\w+) (f_\w+)\([^;{]*\)\s*\{/gm)) {
  let depth = 1;
  let i = m.index + m[0].length;
  while (depth > 0) {
    if (text[i] === '{') depth++;
    if (text[i] === '}') depth--;
    i++;
  }
  const stub = m[1] === 'void' ? '' : `return (${m[1]})0;`;
  bodies.push({
    name: m[2],
    source: `${text.slice(0, m.index + m[0].length)}${stub}${text.slice(i - 1)}`,
  });
}
const rows = [];
for (const level of ['/O2', '/O2', '/Od', '/O0', '/O1', '/O3'])
  rows.push(await run('whole', text, level));
rows.forEach((r) => console.log(JSON.stringify(r)));
const queue = bodies.slice();
await Promise.all(
  [0, 1, 2].map(async () => {
    while (queue.length) {
      const b = queue.shift();
      rows.push(await run(b.name, b.source));
    }
  }),
);
rows.push(await run('whole', text));
rows.sort((a, b) => a.ms - b.ms);
rows.forEach((r) => console.log('ABLATE', JSON.stringify(r)));
writeFileSync(outFile, JSON.stringify(rows, null, 1));
