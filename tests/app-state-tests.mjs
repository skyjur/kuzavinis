import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNavigationState,
  initialNavigation,
  createBrowserNavigation,
} from '../src/features/navigation/browser-navigation.ts';
import { createAlphabetIndex } from '../src/features/indexes/alphabet.ts';
import { createDictionarySession } from '../src/features/dictionary/dictionary.ts';
import { createSearchSession } from '../src/features/search/search-session.ts';
import { createRecentEntries } from '../src/features/navigation/recent-entries.ts';
import { createWordLists } from '../src/features/word-lists/word-lists.ts';
import { fitSidebarWidth } from '../src/app/useResponsiveLayout.ts';

import { closeOutside } from '../src/shared/dialog.ts';
import { binaryFixture } from './helpers/binary-fixture.mjs';

const keys = ['amo', 'puella', 'sum'];
const idMap = new Map(keys.map((key, id) => [key, id]));
const fixture = () => binaryFixture({ keys });

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test('navigation parses deep links and preserves user input during boot', () => {
  const options = { idMap, getAlphabet: () => createAlphabetIndex(keys), boot: {} };
  assert.deepEqual(
    initialNavigation({ ...options, hash: '#q=amavi&entry=amo&sense=2&index=a' }),
    createNavigationState({
      query: 'amavi',
      entryId: 0,
      sense: 2,
      panel: 'article',
    }),
  );
  assert.equal(initialNavigation({ ...options, hash: '#index=ZZ' }).indexPrefix, null);
  assert.equal(initialNavigation({ ...options, hash: '#index=a' }).indexPrefix, 'A');
  assert.deepEqual(
    initialNavigation({ ...options, hash: '#q=sum&index=A&grammar=verbs' }),
    createNavigationState({ query: 'sum' }),
  );
  assert.deepEqual(
    initialNavigation({ ...options, hash: '#entry=amo', boot: { changed: true, query: 'sum' } }),
    createNavigationState({ query: 'sum' }),
  );
});

test('browser history integration retains navigation and restores previous snapshots', () => {
  const states = [];
  let listener;
  let travelCount = 0;
  let beforePopCount = 0;
  const browser = {
    history: {
      replaceState: (state, _, hash) => states.push({ state, hash }),
      pushState: (state, _, hash) => states.push({ state, hash }),
      go: (delta) => {
        assert.equal(delta, -1);
        listener(states[0]);
      },
    },
    addEventListener: (_, callback) => {
      listener = callback;
    },
    removeEventListener: (_, callback) => {
      assert.equal(listener, callback);
      listener = null;
    },
  };
  const navigation = createBrowserNavigation({
    initial: createNavigationState(),
    keys,
    browser,
    beforeTravel() {},
    beforePop() {
      beforePopCount++;
    },
    onTravel() {
      travelCount++;
    },
  });
  navigation.push(createNavigationState({ query: 'amo', entryId: 0, panel: 'article' }));
  assert.equal(states[1].hash, '#q=amo&entry=amo');
  navigation.replace(createNavigationState({ query: 'amo', entryId: 1, panel: 'article' }));
  assert.equal(navigation.nav.index, 1);
  assert.equal(navigation.nav.current.entryId, 1);
  assert.equal(states.length, 3);
  assert.equal(states[2].hash, '#q=amo&entry=puella');
  navigation.direction(-1);
  assert.equal(navigation.nav.current.entryId, null);
  assert.equal(travelCount, 1);
  assert.equal(beforePopCount, 1);
  navigation.dispose();
  assert.equal(listener, null);
});

test('dictionary loads independently, deduplicates concurrent loads, and recovers after failure', async () => {
  const data = fixture();
  const statuses = [];
  let loads = 0;
  const dictionary = createDictionarySession(
    data,
    {
      status: (stage) => statuses.push(stage),
      loadDictionary: async () => {
        loads++;
        if (loads === 1) throw new Error('test network error');
        return keys.map((key) => '<b>' + key + '</b>');
      },
    },
    () => {},
  );
  assert.equal(dictionary.engine.search('amo').results[0].key, 'amo');
  const first = dictionary.loadDictionary();
  assert.equal(first, dictionary.loadDictionary());
  await first;
  assert.equal(dictionary.state, 'error');
  await dictionary.loadDictionary();
  assert.equal(dictionary.state, 'ready');
  assert.equal(dictionary.engine.articles, data.articles);
  assert.equal(data.articles[0], '<b>amo</b>');
  assert.deepEqual(statuses, ['dictionary', 'dictionary-error', 'dictionary', 'ready']);
  assert.equal(loads, 2);
});

