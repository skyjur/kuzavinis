import { norm, type DictionaryData, type SearchResponse } from '../features/search/search.ts';
import {
  formatLatinFeature as ft,
  formatLatinReference as gt,
  formatLatinPreview,
} from '../features/dictionary/grammar.ts';
import {
  type BootState,
  createNavigationState,
  initialNavigation,
  createBrowserNavigation,
} from '../features/navigation/browser-navigation.ts';
import {
  createDictionarySession,
  type DictionaryResources,
} from '../features/dictionary/dictionary.ts';
import { createSearchSession } from '../features/search/search-session.ts';
import { createRecentEntries } from '../features/navigation/recent-entries.ts';
import { createWordLists } from '../features/word-lists/word-lists.ts';
import { createWordListView } from '../features/word-lists/word-list-view.ts';
import { createIndexView } from '../features/indexes/index-view.ts';
import { INDEX_PAGE_SIZE } from '../features/indexes/alphabet.ts';
import { createArticleView } from '../features/dictionary/article-view.ts';

import type { mountApp } from './mountApp.tsx';

export function startApp(
  data: DictionaryData,
  resources: DictionaryResources & { ui: ReturnType<typeof mountApp> },
  boot: BootState,
  version: string,
) {
  const $ = (id) => document.getElementById(id);
  const ui = resources.ui;
  const $input = $('query') as HTMLInputElement;
  const $results = $('results');
  const $pane = $('articlePane');
  const $article = $('article');
  const $workspace = $('workspace');
  const mobile = () => matchMedia('(max-width:820px)').matches;
  const dictionary = createDictionarySession(data, resources, () => {
    refreshArticle();
    if (nav.current.indexPrefix !== null && !draft.trim()) {
      renderResults({ keepScroll: true });
    }
  });
  const { engine, keys, idMap, loadDictionary, getAlphabet } = dictionary;
  const search = createSearchSession(engine);
  const initial = initialNavigation({ boot, idMap, getAlphabet, hash: location.hash });
  const browserNavigation = createBrowserNavigation({
    initial,
    keys,
    beforeTravel: () => {
      capture();
      clearTimeout(searchTimer);
    },
    beforePop: () => clearTimeout(searchTimer),
    onTravel: () => renderState(),
  });
  const { nav, push, direction } = browserNavigation;
  let draft = initial.query;
  let result: SearchResponse | null = null;
  let resultLimit = 60;
  let searchTimer;
  let toastTimer;
  let scrollFrame = 0;
  // Access to localStorage itself can throw (e.g. restricted browser settings).
  let storage;
  try {
    storage = localStorage;
  } catch {}
  const recent = createRecentEntries({ keys, idMap, storage });
  const lists = createWordLists({
    idMap,
    storage,
    onSaveError: () => notify('Nepavyko išsaugoti įrenginyje'),
  });
  const { renderArticle, refreshArticle, scrollToSense } = createArticleView({
    ui,
    dictionary,
    lists,
    version,
    entryProps,
    goHome,
    showResults,
    openAlphabet,
    openGrammar,
    viewList,
    openAbout: () => ($('aboutDialog') as HTMLDialogElement).showModal(),
    articleElement: $article,
    pane: $pane,
  });
  const wordListView = createWordListView({
    ui,
    lists,
    dictionary,
    notify,
    refreshArticle,
    renderResults,
    entryProps,
    goHome,
    refreshResults: () => {
      if (nav.current.indexPrefix !== '@saved') renderResults({ keepScroll: true });
    },
  });
  const renderIndex = createIndexView({
    ui,
    dictionary,
    entryProps,
    goHome,
    openAlphabet,
    openGrammar,
  });
  function capture() {
    const s = nav.current,
      showingArticle = $workspace.classList.contains('show-article');
    nav.update({
      listScroll:
        s.query === draft && (!showingArticle || (!mobile() && s.indexPrefix === null))
          ? $results.scrollTop
          : s.listScroll,
      articleScroll: !mobile() || showingArticle ? $pane.scrollTop : s.articleScroll,
      limit: s.query === draft ? resultLimit : s.limit,
    });
  }
  function setView(showArticle) {
    ui.update({
      showArticle,
      indexBook: !draft.trim() && nav.current.indexPrefix !== null,
      home: !showArticle && !draft.trim() && nav.current.indexPrefix === null,
      canBack: nav.canBack,
      canForward: nav.canForward,
    });
  }
  function updateSearchControls() {
    ui.update({ query: draft });
  }
  function notify(text) {
    ui.update({ toast: text });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.update({ toast: '' }), 1800);
  }
  function viewList(list) {
    wordListView.select(list);
    draft = '';
    capture();
    push(createNavigationState({ indexPrefix: '@saved' }));
    renderState();
  }
  function goHome() {
    capture();
    clearTimeout(searchTimer);
    push(createNavigationState());
    renderState();
  }
  function entryProps() {
    return {
      engine,
      keys,
      wordLists: lists.lists,
      onChoose: wordListView.chooseLists,
      onEntry: openEntry,
      onAbbr: showAbbr,
    };
  }
  function commitSearch(q) {
    capture();
    if (q !== nav.current.query || nav.current.indexPrefix !== null) {
      push(createNavigationState({ query: q, limit: resultLimit }));
      return true;
    }
    return false;
  }
  function openEntry(
    id,
    { sense = 0, homonym = undefined, fromSearch = false, query = draft } = {},
  ) {
    if (!Number.isInteger(id) || !keys[id]) return;
    clearTimeout(searchTimer);
    if (fromSearch) {
      if (!commitSearch(query)) capture();
    } else capture();
    const current = nav.current;
    push(
      createNavigationState({
        ...current,
        entryId: id,
        sense,
        homonym,
        panel: 'article',
        articleScroll: 0,
        limit: current.limit || 60,
      }),
    );
    recent.remember(id);
    if (mobile()) $input.blur?.();
    renderState({ focusEntry: true, scrollSense: !!sense || !!homonym });
  }

  function showResults() {
    capture();
    const prev = nav.states[nav.index - 1];
    if (
      prev &&
      prev.query === draft &&
      prev.indexPrefix === nav.current.indexPrefix &&
      prev.grammarTag === nav.current.grammarTag &&
      prev.panel === 'results'
    ) {
      direction(-1);
      return;
    }
    push(
      createNavigationState({
        query: draft,
        listScroll: nav.current.listScroll,
        limit: resultLimit,
        indexPrefix: nav.current.indexPrefix,
        grammarTag: nav.current.grammarTag,
      }),
    );
    renderState();
  }
  function openAlphabet(prefix = '') {
    capture();
    clearTimeout(searchTimer);
    $input.blur?.();
    push(createNavigationState({ indexPrefix: prefix, limit: INDEX_PAGE_SIZE }));
    renderState();
  }
  function openGrammar(tag = '', prefix = '') {
    capture();
    clearTimeout(searchTimer);
    $input.blur?.();
    push(createNavigationState({ indexPrefix: prefix, grammarTag: tag, limit: INDEX_PAGE_SIZE }));
    renderState();
  }
  function renderResults({ keepScroll = false } = {}) {
    const old = $results.scrollTop;
    updateSearchControls();
    result = search.getSearch(draft, resultLimit);
    if (!draft.trim()) {
      if (!$workspace.classList.contains('show-article') && nav.current.indexPrefix !== null) {
        if (nav.current.indexPrefix === '@saved') wordListView.renderSavedList();
        else
          renderIndex(nav.current.indexPrefix, nav.current.grammarTag, {
            limit: resultLimit,
            onMore: () => {
              resultLimit += INDEX_PAGE_SIZE;
              renderResults({ keepScroll: true });
              if (nav.current.query === draft) nav.update({ limit: resultLimit });
            },
          });
      } else ui.update({ results: null, count: '' });
    } else {
      const context = {
        data,
        keys,
        draft,
        result,
        norm,
        formats: { formatFeature: ft, formatReference: gt, formatPreview: formatLatinPreview },
      };
      ui.search(
        {
          context,
          selectedId: nav.current.entryId,
          selectedHomonym: nav.current.homonym,
          resultMeta: search.resultMeta,
          onEntry: (id, homonym) => openEntry(id, { fromSearch: true, homonym }),
          onMore: () => {
            resultLimit += 80;
            renderResults({ keepScroll: true });
            if (nav.current.query === draft) nav.update({ limit: resultLimit });
          },
        },
        result.total + ' ' + (result.total === 1 ? 'atitikmuo' : 'atitikmenų'),
      );
    }
    if (keepScroll) $results.scrollTop = old;
  }
  function renderState({ focusEntry = false, scrollSense = false } = {}) {
    const s = nav.current;
    draft = s.query;
    resultLimit = s.limit || 60;
    setView(s.panel === 'article' && s.entryId !== null);
    hideAbbr();
    renderResults();
    renderArticle(s);
    requestAnimationFrame(() => {
      $results.scrollTop = s.listScroll || 0;
      $pane.scrollTop = s.articleScroll || 0;
      if (scrollSense || (s.homonym && !s.articleScroll)) scrollToSense(s);
      if (focusEntry && mobile()) $('entryHeading')?.focus({ preventScroll: true });
    });
  }
  function renderDraft() {
    setView(false);
    renderResults();
    // The selected article remains available on desktop during a new search.
    // Mobile's result view hides it instead of discarding it.
    if (draft.trim() && nav.current.entryId !== null && $('entryHeading')) return;
    renderArticle({ ...nav.current, entryId: null, query: draft });
  }
  function liveSearch(query) {
    if (draft === nav.current.query) capture();
    draft = query;
    resultLimit = 60;
    setView(false);
    updateSearchControls();
    clearTimeout(searchTimer);
    // The empty state is immediate, including deletion with the mobile keyboard.
    if (!draft.trim()) {
      push(createNavigationState());
      renderState();
      return;
    }
    searchTimer = setTimeout(renderDraft, 80);
  }
  function focusSearch() {
    if (mobile() && $workspace.classList.contains('show-article')) {
      capture();
      renderDraft();
    }
  }
  function clearSearch() {
    clearTimeout(searchTimer);
    capture();
    push(createNavigationState());
    renderState();
    $input.focus();
  }
  function submitSearch(event) {
    event.preventDefault();
    clearTimeout(searchTimer);
    if (!draft.trim() && nav.current.indexPrefix !== null) return;
    renderResults();
    if (result.results.length)
      openEntry(result.results[0].id, { fromSearch: true, homonym: result.results[0].homonym?.id });
    else {
      commitSearch(draft);
      renderState();
    }
  }
  function backAction() {
    $input.blur?.();
    if (nav.canBack) direction(-1);
    else if ($workspace.classList.contains('show-article')) showResults();
  }
  function forwardAction() {
    $input.blur();
    direction(1);
  }
  function showAbbr(a) {
    const pop = $('abbrPop');
    ui.update({ abbr: a.dataset.abbr });
    let r = a.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
    let y = r.bottom + 8;
    if (y + pop.offsetHeight > innerHeight - 8) y = Math.max(8, r.top - pop.offsetHeight - 8);
    pop.style.top = y + 'px';
  }
  function hideAbbr() {
    if ($('abbrPop').classList.contains('open')) ui.update({ abbr: '' });
  }
  document.addEventListener('click', (e) => {
    const target = e.target as Element;
    if (!target.closest('[data-abbr]') && !target.closest('#abbrPop')) hideAbbr();
  });
  const dialog = $('historyDialog') as HTMLDialogElement;
  function renderHistory() {
    ui.update({
      recent: recent.entries,
      onHistoryEntry: (key) => {
        dialog.close();
        draft = key;
        openEntry(idMap.get(key), { fromSearch: true, query: key });
      },
    });
  }
  function openHistory() {
    renderHistory();
    dialog.showModal();
  }
  function clearHistory() {
    recent.clear();
    renderHistory();
    if (!draft) renderResults();
  }
  ui.update({
    onInput: liveSearch,
    onFocus: focusSearch,
    onClear: clearSearch,
    onSubmit: submitSearch,
    onBack: backAction,
    onForward: forwardAction,
    onHistory: openHistory,
    onClearHistory: clearHistory,
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      $input.focus();
      $input.select();
    } else if (e.altKey && e.key === 'ArrowLeft') {
      e.preventDefault();
      backAction();
    } else if (e.altKey && e.key === 'ArrowRight') {
      e.preventDefault();
      direction(1);
    } else if (e.key === 'Escape') hideAbbr();
  });
  for (let sc of [$pane, $results])
    sc.addEventListener(
      'scroll',
      () => {
        hideAbbr();
        if (!scrollFrame)
          scrollFrame = requestAnimationFrame(() => {
            scrollFrame = 0;
            if (!browserNavigation.pending) capture();
          });
      },
      { passive: true },
    );
  renderHistory();
  renderState();
  if (boot.submit && draft.trim() && result.results.length)
    openEntry(result.results[0].id, { fromSearch: true, homonym: result.results[0].homonym?.id });
  loadDictionary();
}
