export interface PromiseCache<K, V> {
  get(key: K): Promise<V> | undefined;
  set(key: K, value: Promise<V>): unknown;
  delete(key: K): unknown;
}

export function cacheUnlessRejected<K, V, P extends V>(
  cache: PromiseCache<K, V>,
  key: K,
  promise: Promise<P>,
): Promise<P> {
  cache.set(key, promise);
  promise.catch(() => {
    if (cache.get(key) === promise) cache.delete(key);
  });
  return promise;
}
