export interface WordList {
  name: string;
  words: string[];
}

/** Persisted lists; list identity is stable for an active view. */
export function createWordLists({ idMap, storage, onSaveError }) {
  const LIST_STORE = 'zodynas-v1.word-lists';
  let wordLists: WordList[] = [];
  try {
    const raw = JSON.parse(storage.getItem(LIST_STORE) || '[]');
    if (Array.isArray(raw))
      wordLists = raw
        .filter((x) => x && typeof x.name === 'string' && Array.isArray(x.words))
        .map((x) => ({
          name: x.name,
          words: [...new Set<string>(x.words.filter((k) => idMap.has(k)))],
        }));
  } catch {}
  const sortedWords = (list) =>
    [...list.words].sort(
      (a, b) => a.localeCompare(b, 'lt', { sensitivity: 'base' }) || a.localeCompare(b, 'lt'),
    );
  function saveLists() {
    try {
      storage.setItem(LIST_STORE, JSON.stringify(wordLists));
    } catch {
      onSaveError();
    }
  }
  function nameList(list: WordList | null, name: string) {
    if (!name?.trim()) return null;
    if (list) {
      list.name = name.trim();
    } else {
      list = { name: name.trim(), words: [] };
      wordLists.push(list);
    }
    saveLists();
    return list;
  }
  function toggle(list: WordList, word: string, checked: boolean) {
    list.words = checked
      ? [...new Set([...list.words, word])]
      : list.words.filter((key) => key !== word);
    saveLists();
  }
  function remove(list: WordList) {
    wordLists = wordLists.filter((item) => item !== list);
    saveLists();
  }
  function ids(list: WordList) {
    return sortedWords(list).map((key) => idMap.get(key));
  }
  return {
    get lists() {
      return wordLists;
    },
    nameList,
    toggle,
    remove,
    ids,
  };
}
