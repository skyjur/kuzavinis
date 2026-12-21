import type { ComponentProps } from 'react';
import type { DictionaryArticle, EntryProps } from './Article.tsx';
import type { Welcome } from '../home/Welcome.tsx';
import type { createDictionarySession } from './dictionary.ts';
import type { NavigationState } from '../navigation/navigation.ts';
import type { WordList, createWordLists } from '../word-lists/word-lists.ts';
import { formatLatinReference } from './grammar.ts';

/** The article pane may remain visible while a new query is drafted on desktop. */
export function createArticleView({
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
  openAbout,
  articleElement,
  pane,
}: {
  ui: {
    emptyArticle: () => void;
    welcome: (props: ComponentProps<typeof Welcome>) => void;
    article: (props: ComponentProps<typeof DictionaryArticle>) => void;
  };
  dictionary: ReturnType<typeof createDictionarySession>;
  lists: ReturnType<typeof createWordLists>;
  version: string;
  entryProps: () => EntryProps & Required<Pick<EntryProps, 'onEntry'>>;
  goHome: () => void;
  showResults: () => void;
  openAlphabet: (prefix: string) => void;
  openGrammar: () => void;
  viewList: (list: WordList) => void;
  openAbout: () => void;
  articleElement: HTMLElement;
  pane: HTMLElement;
}) {
  const { loadDictionary } = dictionary;
  let articleShown: NavigationState | null = null;
  function renderArticle(state: NavigationState) {
    articleShown = { ...state };
    if (state.entryId === null) {
      if (state.query.trim() || state.indexPrefix !== null) ui.emptyArticle();
      else
        ui.welcome({
          version,
          wordLists: lists.lists,
          onOpenAlphabet: () => openAlphabet(''),
          onOpenGrammar: () => openGrammar(),
          onOpenList: viewList,
          onAbout: openAbout,
        });
      return;
    }
    ui.article({
      ...entryProps(),
      state: { ...state, entryId: state.entryId },
      articles: dictionary.engine.articles,
      dictionaryState: dictionary.state,
      onHome: goHome,
      onResults: showResults,
      onRetry: loadDictionary,
      formatReference: formatLatinReference,
    });
  }
  function scrollToSense(s: NavigationState) {
    if (!s.sense) return;
    const target = [...articleElement.querySelectorAll('.primary-article b')].find((x) =>
      new RegExp('^\\s*' + s.sense + '\\.\\s*\\p{L}', 'u').test(x.textContent ?? ''),
    );
    if (target)
      pane.scrollTop =
        target.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - 20;
  }
  function refreshArticle() {
    if (articleShown?.entryId == null) return;
    const state = { ...articleShown };
    const scroll = pane.scrollTop;
    renderArticle(state);
    if (dictionary.state === 'ready')
      requestAnimationFrame(() => {
        if (articleShown?.entryId === state.entryId) {
          pane.scrollTop = scroll;
          if (state.sense) scrollToSense(state);
        }
      });
  }
  return { renderArticle, refreshArticle, scrollToSense };
}
