import React from 'react';
import type { LoadStage } from '../dictionary/dictionary.ts';
import { Button } from '../../shared/Button.tsx';
import { NavigationControls } from '../navigation/NavigationControls.tsx';

const STATUS = {
  index: 'Įkeliamas paieškos indeksas',
  dictionary: 'Atsiunčiami žodyno straipsniai',
  ready: 'Žodynas paruoštas',
  'index-error': 'Nepavyko įkelti paieškos indekso. Bandyti dar kartą.',
  'dictionary-error': 'Nepavyko atsisiųsti straipsnių. Bandyti dar kartą.',
};

export interface SearchDockProps {
  stage: LoadStage;
  retry?: () => void;
  query?: string;
  scope?: string;
  boot: boolean;
  small: boolean;
  showArticle?: boolean;
  canBack?: boolean;
  canForward?: boolean;
  onInput?: (query: string) => void;
  onFocus?: () => void;
  onSubmit?: React.FormEventHandler<HTMLFormElement>;
  onClear?: () => void;
  onBack?: () => void;
  onForward?: () => void;
  onHistory?: () => void;
  onClearScope?: () => void;
}

export function SearchDock({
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
}: SearchDockProps) {
  const error = Boolean(retry);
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
        <Button
          type="button"
          variant="icon"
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
        </Button>
      </form>
      {!boot && (
        <div className="search-scope" id="searchScope" hidden={!scope}>
          {scope && (
            <>
              <span>Paieškos kontekstas: {scope}</span>
              <Button type="button" variant="compact" onClick={onClearScope}>
                ×
              </Button>
            </>
          )}
        </div>
      )}
      <NavigationControls
        small={small}
        canBack={canBack}
        canForward={canForward}
        boot={boot}
        showArticle={showArticle}
        onBack={onBack}
        onForward={onForward}
        onHistory={onHistory}
      />
    </div>
  );
}
