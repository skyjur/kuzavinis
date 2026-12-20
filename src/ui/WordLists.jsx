import React from 'react';
import { createPortal } from 'react-dom';
import { IndexEntry, WaitingForArticles } from './Indexes.jsx';
import { SafeArticle } from './Article.jsx';

export function closeOutside(event) {
  const dialog = event.currentTarget;
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
    dialog.close();
}

export function WordListDialog({ word, lists, onToggle, onNew, onClose }) {
  return (
    <dialog className="word-list-dialog" onClose={onClose} onClick={closeOutside}>
      <div className="word-list-head">
        <h2>Išsaugoti: {word}</h2>
        <button
          type="button"
          className="smallbtn"
          onClick={(event) => event.currentTarget.closest('dialog').close()}
        >
          ×
        </button>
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
        <button type="button" className="smallbtn" onClick={onNew}>
          + Naujas sąrašas
        </button>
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
              <IndexEntry key={id} id={id} onClose={onClose} {...entryProps} />
            ))}
            {!ids.length && <div className="empty-copy">Sąrašas tuščias</div>}
          </>
        ) : (
          <WaitingForArticles dictionaryState={dictionaryState} onRetry={onRetry} />
        ))}
    </>
  );
}
export function PrintList({ name, ids, engine, keys }) {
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
