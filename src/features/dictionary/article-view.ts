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
}) {
  const { loadDictionary } = dictionary;
  let articleShown = null;
  function renderArticle(state) {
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
      state,
      articles: dictionary.engine.articles,
      dictionaryState: dictionary.state,
      onHome: goHome,
      onResults: showResults,
      onRetry: loadDictionary,
      formatReference: formatLatinReference,
    });
  }
  function scrollToSense(s) {
    if (!s.sense && !s.homonym) return;
    const headings = [...articleElement.querySelectorAll('.primary-article b')];
    const target = s.homonym
      ? headings.find((node) => node.dataset.homonym === s.homonym)
      : headings.find((node) =>
          new RegExp('^\\s*' + s.sense + '\\.\\s*\\p{L}', 'u').test(node.textContent),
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
          if (state.sense || state.homonym) scrollToSense(state);
        }
      });
  }
  return { renderArticle, refreshArticle, scrollToSense };
}
