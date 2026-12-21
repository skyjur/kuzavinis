import type { GrammarFeatures } from './binary-index.ts';
import type { ArticlePreview, DictionaryData } from './search.ts';

/** A numbered lexical heading, not a numbered translation sense. Named headings
 * after a numbered group retain their original unnumbered spelling. */
export interface Homonym {
  id: string;
  number: number;
  label: string;
  heading: string;
  anchor: string;
  proper: boolean;
  preview: ArticlePreview;
}

const stripTags = (value: string) =>
  value
    .replace(/<[^>]*>/g, '')
    .replace(/\|/g, '')
    .trim();
const plain = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/j/g, 'i');

/** The canonical scoped previews already identify numbered lexical headings.
 * Read their exact spelling from the unchanged article; don't split senses. */
export function articleHomonyms(data: DictionaryData, id: number): Homonym[] {
  const scoped = data.scopedPreviews?.[id];
  if (!scoped || Object.keys(scoped).length < 2) return [];
  const article = data.articles[id] || '';
  const headings = [
    ...article.matchAll(/(?:^|<br\s*\/?>\s*<br\s*\/?>\s*)(<b>.*?)(?=<br\s*\/?>|$)/gis),
  ];
  const homonyms: Homonym[] = [];
  for (const [_, line] of headings) {
    const bold = /^(<b>.*?<\/b>(?:\s*\|\s*<b>.*?<\/b>)*)/is.exec(line)?.[1];
    if (!bold) continue;
    const heading = stripTags(bold);
    const anchor = stripTags(/<b>(.*?)<\/b>/is.exec(bold)?.[1] || '');
    const numbered = /^(\d+)\.\s*(.+)$/u.exec(heading);
    const number = Number(numbered?.[1] || 0);
    const label = (numbered?.[2] || heading).split(/[,;\s]/u)[0];
    const proper = /^\p{Lu}/u.test(label);
    if (number && scoped[number]) {
      homonyms.push({
        id: String(number),
        number,
        label,
        heading,
        anchor,
        proper,
        preview: scoped[number],
      });
    } else if (!number && proper && plain(label) === plain(data.keys[id])) {
      // Some articles append a proper name without a number (e.g. Līber).
      const gloss = stripTags(line.slice(bold.length)).replace(/^\[[^\]]*\]\s*/, '');
      const meaning = gloss.split(';')[0];
      const own = meaning.length > 100 ? meaning.slice(0, 100).trimEnd() + '…' : meaning;
      const grammar = [{ pos: 'N', label: 'daiktav.' }];
      if (/title=['"]masculinum\b/i.test(bold)) grammar.push({ pos: 'N', label: 'vyr. g.' });
      if (/title=['"]femininum\b/i.test(bold)) grammar.push({ pos: 'N', label: 'mot. g.' });
      if (/title=['"]neutrum\b/i.test(bold)) grammar.push({ pos: 'N', label: 'bev. g.' });
      homonyms.push({
        id: 'name-' + homonyms.length,
        number: 0,
        label,
        heading,
        anchor,
        proper,
        preview: { own, grammar, branches: [] },
      });
    }
  }
  return homonyms.length >= 2 ? homonyms : [];
}

const lexicalPositions: Record<string, string[]> = {
  N: ['NOUN', 'PROPN'],
  V: ['VERB', 'AUX'],
  'V.PTCP': ['PARTICIPLE', 'ADJ'],
  ADJ: ['ADJ', 'PARTICIPLE'],
  ADV: ['ADV'],
  PRON: ['PRON', 'DET'],
  ADP: ['ADP'],
  CONJ: ['CONJ', 'CCONJ', 'SCONJ'],
  PART: ['PART'],
  INTJ: ['INTJ'],
  NUM: ['NUM'],
};
const genders: Record<string, string> = {
  'vyr. g.': 'masculine',
  'mot. g.': 'feminine',
  'bev. g.': 'neuter',
};

function compatible(scope: Homonym, grammar: GrammarFeatures): boolean {
  const labels = scope.preview.grammar;
  const positions = labels.flatMap((label) => lexicalPositions[label.pos] || []);
  if (positions.length && grammar.pos.length && !grammar.pos.some((pos) => positions.includes(pos)))
    return false;
  // Distinguish an explicitly capitalized proper name from an ordinary noun.
  if (grammar.pos.length === 1 && grammar.pos[0] === 'PROPN' && !scope.proper) return false;
  if (grammar.pos.length === 1 && grammar.pos[0] === 'NOUN' && scope.proper) return false;
  if (grammar.pos.includes('NOUN') && grammar.gender.length) {
    const known = labels.map((label) => genders[label.label]).filter(Boolean);
    if (known.length && !known.some((gender) => grammar.gender.includes(gender))) return false;
  }
  return true;
}

/** Positive principal-part evidence can distinguish regular verb homonyms of
 * different conjugations. Unknown or irregular paradigms remain possible. */
function verbEvidence(scope: Homonym, word: string, grammar: GrammarFeatures): boolean | undefined {
  if (!grammar.pos.includes('VERB')) return undefined;
  const heading = scope.heading.replace(/^\d+\.\s*/, '');
  const match = /^(\p{L}+),\s*(āre|ēre|ere|īre)\s*[,;]\s*(\p{L}+)/u.exec(heading);
  if (!match) return undefined;
  const [, lemma, infinitive, perfect] = match;
  const ending = infinitive === 'ēre' ? 'eo' : infinitive === 'īre' ? 'io' : 'o';
  const normalized = plain(lemma);
  if (!normalized.endsWith(ending) || (infinitive === 'ere' && normalized.endsWith('io')))
    return undefined;
  const stem = normalized.slice(0, -ending.length);
  if (
    grammar.verb_form.includes('infinitive') &&
    grammar.tense.includes('present') &&
    grammar.voice.includes('active')
  ) {
    return word === stem + plain(infinitive);
  }
  if (
    !grammar.mood.some((mood) => mood === 'indicative' || mood === 'subjunctive') ||
    !grammar.voice.includes('active') ||
    grammar.person.length !== 1 ||
    grammar.number.length !== 1 ||
    grammar.tense.length !== 1
  )
    return undefined;
  const cell = Number(grammar.person[0]) - 1 + (grammar.number[0] === 'plural' ? 3 : 0);
  if (grammar.tense[0] === 'present' && grammar.mood.includes('subjunctive')) {
    const endings = {
      āre: ['em', 'es', 'et', 'emus', 'etis', 'ent'],
      ēre: ['eam', 'eas', 'eat', 'eamus', 'eatis', 'eant'],
      ere: ['am', 'as', 'at', 'amus', 'atis', 'ant'],
      īre: ['iam', 'ias', 'iat', 'iamus', 'iatis', 'iant'],
    };
    return word === stem + endings[infinitive as keyof typeof endings][cell];
  }
  if (grammar.tense[0] === 'present' && grammar.mood.includes('indicative')) {
    const endings = {
      āre: ['o', 'as', 'at', 'amus', 'atis', 'ant'],
      ēre: ['eo', 'es', 'et', 'emus', 'etis', 'ent'],
      ere: ['o', 'is', 'it', 'imus', 'itis', 'unt'],
      īre: ['io', 'is', 'it', 'imus', 'itis', 'iunt'],
    };
    return word === stem + endings[infinitive as keyof typeof endings][cell];
  }
  if (grammar.tense[0] === 'perfect' && grammar.mood.includes('indicative')) {
    const principal = plain(perfect);
    if (!principal.endsWith('i')) return undefined;
    const perfectStem = /^[āēī]vī$/u.test(perfect)
      ? stem + principal.slice(0, -1)
      : principal.slice(0, -1);
    const endings = ['i', 'isti', 'it', 'imus', 'istis', 'erunt'];
    return word === perfectStem + endings[cell];
  }
  return undefined;
}

/** Full genitives in third-declension headings give independent stem evidence
 * (e.g. ōs, ōris versus os, ossis). Abbreviated endings are not guessed. */
function nounEvidence(scope: Homonym, word: string, grammar: GrammarFeatures): boolean | undefined {
  if (!grammar.pos.includes('NOUN') || grammar.number.length !== 1 || grammar.case.length !== 1)
    return undefined;
  const heading = scope.heading.replace(/^\d+\.\s*/, '');
  const parts = /^(\p{L}+),\s*(\p{L}{2,}is)(?:\s|$)/u.exec(heading);
  if (!parts) return undefined;
  const genitive = plain(parts[2]);
  // Avoid treating an unrelated annotation or an abbreviated ending as a stem.
  if (!genitive.startsWith(plain(parts[1])[0])) return undefined;
  const stem = genitive.slice(0, -2);
  if (grammar.number[0] !== 'singular') return undefined;
  switch (grammar.case[0]) {
    case 'genitive':
      return word === genitive;
    case 'dative':
      return word === stem + 'i';
    case 'ablative':
      return word === stem + 'e' || word === stem + 'i';
    default:
      return undefined;
  }
}

export function matchingHomonyms(
  scopes: Homonym[],
  word: string,
  grammar: GrammarFeatures,
): Homonym[] {
  const compatibleScopes = scopes.filter((scope) => compatible(scope, grammar));
  if (compatibleScopes.length < 2) return compatibleScopes;
  const evidence = compatibleScopes.map((scope) => ({
    scope,
    matches: verbEvidence(scope, word, grammar) ?? nounEvidence(scope, word, grammar),
  }));
  // Only rule out a known incompatible regular paradigm when some heading
  // positively supports the form. Never guess between indistinguishable stems.
  return evidence.some((item) => item.matches === true)
    ? evidence.filter((item) => item.matches !== false).map((item) => item.scope)
    : compatibleScopes;
}

/** Heading-only postings have no grammar tuple. Match an explicitly printed
 * principal part instead of attaching the article-level evidence to every homonym. */
export function headingHomonyms(scopes: Homonym[], word: string): Homonym[] {
  return scopes.filter((scope) =>
    (scope.heading.match(/\p{L}+/gu) || []).some((part) => plain(part) === word),
  );
}
