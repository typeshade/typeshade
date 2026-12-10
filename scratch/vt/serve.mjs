import { createServer } from 'node:http';
import { createReadStream, statSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const root = opt('root', new URL('.', import.meta.url).pathname);
const outDir = join(root, 'out');
const port = Number(opt('port', '8080'));
const latencyMs = Number(opt('latency', '0'));
const bandwidth = Number(opt('bandwidth', '0'));
const CHUNK = 16 * 1024;

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.tsvt': 'application/octet-stream' };
const resolve = (path) => {
  const clean = normalize(decodeURIComponent(path.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  if (clean === '/' || clean === '/index.html') return join(root, 'index.html');
  if (clean.startsWith('/assets/')) {
    for (const base of [join(root, 'assets'), outDir]) {
      const file = join(base, clean.slice('/assets/'.length));
      if (existsSync(file)) return file;
    }
    return null;
  }
  const file = join(outDir, clean);
  return existsSync(file) ? file : null;
};

let nextFree = 0;
const stats = { requests: 0, bytes: 0 };
const pace = (n) => {
  if (!bandwidth) return 0;
  const now = Date.now();
  nextFree = Math.max(now, nextFree) + (n / bandwidth) * 1000;
  return nextFree - now;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Range',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
  'Accept-Ranges': 'bytes',
};

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    return res.end();
  }
  if (req.url === '/__stats') {
    res.writeHead(200, { ...cors, 'content-type': 'application/json' });
    return res.end(JSON.stringify(stats));
  }
  const file = resolve(req.url);
  if (!file) {
    res.writeHead(404, cors);
    return res.end('not found');
  }
  const size = statSync(file).size;
  const header = { ...cors, 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' };
  let start = 0;
  let end = size - 1;
  let status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range) {
    if (range[1] === '' && range[2] !== '') {
      start = Math.max(0, size - Number(range[2]));
    } else {
      start = Number(range[1]);
      if (range[2] !== '') end = Math.min(Number(range[2]), size - 1);
    }
    if (start > end || start >= size) {
      res.writeHead(416, { ...cors, 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    status = 206;
    header['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  header['Content-Length'] = end - start + 1;
  stats.requests++;
  if (latencyMs) await sleep(latencyMs);
  res.writeHead(status, header);
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(file, { start, end, highWaterMark: CHUNK });
  for await (const chunk of stream) {
    const wait = pace(chunk.length);
    if (wait > 0) await sleep(wait);
    stats.bytes += chunk.length;
    if (!res.write(chunk)) await new Promise((r) => res.once('drain', r));
  }
  res.end();
}).listen(port, () => console.log(`serving ${root} on :${port} latency=${latencyMs}ms bandwidth=${bandwidth || 'unlimited'}B/s`));
