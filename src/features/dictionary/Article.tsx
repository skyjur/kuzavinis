import React from 'react';
import { Button } from '../../shared/Button.tsx';
import type { WordList } from '../word-lists/word-lists.ts';
import type { SearchEngine } from '../search/search.ts';

export interface EntryProps {
  engine: SearchEngine;
  keys: string[];
  wordLists: WordList[];
  onChoose: (word: string, onClose?: () => void) => void;
  onClose?: () => void;
  onEntry?: (id: number, options?: { sense?: number }) => void;
  onAbbr?: (element: HTMLElement) => void;
}

const BLOCKED_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'img',
  'svg',
  'link',
  'meta',
  'audio',
  'video',
]);
const ALLOWED_TAGS = new Set(['b', 'i', 'br', 'strong', 'em', 'acronym']);

/** Convert original dictionary markup to a safe React tree. No original HTML is injected. */
export function SafeArticle({
  id,
  engine,
  keys,
  senses = new Set<number>(),
  selectedHomonym,
  onEntry,
  onAbbr,
}: Pick<EntryProps, 'engine' | 'keys' | 'onEntry' | 'onAbbr'> & {
  id: number;
  senses?: Set<number>;
  selectedHomonym?: string;
}) {
  const scopes = engine.homonyms(id);
  const doc = new DOMParser().parseFromString(engine.articles[id], 'text/html');
  const boldNodes = Array.from(doc.body.querySelectorAll('b'));
  function convert(node, key) {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const tag = node.tagName.toLowerCase();
    if (BLOCKED_TAGS.has(tag)) return null;
    const children = Array.from(node.childNodes, convert);
    if (tag === 'a') {
      const href = node.getAttribute('href') || '';
      const title = node.getAttribute('title') || '';
      if (/^bword:\/\//i.test(href)) {
        let target = href.slice(8);
        try {
          target = decodeURIComponent(target);
        } catch {
          /* Preserve undecodable source key. */
        }
        const targetId = engine.lookupRef(target);
        if (targetId !== null) {
          const sense = /^\s*(\d+)\.\s/.exec(node.textContent)?.[1];
          return (
            <a
              key={key}
              href={'#entry=' + encodeURIComponent(keys[targetId])}
              data-target={targetId}
              data-sense={sense}
              onClick={
                onEntry
                  ? (event) => {
                      event.preventDefault();
                      onEntry(targetId, { sense: Number(sense) || 0 });
                    }
                  : undefined
              }
            >
              {children}
            </a>
          );
        }
      } else if (title) {
        return (
          <a
            key={key}
            className="abbr"
            title={title}
            data-abbr={title}
            tabIndex={0}
            role="button"
            aria-label={node.textContent + ' — ' + title}
            onClick={
              onAbbr
                ? (event) => {
                    event.preventDefault();
                    onAbbr(event.currentTarget);
                  }
                : undefined
            }
            onKeyDown={
              onAbbr
                ? (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onAbbr(event.currentTarget);
                    }
                  }
                : undefined
            }
          >
            {children}
          </a>
        );
      }
      return <span key={key}>{children}</span>;
    }
    if (!ALLOWED_TAGS.has(tag)) return <React.Fragment key={key}>{children}</React.Fragment>;
    if (tag === 'br') return <br key={key} />;
    if (tag === 'acronym')
      return (
        <abbr key={key} title={node.title || undefined}>
          {children}
        </abbr>
      );
    const homonym =
      tag === 'b' &&
      scopes.find(
        (scope) =>
          boldNodes[scope.anchorIndex] === node && scope.anchor === node.textContent.trim(),
      );
    const match = tag === 'b' && /^\s*(\d+)\.\s*\p{L}/u.exec(node.textContent);
    return React.createElement(
      tag,
      {
        key,
        'data-homonym': homonym ? homonym.id : undefined,
        className:
          (homonym && homonym.id === selectedHomonym) || (match && senses.has(Number(match[1])))
            ? 'referenced-sense'
            : undefined,
      },
      children,
    );
  }
  return Array.from(doc.body.childNodes, convert);
}

