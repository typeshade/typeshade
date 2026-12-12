export class SlotClock {
  private total = 0;
  private since: number | null = null;

  update(full: boolean) {
    const now = performance.now();
    if (full && this.since === null) this.since = now;
    if (!full && this.since !== null) {
      this.total += now - this.since;
      this.since = null;
    }
  }

  fullMs() {
    return this.total + (this.since === null ? 0 : performance.now() - this.since);
  }
}
