const w = window as any;
const q = new URLSearchParams(location.search);
const concurrency = Number(q.get('concurrency') ?? '6');
const mode = q.get('mode') ?? 'timed';
const cacheMode = (q.get('cache') ?? 'default') as RequestCache;
const uniqueUrl = q.get('unique') === '1';
const busy = Number(q.get('busy') ?? '0');

async function main() {
  const plan: { range: string; start: number; bytes: number }[] = await (await fetch('/replay.json')).json();
  const t0 = performance.now();
  const rows: { bytes: number; headMs: number; endMs: number; queuedMs: number; wallIssued: number; wallEnd: number }[] = [];
  let running = 0;
  let next = 0;
  let blocker = 0;
  if (busy > 0) {
    const spin = () => {
      const until = performance.now() + busy;
      while (performance.now() < until);
      blocker = window.setTimeout(spin, 0);
    };
    spin();
  }
  await new Promise<void>((resolve) => {
    const pump = () => {
      while (running < concurrency && next < plan.length) {
        const item = plan[next++];
        const due = mode === 'timed' ? item.start : 0;
        const issue = () => {
          running++;
          const issued = performance.now();
          void fetch('/assets/sand-8k.tsvt' + (uniqueUrl ? `?r=${item.start}-${item.range}` : ''), { headers: { Range: item.range }, cache: cacheMode })
            .then(async (r) => {
              const headMs = performance.now() - issued;
              await r.arrayBuffer();
              rows.push({ wallIssued: performance.timeOrigin + issued, wallEnd: performance.timeOrigin + performance.now(), bytes: item.bytes, headMs, endMs: performance.now() - issued, queuedMs: issued - t0 - due });
            })
            .finally(() => {
              running--;
              if (rows.length === plan.length) resolve();
              else pump();
            });
        };
        const wait = due - (performance.now() - t0);
        if (wait > 0) setTimeout(issue, wait);
        else issue();
      }
    };
    pump();
  });
  clearTimeout(blocker);
  w.vtResults = { rows, meanEndMs: rows.reduce((a, r) => a + r.endMs, 0) / rows.length, meanHeadMs: rows.reduce((a, r) => a + r.headMs, 0) / rows.length };
  w.vtDone = true;
}
main();
