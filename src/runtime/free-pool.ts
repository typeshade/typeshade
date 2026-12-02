export const DEFAULT_POOL_BYTES = 64 * 1024 * 1024;

export class FreePool<T> {
  readonly #lists = new Map<string, T[]>();
  readonly #order = new Map<T, { readonly key: string; readonly bytes: number }>();
  #bytes = 0;
  constructor(
    private readonly budget: number,
    private readonly evict: (item: T) => void,
  ) {}

  get bytes(): number {
    return this.#bytes;
  }

  has(item: T): boolean {
    return this.#order.has(item);
  }

  put(key: string, item: T, bytes: number): void {
    if (bytes > this.budget) {
      this.evict(item);
      return;
    }
    const list = this.#lists.get(key);
    if (list === undefined) this.#lists.set(key, [item]);
    else list.push(item);
    this.#order.set(item, { key, bytes });
    this.#bytes += bytes;
    for (const oldest of this.#order.keys()) {
      if (this.#bytes <= this.budget) break;
      this.remove(oldest);
      this.evict(oldest);
    }
  }

  takeNewest(key: string): T | undefined {
    return this.#taken(this.#lists.get(key)?.at(-1));
  }

  takeOldest(key: string, fits: (item: T) => boolean): T | undefined {
    return this.#taken(this.#lists.get(key)?.find(fits));
  }

  remove(item: T): void {
    const held = this.#order.get(item);
    if (held === undefined) return;
    this.#order.delete(item);
    this.#bytes -= held.bytes;
    const list = this.#lists.get(held.key)!;
    list.splice(list.lastIndexOf(item), 1);
    if (list.length === 0) this.#lists.delete(held.key);
  }

  drain(): T[] {
    const items = [...this.#order.keys()];
    this.#lists.clear();
    this.#order.clear();
    this.#bytes = 0;
    return items;
  }

  #taken(item: T | undefined): T | undefined {
    if (item !== undefined) this.remove(item);
    return item;
  }
}
