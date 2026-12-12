// Stage 2b server: serve.mjs of the repository (latency and bandwidth model) with the Windows fixes and per-copy URLs.
// /full/<n>/mesh.bin and /full/<n>/mesh.gltf map to the one Poly Haven file; /lod/<n>/c<i>.bin maps to the tile archive.
import { createServer } from 'node:http';
import { createReadStream, statSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { createSecureServer } from 'node:http2';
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
const protocol = opt('protocol', 'h1');
const sceneName = opt('scene', '');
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

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' };
const route = (url) => {
  const path = url.split('?')[0];
  if (path === '/' || path === '/index.html') return { file: join(root, 'index.html'), net: false };
  if (path === '/app.js') return { file: join(root, 'out', 'app.js'), net: false };
  if (path === '/decode-worker.js') return { file: join(root, 'out', 'decode-worker.js'), net: false };
  if (path === '/bench.js') return { file: join(root, 'out', 'bench.js'), net: false };
  if (path === '/bench.html') return { file: join(root, 'bench.html'), net: false };
  if (path === '/draco_decoder_nodejs.js' || path === '/draco_decoder.wasm') return { file: join(root, 'node_modules', 'draco3d', path.slice(1)), net: false };
  let m = /^\/full\/(\d+)\/mesh\.(bin|gltf)$/.exec(path);
  if (m) return { file: join(work, 'src', m[2] === 'bin' ? `${asset}.bin` : `${asset}_2k.gltf`), net: true };
  m = /^\/lod\/(\d+)\/(c\d+\.bin)$/.exec(path);
  if (m) return { file: join(work, asset === 'coast_rocks_01' ? 'tiles64' : `tiles64-${asset}`, m[2]), net: true };
  return null;
};

const CHUNK_BYTES = 65536;
const tileDir = join(work, asset === 'coast_rocks_01' ? 'tiles64' : `tiles64-${asset}`);
const chunkFiles = readdirSync(tileDir)
  .filter((f) => /^c\d+\.bin$/.test(f))
  .sort((a, b) => Number(a.slice(1, -4)) - Number(b.slice(1, -4)));
const chunkBuffers = chunkFiles.map((f) => readFileSync(join(tileDir, f)));
const archive = Buffer.concat(chunkBuffers);
const sceneFile = sceneName ? readFileSync(join(work, `scene-${asset.replace('coast_rocks_', '')}-${sceneName}.bin`)) : null;
const fileCache = new Map();
const fileBuffer = (file) => {
  if (!fileCache.has(file)) fileCache.set(file, readFileSync(file));
  return fileCache.get(file);
};

const log = [];
const handler = async (req, res) => {
  const arrived = performance.now() - startedAt;
  const [path, query = ''] = req.url.split('?');
  if (path === '/__log') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(log));
  }
  if (path === '/__now') {
    res.writeHead(200, { 'content-type': 'text/plain', 'Cache-Control': 'no-store' });
    return res.end(String(performance.now() - startedAt));
  }
  const params = new URLSearchParams(query);
  const id = params.get('r');
  let body = null;
  let status = 200;
  let rangeHeader = '';
  let net = true;
  let buildMs = 0;
  let key = path;
  const extra = {};
  let m;
  if (path === '/bundle') {
    const items = (params.get('l') ?? '').split(',').filter(Boolean).map((t) => Number(t.split(':')[1]));
    const parts = items.map((c) => chunkBuffers[c]);
    if (parts.some((b) => !b)) {
      res.writeHead(404);
      return res.end('not found');
    }
    body = Buffer.concat(parts);
    extra['x-chunk-sizes'] = parts.map((b) => b.length).join(',');
    key = `bundle?${params.get('l')}`;
  } else if (path === '/tiles') {
    const t0 = performance.now();
    const items = (params.get('l') ?? '').split(',').filter(Boolean).map((t) => t.split(':').map(Number));
    const parts = items.map(([, offset, length]) => archive.subarray(offset, offset + length));
    if (parts.some((b, i) => b.length !== items[i][2])) {
      res.writeHead(404);
      return res.end('not found');
    }
    body = Buffer.concat(parts);
    extra['x-chunk-sizes'] = parts.map((b) => b.length).join(',');
    extra['x-build-ms'] = String(performance.now() - t0);
    key = `tiles?${params.get('l')}`;
    buildMs = performance.now() - t0;
  } else if (path === '/scene.bin' && sceneFile) {
    rangeHeader = req.headers.range ?? '';
    const r = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
    if (r) {
      const start = Number(r[1]);
      const end = Math.min(sceneFile.length - 1, r[2] === '' ? sceneFile.length - 1 : Number(r[2]));
      if (start > end) {
        res.writeHead(416);
        return res.end();
      }
      body = sceneFile.subarray(start, end + 1);
      status = 206;
      extra['Content-Range'] = `bytes ${start}-${end}/${sceneFile.length}`;
    } else body = sceneFile;
    key = `${path}|${rangeHeader}`;
  } else if ((m = /^\/lod\/(\d+)\/archive\.bin$/.exec(path))) {
    rangeHeader = req.headers.range ?? '';
    const r = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
    if (r) {
      const start = Number(r[1]);
      const end = Math.min(archive.length - 1, r[2] === '' ? archive.length - 1 : Number(r[2]));
      if (start > end) {
        res.writeHead(416);
        return res.end();
      }
      body = archive.subarray(start, end + 1);
      status = 206;
      extra['Content-Range'] = `bytes ${start}-${end}/${archive.length}`;
    } else body = archive;
    key = `${path}|${rangeHeader}`;
  } else {
    const r = route(req.url);
    if (!r || !existsSync(r.file)) {
      res.writeHead(404);
      return res.end('not found');
    }
    body = fileBuffer(r.file);
    net = r.net;
    extra['Content-Type'] = types[r.file.slice(r.file.lastIndexOf('.'))] ?? 'application/octet-stream';
  }
  const header = { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Length': body.length, ...extra };
  const entry = { id, url: path, range: rangeHeader, bytes: body.length, arrived, latency: 0, headersAt: 0, doneAt: 0, aborted: false, sent: 0, buildMs, urlLen: req.url.length };
  log.push(entry);
  let closed = false;
  res.on('close', () => (closed = true));
  if (net) {
    entry.latency = drawLatency(rngFor(key));
    if (entry.latency > 0) await sleep(entry.latency);
  }
  res.writeHead(status, header);
  entry.headersAt = performance.now() - startedAt;
  for (let at = 0; at < body.length; at += CHUNK) {
    if (closed) {
      entry.aborted = true;
      break;
    }
    const piece = body.subarray(at, at + CHUNK);
    if (net) {
      const wait = pace(piece.length);
      if (wait > 0) await sleep(wait);
    }
    if (closed) continue;
    entry.sent += piece.length;
    if (!res.write(piece))
      await new Promise((done) => {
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
};

const label = `mesh-gpu server :${port} protocol=${protocol} dist=${dist} latency=${base} median=${median} sigma=${sigma} seed=${seed} bandwidth=${bandwidth || 'unlimited'} chunks=${chunkBuffers.length} archive=${archive.length} scene=${sceneName || 'none'}${sceneFile ? ' ' + sceneFile.length : ''}`;
if (protocol === 'h2') {
  const dir = join(root, '..', 'tools', 'cert');
  createSecureServer({ key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')), allowHTTP1: true, maxHeaderListSize: 1 << 20 }, handler).listen(port, () => console.log(label));
} else createServer({ maxHeaderSize: 1 << 20 }, handler).listen(port, () => console.log(label));
