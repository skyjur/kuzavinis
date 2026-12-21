import React, { createRef } from 'react';
import { Button } from '../shared/Button.jsx';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { App } from './App.jsx';
import { Welcome } from '../features/home/Welcome.jsx';
import { SearchResults } from '../features/search/ResultPreview.jsx';
import { DictionaryArticle } from '../features/dictionary/Article.jsx';
import { IndexToolbar, IndexEntries, GrammarCategories } from '../features/indexes/Indexes.jsx';
import { WaitingForArticles } from '../features/dictionary/ArticleListEntry.jsx';
import { SavedList } from '../features/word-lists/WordLists.jsx';
import { copy, css, detectEnvironment, guideFor } from '../features/installation/pwa-guide.mjs';

/** Controller-to-React boundary; render synchronously for navigation focus and scroll restoration. */
export function mountApp(container, { version, license }) {
  const installModel = { environment: detectEnvironment(), copy, css, guideFor };
  const root = createRoot(container);
  const initialModel = {
    version,
    license,
    installModel,
    boot: true,
    stage: 'index',
    home: true,
    small: matchMedia('(max-width:820px)').matches,
    recent: [],
    count: '',
    results: null,
    article: null,
  };
  const app = createRef();
  flushSync(() => root.render(<App ref={app} initialModel={initialModel} />));
  function update(patch) {
    flushSync(() => app.current.update(patch));
  }
  return {
    update,
    bootResults({ query, error, onRetry }) {
      update({
        query,
        home: !query.trim(),
        results: query.trim() ? (
          <>
            <div className="empty-copy">
              {error ? 'Nepavyko įkelti paieškos indekso.' : 'Įkeliamas paieškos indeksas…'}
            </div>
            {error && (
              <Button type="button" variant="fullWidth" onClick={onRetry}>
                Bandyti dar kartą
              </Button>
            )}
          </>
        ) : null,
      });
    },
    search(props, count) {
      update({ results: <SearchResults {...props} />, count });
    },
    index({ toolbar, entries, categories, waiting, count }) {
      update({
        results: (
          <>
            <IndexToolbar {...toolbar} />
            {entries && <IndexEntries {...entries} />}
            {categories && <GrammarCategories {...categories} />}
            {waiting && <WaitingForArticles {...waiting} />}
          </>
        ),
        count,
      });
    },
    saved(props, count) {
      update({ results: <SavedList {...props} />, count });
    },
    welcome(props) {
      update({ article: <Welcome {...props} /> });
    },
    article(props) {
      update({ article: <DictionaryArticle {...props} /> });
    },
    emptyArticle() {
      update({ article: <div className="empty-article">Pasirinkite žodį</div> });
    },
  };
}
