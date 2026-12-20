function startApp(data, resources, boot) {
  'use strict';
  const $ = (id) => document.getElementById(id);
  // The index is usable immediately; the article array is filled independently.
  let dictionaryState = 'loading',
    articleShown = null;
  const ui = resources.ui;
  let loadAttempt = null;
  const engine = createSearch(data),
    keys = data.keys;
  const $input = $('query'),
    $results = $('results'),
    $pane = $('articlePane'),
    $article = $('article'),
    $workspace = $('workspace');
  const idMap = new Map(keys.map((k, i) => [k, i]));
  const ft = formatLatinFeature;
  const gt = formatLatinReference;
  const mobile = () => matchMedia('(max-width:820px)').matches;
  const mkState = (
    query = '',
    entryId = null,
    sense = 0,
    panel = 'results',
    listScroll = 0,
    articleScroll = 0,
    limit = 60,
    indexPrefix = null,
    grammarTag = null,
  ) => ({
    query,
    entryId,
    sense,
    panel,
    listScroll,
    articleScroll,
    limit,
    indexPrefix,
    grammarTag,
  });
  let initial = mkState(),
    alphabet = null,
    sourceGrammar = null;
  const grammarAlphabet = new Map();
  const getSourceGrammar = () =>
    (sourceGrammar ??= createSourceGrammarIndex(data.articles, data.previews));
  function getGrammarAlphabet(tag) {
    if (!grammarAlphabet.has(tag))
      grammarAlphabet.set(tag, createAlphabetIndex(keys, 100, getSourceGrammar().ids(tag), false));
    return grammarAlphabet.get(tag);
  }
  const getAlphabet = () => (alphabet ??= createAlphabetIndex(keys));
  try {
    const p = new URLSearchParams(location.hash.slice(1));
    const q = p.get('q') || '';
    const k = p.get('entry');
    const n = idMap.get(k);
    const grammarTag = p.has('grammar') ? p.get('grammar') : null;
    const prefix = p.has('index') ? alphabetKey(p.get('index')) : grammarTag !== null ? '' : null;
    initial = mkState(
      q,
      n ?? null,
      Number(p.get('sense')) || 0,
      n === undefined ? 'results' : 'article',
      0,
      0,
      60,
      prefix !== null &&
        (grammarTag !== null || prefix === '' || getAlphabet().browse(prefix).total)
        ? prefix
        : null,
      grammarTag,
    );
  } catch {}
  if (boot.changed) initial = mkState(boot.query || '');
  const nav = new Navigation(initial),
    sessionId = Date.now().toString(36) + Math.random().toString(36).slice(2);
  let browserSync = true,
    pendingNav = false,
    draft = initial.query,
    result = null,
    resultLimit = 60,
    searchTimer,
    toastTimer,
    scrollFrame = 0;
  let cacheKey = '',
    cacheResult = null;
  const scopeCache = new Map();
  function searchScope(s = nav.current) {
    return s.indexPrefix === '@saved'
      ? { prefix: null, tag: null }
      : { prefix: s.indexPrefix, tag: s.grammarTag };
  }
  function scopeLabel(s = nav.current) {
    const { prefix, tag } = searchScope(s);
    return [
      tag !== null
        ? dictionaryState === 'ready'
          ? getSourceGrammar().node(tag)?.label || 'Gramatinis indeksas'
          : 'Gramatinis indeksas'
        : null,
      prefix || null,
    ]
      .filter(Boolean)
      .join(' › ');
  }
  function getSearch(q, limit = resultLimit) {
    const { prefix, tag } = searchScope();
    const scope = JSON.stringify([prefix, tag, dictionaryState]);
    const k = JSON.stringify([q, limit, scope]);
    if (k !== cacheKey) {
      let allowedIds = null;
      if (prefix || tag !== null) {
        if (!scopeCache.has(scope)) {
          const ids =
            tag !== null
              ? dictionaryState === 'ready'
                ? getSourceGrammar().ids(tag)
                : []
              : keys.map((_, i) => i);
          scopeCache.set(
            scope,
            new Set(
              Array.from(ids).filter((id) => !prefix || alphabetKey(keys[id]).startsWith(prefix)),
            ),
          );
        }
        allowedIds = scopeCache.get(scope);
      }
      cacheKey = k;
      cacheResult = engine.search(q, { limit, compact: true, allowedIds });
    }
    return cacheResult;
  }
  function scopeState(q = '') {
    const { prefix, tag } = searchScope();
    return mkState(q, null, 0, 'results', 0, 0, resultLimit, prefix, tag);
  }
  function renderScope() {
    ui.update({
      scope: scopeLabel(),
      onClearScope: () => {
        capture();
        clearTimeout(searchTimer);
        push(mkState(draft));
        renderState();
      },
    });
  }
  const hashFor = (s) => {
    let p = new URLSearchParams();
    if (s.query) p.set('q', s.query);
    if (s.indexPrefix !== null && s.indexPrefix !== '@saved') p.set('index', s.indexPrefix);
    if (s.grammarTag !== null) p.set('grammar', s.grammarTag);
    if (s.entryId !== null) p.set('entry', keys[s.entryId]);
    if (s.sense) p.set('sense', String(s.sense));
    return '#' + p.toString();
  };
  try {
    history.scrollRestoration = 'manual';
    history.replaceState({ zodynas: sessionId, index: 0 }, '', hashFor(initial));
  } catch {
    browserSync = false;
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
  function push(s) {
    if (nav.push(s) && browserSync) {
      try {
        history.pushState({ zodynas: sessionId, index: nav.index }, '', hashFor(s));
      } catch {
        browserSync = false;
      }
    }
  }
  function updateButtons() {
    ui.update({ canBack: nav.canBack, canForward: nav.canForward });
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
    renderScope();
    ui.update({ query: draft });
  }
  // Mobile browsers may resize only the visual viewport when the keyboard opens.
  // Keep the flex dock within the visible area without blocking pinch zoom.
  function syncVisualViewport() {
    const vv = window.visualViewport;
    if (!vv) return;
    const app = $('app');
    if (mobile() && Math.abs(vv.scale - 1) < 0.01) {
      app.style.setProperty('--viewport-height', Math.round(vv.height) + 'px');
      app.style.setProperty('--viewport-top', Math.round(vv.offsetTop) + 'px');
    } else {
      app.style.removeProperty('--viewport-height');
      app.style.removeProperty('--viewport-top');
    }
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncVisualViewport);
    window.visualViewport.addEventListener('scroll', syncVisualViewport);
    window.addEventListener('resize', syncVisualViewport);
    syncVisualViewport();
  }
  // Responsive shell and resizer. Only one input, one result list and one article
  // exist at any viewport width. Sidebar preference is layout-only.
  const sidebarHandle = $('sidebarResize'),
    appRoot = $('app');
  const WIDTH_STORE = 'zodynas-v1.sidebar-width';
  let preferredWidth = null,
    appliedWidth = 360,
    drag = null,
    wasMobile = null;
  try {
    const raw = localStorage.getItem(WIDTH_STORE);
    if (raw !== null && Number.isFinite(Number(raw)) && Number(raw) > 0)
      preferredWidth = Number(raw);
  } catch {}
  const sidebarBounds = () => ({ min: 250, max: Math.max(250, Math.min(640, innerWidth - 368)) });
  function applySidebarWidth() {
    const { min, max } = sidebarBounds();
    const defaultWidth = Math.max(300, Math.min(420, Math.round(innerWidth * 0.29)));
    appliedWidth = Math.max(min, Math.min(max, Math.round(preferredWidth ?? defaultWidth)));
    appRoot.style.setProperty('--sidebar-width', appliedWidth + 'px');
    sidebarHandle.setAttribute('aria-valuemin', String(min));
    sidebarHandle.setAttribute('aria-valuemax', String(max));
    sidebarHandle.setAttribute('aria-valuenow', String(appliedWidth));
    sidebarHandle.setAttribute('aria-valuetext', appliedWidth + ' px');
  }
  function saveSidebarWidth() {
    try {
      if (preferredWidth === null) localStorage.removeItem(WIDTH_STORE);
      else localStorage.setItem(WIDTH_STORE, String(preferredWidth));
    } catch {}
  }
  function setSidebarWidth(value, save = false) {
    const { min, max } = sidebarBounds();
    preferredWidth = Math.max(min, Math.min(max, Math.round(value)));
    applySidebarWidth();
    if (save) saveSidebarWidth();
  }
  function finishDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const id = drag.id;
    drag = null;
    ui.update({ resizing: false });
    saveSidebarWidth();
    if (sidebarHandle.hasPointerCapture?.(id)) sidebarHandle.releasePointerCapture(id);
  }
  sidebarHandle.addEventListener('pointerdown', (e) => {
    if (mobile() || e.button !== 0) return;
    e.preventDefault();
    drag = { id: e.pointerId, x: e.clientX, width: appliedWidth };
    ui.update({ resizing: true });
    sidebarHandle.setPointerCapture?.(e.pointerId);
  });
  sidebarHandle.addEventListener('pointermove', (e) => {
    if (drag && e.pointerId === drag.id) setSidebarWidth(drag.width + e.clientX - drag.x);
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    sidebarHandle.addEventListener(event, finishDrag);
  sidebarHandle.addEventListener('keydown', (e) => {
    if (mobile()) return;
    const shift = e.shiftKey ? 48 : 24;
    const bounds = sidebarBounds();
    let target = {
      ArrowLeft: appliedWidth - shift,
      ArrowRight: appliedWidth + shift,
      Home: bounds.min,
      End: bounds.max,
    }[e.key];
    if (target === undefined) return;
    e.preventDefault();
    setSidebarWidth(target, true);
  });
  sidebarHandle.addEventListener('dblclick', () => {
    preferredWidth = null;
    applySidebarWidth();
    saveSidebarWidth();
  });
  function syncLayout() {
    const small = mobile();
    if (small !== wasMobile) {
      // Match visual order to tab order: the back button is rightmost only on mobile.
      ui.update({ small });
      if (small) finishDrag();
      wasMobile = small;
    }
    if (!small) applySidebarWidth();
  }
  window.addEventListener('resize', syncLayout);
  syncLayout();
  function direction(delta) {
    if (pendingNav || !(delta < 0 ? nav.canBack : nav.canForward)) return;
    capture();
    clearTimeout(searchTimer);
    if (browserSync) {
      pendingNav = true;
      history.go(delta);
      setTimeout(() => {
        if (pendingNav) {
          pendingNav = false;
          browserSync = false;
          if (delta < 0) nav.back();
          else nav.forward();
          renderState();
        }
      }, 450);
    } else {
      if (delta < 0) nav.back();
      else nav.forward();
      renderState();
    }
  }
  window.addEventListener('popstate', (e) => {
    if (e.state?.zodynas === sessionId) {
      pendingNav = false;
      clearTimeout(searchTimer);
      if (nav.goTo(e.state.index)) renderState();
    } else if (browserSync) {
      pendingNav = false;
    }
  });
  function notify(text) {
    ui.update({ toast: text });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.update({ toast: '' }), 1800);
  }
  let recent = [];
  const STORE = 'zodynas-v1.recent';
  try {
    let raw = localStorage.getItem(STORE);
    if (raw)
      recent = JSON.parse(raw)
        .filter((x) => x && idMap.has(x.key) && typeof x.time === 'number')
        .slice(0, 100);
  } catch {
    // Storage can be unavailable; history remains usable in memory.
  }
  function persist() {
    try {
      localStorage.setItem(STORE, JSON.stringify(recent));
    } catch {
      // Storage can be unavailable; history remains usable in memory.
    }
  }
  function remember(id) {
    let key = keys[id];
    recent = [{ key, time: Date.now() }, ...recent.filter((x) => x.key !== key)].slice(0, 100);
    persist();
  }

  const LIST_STORE = 'zodynas-v1.word-lists';
  let wordLists = [];
  try {
    const raw = JSON.parse(localStorage.getItem(LIST_STORE) || '[]');
    if (Array.isArray(raw))
      wordLists = raw
        .filter((x) => x && typeof x.name === 'string' && Array.isArray(x.words))
        .map((x) => ({ name: x.name, words: [...new Set(x.words.filter((k) => idMap.has(k)))] }));
  } catch {}
  const sortedWords = (list) =>
    [...list.words].sort(
      (a, b) => a.localeCompare(b, 'lt', { sensitivity: 'base' }) || a.localeCompare(b, 'lt'),
    );
  function saveLists() {
    try {
      localStorage.setItem(LIST_STORE, JSON.stringify(wordLists));
    } catch {
      notify('Nepavyko išsaugoti įrenginyje');
    }
  }
  function nameList(list = null) {
    const name = prompt(
      list ? 'Naujas sąrašo pavadinimas' : 'Sąrašo pavadinimas',
      list?.name || '',
    );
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
  function chooseLists(word, onClose) {
    function refreshBookmarks() {
      refreshArticle();
      if (nav.current.indexPrefix !== '@saved') renderResults({ keepScroll: true });
      draw();
    }
    function draw() {
      ui.update({
        wordListDialog: {
          word,
          lists: wordLists,
          onToggle: (list, checked) => {
            list.words = checked
              ? [...new Set([...list.words, word])]
              : list.words.filter((w) => w !== word);
            saveLists();
            refreshBookmarks();
          },
          onNew: () => {
            const list = nameList();
            if (list) {
              list.words.push(word);
              saveLists();
              refreshBookmarks();
            }
          },
          onClose: () => {
            ui.update({ wordListDialog: null });
            onClose?.();
          },
        },
      });
    }
    draw();
    document.querySelector('.word-list-dialog').showModal();
  }
  async function printList(list) {
    if (!list.words.length) {
      notify('Sąrašas tuščias');
      return;
    }
    if (dictionaryState !== 'ready') await loadDictionary();
    if (dictionaryState !== 'ready') {
      notify('Žodyno straipsniai neįkelti');
      return;
    }
    ui.update({
      print: { name: list.name, ids: sortedWords(list).map((k) => idMap.get(k)), engine, keys },
    });
    window.addEventListener('afterprint', () => ui.update({ print: null }), { once: true });
    window.print();
  }
  function viewList(list) {
    activeWordList = list;
    draft = '';
    capture();
    push(mkState('', null, 0, 'results', 0, 0, 60, '@saved'));
    renderState();
  }
  let activeWordList = null;
  function goHome() {
    capture();
    clearTimeout(searchTimer);
    push(mkState());
    renderState();
  }
  function entryProps() {
    return { engine, keys, wordLists, onChoose: chooseLists, onEntry: openEntry, onAbbr: showAbbr };
  }
  function renderSavedList() {
    const list = wordLists.includes(activeWordList) ? activeWordList : null;
    ui.saved(
      {
        ...entryProps(),
        list,
        ids: list ? sortedWords(list).map((k) => idMap.get(k)) : [],
        dictionaryState,
        onRetry: loadDictionary,
        onHome: goHome,
        onPrint: () => printList(list),
        onRename: () => {
          if (nameList(list)) renderResults({ keepScroll: true });
        },
        onDelete: () => {
          if (confirm('Ištrinti sąrašą „' + list.name + '“?')) {
            wordLists = wordLists.filter((x) => x !== list);
            saveLists();
            activeWordList = null;
            goHome();
          }
        },
        onClose: () => renderResults({ keepScroll: true }),
      },
      list ? list.words.length + ' įrašų' : '',
    );
  }
  function commitSearch(q) {
    capture();
    if (q !== nav.current.query || nav.current.indexPrefix === '@saved') {
      push(scopeState(q));
      return true;
    }
    return false;
  }
  function openEntry(id, { sense = 0, fromSearch = false, query = draft } = {}) {
    if (!Number.isInteger(id) || !keys[id]) return;
    clearTimeout(searchTimer);
    if (fromSearch) {
      if (!commitSearch(query)) capture();
    } else capture();
    let cur = nav.current;
    push(
      mkState(
        cur.query,
        id,
        sense,
        'article',
        cur.listScroll,
        0,
        cur.limit || 60,
        cur.indexPrefix,
        cur.grammarTag,
      ),
    );
    remember(id);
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
      mkState(
        draft,
        null,
        0,
        'results',
        nav.current.listScroll,
        0,
        resultLimit,
        nav.current.indexPrefix,
        nav.current.grammarTag,
      ),
    );
    renderState();
  }
  function resultMeta(r) {
    if (r.kind === 'exact' && r.alias) {
      const tg = [...new Set(engine.links(r.id).map((l) => keys[l[0]]))];
      return tg.length ? 'Nuoroda → ' + tg.join(', ') : 'Nuoroda';
    }
    if (r.kind === 'reference' || r.kind === 'partialReference') {
      let ref = r.reasons.find((x) => x.type === r.kind);
      return (
        (ref ? keys[ref.from] + ' → ' + r.key : '') +
        (ref?.tags?.length ? ' · ' + gt(ref.tags) : '')
      );
    }
    if (r.kind === 'chain') {
      let chain = r.reasons.find((x) => x.type === 'chain');
      return chain
        ? 'per ' + keys[chain.via] + (chain.tags.length ? ' · ' + gt(chain.tags) : '')
        : '';
    }
    if (r.features.length)
      return ft(r.features[0]) + (r.features.length > 1 ? ' · +' + (r.features.length - 1) : '');
    return '';
  }
  function openAlphabet(prefix = '') {
    capture();
    clearTimeout(searchTimer);
    $input.blur?.();
    push(mkState('', null, 0, 'results', 0, 0, 60, prefix));
    renderState();
  }
  function openGrammar(tag = '', prefix = '') {
    capture();
    clearTimeout(searchTimer);
    $input.blur?.();
    push(mkState('', null, 0, 'results', 0, 0, 60, prefix, tag));
    renderState();
  }
  function indexToolbar(prefix, tag, info) {
    const trail = [];
    let parent = '';
    if (tag !== null && dictionaryState === 'ready') {
      let node = getSourceGrammar().node(tag);
      parent = node?.parent || '';
      while (node && node.key) {
        trail.unshift(node);
        node = getSourceGrammar().node(node.parent);
      }
    }
    return {
      prefix,
      tag,
      info,
      trail,
      parent,
      onHome: goHome,
      onAlphabet: openAlphabet,
      onGrammar: openGrammar,
    };
  }
  function renderIndex(prefix, tag = null) {
    if (tag !== null && dictionaryState !== 'ready') {
      ui.index({
        toolbar: indexToolbar(prefix, tag, null),
        waiting: { dictionaryState, onRetry: loadDictionary },
        count: '',
      });
      return;
    }
    if (tag !== null) {
      const index = getSourceGrammar(),
        node = index.node(tag);
      if (node?.children) {
        ui.index({
          toolbar: indexToolbar('', tag, null),
          categories: {
            tag,
            items: node.children.map((key) => index.node(key)),
            onGrammar: openGrammar,
          },
          count: '',
        });
        return;
      }
    }
    const info = (tag === null ? getAlphabet() : getGrammarAlphabet(tag)).browse(prefix);
    ui.index({
      toolbar: indexToolbar(prefix, tag, info),
      entries: {
        ...entryProps(),
        info,
        dictionaryState,
        onRetry: loadDictionary,
        onLevel: (part) => (tag === null ? openAlphabet(part) : openGrammar(tag, part)),
      },
      count: info.total + ' įrašų',
    });
  }
  function renderResults({ keepScroll = false } = {}) {
    const old = $results.scrollTop;
    updateSearchControls();
    result = getSearch(draft);
    if (!draft.trim()) {
      if (!$workspace.classList.contains('show-article') && nav.current.indexPrefix !== null) {
        if (nav.current.indexPrefix === '@saved') renderSavedList();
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
          resultMeta,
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
  }
  function renderArticle(state) {
    articleShown = { ...state };
    if (state.entryId === null) {
      if (state.query.trim() || state.indexPrefix !== null) ui.emptyArticle();
      else
        ui.welcome({
          version: APP_VERSION,
          wordLists,
          onOpenAlphabet: () => openAlphabet(''),
          onOpenGrammar: () => openGrammar(),
          onOpenList: viewList,
          onAbout: () => $('aboutDialog').showModal(),
        });
      return;
    }
    ui.article({
      ...entryProps(),
      state,
      articles: data.articles,
      dictionaryState,
      onHome: goHome,
      onResults: showResults,
      onEntry: openEntry,
      onRetry: loadDictionary,
      formatReference: gt,
    });
  }
  function scrollToSense(s) {
    if (!s.sense) return;
    const target = [...$article.querySelectorAll('.primary-article b')].find((x) =>
      new RegExp('^\\s*' + s.sense + '\\.\\s*\\p{L}', 'u').test(x.textContent),
    );
    if (target)
      $pane.scrollTop =
        target.getBoundingClientRect().top -
        $pane.getBoundingClientRect().top +
        $pane.scrollTop -
        20;
  }
  function renderState({ focusEntry = false, scrollSense = false } = {}) {
    const s = nav.current;
    draft = s.query;
    resultLimit = s.limit || 60;
    setView(s.panel === 'article' && s.entryId !== null);
    hideAbbr();
    renderResults();
    renderArticle(s);
    updateButtons();
    requestAnimationFrame(() => {
      $results.scrollTop = s.listScroll || 0;
      $pane.scrollTop = s.articleScroll || 0;
      if (scrollSense) scrollToSense(s);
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
  function submitSearch(event) {
    event.preventDefault();
    clearTimeout(searchTimer);
    if (!draft.trim() && nav.current.indexPrefix !== null) return;
    renderResults();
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
    if (!e.target.closest('[data-abbr]') && !e.target.closest('#abbrPop')) hideAbbr();
  });
  const dialog = $('historyDialog');
  function renderHistory() {
    ui.update({
      recent,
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
    recent = [];
    persist();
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
            if (!pendingNav) capture();
          });
      },
      { passive: true },
    );
  function refreshArticle() {
    if (articleShown?.entryId == null) return;
    const state = { ...articleShown };
    const scroll = $pane.scrollTop;
    renderArticle(state);
    if (dictionaryState === 'ready')
      requestAnimationFrame(() => {
        if (articleShown?.entryId === state.entryId) {
          $pane.scrollTop = scroll;
          if (state.sense) scrollToSense(state);
        }
      });
  }
  function loadDictionary() {
    if (loadAttempt || dictionaryState === 'ready') return loadAttempt;
    dictionaryState = 'loading';
    resources.status('dictionary');
    refreshArticle();
    if (nav.current.indexPrefix !== null) renderResults({ keepScroll: true });
    loadAttempt = resources
      .loadDictionary()
      .then((articles) => {
        // The engine retains the same array object, so fill it in place.
        for (let i = 0; i < articles.length; i++) data.articles[i] = articles[i];
        dictionaryState = 'ready';
        resources.status('ready');
        refreshArticle();
        if (nav.current.indexPrefix !== null && !draft.trim()) renderResults({ keepScroll: true });
      })
      .catch((error) => {
        console.warn('Dictionary loading failed:', error);
        dictionaryState = 'error';
        resources.status('dictionary-error', loadDictionary);
        refreshArticle();
        if (nav.current.indexPrefix !== null && !draft.trim()) renderResults({ keepScroll: true });
      })
      .finally(() => {
        loadAttempt = null;
      });
    return loadAttempt;
  }
  renderHistory();
  renderState();
  if (boot.submit && draft.trim() && result.results.length)
    openEntry(result.results[0].id, { fromSearch: true });
  loadDictionary();
  return { loadDictionary };
}
