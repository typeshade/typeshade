export interface PacerOptions {
  budgetMs: number;
  duty: number;
  maxSeconds: number;
  tile: number;
  hardMs: number;
}

export interface Tile {
  x: number;
  y: number;
  groupsX: number;
  groupsY: number;
}

export interface PacerStats {
  submissions: number;
  meanMs: number;
  maxMs: number;
  overBudget: number;
  halvings: number;
  growths: number;
  finalTile: [number, number];
  tilesPerPass: number;
  tilesPerSubmission: number;
  busyMs: number;
  sleptMs: number;
  wallMs: number;
  stoppedByTimeLimit: boolean;
  abortedOverHardLimit: boolean;
}

const GROUP = 8;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function pacerOptions(num: (k: string, d: number) => number): PacerOptions {
  return {
    budgetMs: num('budgetms', 10),
    duty: Math.min(1, Math.max(0.05, num('duty', 0.7))),
    maxSeconds: num('maxsec', 60),
    tile: num('tile', 64),
    hardMs: num('hardms', 25),
  };
}

export class Pacer {
  private readonly started = performance.now();
  private tileW: number;
  private tileH: number;
  private ceilingArea = Infinity;
  private calm = 0;
  private streak = 0;
  private batch = 1;
  private count = 0;
  private sum = 0;
  private max = 0;
  private over = 0;
  private halvings = 0;
  private growths = 0;
  private busy = 0;
  private slept = 0;
  private perPass = 0;
  private stopped = false;
  private aborted = false;

  constructor(private readonly width: number, private readonly height: number, readonly options: PacerOptions) {
    this.tileW = Math.max(GROUP, Math.round(options.tile / GROUP) * GROUP);
    this.tileH = this.tileW;
  }

  get timeUp(): boolean {
    return this.aborted || (performance.now() - this.started) / 1000 > this.options.maxSeconds;
  }

  private async afterSubmit(ms: number, full: boolean): Promise<void> {
    this.count++;
    this.sum += ms;
    this.busy += ms;
    this.max = Math.max(this.max, ms);
    const { budgetMs, duty } = this.options;
    if (ms > budgetMs) this.over++;
    if (ms > this.options.hardMs && this.count > 8) this.aborted = true;
    if (full) {
      this.streak = ms > budgetMs ? this.streak + 1 : 0;
      if ((this.streak >= 2 || ms > 1.5 * budgetMs) && (this.tileW > GROUP || this.tileH > GROUP)) {
        this.streak = 0;
        this.ceilingArea = this.tileW * this.tileH;
        if (this.tileW >= this.tileH) this.tileW = Math.max(GROUP, Math.floor(this.tileW / 2 / GROUP) * GROUP);
        else this.tileH = Math.max(GROUP, Math.floor(this.tileH / 2 / GROUP) * GROUP);
        this.halvings++;
        this.calm = 0;
      } else if (ms < budgetMs * 0.6) {
        this.calm++;
        const grown = this.tileW <= this.tileH ? [this.tileW * 2, this.tileH] : [this.tileW, this.tileH * 2];
        if (this.calm >= 6 && grown[0]! * grown[1]! < this.ceilingArea && grown[0]! <= this.width && grown[1]! <= this.height) {
          this.tileW = grown[0]!;
          this.tileH = grown[1]!;
          this.growths++;
          this.calm = 0;
        } else if (this.calm >= 64) {
          this.ceilingArea *= 2;
          this.calm = 0;
        }
      } else this.calm = 0;
    }
    const rest = Math.max(0, ms * (1 / duty - 1));
    const t = performance.now();
    await sleep(rest);
    this.slept += performance.now() - t;
  }

  async submitTimed(frame: { submit(): Promise<unknown> }): Promise<number> {
    const t = performance.now();
    await frame.submit();
    const ms = performance.now() - t;
    await this.afterSubmit(ms, false);
    if (this.aborted) throw new Error(`pacer: a submission took ${ms.toFixed(1)} ms, above the hard limit ${this.options.hardMs} ms; run stopped`);
    return ms;
  }

  async timedCall(call: () => Promise<unknown>): Promise<number> {
    const t = performance.now();
    await call();
    const ms = performance.now() - t;
    await this.afterSubmit(ms, false);
    if (this.aborted) throw new Error(`pacer: a submission took ${ms.toFixed(1)} ms, above the hard limit ${this.options.hardMs} ms; run stopped`);
    return ms;
  }

