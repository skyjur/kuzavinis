import { createSearch, type DictionaryData } from '../search/search.ts';
import { ALPHABET_GROUP_LIMIT, createAlphabetIndex } from '../indexes/alphabet.ts';
import { createSourceGrammarIndex } from '../indexes/source-grammar.ts';

export type DictionaryState = 'loading' | 'ready' | 'error';
export type LoadStage =
  | 'checking'
  | 'download'
  | 'downloading'
  | 'download-error'
  | 'index'
  | 'dictionary'
  | 'ready'
  | 'index-error'
  | 'dictionary-error';
export interface DictionaryResources {
  status: (stage: LoadStage, retry?: () => void) => void;
  loadDictionary: () => Promise<string[]>;
}

/** Progressive dictionary session: the index is available before articles are downloaded. */
export function createDictionarySession(
  data: DictionaryData,
  resources: DictionaryResources,
  onChange: () => void,
) {
  const keys = data.keys;
  const engine = createSearch(data);
  const idMap = new Map(keys.map((key, id) => [key, id]));
  let dictionaryState: DictionaryState = data.articles.length === keys.length ? 'ready' : 'loading';
  let loadAttempt: Promise<void> | null = null;
  let alphabet: ReturnType<typeof createAlphabetIndex> | null = null;
  let sourceGrammar: ReturnType<typeof createSourceGrammarIndex> | null = null;
  const grammarAlphabet = new Map<string, ReturnType<typeof createAlphabetIndex>>();
  const getSourceGrammar = () =>
    (sourceGrammar ??= createSourceGrammarIndex(data.articles, data.previews));
  function getGrammarAlphabet(tag: string) {
    const cached = grammarAlphabet.get(tag);
    if (cached) return cached;
    const index = createAlphabetIndex(
      keys,
      ALPHABET_GROUP_LIMIT,
      getSourceGrammar().ids(tag),
      false,
    );
    grammarAlphabet.set(tag, index);
    return index;
  }
  const getAlphabet = () => (alphabet ??= createAlphabetIndex(keys));
  function loadDictionary() {
    if (loadAttempt || dictionaryState === 'ready') return loadAttempt;
    dictionaryState = 'loading';
    resources.status('dictionary');
    onChange();
    loadAttempt = resources
      .loadDictionary()
      .then((articles) => {
        // The engine retains the same array object, so fill it in place.
        for (let i = 0; i < articles.length; i++) data.articles[i] = articles[i];
        dictionaryState = 'ready';
        resources.status('ready');
        onChange();
      })
      .catch((error) => {
        console.warn('Dictionary loading failed:', error);
        dictionaryState = 'error';
        resources.status('dictionary-error', loadDictionary);
        onChange();
      })
      .finally(() => {
        loadAttempt = null;
      });
    return loadAttempt;
  }
  return {
    engine,
    keys,
    idMap,
    getAlphabet,
    getSourceGrammar,
    getGrammarAlphabet,
    loadDictionary,
    get state() {
      return dictionaryState;
    },
  };
}
