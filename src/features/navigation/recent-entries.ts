export interface RecentEntry {
  key: string;
  time: number;
}

function isRecentEntry(value: unknown): value is RecentEntry {
  return (
    typeof value === 'object' &&
    value !== null &&
    'key' in value &&
    typeof value.key === 'string' &&
    'time' in value &&
    typeof value.time === 'number'
  );
}

export function createRecentEntries({
  keys,
  idMap,
  storage,
}: {
  keys: string[];
  idMap: ReadonlyMap<string, number>;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
}) {
  let recent: RecentEntry[] = [];
  const STORE = 'zodynas-v1.recent';
  try {
    const raw = storage?.getItem(STORE);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed))
        recent = parsed
          .filter(isRecentEntry)
          .filter((entry) => idMap.has(entry.key))
          .slice(0, 100);
    }
  } catch {
    // Storage can be unavailable; history remains usable in memory.
  }
  function persist() {
    try {
      storage?.setItem(STORE, JSON.stringify(recent));
    } catch {
      // Storage can be unavailable; history remains usable in memory.
    }
  }
  function remember(id: number) {
    const key = keys[id];
    if (key === undefined) return;
    recent = [{ key, time: Date.now() }, ...recent.filter((x) => x.key !== key)].slice(0, 100);
    persist();
  }

  return {
    get entries() {
      return recent;
    },
    remember,
    clear() {
      recent = [];
      persist();
    },
  };
}