export function Bookmark({
  word,
  wordLists,
  onChoose,
  className = '',
  onClose,
}: Pick<EntryProps, 'wordLists' | 'onChoose' | 'onClose'> & { word: string; className?: string }) {
  const saved = wordLists.some((list) => list.words.includes(word));
  return (
    <Button
      type="button"
      variant="compact"
      className={className}
      title="Išsaugoti žodį"
      aria-label="Išsaugoti žodį"
      onClick={() => onChoose(word, onClose)}
    >
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill={saved ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.7"
        aria-hidden="true"
      >
        <path d="M6 4h12v17l-6-4-6 4z" />
      </svg>
    </Button>
  );
}

function collectInlineReferences(id, engine, articles) {
  const visited = new Set([id]);
  const references = [];
  function expand(source) {
    if (!engine.isAlias(source)) return;
    const targets = new Map();
    for (const link of engine.links(source)) {
      const target = link[0];
      if (visited.has(target) || typeof articles[target] !== 'string') continue;
      if (!targets.has(target)) targets.set(target, new Set());
      if (link[4]) targets.get(target).add(link[4]);
    }
    for (const [target, senses] of targets) {
      if (visited.has(target)) continue;
      visited.add(target);
      references.push({ target, senses });
      expand(target);
    }
  }
  expand(id);
  return references;
}
export function DictionaryArticle({
  state,
  engine,
  keys,
  articles,
  dictionaryState,
  wordLists,
  onChoose,
  onHome,
  onResults,
  onEntry,
  onAbbr,
  onRetry,
  formatReference,
}) {
  const id = state.entryId;
  const word = keys[id];
  const selectedScope = engine.homonyms(id).find((scope) => scope.id === state.homonym);
  const selectedLabel = selectedScope
    ? (selectedScope.number ? selectedScope.number + '. ' : '') + selectedScope.label
    : word;
  const inline = dictionaryState === 'ready' ? collectInlineReferences(id, engine, articles) : [];
  const targets = new Set(inline.map(({ target }) => target));
  const seen = new Set();
  const links = engine.links(id).filter((link) => {
    const signature = link[0] + ':' + link[4];
    if (targets.has(link[0]) || seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });
  return (
    <div className="reading">
      {state.query.trim() && (
        <nav className="alphabet-crumb search-crumb" aria-label="Paieškos kelias">
          <button type="button" className="alphabet-link" onClick={onHome}>
            Pradžia
          </button>
          <span className="alphabet-sep">›</span>
          <button
            type="button"
            className="alphabet-link search-query-link"
            aria-label={'Paieškos rezultatai: ' + state.query}
            onClick={onResults}
          >
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 4 4" />
            </svg>
            {'„' + state.query + '“'}
          </button>
          <span className="alphabet-sep">›</span>
          <span className="alphabet-current" aria-current="page">
            {selectedLabel}
          </span>
        </nav>
      )}
      <h1 className="sr-only" tabIndex={-1} id="entryHeading">
        {word}
      </h1>
      <div className="entry-tools">
        <Bookmark word={word} wordLists={wordLists} onChoose={onChoose} />
      </div>
      {dictionaryState === 'ready' ? (
        <>
          <div className="article-body primary-article">
            <SafeArticle
              id={id}
              engine={engine}
              keys={keys}
              selectedHomonym={state.homonym}
              onEntry={onEntry}
              onAbbr={onAbbr}
            />
          </div>
          {inline.map(({ target, senses }) => (
            <section
              key={target}
              className="article-body inline-reference"
              data-reference-target={target}
              aria-label={'Žodyno nuoroda: ' + keys[target]}
            >
              <Bookmark
                word={keys[target]}
                wordLists={wordLists}
                onChoose={onChoose}
                className="inline-bookmark"
              />
              <SafeArticle
                id={target}
                engine={engine}
                keys={keys}
                senses={senses}
                onEntry={onEntry}
                onAbbr={onAbbr}
              />
            </section>
          ))}
        </>
      ) : (
        <div className="article-wait" role="status">
          {dictionaryState === 'loading' ? (
            <>
              <span className="data-spinner" />
              <span>Įkeliamas žodyno straipsnis…</span>
            </>
          ) : (
            <>
              <span>Žodyno straipsnių įkelti nepavyko.</span>
              <Button type="button" variant="compact" onClick={onRetry}>
                Bandyti dar kartą
              </Button>
            </>
          )}
        </div>
      )}
      {links.length > 0 && (
        <section className="ref-footer">
          <h3>Susijusios žodyno nuorodos</h3>
          {links.map((link) => (
            <button
              key={link[0] + ':' + link[4]}
              type="button"
              title={link[2].length ? formatReference(link[2]) : 'Žodyno nuoroda'}
              onClick={() => onEntry(link[0], { sense: link[4] })}
            >
              {link[3] || keys[link[0]]}
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
