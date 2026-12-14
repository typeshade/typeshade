export interface CensusRow { count: number; maxMs: number; over8: number; over10: number; over25: number }

// stopms raises the stop above 10 ms, to at most 25, for a desktop whose owner runs a game and
// allowed it (REPORT.md section 21). Submissions above 10 ms are still counted.
// software=1 (set by run.ts when REALGPU is not set) is a CPU rasteriser with no desktop to protect: no stop.
const query = new URLSearchParams(globalThis.location?.search ?? '');
export const STOP_MS = query.get('software') === '1' ? Infinity : Math.min(25, Number(query.get('stopms') ?? 10));

const rows: Record<string, CensusRow> = {};
const slow: { phase: string; ms: number }[] = [];
let phase = 'setup';
const pending: Promise<void>[] = [];
let tripped = '';

export const setPhase = (name: string) => { const before = phase; phase = name; return before; };

export function installCensus(device: any) {
  const queue = device.native.queue;
  const real = queue.submit.bind(queue);
  queue.submit = (buffers: unknown) => {
    if (tripped) throw new Error(`stop rule: ${tripped}; census ${JSON.stringify(rows)}`);
    const name = phase;
    const t = performance.now();
    real(buffers);
    pending.push(queue.onSubmittedWorkDone().then(() => {
      const ms = performance.now() - t;
      const row = (rows[name] ??= { count: 0, maxMs: 0, over8: 0, over10: 0, over25: 0 });
      row.count++;
      row.maxMs = Math.max(row.maxMs, +ms.toFixed(1));
      if (ms > 8) row.over8++;
      if (ms > 10) {
        row.over10++;
        slow.push({ phase: name, ms: +ms.toFixed(1) });
      }
      if (ms > STOP_MS) {
        tripped ||= `a ${name} submission took ${ms.toFixed(1)} ms, above ${STOP_MS} ms`;
        console.log(`stop rule tripped: ${tripped}`);
      }
      if (ms > 25) row.over25++;
    }));
  };
}

export async function census() {
  await Promise.all(pending.splice(0));
  return { phases: rows, slow: slow.slice(0, 40) };
}

export async function hardStop(where: string) {
  const c = await census();
  const bad = c.slow.filter((s) => s.ms > STOP_MS);
  if (bad.length) throw new Error(`hard stop at ${where}: ${bad.length} submission(s) above ${STOP_MS} ms: ${JSON.stringify(bad)}; census ${JSON.stringify(c.phases)}`);
}
