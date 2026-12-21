export interface WordList {
  name: string;
  words: string[];
}

function isStoredList(value: unknown): value is { name: string; words: unknown[] } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    typeof value.name === 'string' &&
    'words' in value &&
    Array.isArray(value.words)
  );
}

/** Persisted lists; list identity is stable for an active view. */
export function createWordLists({
  idMap,
  storage,
  onSaveError,
}: {
  idMap: ReadonlyMap<string, number>;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  onSaveError: () => void;
}) {
  const LIST_STORE = 'zodynas-v1.word-lists';
  let wordLists: WordList[] = [];
  try {
    const raw: unknown = JSON.parse(storage?.getItem(LIST_STORE) || '[]');
    if (Array.isArray(raw))
      wordLists = raw.filter(isStoredList).map((x) => ({
        name: x.name,
        words: [
          ...new Set<string>(
            x.words.filter((k): k is string => typeof k === 'string' && idMap.has(k)),
          ),
        ],
      }));
  } catch {}
  const sortedWords = (list: WordList) =>
    [...list.words].sort(
      (a, b) => a.localeCompare(b, 'lt', { sensitivity: 'base' }) || a.localeCompare(b, 'lt'),
    );
  function saveLists() {
    if (!storage) {
      onSaveError();
      return;
    }
    try {
      storage.setItem(LIST_STORE, JSON.stringify(wordLists));
    } catch {
      onSaveError();
    }
  }
  function nameList(list: WordList | null, name: string | null) {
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
    if (!idMap.has(word)) return;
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
    return sortedWords(list)
      .map((key) => idMap.get(key))
      .filter((id) => id !== undefined);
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
