import React from 'react';
import { Button } from '../../shared/Button.jsx';
import { Bookmark, SafeArticle } from './Article.jsx';

export function WaitingForArticles({ dictionaryState, onRetry }) {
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
}) {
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
