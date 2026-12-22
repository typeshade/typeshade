export class RevisionClock {
  private last = 0;

  next(): number {
    return ++this.last;
  }
}
