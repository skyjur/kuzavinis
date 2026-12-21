export function createRecentEntries({ keys, idMap, storage }) {
  let recent = [];
  const STORE = 'zodynas-v1.recent';
  try {
    let raw = storage.getItem(STORE);
    if (raw)
      recent = JSON.parse(raw)
        .filter((x) => x && idMap.has(x.key) && typeof x.time === 'number')
        .slice(0, 100);
  } catch {
    // Storage can be unavailable; history remains usable in memory.
  }
  function persist() {
    try {
      storage.setItem(STORE, JSON.stringify(recent));
    } catch {
      // Storage can be unavailable; history remains usable in memory.
    }
  }
  function remember(id) {
    let key = keys[id];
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
