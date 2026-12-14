// Measure mode in jsdom: no navigator.gpu, emulated network (LAT ms + size/BW), resource timing filled from the stub.
import fs from 'node:fs'; import { JSDOM, VirtualConsole } from 'jsdom';
const ROOT = process.env.ROOT, LAT = +(process.env.LAT || 80), BW = +(process.env.BW || 6e6);
const html = fs.readFileSync(ROOT + 'index.html', 'utf8');
const entries = [];
const vc = new VirtualConsole(); vc.on('jsdomError', (e) => console.log('JSDOM ERROR', e.message, e.detail && e.detail.stack || '')); vc.on('error', (...a) => console.log('page error', ...a));
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://artifact.test/x/y/index.html' + (process.env.Q || ''), virtualConsole: vc,
  beforeParse(w) {
    w.DecompressionStream = DecompressionStream; w.Response = Response; w.Blob = Blob; w.TextDecoder = TextDecoder; w.Intl = Intl; w.matchMedia = () => ({ matches: false });
    w.HTMLCanvasElement.prototype.getContext = () => null;
    const perf = w.performance, ge = () => [];
    perf.getEntriesByType = (t) => t === 'resource' ? entries.slice() : t === 'navigation' ? [{ nextHopProtocol: 'h2' }] : ge(t);
    perf.setResourceTimingBufferSize = () => {};
    w.fetch = async (u, o = {}) => {
      const abs = new URL(String(u), 'https://artifact.test/x/y/index.html').href, rel = abs.replace('https://artifact.test/x/y/', '');
      const e = { name: abs, startTime: perf.now(), responseEnd: 0, duration: 0, nextHopProtocol: 'h2', encodedBodySize: 0 }; entries.push(e);
      const buf = fs.readFileSync(ROOT + rel);
      await new Promise((res, rej) => { const id = setTimeout(res, LAT + buf.length / BW * 1000); const s = o.signal; if (s) s.addEventListener('abort', () => { clearTimeout(id); rej(new DOMException('aborted', 'AbortError')); }); })
        .finally(() => { e.responseEnd = perf.now(); e.duration = e.responseEnd - e.startTime; });
      e.encodedBodySize = buf.length; return new Response(buf, { status: 200 });
    };
  } });
const w = dom.window, t0 = Date.now();
while (w.document.title !== 'measure done' && Date.now() - t0 < 240000) await new Promise((r) => setTimeout(r, 200));
const txt = (w.document.getElementById('measure') || {}).textContent || '(no output)';
fs.writeFileSync(process.env.OUT || '/tmp/t7.txt', txt);
const lines = txt.split('\n'); console.log(lines.filter((l) => !/^\S+\.(bin|txt)\s/.test(l)).join('\n')); console.log('table rows', lines.filter((l) => /^\S+\.(bin|txt)\s/.test(l)).length, '· wall', Date.now() - t0, 'ms');
process.exit(0);
