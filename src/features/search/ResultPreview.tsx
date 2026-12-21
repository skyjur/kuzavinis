import React from 'react';
import { Button } from '../../shared/Button.tsx';
import {
  formatCompactLatinLabel,
  formatCompactLatinReadings,
  formatLatinMatchedFeature,
} from '../dictionary/grammar.ts';
import type {
  ArticlePreview,
  DictionaryData,
  GrammarLabel as BaseGrammarLabel,
  SearchMatch,
  SearchResponse,
} from './search.ts';

const POS_COLOR = {
  V: 'verb',
  'V.PTCP': 'verb',
  'V.MSDR': 'verb',
  N: 'noun',
  PROPN: 'noun',
  ADJ: 'adjective',
  ADV: 'adverb',
  PRON: 'pronoun',
};
const STATUS = {
  missing_target: 'Nuorodos žodžio žodyne nėra',
  ambiguous_target: 'Neaiški nuoroda',
  no_definition: 'Trumpas vertimas nerastas',
  missing_scope: 'Nerasta nurodyta reikšmė',
  cycle: 'Ciklinė nuoroda',
  depth_limit: 'Nuorodų grandinė per ilga',
};

function GrammarLabel({ text, pos, title }: { text: string; pos: string; title?: string }) {
  return (
    <span className={'grammar-tag pos-' + (POS_COLOR[pos] || 'other')} title={title}>
      {text}
    </span>
  );
}
function GrammarLabels({ labels, formatPreview, expanded }) {
  return (labels || []).map((label, index) => (
    <GrammarLabel
      key={index}
      text={expanded ? formatPreview(label) : formatCompactLatinLabel(formatPreview(label))}
      pos={label.pos}
      title={formatPreview(label)}
    />
  ));
}
function ReferenceGrammar({
  tags,
  node,
  formatReference,
  expanded,
}: {
  tags: string[];
  node?: { grammar?: { pos: string }[] };
  formatReference: (tags: string[]) => string;
  expanded: boolean;
}) {
  if (!tags?.length) return null;
  const pos = tags.includes('participium')
    ? 'V.PTCP'
    : tags.some((tag) =>
          [
            'perfectum',
            'praesens',
            'infinitivus',
            'imperativus',
            'futurum',
            'imperfectum',
            'gerundium',
            'gerundivum',
            'supinum',
          ].includes(tag),
        )
      ? 'V'
      : node?.grammar?.[0]?.pos;
  const full = formatReference(tags);
  return (
    <GrammarLabel text={expanded ? full : formatCompactLatinLabel(full)} pos={pos} title={full} />
  );
}
function FeatureLabel({
  features,
  formatFeature,
  baseGrammar = [],
  expanded,
}: {
  features: string[];
  formatFeature: (feature: string) => string;
  baseGrammar?: BaseGrammarLabel[];
  expanded: boolean;
}) {
  if (!features?.length) return null;
  const full = [...new Set(features.map(formatFeature))].join('; ');
  const details = features.map((feature) => formatLatinMatchedFeature(feature, baseGrammar));
  const compact = formatCompactLatinReadings(details);
  const text = expanded ? full : compact;
  if (!text) {
    return null;
  }
  return <GrammarLabel text={text} pos={features[0].split(';')[0]} title={full} />;
}
function PreviewLine({ meaning, label = '' }) {
  if (!meaning) return null;
  const text = label ? label + ': ' + meaning : meaning;
  return (
    <div className="result-preview" title={text}>
      {text}
    </div>
  );
}

interface MatchDetails {
  word: string;
  features?: string[];
  tags?: string[];
  via?: string;
  viaTags?: string[];
}

interface PreviewFormats {
  formatFeature: (feature: string) => string;
  formatReference: (tags: string[]) => string;
  formatPreview: (label: BaseGrammarLabel) => string;
  expanded: boolean;
}

/** The result title already identifies the destination. Only show the matched form
 * and, when needed, the actual intermediate reference word below it.
 */
function MatchedForm({
  match,
  baseGrammar,
  formats,
  sense = 0,
}: {
  match: MatchDetails;
  baseGrammar: BaseGrammarLabel[];
  formats: PreviewFormats;
  sense?: number;
}) {
  return (
    <div className="result-match">
      <span className="match-word">{match.word}</span>{' '}
      {match.features?.length ? (
        <FeatureLabel
          features={match.features}
          formatFeature={formats.formatFeature}
          baseGrammar={baseGrammar}
          expanded={formats.expanded}
        />
      ) : (
        <ReferenceGrammar
          tags={match.tags}
          node={{ grammar: baseGrammar }}
          formatReference={formats.formatReference}
          expanded={formats.expanded}
        />
      )}
      {match.via && (
        <>
          {' '}
          <span className="path-arrow">→</span> <span className="match-word">{match.via}</span>{' '}
          <ReferenceGrammar
            tags={match.viaTags}
            formatReference={formats.formatReference}
            expanded={formats.expanded}
          />
        </>
      )}
      {sense > 0 && (
        <>
          {' '}
          <span className="result-sense">{sense}. reikšmė</span>
        </>
      )}
    </div>
  );
}