test('global search is cached by query and result limit only', () => {
  const calls = [];
  const engine = {
    keys,
    search: (query, options) => {
      calls.push({ query, options });
      return { results: [query] };
    },
  };
  const search = createSearchSession(engine);
  const first = search.getSearch('amo', 60);
  assert.equal(search.getSearch('amo', 60), first);
  search.getSearch('amo', 140);
  search.getSearch('sum', 140);
  assert.deepEqual(calls, [
    { query: 'amo', options: { limit: 60, compact: true, includeUnresolved: false } },
    { query: 'amo', options: { limit: 140, compact: true, includeUnresolved: false } },
    { query: 'sum', options: { limit: 140, compact: true, includeUnresolved: false } },
  ]);
});

test('recent history deduplicates and word lists preserve identity and persistence', () => {
  const storage = memoryStorage({
    'zodynas-v1.recent': JSON.stringify([{ key: 'missing', time: 0 }]),
    'zodynas-v1.word-lists': JSON.stringify([
      { name: 'Study', words: ['sum', 'amo', 'sum', 'missing'] },
    ]),
  });
  const recent = createRecentEntries({ keys, idMap, storage });
  recent.remember(0);
  recent.remember(1);
  recent.remember(0);
  assert.deepEqual(
    recent.entries.map(({ key }) => key),
    ['amo', 'puella'],
  );
  recent.clear();
  assert.deepEqual(JSON.parse(storage.getItem('zodynas-v1.recent')), []);
  const lists = createWordLists({ idMap, storage, onSaveError: assert.fail });
  const list = lists.lists[0];
  assert.deepEqual(lists.ids(list), [0, 2]);
  assert.equal(lists.nameList(list, '  New name '), list);
  lists.toggle(list, 'sum', false);
  lists.toggle(list, 'puella', true);
  assert.deepEqual(JSON.parse(storage.getItem('zodynas-v1.word-lists')), [
    { name: 'New name', words: ['amo', 'puella'] },
  ]);
  lists.remove(list);
  assert.deepEqual(lists.lists, []);
});

test('blocked storage keeps saved words available in memory', () => {
  let errors = 0;
  const lists = createWordLists({ idMap, storage: undefined, onSaveError: () => errors++ });
  const list = lists.nameList(null, 'Study');
  lists.toggle(list, 'amo', true);
  assert.deepEqual(lists.ids(list), [0]);
  assert.equal(errors, 2);
});

test('sidebar width clamps to the desktop viewport and preserves default sizing', () => {
  assert.equal(fitSidebarWidth(null, 1440), 418);
  assert.equal(fitSidebarWidth(999, 1000), 632);
  assert.equal(fitSidebarWidth(100, 1440), 250);
});

test('shared dialog helper closes only for clicks outside the dialog bounds', () => {
  let closes = 0;
  const dialog = {
    getBoundingClientRect: () => ({ left: 10, right: 100, top: 10, bottom: 100 }),
    close: () => closes++,
  };
  closeOutside({ currentTarget: dialog, target: {}, clientX: 0, clientY: 0 });
  closeOutside({ currentTarget: dialog, target: dialog, clientX: 50, clientY: 50 });
  assert.equal(closes, 0);
  closeOutside({ currentTarget: dialog, target: dialog, clientX: 0, clientY: 50 });
  assert.equal(closes, 1);
});

test('persisted state validates unknown JSON values and ignores invalid entry IDs', () => {
  const storage = memoryStorage({
    'zodynas-v1.recent': JSON.stringify([
      null,
      { key: 'amo', time: 12 },
      { key: 'missing', time: 13 },
      { key: 'sum', time: 'invalid' },
      { key: 0, time: 14 },
    ]),
    'zodynas-v1.word-lists': JSON.stringify([
      null,
      { name: 7, words: ['amo'] },
      { name: 'Study', words: ['amo', 0, null, 'missing', 'amo', 'sum'] },
      { name: 'Malformed', words: 'amo' },
    ]),
  });
  const recent = createRecentEntries({ keys, idMap, storage });
  recent.remember(500);
  assert.deepEqual(recent.entries, [{ key: 'amo', time: 12 }]);
  const lists = createWordLists({ idMap, storage, onSaveError: assert.fail });
  assert.deepEqual(lists.lists, [{ name: 'Study', words: ['amo', 'sum'] }]);
  lists.toggle(lists.lists[0], 'missing', true);
  assert.deepEqual(lists.ids(lists.lists[0]), [0, 2]);
});

test('global search retries a failed query instead of returning a stale cached response', () => {
  let fail = false;
  const engine = {
    keys,
    search: (query) => {
      if (fail) throw new Error('test failure');
      return { query };
    },
  };
  const search = createSearchSession(engine);
  assert.deepEqual(search.getSearch('amo', 60), { query: 'amo' });
  fail = true;
  assert.throws(() => search.getSearch('sum', 60), /test failure/);
  fail = false;
  assert.deepEqual(search.getSearch('sum', 60), { query: 'sum' });
});
