import { array } from 'typeshade/runtime';
import { Pacer, type PacerOptions } from './pacer.ts';
import { setPhase } from './census.ts';

export const STATE_STRIDE = 23;
const WARM = 3;
const AIM_MS = 4.5;
const CUT_MS = 7.5;
const HOLD_MS = 6.0;
const OVERHEAD_MS = 3.5;

export interface WaveStats {
  slots: number;
  dispatches: number;
  submissions: number;
  meanMs: number;
  maxMs: number;
  maxAfterWarmMs: number;
  p50Ms: number;
  p99Ms: number;
  over10: number;
  warmMs: number;
  warmTallyMs: number;
  overAll: number;
  firstMs: number[];
  finalUnits: number;
  meanUnits: number;
  seconds: number;
  samplesTotal: number;
  samplesMin: number;
  samplesPerPixel: number;
  sppPerSecond: number;
  complete: boolean;
  aborted: boolean;
  abortMessage: string;
  busyMs: number;
  sleptMs: number;
}

export class WaveRunner {
  readonly ps: any;
  readonly progress = array(256 * 4, 'f32');
  constructor(private readonly device: any, private readonly entries: { advance: any; tally: any }, readonly slots: number, private readonly options: PacerOptions) {
    this.ps = array(slots * STATE_STRIDE * 4, 'f32');
  }

  private async progressOf(pacer: Pacer, R: object): Promise<{ min: number; sum: number }> {
    const fr = this.device.frame();
    fr.dispatch(this.entries.tally, { R, ps: this.ps, progress: this.progress } as never, [1, 1, 1]);
    await pacer.submitTimed(fr);
    const data = Float32Array.from(await this.progress.read());
    let min = Infinity, sum = 0;
    for (let i = 0; i < 256; i++) { min = Math.min(min, data[i * 4]!); sum += data[i * 4 + 1]!; }
    return { min, sum };
  }

  async run(bindings: Record<string, unknown>, R0: Record<string, unknown>, sink: Record<string, unknown>, target: number, maxSeconds: number, tallyEvery = 16): Promise<WaveStats> {
    const groups = Math.ceil(this.slots / 64);
    const base = { ...R0, slots: this.slots, target };
    const times: number[] = [];
    let hold = 0;
    let units = 1, unitsSum = 0, dispatches = 0, complete = false, aborted = false, abortMessage = '';
    let last = { min: 0, sum: 0 };
    const phaseBefore = setPhase('warm');
    const warm = this.device.frame();
    warm.dispatch(this.entries.advance, { ...bindings, R: { ...base, budget: 0 }, ps: this.ps, ...sink } as never, [1, 1, 1]);
    const w0 = performance.now();
    await warm.submit();
    const warmMs = performance.now() - w0;
    const warmTally = this.device.frame();
    warmTally.dispatch(this.entries.tally, { R: { ...base, budget: 0 }, ps: this.ps, progress: this.progress } as never, [1, 1, 1]);
    const w1 = performance.now();
    await warmTally.submit();
    const warmTallyMs = performance.now() - w1;
    await new Promise<void>((r) => setTimeout(r, 50));
    setPhase('wave');
    const pacer = new Pacer(1, 1, { ...this.options, maxSeconds });
    const t0 = performance.now();
    try {
      while (!pacer.timeUp) {
        const fr = this.device.frame();
        fr.dispatch(this.entries.advance, { ...bindings, R: { ...base, budget: units }, ps: this.ps, ...sink } as never, [groups, 1, 1]);
        const ms = await pacer.submitTimed(fr);
        times.push(ms);
        unitsSum += units;
        dispatches++;
        if (dispatches > WARM) {
          const work = Math.max(ms - OVERHEAD_MS, 0.3);
          const want = units * Math.min(1.5, Math.max(0.5, (AIM_MS - OVERHEAD_MS) / work));
          if (ms > HOLD_MS) hold = 12;
          units = ms > CUT_MS ? Math.max(1, Math.floor(units * 0.6)) : ms > HOLD_MS ? Math.max(1, Math.floor(units * 0.8)) : hold > 0 ? units : Math.min(1e6, Math.max(1, Math.floor(0.5 * units + 0.5 * want)));
          if (hold > 0 && ms <= HOLD_MS) hold--;
        } else units = Math.max(1, units * 2);
        if (dispatches % tallyEvery === 0) {
          last = await this.progressOf(pacer, { ...base, budget: 0 });
          if (last.min >= target) { complete = true; break; }
        }
      }
      last = await this.progressOf(pacer, { ...base, budget: 0 });
      complete = last.min >= target;
    } catch (e) {
      aborted = true;
      abortMessage = String((e as Error).message);
    }
    setPhase(phaseBefore);
    const seconds = (performance.now() - t0) / 1000;
    const ps = pacer.stats();
    const sorted = [...times].sort((a, b) => a - b);
    const q = (f: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))]! : 0);
    return {
      slots: this.slots, dispatches, submissions: ps.submissions, meanMs: ps.meanMs, maxMs: ps.maxMs,
      maxAfterWarmMs: Math.max(0, ...times.slice(WARM)), p50Ms: q(0.5), p99Ms: q(0.99), over10: times.filter((t) => t > 10).length,
      warmMs, warmTallyMs, overAll: ps.overBudget, firstMs: times.slice(0, WARM), finalUnits: units, meanUnits: dispatches ? unitsSum / dispatches : 0, seconds,
      samplesTotal: last.sum, samplesMin: last.min, samplesPerPixel: last.sum / this.slots, sppPerSecond: last.sum / this.slots / seconds,
      complete, aborted, abortMessage, busyMs: ps.busyMs, sleptMs: ps.sleptMs,
    };
  }
}
