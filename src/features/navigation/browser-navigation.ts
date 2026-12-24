import { Navigation, type NavigationState } from './navigation.ts';
import { alphabetKey, INDEX_PAGE_SIZE, type createAlphabetIndex } from '../indexes/alphabet.ts';

/** Complete navigation snapshot. Named fields make history transitions explicit. */
export function createNavigationState(overrides: Partial<NavigationState> = {}): NavigationState {
  return {
    query: '',
    entryId: null,
    sense: 0,
    panel: 'results',
    listScroll: 0,
    articleScroll: 0,
    limit: 60,
    indexPrefix: null,
    grammarTag: null,
    ...overrides,
  };
}

export interface BootState {
  changed: boolean;
  query: string;
  submit: boolean;
}
export function initialNavigation({
  boot,
  idMap,
  getAlphabet,
  hash,
}: {
  boot: Partial<BootState>;
  idMap: ReadonlyMap<string, number>;
  getAlphabet: () => ReturnType<typeof createAlphabetIndex>;
  hash: string;
}) {
  let initial = createNavigationState();
  try {
    const p = new URLSearchParams(hash.slice(1));
    const q = p.get('q') || '';
    const k = p.get('entry');
    const n = k === null ? undefined : idMap.get(k);
    // Old contextual search links now open ordinary global results.
    const grammarTag = !q.trim() && p.has('grammar') ? p.get('grammar') : null;
    const rawPrefix = q.trim() ? null : p.get('index');
    const prefix = rawPrefix !== null ? alphabetKey(rawPrefix) : grammarTag !== null ? '' : null;
    const indexPrefix =
      prefix !== null &&
      (grammarTag !== null || prefix === '' || getAlphabet().browse(prefix).total)
        ? prefix
        : null;
    initial = createNavigationState({
      query: q,
      entryId: n ?? null,
      sense: Number(p.get('sense')) || 0,
      ...(p.has('homonym') ? { homonym: p.get('homonym') || undefined } : {}),
      panel: n === undefined ? 'results' : 'article',
      indexPrefix,
      grammarTag,
      ...(indexPrefix !== null ? { limit: INDEX_PAGE_SIZE } : {}),
    });
  } catch {}
  if (boot.changed) initial = createNavigationState({ query: boot.query || '' });
  return initial;
}

/** Synchronize the domain history with browser history, falling back to in-memory travel. */
export function createBrowserNavigation({
  initial,
  keys,
  beforeTravel,
  beforePop,
  onTravel,
  browser = window,
}: {
  initial: NavigationState;
  keys: string[];
  beforeTravel: () => void;
  beforePop: () => void;
  onTravel: () => void;
  browser?: Pick<Window, 'history' | 'addEventListener' | 'removeEventListener'>;
}) {
  const nav = new Navigation(initial);
  const sessionId = Date.now().toString(36) + Math.random().toString(36).slice(2);
  let browserSync = true;
  let pendingNav = false;
  let travelTimer: ReturnType<typeof setTimeout> | undefined;
  const hashFor = (s: NavigationState) => {
    let p = new URLSearchParams();
    if (s.query) p.set('q', s.query);
    if (s.indexPrefix !== null && s.indexPrefix !== '@saved') p.set('index', s.indexPrefix);
    if (s.grammarTag !== null) p.set('grammar', s.grammarTag);
    if (s.entryId !== null) p.set('entry', keys[s.entryId]);
    if (s.sense) p.set('sense', String(s.sense));
    if (s.homonym) p.set('homonym', s.homonym);
    return '#' + p.toString();
  };
  try {
    browser.history.scrollRestoration = 'manual';
    browser.history.replaceState({ zodynas: sessionId, index: 0 }, '', hashFor(initial));
  } catch {
    browserSync = false;
  }
  function push(s: NavigationState) {
    if (nav.push(s) && browserSync) {
      try {
        browser.history.pushState({ zodynas: sessionId, index: nav.index }, '', hashFor(s));
      } catch {
        browserSync = false;
      }
    }
  }
  function replace(s: NavigationState) {
    nav.update(s);
    if (browserSync) {
      try {
        browser.history.replaceState({ zodynas: sessionId, index: nav.index }, '', hashFor(s));
      } catch {
        browserSync = false;
      }
    }
  }
  function direction(delta: number) {
    if (pendingNav || !(delta < 0 ? nav.canBack : nav.canForward)) return;
    beforeTravel();
    if (browserSync) {
      pendingNav = true;
      browser.history.go(delta);
      travelTimer = setTimeout(() => {
        if (pendingNav) {
          pendingNav = false;
          browserSync = false;
          if (delta < 0) nav.back();
          else nav.forward();
          onTravel();
        }
      }, 450);
    } else {
      if (delta < 0) nav.back();
      else nav.forward();
      onTravel();
    }
  }
  function onPopState(e: PopStateEvent) {
    const state: unknown = e.state;
    if (
      typeof state === 'object' &&
      state !== null &&
      'zodynas' in state &&
      state.zodynas === sessionId
    ) {
      pendingNav = false;
      clearTimeout(travelTimer);
      beforePop();
      if ('index' in state && typeof state.index === 'number' && nav.goTo(state.index)) onTravel();
    } else if (browserSync) {
      pendingNav = false;
    }
  }
  browser.addEventListener('popstate', onPopState);
  return {
    nav,
    push,
    replace,
    direction,
    get pending() {
      return pendingNav;
    },
    dispose() {
      clearTimeout(travelTimer);
      browser.removeEventListener('popstate', onPopState);
    },
  };
}
