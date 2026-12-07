export class LiveSet<T extends object> {
  readonly #refs = new Set<WeakRef<T>>();
  readonly #of = new WeakMap<T, WeakRef<T>>();

  readonly track = (item: T, live: boolean): void => {
    for (const r of this.#refs) if (r.deref() === undefined) this.#refs.delete(r);
    const ref = this.#of.get(item);
    if (!live) {
      if (ref !== undefined) this.#refs.delete(ref);
      this.#of.delete(item);
    } else if (ref === undefined) {
      const added = new WeakRef(item);
      this.#of.set(item, added);
      this.#refs.add(added);
    }
  };

  live(): T[] {
    return [...this.#refs].map((r) => r.deref()).filter((item) => item !== undefined);
  }
}
