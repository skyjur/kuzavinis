import React from 'react';
import type { AppModel } from './App.tsx';
import { Welcome } from '../features/home/Welcome.tsx';
import { About } from '../features/home/About.tsx';
import { WordListDialog, PrintList } from '../features/word-lists/WordLists.tsx';
import { InstallHelp } from '../features/installation/InstallHelp.tsx';
import { useResponsiveLayout } from './useResponsiveLayout.ts';
import { SearchDock } from '../features/search/SearchDock.tsx';
import { History } from '../features/navigation/History.tsx';

export function AppShell({ model }: { model: AppModel }) {
  const {
    boot,
    stage,
    results,
    article,
    count,
    showArticle,
    indexBook,
    home,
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
                  stage={stage}
                  downloadBytes={model.downloadBytes}
                  downloadProgress={model.downloadProgress}
                  onDownload={model.onDownload}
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
