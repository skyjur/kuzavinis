import { norm, type DictionaryData } from '../features/search/search.ts';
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
import { createScopedSearch, searchScope } from '../features/search/scoped-search.ts';
import { createRecentEntries } from '../features/navigation/recent-entries.ts';
import { createWordLists } from '../features/word-lists/word-lists.ts';
import { createWordListView } from '../features/word-lists/word-list-view.ts';
import { createIndexView } from '../features/indexes/index-view.ts';
import { createArticleView } from '../features/dictionary/article-view.ts';

import type { FormEvent } from 'react';
import type { WordList } from '../features/word-lists/word-lists.ts';
import { requireElement } from './dom.ts';
import type { mountApp } from './mountApp.tsx';

export function startApp(
  data: DictionaryData,
  resources: DictionaryResources & { ui: ReturnType<typeof mountApp> },
  boot: BootState,
  version: string,
) {
  const ui = resources.ui;
  const $input = requireElement('query', HTMLInputElement);
  const $results = requireElement('results', HTMLElement);
  const $pane = requireElement('articlePane', HTMLElement);
  const $article = requireElement('article', HTMLElement);
  const $workspace = requireElement('workspace', HTMLElement);
  const mobile = () => matchMedia('(max-width:820px)').matches;
  const dictionary = createDictionarySession(data, resources, () => {
    refreshArticle();
    if (nav.current.indexPrefix !== null && (dictionary.state === 'loading' || !draft.trim())) {
      renderResults({ keepScroll: true });
    }
  });
  const { engine, keys, idMap, loadDictionary, getAlphabet } = dictionary;
  const search = createScopedSearch(dictionary);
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
  let resultLimit = 60;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let scrollFrame = 0;
  // Access to localStorage itself can throw (e.g. restricted browser settings).
  let storage: Storage | undefined;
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
    openAbout: () => requireElement('aboutDialog', HTMLDialogElement).showModal(),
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
  function scopeState(q = '') {
    const { prefix, tag } = searchScope(nav.current);
    return createNavigationState({
      query: q,
      limit: resultLimit,
      indexPrefix: prefix,
      grammarTag: tag,
    });
  }
  function renderScope() {
    ui.update({
      scope: search.scopeLabel(nav.current),
      onClearScope: () => {
        capture();
        clearTimeout(searchTimer);
        push(createNavigationState({ query: draft }));
        renderState();
      },
    });
  }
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
  function setView(showArticle: boolean) {
    ui.update({
      showArticle,
      indexBook: !draft.trim() && nav.current.indexPrefix !== null,
      home: !showArticle && !draft.trim() && nav.current.indexPrefix === null,
      canBack: nav.canBack,
      canForward: nav.canForward,
    });
  }
  function updateSearchControls() {
    renderScope();
    ui.update({ query: draft });
  }
  function notify(text: string) {
    ui.update({ toast: text });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.update({ toast: '' }), 1800);
  }
  function viewList(list: WordList) {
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
  function commitSearch(q: string) {
    capture();
    if (q !== nav.current.query || nav.current.indexPrefix === '@saved') {
      push(scopeState(q));
      return true;
    }
    return false;
  }
  function openEntry(id: number, { sense = 0, fromSearch = false, query = draft } = {}) {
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
        panel: 'article',
        articleScroll: 0,
        limit: current.limit || 60,
      }),
    );
    recent.remember(id);
    if (mobile()) $input.blur?.();
    renderState({ focusEntry: true, scrollSense: !!sense });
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
    push(createNavigationState({ indexPrefix: prefix }));
    renderState();
  }
  function openGrammar(tag = '', prefix = '') {
    capture();
    clearTimeout(searchTimer);
    $input.blur?.();
    push(createNavigationState({ indexPrefix: prefix, grammarTag: tag }));
    renderState();
  }
  function renderResults({ keepScroll = false } = {}) {
    const old = $results.scrollTop;
    updateSearchControls();
    const result = search.getSearch(draft, resultLimit, nav.current);
    if (!draft.trim()) {
      if (!$workspace.classList.contains('show-article') && nav.current.indexPrefix !== null) {
        if (nav.current.indexPrefix === '@saved') wordListView.renderSavedList();
        else renderIndex(nav.current.indexPrefix, nav.current.grammarTag);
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
          resultMeta: search.resultMeta,
          onEntry: (id) => openEntry(id, { fromSearch: true }),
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
    return result;
  }
  function renderState({ focusEntry = false, scrollSense = false } = {}) {
    const s = nav.current;
    draft = s.query;
    resultLimit = s.limit || 60;
    setView(s.panel === 'article' && s.entryId !== null);
    hideAbbr();
    const result = renderResults();
    renderArticle(s);
    requestAnimationFrame(() => {
      $results.scrollTop = s.listScroll || 0;
      $pane.scrollTop = s.articleScroll || 0;
      if (scrollSense) scrollToSense(s);
      if (focusEntry && mobile())
        document.getElementById('entryHeading')?.focus({ preventScroll: true });
    });
    return result;
  }
  function renderDraft() {
    setView(false);
    renderResults();
    // The selected article remains available on desktop during a new search.
    // Mobile's result view hides it instead of discarding it.
    if (draft.trim() && nav.current.entryId !== null && document.getElementById('entryHeading'))
      return;
    renderArticle({ ...nav.current, entryId: null, query: draft });
  }
  function liveSearch(query: string) {
    if ($workspace.classList.contains('show-article')) capture();
    draft = query;
    resultLimit = 60;
    setView(false);
    updateSearchControls();
    clearTimeout(searchTimer);
    // The empty state is immediate, including deletion with the mobile keyboard.
    if (!draft.trim()) {
      capture();
      push(scopeState());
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
    push(scopeState());
    renderState();
    $input.focus();
  }
  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearTimeout(searchTimer);
    if (!draft.trim() && nav.current.indexPrefix !== null) return;
    const result = renderResults();
    if (result.results.length) openEntry(result.results[0].id, { fromSearch: true });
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
  function showAbbr(a: HTMLElement) {
    const pop = requireElement('abbrPop', HTMLElement);
    ui.update({ abbr: a.dataset.abbr });
    let r = a.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
    let y = r.bottom + 8;
    if (y + pop.offsetHeight > innerHeight - 8) y = Math.max(8, r.top - pop.offsetHeight - 8);
    pop.style.top = y + 'px';
  }
  function hideAbbr() {
    if (requireElement('abbrPop', HTMLElement).classList.contains('open')) ui.update({ abbr: '' });
  }
  document.addEventListener('click', (e) => {
    const target = e.target;
    if (target instanceof Element && !target.closest('[data-abbr]') && !target.closest('#abbrPop'))
      hideAbbr();
  });
  const dialog = requireElement('historyDialog', HTMLDialogElement);
  function renderHistory() {
    ui.update({
      recent: recent.entries,
      onHistoryEntry: (key) => {
        dialog.close();
        draft = key;
        const id = idMap.get(key);
        if (id !== undefined) openEntry(id, { fromSearch: true, query: key });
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
  const result = renderState();
  if (boot.submit && draft.trim() && result.results.length)
    openEntry(result.results[0].id, { fromSearch: true });
  loadDictionary();
}
