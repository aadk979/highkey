/**
 * Singleton in-memory TTL cache for single-process deployments.
 *
 * Keys are namespaced by prefix (e.g. 'product:', 'location:', 'promotion:').
 * Admin mutations call flush(prefix) to wipe all entries for that namespace
 * immediately; the ttlMs is a safety-net for any paths that bypass explicit
 * invalidation.
 */
class CacheStore {
  constructor() {
    this._store = new Map();
  }

  get(key) {
    const entry = this._store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this._store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  /** Store a value and return it (so callers can do `return cache.set(...)`)  */
  set(key, value, ttlMs) {
    this._store.set(key, { value, expiresAt: Date.now() + ttlMs });
    return value;
  }

  del(key) {
    this._store.delete(key);
  }

  /** Delete every key that starts with the given prefix. */
  flush(prefix) {
    for (const key of this._store.keys()) {
      if (key.startsWith(prefix)) this._store.delete(key);
    }
  }
}

module.exports = new CacheStore();
