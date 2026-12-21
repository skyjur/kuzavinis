import React, { createRef } from 'react';
import { Button } from '../shared/Button.tsx';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { App, type AppHandle, type AppModel } from './App.tsx';
import { Welcome } from '../features/home/Welcome.tsx';
import { SearchResults } from '../features/search/ResultPreview.tsx';
import { DictionaryArticle } from '../features/dictionary/Article.tsx';
import { IndexToolbar, IndexEntries, GrammarCategories } from '../features/indexes/Indexes.tsx';
import type { IndexViewModel } from '../features/indexes/index-view.ts';
import { WaitingForArticles } from '../features/dictionary/ArticleListEntry.tsx';
import { SavedList } from '../features/word-lists/WordLists.tsx';
import { copy, css, detectEnvironment, guideFor } from '../features/installation/pwa-guide.mjs';

/** Controller-to-React boundary; render synchronously for navigation focus and scroll restoration. */
export function mountApp(
  container: HTMLElement,
  { version, license }: { version: string; license: string },
) {
  const installModel = { environment: detectEnvironment(), copy, css, guideFor };
  const root = createRoot(container);
  const initialModel: AppModel = {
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
  const app = createRef<AppHandle>();
  flushSync(() => root.render(<App ref={app} initialModel={initialModel} />));
  function update(patch: Partial<AppModel>) {
    flushSync(() => {
      if (!app.current) throw new Error('React application is not mounted');
      app.current.update(patch);
    });
  }
  return {
    update,
    bootResults({ query, error, onRetry }: { query: string; error: boolean; onRetry: () => void }) {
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
    search(props: React.ComponentProps<typeof SearchResults>, count: string) {
      update({ results: <SearchResults {...props} />, count });
    },
    index({ toolbar, entries, categories, waiting, count }: IndexViewModel) {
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
    saved(props: React.ComponentProps<typeof SavedList>, count: string) {
      update({ results: <SavedList {...props} />, count });
    },
    welcome(props: React.ComponentProps<typeof Welcome>) {
      update({ article: <Welcome {...props} /> });
    },
    article(props: React.ComponentProps<typeof DictionaryArticle>) {
      update({ article: <DictionaryArticle {...props} /> });
    },
    emptyArticle() {
      update({ article: <div className="empty-article">Pasirinkite žodį</div> });
    },
  };
}
