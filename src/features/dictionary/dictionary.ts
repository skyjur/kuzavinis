import { createSearch, type DictionaryData } from '../search/search.ts';
import { createAlphabetIndex } from '../indexes/alphabet.ts';
import { createSourceGrammarIndex } from '../indexes/source-grammar.ts';

/** Progressive dictionary session: the index is available before articles are downloaded. */
export function createDictionarySession(data: DictionaryData, resources, onChange) {
  const keys = data.keys;
  const engine = createSearch(data);
  const idMap = new Map(keys.map((key, id) => [key, id]));
  let dictionaryState = 'loading';
  let loadAttempt = null;
  let alphabet = null;
  let sourceGrammar = null;
  const grammarAlphabet = new Map();
  const getSourceGrammar = () =>
    (sourceGrammar ??= createSourceGrammarIndex(data.articles, data.previews));
  function getGrammarAlphabet(tag) {
    if (!grammarAlphabet.has(tag))
      grammarAlphabet.set(tag, createAlphabetIndex(keys, 100, getSourceGrammar().ids(tag), false));
    return grammarAlphabet.get(tag);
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
