import React from 'react';
import { Button } from '../../shared/Button.tsx';
import { ArticleListEntry, WaitingForArticles } from '../dictionary/ArticleListEntry.tsx';
import type { EntryProps } from '../dictionary/Article.tsx';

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
        <Button
          type="button"
          variant="compact"
          className="alphabet-up"
          aria-label="Grįžti į aukštesnį indekso lygį"
          onClick={() => (prefix ? openLevel(prefix.slice(0, -1)) : onGrammar(parent || ''))}
        >
          ↑ Aukštyn
        </Button>
      )}
      {info && <div className="alphabet-count">{info.total.toLocaleString('lt-LT')} įrašų</div>}
    </div>
  );
}
function renderAlphabetPrefix(prefix: string) {
  const letters = Array.from(prefix);
  const leading = letters.slice(0, -1).join('');
  const last = letters[letters.length - 1] ?? '';

  if (!leading) {
    return last;
  }

  return (
    <>
      <span className="alphabet-prefix-lead">{leading}</span>
      <span className="alphabet-prefix-last">{last}</span>
    </>
  );
}

const INDEX_PAGE_SIZE = 50;

export function IndexEntries({
  info,
  onLevel,
  dictionaryState,
  onRetry,
  ...entryProps
}: EntryProps & {
  info: ReturnType<ReturnType<typeof import('./alphabet.ts').createAlphabetIndex>['browse']>;
  onLevel: (part: string) => void;
  dictionaryState: string;
  onRetry: () => void;
}) {
  const [visibleCount, setVisibleCount] = React.useState(INDEX_PAGE_SIZE);
  const visibleEntries = info.entries.slice(0, visibleCount);
  const remainingCount = info.entries.length - visibleEntries.length;

  return (
    <>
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
              <span className="alphabet-prefix">{renderAlphabetPrefix(group.prefix)}</span>
              <span className="alphabet-count">{group.count}</span>
            </button>
          ))}
        </div>
      )}
      {visibleEntries.length > 0 &&
        (dictionaryState === 'ready' ? (
          <>
            {visibleEntries.map((id) => (
              <ArticleListEntry key={id} id={id} {...entryProps} />
            ))}
            {remainingCount > 0 && (
              <Button
                type="button"
                variant="fullWidth"
                onClick={() => setVisibleCount((count) => count + INDEX_PAGE_SIZE)}
              >
                Rodyti daugiau ({remainingCount.toLocaleString('lt-LT')})
              </Button>
            )}
          </>
        ) : (
          <WaitingForArticles dictionaryState={dictionaryState} onRetry={onRetry} />
        ))}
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
