import React from 'react';
import { Welcome } from '../features/home/Welcome.jsx';
import { About } from '../features/home/About.jsx';
import { WordListDialog, PrintList } from '../features/word-lists/WordLists.jsx';
import { InstallHelp } from '../features/installation/InstallHelp.jsx';
import { useResponsiveLayout } from './useResponsiveLayout.mjs';
import { SearchDock } from '../features/search/SearchDock.jsx';
import { History } from '../features/navigation/History.jsx';

export function AppShell({ model }) {
  const {
    boot,
    stage,
    results,
    article,
    count,
    showArticle,
    indexBook,
    home,
    scope,
    recent,
    onHistoryEntry,
    license,
    toast,
    abbr,
    wordListDialog,
    print,
    version,
    installModel,
  } = model;
  const layout = useResponsiveLayout(boot, model.small);
  const classes = [
    'workspace',
    showArticle && 'show-article',
    indexBook && 'index-book',
    home && 'home',
    layout.resizing && 'resizing',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <>
      <div id="app" style={layout.style}>
        <SearchDock {...model} small={layout.small} />
        <div id="workspace" className={classes}>
          <aside id="resultsPane" className="results-pane" aria-label="Paieškos rezultatai">
            <span className="sr-only" id="resultCount" aria-live="polite">
              {count}
            </span>
            <div id="results" className="results-scroll">
              {results}
            </div>
          </aside>
          <div
            ref={layout.sidebarRef}
            id="sidebarResize"
            className="sidebar-resize"
            role="separator"
            aria-label="Paieškos rezultatų plotis"
            aria-orientation="vertical"
            aria-controls="resultsPane"
            aria-valuemin={layout.bounds.min}
            aria-valuemax={layout.bounds.max}
            aria-valuenow={layout.width ?? 360}
            aria-valuetext={layout.width === null ? undefined : layout.width + ' px'}
            tabIndex={0}
            title="Keisti rezultatų plotį (vilkite arba naudokite rodykles)"
          />
          <main id="articlePane" className="article-pane" aria-label="Žodyno straipsnis">
            <div id="article">
              {boot ? (
                <Welcome
                  version={version}
                  wordLists={[]}
                  boot
                  bootError={stage === 'index-error'}
                  onAbout={model.onAbout}
                />
              ) : (
                article
              )}
            </div>
          </main>
        </div>
      </div>
      <History recent={recent} onEntry={onHistoryEntry} onClear={model.onClearHistory} />
      <About license={license} />
      <div id="abbrPop" className={'abbr-pop' + (abbr ? ' open' : '')} role="status">
        {abbr}
      </div>
      <div id="toast" className="toast" hidden={!toast} role="status">
        {toast}
      </div>
      {wordListDialog && <WordListDialog {...wordListDialog} />}
      {print && <PrintList {...print} />}
      {installModel && <InstallHelp model={installModel} />}
    </>
  );
}
