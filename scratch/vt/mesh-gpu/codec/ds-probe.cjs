const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await b.newPage();
  await p.goto('about:blank');
  const r = await p.evaluate(async () => {
    const out = {};
    for (const f of ['deflate', 'deflate-raw', 'gzip', 'brotli', 'zstd']) {
      try { new DecompressionStream(f); out[f] = 'ok'; } catch (e) { out[f] = 'no: ' + e.message.slice(0, 60); }
    }
    out.ua = navigator.userAgent;
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