type PreviewBranch = ArticlePreview['branches'][number];

/** Actual onward dictionary references retain their direction and intermediate
 * words. The first path node is the headword already shown in the title.
 */
function ReferencePath({
  branch,
  formats,
  baseGrammar,
}: {
  branch: PreviewBranch;
  formats: PreviewFormats;
  baseGrammar: BaseGrammarLabel[];
}) {
  const { path, steps } = branch;
  const sharedLabels = baseGrammar.map(formats.formatPreview);
  const rootTags = (steps[0]?.tags || []).filter((tag) => !sharedLabels.includes(tag));
  return (
    <div className="result-path">
      <ReferenceGrammar
        tags={rootTags}
        node={path[0]}
        formatReference={formats.formatReference}
        expanded={formats.expanded}
      />
      {path.slice(1).map((node, index) => (
        <React.Fragment key={index}>
          <span className="path-arrow">→</span>
          <span className="match-word">{node.label}</span>
          {steps[index + 1]?.tags?.length ? (
            <ReferenceGrammar
              tags={steps[index + 1].tags}
              node={node}
              formatReference={formats.formatReference}
              expanded={formats.expanded}
            />
          ) : (
            <GrammarLabels
              labels={node.grammar}
              formatPreview={formats.formatPreview}
              expanded={formats.expanded}
            />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

function displayPrefix(r, { keys, draft, result, norm }) {
  if (r.kind === 'morphology') {
    const ch = r.reasons.find((x) => x.type === 'chain' && norm(keys[x.via]) !== norm(draft));
    if (ch && !r.features.length) {
      const other = result.results.find((x) => x.id === ch.via);
      return { word: draft, features: other?.features || [], via: keys[ch.via], viaTags: ch.tags };
    }
    if (norm(draft) !== norm(r.key)) return { word: draft, features: r.features };
  }
  if (r.kind === 'prefix') {
    const reason = r.reasons.find((x) => x.type === 'prefix');
    if (reason && norm(reason.matched) !== norm(r.key))
      return { word: reason.matched, features: r.features };
  }
  if (r.kind === 'reference') {
    const ref = r.reasons.find((x) => x.type === 'reference');
    if (ref) return { word: keys[ref.from], tags: ref.tags };
  }
  if (r.kind === 'chain') {
    const ch = r.reasons.find((x) => x.type === 'chain');
    if (ch) {
      const source = result.results.find((x) => x.id === ch.via);
      const ref = source?.reasons.find((x) => x.type === 'reference');
      return ref
        ? { word: keys[ref.from], tags: ref.tags, via: keys[ch.via], viaTags: ch.tags }
        : { word: keys[ch.via], tags: ch.tags };
    }
  }
  return null;
}

function scopedPreview(r, data) {
  if (r.homonym) return { row: r.homonym.preview, number: 0 };
  const reasons = r.reasons.filter((x) =>
    ['reference', 'chain', 'partialReference'].includes(x.type),
  );
  const nums = [...new Set<number>(reasons.map((x) => x.sense || 0))];
  const number =
    ['reference', 'chain', 'partialReference'].includes(r.kind) && nums.length === 1 ? nums[0] : 0;
  return {
    row: (number && data.scopedPreviews?.[r.id]?.[number]) || data.previews?.[r.id],
    number,
  };
}

function Branch({
  branch,
  formats,
  baseGrammar,
}: {
  branch: PreviewBranch;
  formats: PreviewFormats;
  baseGrammar: BaseGrammarLabel[];
}) {
  return (
    <>
      <ReferencePath branch={branch} formats={formats} baseGrammar={baseGrammar} />
      <PreviewLine meaning={branch.meaning} />
      {branch.intermediate.map((item, index) => (
        <PreviewLine key={index} meaning={item.meaning} label={item.label} />
      ))}
      {branch.status !== 'resolved' && (
        <div className="result-status">{STATUS[branch.status] || 'Trumpas vertimas nerastas'}</div>
      )}
    </>
  );
}

function ResultPreview({ r, context, meta, expanded }) {
  const { data, keys } = context;
  const formats: PreviewFormats = { ...context.formats, expanded };
  const { row, number } = scopedPreview(r, data);
  const baseGrammar: BaseGrammarLabel[] = row?.grammar || [];
  const match = displayPrefix(r, context);
  return (
    <>
      <div className="result-title">
        <span className="word">
          {r.homonym
            ? r.homonym.number
              ? r.homonym.number + '. ' + r.homonym.label
              : r.homonym.label
            : r.key}
        </span>
        {number > 0 && <span className="result-sense">{number}. reikšmė</span>}
        <GrammarLabels
          labels={baseGrammar}
          formatPreview={formats.formatPreview}
          expanded={formats.expanded}
        />
      </div>
      {r.kind === 'partialReference' ? (
        r.reasons
          .filter((reason) => reason.type === 'partialReference')
          .map((reason, index) => (
            <MatchedForm
              key={index}
              match={{ word: keys[reason.from], tags: reason.tags }}
              baseGrammar={baseGrammar}
              formats={formats}
              sense={reason.sense !== number ? reason.sense : 0}
            />
          ))
      ) : match ? (
        <MatchedForm match={match} baseGrammar={baseGrammar} formats={formats} />
      ) : (
        r.features.length > 0 &&
        !row?.branches.length && (
          <div className="result-grammar">
            <FeatureLabel
              features={r.features}
              formatFeature={formats.formatFeature}
              baseGrammar={baseGrammar}
              expanded={formats.expanded}
            />
          </div>
        )
      )}
      {r.uncertainHomonym && (
        <div className="result-status">
          {r.homonym ? 'Galimas homonimo atitikmuo' : 'Homonimas nenustatytas'}
        </div>
      )}
      <PreviewLine meaning={row?.own} />
      {row?.branches.map((branch, index) => (
        <Branch key={index} branch={branch} formats={formats} baseGrammar={baseGrammar} />
      ))}
      {meta &&
        !match &&
        r.kind !== 'partialReference' &&
        !r.features.length &&
        (!row || r.kind === 'morphology') && <div className="result-meta">{meta}</div>}
    </>
  );
}

interface SearchResultContext {
  data: DictionaryData;
  keys: string[];
  draft: string;
  result: SearchResponse;
  norm: (value: unknown) => string;
  formats: Omit<PreviewFormats, 'expanded'>;
}

function SearchResult({
  r,
  context,
  selectedId,
  selectedHomonym,
  onEntry,
  meta,
}: {
  r: SearchMatch;
  context: SearchResultContext;
  selectedId: number | null;
  selectedHomonym?: string;
  onEntry: (id: number, homonym?: string) => void;
  meta: string;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const previewId = React.useId();
  const selected = selectedId === r.id && selectedHomonym === r.homonym?.id;
  const { row } = scopedPreview(r, context.data);
  const hasGrammar =
    r.features.length > 0 ||
    row?.grammar.length > 0 ||
    row?.branches.some(
      (branch) =>
        branch.steps.some((step) => step.tags.length > 0) ||
        branch.path.some((node) => node.grammar.length > 0),
    ) ||
    r.reasons.some((reason) => 'tags' in reason && reason.tags.length > 0);
  return (
    <div className="result-item">
      <button
        type="button"
        id={previewId}
        className={'result' + (selected ? ' selected' : '')}
        data-entry-id={r.id}
        data-kind={r.kind}
        data-homonym-id={r.homonym?.id}
        aria-current={selected ? 'true' : undefined}
        onClick={() => onEntry(r.id, r.homonym?.id)}
      >
        <ResultPreview r={r} context={context} meta={meta} expanded={expanded} />
      </button>
      {hasGrammar && (
        <button
          type="button"
          className="result-grammar-toggle"
          aria-label={expanded ? 'Sutrumpinti gramatines formas' : 'Išskleisti gramatines formas'}
          aria-expanded={expanded}
          aria-controls={previewId}
          onClick={() => setExpanded(!expanded)}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d={expanded ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
          </svg>
        </button>
      )}
    </div>
  );
}

export function SearchResults({
  context,
  selectedId,
  selectedHomonym,
  onEntry,
  onMore,
  resultMeta,
}) {
  const { result } = context;
  if (!result.total)
    return (
      <div className="empty-copy">
        Atitikmenų nerasta. Patikrinkite rašybą arba ieškokite trumpesnės žodžio pradžios.
      </div>
    );
  return (
    <>
      {result.results.map((r) => (
        <SearchResult
          key={context.draft + ':' + r.id + ':' + (r.homonym?.id || '')}
          r={r}
          context={context}
          selectedId={selectedId}
          selectedHomonym={selectedHomonym}
          onEntry={onEntry}
          meta={resultMeta(r)}
        />
      ))}
      {result.truncated && (
        <Button type="button" variant="fullWidth" onClick={onMore}>
          Rodyti daugiau ({result.total - result.results.length})
        </Button>
      )}
    </>
  );
}
