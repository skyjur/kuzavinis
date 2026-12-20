import React from 'react';
import { Welcome } from './Welcome.jsx';
import { About } from './About.jsx';
import { WordListDialog, PrintList, closeOutside } from './WordLists.jsx';
import { InstallHelp } from './InstallHelp.jsx';
import { useResponsiveLayout } from './useResponsiveLayout.mjs';

const STATUS = {
  index: 'Įkeliamas paieškos indeksas',
  dictionary: 'Atsiunčiami žodyno straipsniai',
  ready: 'Žodynas paruoštas',
  'index-error': 'Nepavyko įkelti paieškos indekso. Bandyti dar kartą.',
  'dictionary-error': 'Nepavyko atsisiųsti straipsnių. Bandyti dar kartą.',
};

function NavButton({ id, disabled, onClick }) {
  const title = { back: 'Atgal (Alt + ←)', forward: 'Pirmyn (Alt + →)', historyBtn: 'Istorija' }[
    id
  ];
  const label = { back: 'Atgal', forward: 'Pirmyn', historyBtn: 'Istorija' }[id];
  return (
    <button
      id={id}
      type="button"
      className={'iconbtn' + (id === 'back' ? ' dock-back' : '')}
      title={title}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {id === 'historyBtn' ? (
          <>
            <path d="M3 12a9 9 0 1 1 3 6.7M3 5v7h7" />
            <path d="M12 7v5l3 2" />
          </>
        ) : (
          <path d={id === 'back' ? 'M19 12H5m7-7-7 7 7 7' : 'M5 12h14m-7-7 7 7-7 7'} />
        )}
      </svg>
    </button>
  );
}
function SearchDock({
  stage,
  retry,
  query = '',
  onInput,
  onFocus,
  onSubmit,
  onClear,
  onBack,
  onForward,
  onHistory,
  scope,
  onClearScope,
  small,
  canBack,
  canForward,
  boot,
  showArticle,
}) {
  const error = Boolean(retry);
  const actions = { back: onBack, forward: onForward, historyBtn: onHistory };
  const order = small ? ['historyBtn', 'forward', 'back'] : ['back', 'forward', 'historyBtn'];
  return (
    <div className="bottom-dock" id="bottomDock">
      <form id="searchForm" className="searchbar" role="search" onSubmit={onSubmit}>
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m16 16 4 4" />
        </svg>
        <input
          id="query"
          type="search"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label="Ieškoti lotyniško žodžio"
          placeholder={scope ? 'Ieškoti: ' + scope : boot ? 'Ieškoti žodžio…' : 'Ieškoti žodžio'}
          value={query}
          onChange={(event) => onInput?.(event.target.value)}
          onFocus={onFocus}
          enterKeyHint="search"
        />
        <button
          type="button"
          className="data-status"
          id="dataStatus"
          data-error={String(error)}
          data-stage={stage}
          style={{ background: 'transparent', border: 0, padding: 0 }}
          aria-label={STATUS[stage]}
          title={STATUS[stage]}
          disabled={!error}
          hidden={stage === 'ready'}
          onClick={retry || undefined}
        >
          {error ? '!' : stage !== 'ready' && <span className="data-spinner" aria-hidden="true" />}
        </button>
        <span className="sr-only" id="loadAnnouncement" role="status" aria-live="polite">
          {STATUS[stage]}
        </span>
        <span className="keyhint" id="keyHint" hidden={!!query || stage !== 'ready'}>
          Ctrl K
        </span>
        <button
          type="button"
          className="iconbtn"
          id="clear"
          title="Išvalyti"
          aria-label="Išvalyti paiešką"
          hidden={!query}
          onClick={onClear}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </form>
      {!boot && (
        <div className="search-scope" id="searchScope" hidden={!scope}>
          {scope && (
            <>
              <span>Paieškos kontekstas: {scope}</span>
              <button type="button" className="smallbtn" onClick={onClearScope}>
                ×
              </button>
            </>
          )}
        </div>
      )}
      <nav id="navControls" className="dock-nav" aria-label="Naršymas">
        {order.map((id) => (
          <NavButton
            key={id}
            id={id}
            onClick={actions[id]}
            disabled={
              id === 'historyBtn' ? boot : id === 'back' ? !canBack && !showArticle : !canForward
            }
          />
        ))}
      </nav>
    </div>
  );
}

function History({ recent, onEntry, onClear }) {
  return (
    <dialog id="historyDialog" aria-labelledby="historyTitle" onClick={closeOutside}>
      <div className="dialog-head">
        <h2 id="historyTitle">Žiūrėti žodžiai</h2>
        <button
          className="iconbtn"
          id="historyClose"
          aria-label="Uždaryti"
          onClick={(event) => event.currentTarget.closest('dialog').close()}
        >
          ×
        </button>
      </div>
      <div className="dialog-body" id="historyList">
        {!recent.length && <p>Istorija tuščia.</p>}
        {recent.map((item) => (
          <button
            key={item.key}
            type="button"
            className="history-row"
            onClick={() => onEntry(item.key)}
          >
            {item.key}
            <span>{new Date(item.time).toLocaleDateString('lt-LT')}</span>
          </button>
        ))}
      </div>
      <div className="dialog-foot">
        <button id="clearHistory" className="smallbtn" disabled={!recent.length} onClick={onClear}>
          Išvalyti istoriją
        </button>
      </div>
    </dialog>
  );
}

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
