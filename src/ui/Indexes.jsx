import React from 'react';
import { Bookmark, SafeArticle } from './Article.jsx';

export function WaitingForArticles({ dictionaryState, onRetry }) {
  return dictionaryState === 'error' ? (
    <button type="button" className="more" onClick={onRetry}>
      Bandyti dar kartą
    </button>
  ) : (
    <div className="empty-copy">Įkeliami žodyno straipsniai…</div>
  );
}
export function IndexToolbar({ prefix, tag, info, trail, onHome, onAlphabet, onGrammar, parent }) {
  const crumbs = [{ label: 'Pradžia', action: onHome }];
  const openLevel = (part) => (tag === null ? onAlphabet(part) : onGrammar(tag, part));
  if (tag !== null) {
    crumbs.push({
      label: 'Gramatinis indeksas',
      action: trail.length || tag ? () => onGrammar() : null,
    });
    trail.forEach((node, i) =>
      crumbs.push({
        label: node.label,
        action: i === trail.length - 1 && !prefix ? null : () => onGrammar(node.key),
      }),
    );
  } else crumbs.push({ label: 'Indeksas', action: prefix ? () => onAlphabet('') : null });
  for (let i = 1; i <= prefix.length; i++) {
    const part = prefix.slice(0, i);
    crumbs.push({ label: part, action: i === prefix.length ? null : () => openLevel(part) });
  }
  return (
    <div className="alphabet-toolbar">
      <nav className="alphabet-crumb" aria-label="Indekso kelias">
        {crumbs.map((crumb, i) => (
          <React.Fragment key={i}>
            {i > 0 && <span className="alphabet-sep">›</span>}
            {crumb.action ? (
              <button type="button" className="alphabet-link" onClick={crumb.action}>
                {crumb.label}
              </button>
            ) : (
              <span className="alphabet-current" aria-current="page">
                {crumb.label}
              </span>
            )}
          </React.Fragment>
        ))}
      </nav>
      {(prefix || tag) && (
        <button
          type="button"
          className="smallbtn alphabet-up"
          aria-label="Grįžti į aukštesnį indekso lygį"
          onClick={() => (prefix ? openLevel(prefix.slice(0, -1)) : onGrammar(parent || ''))}
        >
          ↑ Aukštyn
        </button>
      )}
      {info && <div className="alphabet-count">{info.total.toLocaleString('lt-LT')} įrašų</div>}
    </div>
  );
}
export function IndexEntry({ id, engine, keys, wordLists, onChoose, onClose, onEntry, onAbbr }) {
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
export function IndexEntries({ info, onLevel, dictionaryState, onRetry, ...entryProps }) {
  return (
    <>
      {info.entries.length > 0 &&
        (dictionaryState === 'ready' ? (
          info.entries.map((id) => <IndexEntry key={id} id={id} {...entryProps} />)
        ) : (
          <WaitingForArticles dictionaryState={dictionaryState} onRetry={onRetry} />
        ))}
      {info.groups.length > 0 && (
        <div className="alphabet-grid">
          {info.groups.map((group) => (
            <button
              type="button"
              className="alphabet-group"
              data-prefix={group.prefix}
              aria-label={group.prefix + ', ' + group.count + ' įrašų'}
              key={group.prefix}
              onClick={() => onLevel(group.prefix)}
            >
              <span className="alphabet-prefix">{group.prefix}</span>
              <span className="alphabet-count">{group.count}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
export function GrammarCategories({ tag, items, onGrammar }) {
  return (
    <>
      {!tag && (
        <div className="grammar-intro">Gramatinės žymos iš originalių žodyno straipsnių.</div>
      )}
      {tag === '@group:nouns' && (
        <div className="grammar-intro">
          Daiktavardžių grupės pagal originalių antraščių ir reikšmių gramatinę informaciją.
        </div>
      )}
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          className="result grammar-category"
          data-grammar-tag={item.key}
          onClick={() => onGrammar(item.key)}
        >
          <div className="result-title">
            <div className="grammar-labels">
              <span className="word">{item.label}</span>
              <span className="grammar-gloss">{item.gloss}</span>
            </div>
            <span className="alphabet-count">{item.count.toLocaleString('lt-LT')}</span>
          </div>
        </button>
      ))}
    </>
  );
}
