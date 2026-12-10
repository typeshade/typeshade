import { createServer } from 'node:http';
import { createSecureServer } from 'node:http2';
import { createReadStream, readFileSync, statSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const root = opt('root', fileURLToPath(new URL('.', import.meta.url)));
const outDir = join(root, 'out');
const port = Number(opt('port', '8080'));
const protocol = opt('protocol', 'h1');
const bandwidth = Number(opt('bandwidth', '0'));
const dist = opt('dist', 'const');
const base = Number(opt('latency', '0'));
const median = Number(opt('median', String(base)));
const sigma = Number(opt('sigma', '0.5'));
const alpha = Number(opt('alpha', '2'));
const xm = Number(opt('xm', String(base)));
const seed = Number(opt('seed', '1'));
const loss = Number(opt('loss', '0'));
const rto = Number(opt('rto', '200'));
const MSS = 1460;
const CHUNK = 16 * 1024;
const startedAt = performance.now();

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.tsvt': 'application/octet-stream' };
const resolve = (path) => {
  const clean = normalize(decodeURIComponent(path.split('?')[0])).replaceAll('\\', '/').replace(/^(\.\.\/)+/, '');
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
const poisson = (rand, mean) => {
  let k = 0;
  let p = Math.exp(-mean);
  let s = p;
  const u = rand();
  while (u > s && k < 50) s += p *= mean / ++k;
  return k;
};
const drawLatency = (rand) => {
  if (dist === 'lognormal') return median * Math.exp(sigma * normal(rand));
  if (dist === 'pareto') return xm / Math.pow(1 - rand(), 1 / alpha);
  return base;
};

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
const sleep =
  process.platform === 'win32'
    ? (ms) =>
        new Promise((done) => {
          const end = performance.now() + ms;
          const spin = () => (performance.now() >= end ? done() : setImmediate(spin));
          if (ms > 20) setTimeout(spin, ms - 17);
          else spin();
        })
    : (ms) => new Promise((r) => setTimeout(r, ms));
const stallUntil = new WeakMap();
const connectionOf = (req) => req.stream?.session ?? req.socket;

const log = [];
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Range',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
  'Accept-Ranges': 'bytes',
};

const handler = async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    return res.end();
  }
  if (req.url === '/__log') {
    res.writeHead(200, { ...cors, 'content-type': 'application/json' });
    return res.end(JSON.stringify(log));
  }
  if (req.url === '/__reset') {
    log.length = 0;
    occurrence.clear();
    res.writeHead(200, cors);
    return res.end('ok');
  }
  const arrived = performance.now() - startedAt;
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
  const rangeHeader = req.headers.range ?? '';
  const range = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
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
  const bytes = end - start + 1;
  const entry = { wallArrived: Date.now(), wallDone: 0, url: req.url.split('?')[0], range: rangeHeader, bytes, arrived, latency: 0, stalls: 0, stallMs: 0, headersAt: 0, doneAt: 0 };
  log.push(entry);
  let closed = false;
  res.on('close', () => (closed = true));
  const rand = rngFor(`${req.url}|${rangeHeader}`);
  entry.latency = file.endsWith('.tsvt') || file.replaceAll('\\', '/').includes('/out/') ? drawLatency(rand) : 0;
  const packets = Math.ceil(bytes / MSS) + 1;
  entry.stalls = loss > 0 && entry.latency > 0 ? poisson(rand, packets * loss) : 0;
  const stallAt = entry.stalls ? Math.floor(rand() * Math.max(1, bytes - 1)) : -1;
  if (entry.latency > 0) await sleep(entry.latency);
  res.writeHead(status, header);
  entry.headersAt = performance.now() - startedAt;
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(file, { start, end, highWaterMark: CHUNK });
  let sent = 0;
  let stalled = entry.stalls === 0;
  const connection = connectionOf(req);
  entry.aborted = false;
  for await (const chunk of stream) {
    if (closed) {
      entry.aborted = true;
      stream.destroy();
      break;
    }
    if (!stalled && sent + chunk.length > stallAt) {
      stalled = true;
      const ms = entry.stalls * rto;
      entry.stallMs = ms;
      if (protocol === 'h2') stallUntil.set(connection, Math.max(stallUntil.get(connection) ?? 0, performance.now() + ms));
      else await sleep(ms);
    }
    const hold = (stallUntil.get(connection) ?? 0) - performance.now();
    if (hold > 0) await sleep(hold);
    const wait = pace(chunk.length);
    if (wait > 0) await sleep(wait);
    sent += chunk.length;
    if (closed) continue;
    if (!res.write(chunk)) {
      await new Promise((r) => {
        const settle = () => {
          res.off('drain', settle);
          res.off('close', settle);
          r();
        };
        res.on('drain', settle);
        res.on('close', settle);
      });
    }
  }
  if (!closed) res.end();
  entry.sent = sent;
  entry.doneAt = performance.now() - startedAt;
  entry.wallDone = Date.now();
};

const label = `protocol=${protocol} dist=${dist} latency=${base} median=${median} sigma=${sigma} alpha=${alpha} xm=${xm} seed=${seed} loss=${loss} rto=${rto} bandwidth=${bandwidth || 'unlimited'}`;
if (protocol === 'h2') {
  const dir = fileURLToPath(new URL('./tools/cert/', import.meta.url));
  const server = createSecureServer({ key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')), allowHTTP1: true }, handler);
  server.listen(port, () => console.log(`https/h2 on :${port} ${label}`));
} else {
  createServer(handler).listen(port, () => console.log(`http/1.1 on :${port} ${label}`));
}
