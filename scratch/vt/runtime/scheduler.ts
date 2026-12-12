import type { Archive, TileRef } from './archive';
import { SlotClock } from './slots';

export interface SchedulerConfig {
  maxConcurrent: number;
  mergeGap: number;
  maxRangeBytes: number;
}

export interface RangeResult {
  refs: TileRef[];
  data: ArrayBuffer;
  start: number;
}

export class Scheduler {
  private wanted = new Map<number, TileRef>();
  private loading = new Set<number>();
  active = 0;
  wastedBytes = 0;
  tilesRequested = 0;
  readonly slots = new SlotClock();
  onIssue: (refs: Iterable<TileRef>) => void = () => {};

  constructor(
    private archive: Archive,
    private config: SchedulerConfig,
    private isResident: (key: number) => boolean,
    private onRange: (result: RangeResult) => void,
  ) {}

  want(refs: TileRef[]) {
    this.wanted.clear();
    for (const r of refs) if (!this.isResident(r.key) && !this.loading.has(r.key)) this.wanted.set(r.key, r);
    this.pump();
  }

  done(key: number) {
    this.loading.delete(key);
    this.pump();
  }

  isLoading(key: number) {
    return this.loading.has(key);
  }

  pending() {
    return this.wanted.size + this.loading.size;
  }

  private nextRange(): TileRef[] | null {
    if (this.wanted.size === 0) return null;
    let coarsest = -1;
    for (const r of this.wanted.values()) coarsest = Math.max(coarsest, r.level);
    const sameLevel = [...this.wanted.values()].filter((r) => r.level === coarsest).sort((a, b) => a.offset - b.offset);
    const run: TileRef[] = [sameLevel[0]];
    let end = sameLevel[0].offset + sameLevel[0].length;
    for (let i = 1; i < sameLevel.length; i++) {
      const r = sameLevel[i];
      if (r.offset - end > this.config.mergeGap) break;
      if (r.offset + r.length - run[0].offset > this.config.maxRangeBytes) break;
      run.push(r);
      end = r.offset + r.length;
    }
    return run;
  }

  pump() {
    while (this.active < this.config.maxConcurrent) {
      const run = this.nextRange();
      if (!run) return;
      for (const r of run) {
        this.wanted.delete(r.key);
        this.loading.add(r.key);
      }
      const start = run[0].offset;
      const last = run[run.length - 1];
      const length = last.offset + last.length - start;
      this.wastedBytes += length - run.reduce((a, r) => a + r.length, 0);
      this.tilesRequested += run.length;
      this.active++;
      this.slots.update(this.active >= this.config.maxConcurrent);
      this.onIssue(run);
      this.archive
        .fetchRange(start, length)
        .then((data) => this.onRange({ refs: run, data, start }))
        .catch((e) => {
          console.error('range failed', e);
          for (const r of run) this.loading.delete(r.key);
        })
        .finally(() => {
          this.active--;
          this.slots.update(false);
          this.pump();
        });
    }
  }
}
