import React from 'react';
import { Button } from '../../shared/Button.tsx';
import { createPortal } from 'react-dom';
import { ArticleListEntry, WaitingForArticles } from '../dictionary/ArticleListEntry.tsx';
import type { EntryProps } from '../dictionary/Article.tsx';
import type { DictionaryState } from '../dictionary/dictionary.ts';
import type { WordList } from './word-lists.ts';
import { SafeArticle } from '../dictionary/Article.tsx';
import { closeOutside } from '../../shared/dialog.ts';

export function WordListDialog({
  word,
  lists,
  onToggle,
  onNew,
  onClose,
}: {
  word: string;
  lists: WordList[];
  onToggle: (list: WordList, checked: boolean) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  return (
    <dialog className="word-list-dialog" onClose={onClose} onClick={closeOutside}>
      <div className="word-list-head">
        <h2>Išsaugoti: {word}</h2>
        <Button
          type="button"
          variant="compact"
          onClick={(event) => event.currentTarget.closest('dialog')?.close()}
        >
          ×
        </Button>
      </div>
      <div className="word-list-body">
        {lists.map((list, index) => (
          <label key={index} className="word-list-choice">
            <input
              type="checkbox"
              checked={list.words.includes(word)}
              onChange={(event) => onToggle(list, event.target.checked)}
            />
            {list.name}
          </label>
        ))}
        <Button type="button" variant="compact" onClick={onNew}>
          + Naujas sąrašas
        </Button>
      </div>
    </dialog>
  );
}
export function SavedList({
  list,
  ids,
  onHome,
  onPrint,
  onRename,
  onDelete,
  dictionaryState,
  onRetry,
  onClose,
  ...entryProps
}: EntryProps & {
  list: WordList | null;
  ids: number[];
  onHome: () => void;
  onPrint: () => void;
  onRename: () => void;
  onDelete: () => void;
  dictionaryState: DictionaryState;
  onRetry: () => void;
}) {
  return (
    <>
      <div className="alphabet-toolbar">
        <button type="button" className="alphabet-link" onClick={onHome}>
          Pradžia
        </button>
        {list && (
          <div className="word-list-head saved-list-heading">
            <h2>{list.name}</h2>
            <div className="word-list-actions">
              <button
                type="button"
                className="word-list-action"
                title="Spausdinti"
                aria-label="Spausdinti"
                onClick={onPrint}
              >
                Spausdinti
              </button>
              <span className="word-list-separator">·</span>
              <button
                type="button"
                className="word-list-action"
                title="Pervadinti"
                aria-label="Pervadinti"
                onClick={onRename}
              >
                Pervadinti
              </button>
              <span className="word-list-separator">·</span>
              <button
                type="button"
                className="word-list-action"
                title="Ištrinti"
                aria-label="Ištrinti"
                onClick={onDelete}
              >
                Ištrinti
              </button>
            </div>
          </div>
        )}
      </div>
      {list &&
        (dictionaryState === 'ready' ? (
          <>
            {ids.map((id) => (
              <ArticleListEntry key={id} id={id} onClose={onClose} {...entryProps} />
            ))}
            {!ids.length && <div className="empty-copy">Sąrašas tuščias</div>}
          </>
        ) : (
          <WaitingForArticles dictionaryState={dictionaryState} onRetry={onRetry} />
        ))}
    </>
  );
}
export function PrintList({
  name,
  ids,
  engine,
  keys,
}: Pick<EntryProps, 'engine' | 'keys'> & { name: string; ids: number[] }) {
  return createPortal(
    <div id="wordListPrint" className="word-list-print">
      <div className="word-list-columns">
        <h1>{name}</h1>
        {ids.map((id) => (
          <article key={id}>
            <SafeArticle id={id} engine={engine} keys={keys} />
          </article>
        ))}
      </div>
    </div>,
    document.body,
  );
}