  async steps(count: number, make: (index: number) => { submit(): Promise<unknown> }): Promise<boolean> {
    for (let i = 0; i < count; i++) {
      if (this.timeUp) {
        this.stopped = true;
        return false;
      }
      await this.submitTimed(make(i));
    }
    return true;
  }

  async pass(draw: (tile: Tile) => { submit(): Promise<unknown> }): Promise<boolean> {
    let tiles = 0;
    for (let y = 0; y < this.height; ) {
      const rows = this.tileH;
      for (let x = 0; x < this.width; ) {
        if (this.timeUp) {
          this.stopped = true;
          return false;
        }
        const w = Math.min(this.tileW, this.width - x);
        const h = Math.min(rows, this.height - y);
        const full = w === this.tileW && h === rows;
        const frame = draw({ x, y, groupsX: Math.ceil(w / GROUP), groupsY: Math.ceil(h / GROUP) });
        const t = performance.now();
        await frame.submit();
        await this.afterSubmit(performance.now() - t, full);
        tiles++;
        x += w;
      }
      y += rows;
    }
    this.perPass = tiles;
    return true;
  }

  async passBatched<F extends { submit(): Promise<unknown> }>(newFrame: () => F, add: (frame: F, tile: Tile) => void): Promise<boolean> {
    const { budgetMs, duty } = this.options;
    let tiles = 0;
    let frame: F | undefined;
    let inFrame = 0;
    const flush = async (): Promise<void> => {
      if (!frame) return;
      const t = performance.now();
      await frame.submit();
      const ms = performance.now() - t;
      this.count++;
      this.sum += ms;
      this.busy += ms;
      this.max = Math.max(this.max, ms);
      if (ms > budgetMs) this.over++;
      if (ms > this.options.hardMs && this.count > 8) this.aborted = true;
      this.streak = ms > budgetMs ? this.streak + 1 : 0;
      if (this.streak >= 2 || ms > 1.5 * budgetMs) {
        this.streak = 0;
        this.calm = 0;
        if (this.batch > 1) this.batch = Math.max(1, Math.floor(this.batch / 2));
        else if (this.tileW > GROUP || this.tileH > GROUP) {
          this.tileW = Math.max(GROUP, Math.floor(this.tileW / 2 / GROUP) * GROUP);
          this.tileH = this.tileW;
          this.halvings++;
        }
        this.halvings += 0;
      } else if (ms < budgetMs * 0.6) {
        this.calm++;
        if (this.calm >= 3) {
          this.batch = Math.min(256, this.batch + Math.max(1, Math.floor(this.batch / 4)));
          this.growths++;
          this.calm = 0;
        }
      } else this.calm = 0;
      const t2 = performance.now();
      await sleep(Math.max(0, ms * (1 / duty - 1)));
      this.slept += performance.now() - t2;
      frame = undefined;
      inFrame = 0;
    };
    for (let y = 0; y < this.height; y += this.tileH) {
      for (let x = 0; x < this.width; x += this.tileW) {
        if (this.timeUp) {
          this.stopped = true;
          await flush();
          return false;
        }
        const w = Math.min(this.tileW, this.width - x);
        const h = Math.min(this.tileH, this.height - y);
        frame ??= newFrame();
        add(frame, { x, y, groupsX: Math.ceil(w / GROUP), groupsY: Math.ceil(h / GROUP) });
        tiles++;
        inFrame++;
        if (inFrame >= this.batch) await flush();
      }
    }
    await flush();
    this.perPass = tiles;
    return true;
  }

  stats(): PacerStats {
    return {
      submissions: this.count,
      meanMs: this.count ? this.sum / this.count : 0,
      maxMs: this.max,
      overBudget: this.over,
      halvings: this.halvings,
      growths: this.growths,
      finalTile: [this.tileW, this.tileH],
      tilesPerPass: this.perPass,
      tilesPerSubmission: this.batch,
      busyMs: this.busy,
      sleptMs: this.slept,
      wallMs: performance.now() - this.started,
      stoppedByTimeLimit: this.stopped,
      abortedOverHardLimit: this.aborted,
    };
  }
}
