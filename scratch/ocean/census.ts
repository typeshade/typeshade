export interface CensusRow { count: number; maxMs: number; over10: number; over25: number }

const rows: Record<string, CensusRow> = {};
const slow: { phase: string; ms: number }[] = [];
let phase = 'setup';
const pending: Promise<void>[] = [];

export const setPhase = (name: string) => { const before = phase; phase = name; return before; };

export function installCensus(device: any) {
  const queue = device.native.queue;
  const real = queue.submit.bind(queue);
  queue.submit = (buffers: unknown) => {
    const name = phase;
    const t = performance.now();
    real(buffers);
    pending.push(queue.onSubmittedWorkDone().then(() => {
      const ms = performance.now() - t;
      const row = (rows[name] ??= { count: 0, maxMs: 0, over10: 0, over25: 0 });
      row.count++;
      row.maxMs = Math.max(row.maxMs, +ms.toFixed(1));
      if (ms > 10) { row.over10++; slow.push({ phase: name, ms: +ms.toFixed(1) }); }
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
  const bad = c.slow.filter((s) => s.ms > 25);
  if (bad.length) throw new Error(`hard stop at ${where}: ${bad.length} submission(s) above 25 ms: ${JSON.stringify(bad)}; census ${JSON.stringify(c.phases)}`);
}
