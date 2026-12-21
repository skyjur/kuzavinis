import React from 'react';
import type { DictionaryState } from './dictionary.ts';
import { Button } from '../../shared/Button.tsx';
import { Bookmark, SafeArticle, type EntryProps } from './Article.tsx';

export function WaitingForArticles({
  dictionaryState,
  onRetry,
}: {
  dictionaryState: DictionaryState;
  onRetry: () => void;
}) {
  return dictionaryState === 'error' ? (
    <Button type="button" variant="fullWidth" onClick={onRetry}>
      Bandyti dar kartą
    </Button>
  ) : (
    <div className="empty-copy">Įkeliami žodyno straipsniai…</div>
  );
}
export function ArticleListEntry({
  id,
  engine,
  keys,
  wordLists,
  onChoose,
  onClose,
  onEntry,
  onAbbr,
}: EntryProps & { id: number }) {
  return (
    <article
      className="index-entry article-body saved-entry"
      data-entry-id={id}
      aria-label={keys[id]}
    >
      <Bookmark
        word={keys[id]}
        wordLists={wordLists}
        onChoose={onChoose}
        className="saved-remove"
        onClose={onClose}
      />
      <SafeArticle id={id} engine={engine} keys={keys} onEntry={onEntry} onAbbr={onAbbr} />
    </article>
  );
}
