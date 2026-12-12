// Stage 2b server: serve.mjs of the repository (latency and bandwidth model) with the Windows fixes and per-copy URLs.
// /full/<n>/mesh.bin and /full/<n>/mesh.gltf map to the one Poly Haven file; /lod/<n>/c<i>.bin maps to the tile archive.
import { createServer } from 'node:http';
import { createReadStream, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const root = fileURLToPath(new URL('.', import.meta.url));
const work = join(root, '..', 'work');
const port = Number(opt('port', '8080'));
const bandwidth = Number(opt('bandwidth', '0'));
const dist = opt('dist', 'const');
const base = Number(opt('latency', '0'));
const median = Number(opt('median', String(base)));
const sigma = Number(opt('sigma', '0.5'));
const asset = opt('asset', 'coast_rocks_01');
const seed = Number(opt('seed', '1'));
const CHUNK = bandwidth ? 16 * 1024 : 256 * 1024;
const startedAt = performance.now();

const hash = (text) => {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};
const mulberry = (a) => () => {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const normal = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const drawLatency = (rand) => (dist === 'lognormal' ? median * Math.exp(sigma * normal(rand)) : base);
const occurrence = new Map();
const rngFor = (key) => {
  const n = (occurrence.get(key) ?? 0) + 1;
  occurrence.set(key, n);
  return mulberry(hash(`${key}#${n}`));
};

let nextFree = 0;
const pace = (n) => {
  if (!bandwidth) return 0;
  const now = performance.now();
  nextFree = Math.max(now, nextFree) + (n / bandwidth) * 1000;
  return nextFree - now;
};
// Why: setTimeout ticks at about 15.6 ms on Windows, which would cap the paced bandwidth near 1 MB/s.
const sleep = (ms) =>
  new Promise((done) => {
    const end = performance.now() + ms;
    const spin = () => (performance.now() >= end ? done() : setImmediate(spin));
    if (ms > 20) setTimeout(spin, ms - 17);
    else spin();
  });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const route = (url) => {
  const path = url.split('?')[0];
  if (path === '/' || path === '/index.html') return { file: join(root, 'index.html'), net: false };
  if (path === '/app.js') return { file: join(root, 'out', 'app.js'), net: false };
  let m = /^\/full\/(\d+)\/mesh\.(bin|gltf)$/.exec(path);
  if (m) return { file: join(work, 'src', m[2] === 'bin' ? `${asset}.bin` : `${asset}_2k.gltf`), net: true };
  m = /^\/lod\/(\d+)\/(c\d+\.bin)$/.exec(path);
  if (m) return { file: join(work, asset === 'coast_rocks_01' ? 'tiles64' : `tiles64-${asset}`, m[2]), net: true };
  return null;
};

const log = [];
createServer(async (req, res) => {
  if (req.url === '/__log') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(log));
  }
  const arrived = performance.now() - startedAt;
  const r = route(req.url);
  if (!r || !existsSync(r.file)) {
    res.writeHead(404);
    return res.end('not found');
  }
  const size = statSync(r.file).size;
  const ext = r.file.slice(r.file.lastIndexOf('.'));
  const header = { 'Content-Type': types[ext] ?? 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Length': size };
  const entry = { url: req.url.split('?')[0], bytes: size, arrived, latency: 0, doneAt: 0, aborted: false };
  log.push(entry);
  let closed = false;
  res.on('close', () => (closed = true));
  if (r.net) {
    entry.latency = drawLatency(rngFor(req.url));
    if (entry.latency > 0) await sleep(entry.latency);
  }
  res.writeHead(200, header);
  const stream = createReadStream(r.file, { highWaterMark: CHUNK });
  for await (const chunk of stream) {
    if (closed) {
      entry.aborted = true;
      stream.destroy();
      break;
    }
    if (r.net) {
      const wait = pace(chunk.length);
      if (wait > 0) await sleep(wait);
    }
    if (closed) continue;
    if (!res.write(chunk)) await new Promise((done) => {
      const settle = () => {
        res.off('drain', settle);
        res.off('close', settle);
        done();
      };
      res.on('drain', settle);
      res.on('close', settle);
    });
  }
  if (!closed) res.end();
  entry.doneAt = performance.now() - startedAt;
}).listen(port, () => console.log(`mesh-gpu server :${port} dist=${dist} latency=${base} median=${median} sigma=${sigma} seed=${seed} bandwidth=${bandwidth || 'unlimited'}`));
