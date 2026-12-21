import React from 'react';
import type {
  DictionaryData,
  GrammarLabel as GrammarRecord,
  PreviewNode,
  PreviewBranch,
  SearchMatch,
  SearchResponse,
} from './search.ts';
import { Button } from '../../shared/Button.tsx';

const POS_COLOR: Partial<Record<string, string>> = {
  V: 'verb',
  'V.PTCP': 'verb',
  'V.MSDR': 'verb',
  N: 'noun',
  PROPN: 'noun',
  ADJ: 'adjective',
  ADV: 'adverb',
  PRON: 'pronoun',
};
const STATUS: Partial<Record<string, string>> = {
  missing_target: 'Nuorodos žodžio žodyne nėra',
  ambiguous_target: 'Neaiški nuoroda',
  no_definition: 'Trumpas vertimas nerastas',
  missing_scope: 'Nerasta nurodyta reikšmė',
  cycle: 'Ciklinė nuoroda',
  depth_limit: 'Nuorodų grandinė per ilga',
};

function GrammarLabel({ text, pos, title }: { text: string; pos?: string; title?: string }) {
  return (
    <span className={'grammar-tag pos-' + ((pos && POS_COLOR[pos]) || 'other')} title={title}>
      {text}
    </span>
  );
}
function GrammarLabels({
  labels,
  formatPreview,
}: {
  labels: GrammarRecord[];
  formatPreview: PreviewFormats['formatPreview'];
}) {
  return (labels || []).map((label, index) => (
    <GrammarLabel key={index} text={formatPreview(label)} pos={label.pos} />
  ));
}
function ReferenceGrammar({
  tags,
  node,
  formatReference,
}: {
  tags?: string[];
  node?: { grammar?: { pos: string }[] };
  formatReference: (tags: string[]) => string;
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
  return <GrammarLabel text={formatReference(tags)} pos={pos} />;
}
function FeatureLabel({
  features,
  formatFeature,
}: {
  features: string[];
  formatFeature: PreviewFormats['formatFeature'];
}) {
  if (!features?.length) return null;
  const first = features[0];
  return (
    <GrammarLabel
      text={formatFeature(first) + (features.length > 1 ? ' · +' + (features.length - 1) : '')}
      pos={first.split(';')[0]}
      title={features.map(formatFeature).join('\n')}
    />
  );
}
function PreviewLine({ meaning, label = '' }: { meaning: string; label?: string }) {
  if (!meaning) return null;
  const text = label ? label + ': ' + meaning : meaning;
  return (
    <div className="result-preview" title={text}>
      {text}
    </div>
  );
}

interface PreviewFormats {
  formatFeature: (feature: string) => string;
  formatReference: (tags: string[]) => string;
  formatPreview: (label: GrammarRecord) => string;
}
interface PathPrefix {
  word: string;
  features?: string[];
  tags?: string[];
  via?: string;
  viaTags?: string[];
  grammar?: GrammarRecord[];
}
interface SearchContext {
  data: DictionaryData;
  keys: string[];
  draft: string;
  result: SearchResponse;
  norm: (value: string) => string;
  formats: PreviewFormats;
}
function ResultPath({
  nodes,
  steps,
  prefix,
  formats,
}: {
  nodes: Pick<PreviewNode, 'label' | 'grammar'>[];
  steps: PreviewBranch['steps'];
  prefix?: PathPrefix | null;
  formats: PreviewFormats;
}) {
  const { formatFeature, formatReference, formatPreview } = formats;
  return (
    <div className="result-path">
      {prefix && (
        <>
          <span className="path-word">{prefix.word}</span>
          {prefix.features?.length ? (
            <FeatureLabel features={prefix.features} formatFeature={formatFeature} />
          ) : (
            <ReferenceGrammar tags={prefix.tags} node={prefix} formatReference={formatReference} />
          )}
          {prefix.via && (
            <>
              <span className="path-arrow">→</span>
              <span className="path-word">{prefix.via}</span>
              <ReferenceGrammar tags={prefix.viaTags} formatReference={formatReference} />
            </>
          )}
          <span className="path-arrow">→</span>
        </>
      )}
      {nodes.map((node, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span className="path-arrow">→</span>}
          <span className="path-word">{node.label}</span>
          {steps[i]?.tags?.length ? (
            <ReferenceGrammar tags={steps[i].tags} node={node} formatReference={formatReference} />
          ) : (
            <GrammarLabels labels={node.grammar} formatPreview={formatPreview} />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

function displayPrefix(
  r: SearchMatch,
  { keys, draft, result, norm }: SearchContext,
): PathPrefix | null {
  if (r.kind === 'morphology') {
    const ch = r.reasons
      .filter((x) => x.type === 'chain')
      .find((x) => norm(keys[x.via]) !== norm(draft));
    if (ch && !r.features.length) {
      const other = result.results.find((x) => x.id === ch.via);
      return { word: draft, features: other?.features || [], via: keys[ch.via], viaTags: ch.tags };
    }
    if (norm(draft) !== norm(r.key)) return { word: draft, features: r.features };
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

function scopedPreview(r: SearchMatch, data: DictionaryData) {
  const reasons = r.reasons.filter(
    (x) => x.type === 'reference' || x.type === 'chain' || x.type === 'partialReference',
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
  prefix,
  formats,
}: {
  branch: PreviewBranch;
  prefix?: PathPrefix | null;
  formats: PreviewFormats;
}) {
  return (
    <>
      <ResultPath nodes={branch.path} steps={branch.steps} prefix={prefix} formats={formats} />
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

function ResultPreview({
  r,
  context,
  meta,
}: {
  r: SearchMatch;
  context: SearchContext;
  meta: string;
}) {
  const { data, keys, formats } = context;
  const { row, number } = scopedPreview(r, data);
  const prefix = displayPrefix(r, context);
  if (!row) return meta ? <div className="result-meta">{meta}</div> : null;
  const node = { key: r.key, label: number ? number + '. ' + r.key : r.key, grammar: row.grammar };
  const path = <ResultPath nodes={[node]} steps={[]} prefix={prefix} formats={formats} />;
  const grammar = (
    <div className="result-grammar">
      {!row.branches.length && (
        <FeatureLabel features={r.features} formatFeature={formats.formatFeature} />
      )}
      <GrammarLabels labels={row.grammar} formatPreview={formats.formatPreview} />
    </div>
  );
  if (r.kind === 'partialReference')
    return (
      <>
        {r.reasons
          .filter((x) => x.type === 'partialReference')
          .map((reason, index) => (
            <ResultPath
              key={index}
              nodes={[
                { ...node, label: reason.sense ? reason.sense + '. ' + r.key : r.key, grammar: [] },
              ]}
              steps={[]}
              prefix={{ word: keys[reason.from], tags: reason.tags }}
              formats={formats}
            />
          ))}
        <PreviewLine meaning={row.own} />
        {row.branches.map((branch, index) => (
          <Branch key={index} branch={branch} formats={formats} />
        ))}
      </>
    );
  return (
    <>
      {row.own && (
        <>
          {prefix && !row.branches.length
            ? path
            : row.grammar.length || r.features.length
              ? grammar
              : null}
          <PreviewLine meaning={row.own} />
        </>
      )}
      {row.branches.map((branch, index) => (
        <Branch key={index} branch={branch} prefix={prefix} formats={formats} />
      ))}
      {!row.own &&
        !row.branches.length &&
        (prefix ? (
          path
        ) : row.grammar.length ? (
          <div className="result-grammar">
            <GrammarLabels labels={row.grammar} formatPreview={formats.formatPreview} />
          </div>
        ) : null)}
      {meta && r.kind === 'morphology' && !r.features.length && !prefix && (
        <div className="result-meta">{meta}</div>
      )}
    </>
  );
}

const GROUPS = {
  exact: 'Tikslūs atitikmenys',
  reference: 'Žodyno nuorodos',
  morphology: 'Morfologiniai atitikmenys',
  chain: 'Susiję per nuorodas',
  prefix: 'Žodžio pradžia',
  fragment: 'Žodžio dalis',
  partialReference: 'Gramatinės nuorodos iš dalinių atitikmenų',
};

export function SearchResults({
  context,
  selectedId,
  onEntry,
  onMore,
  resultMeta,
}: {
  context: SearchContext;
  selectedId: number | null;
  onEntry: (id: number) => void;
  onMore: () => void;
  resultMeta: (match: SearchMatch) => string;
}) {
  const { result } = context;
  if (!result.total)
    return (
      <div className="empty-copy">
        Atitikmenų nerasta. Patikrinkite rašybą arba ieškokite trumpesnės žodžio dalies.
      </div>
    );
  return (
    <>
      {result.results.map((r, index) => (
        <React.Fragment key={r.id}>
          {(index === 0 || result.results[index - 1].kind !== r.kind) && (
            <div className="group-label">{GROUPS[r.kind]}</div>
          )}
          <button
            type="button"
            className={'result' + (selectedId === r.id ? ' selected' : '')}
            data-entry-id={r.id}
            data-kind={r.kind}
            aria-current={selectedId === r.id ? 'true' : undefined}
            onClick={() => onEntry(r.id)}
          >
            <div className="result-title">
              <span className="word">{r.key}</span>
            </div>
            <ResultPreview r={r} context={context} meta={resultMeta(r)} />
          </button>
        </React.Fragment>
      ))}
      {result.truncated && (
        <Button type="button" variant="fullWidth" onClick={onMore}>
          Rodyti daugiau ({result.total - result.results.length})
        </Button>
      )}
    </>
  );
}
