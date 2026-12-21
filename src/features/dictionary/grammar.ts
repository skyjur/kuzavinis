/** Latin grammatical presentation; no changes to source annotations or search data. */
import type { GrammarLabel } from '../search/search.ts';

const LATIN_FEATURES: Partial<Record<string, string>>={
 N:'nomen substantivum',ADJ:'nomen adiectivum',PROPN:'nomen proprium',
 V:'verbum','V.PTCP':'participium','V.MSDR':'gerundium',ADV:'adverbium',PRON:'pronomen',
 ADP:'praepositio',CONJ:'coniunctio',INTJ:'interiectio',PART:'particula',NUM:'numerale',
 NOM:'nominativus',GEN:'genetivus',DAT:'dativus',ACC:'accusativus',ABL:'ablativus',VOC:'vocativus',LOC:'locativus',
 SG:'singularis',PL:'pluralis',MASC:'masculinum',FEM:'femininum',NEUT:'neutrum',
 PRS:'praesens',PST:'praeteritum',FUT:'futurum',IMPF:'imperfectum',PLUP:'plusquamperfectum',FUTP:'futurum exactum',
 GERUNDIVE:'gerundivum',SUPINE:'supinum',NONFIN:'forma non finita',POSITIVE:'positivus',COMPARATIVE:'comparativus',SUPERLATIVE:'superlativus',IND:'indicativus',SBJV:'coniunctivus',IMP:'imperativus',
 ACT:'activum',PASS:'passivum',PRF:'perfectum',PFV:'perfectum',IPFV:'imperfectum',NFIN:'infinitivus',
 '1':'persona prima','2':'persona secunda','3':'persona tertia'
};
// Labels stored in the canonical preview index are Lithuanian. Translate these
// at render time, retaining a distinction between POS, gender and verb subtype.
const LATIN_PREVIEW: Partial<Record<string, string>>={
 'daiktav.':'nomen substantivum','būdv.':'nomen adiectivum','vyr. g.':'masculinum',
 'mot. g.':'femininum','bev. g.':'neutrum','tranz. veiksmaž.':'verbum transitivum',
 'intranz. veiksmaž.':'verbum intransitivum','dep. veiksmaž.':'verbum deponens',
 'veiksmaž.':'verbum','dalyv.':'participium','reikiamybės dalyv.':'gerundivum',
 'bendratis':'infinitivus','priev.':'adverbium','priel.':'praepositio','jungt.':'coniunctio',
 'įvard.':'pronomen','jaust.':'interiectio','dalelytė':'particula','skaitv.':'numerale'
};
export function formatLatinFeature(feature: string){
 const parts=feature.split(';'),has=(x: string)=>parts.includes(x),skip=new Set<string>();
 const combinedTense=has('PST')?(has('PRF')?'plusquamperfectum':has('PFV')?'perfectum':has('IPFV')?'imperfectum':null):has('FUT')&&has('PRF')?'futurum exactum':null;
 const tenseCode=has('PST')?'PST':'FUT';
 if(combinedTense)for(const x of ['PRF','PFV','IPFV'])if(has(x))skip.add(x);
 const nominal=has('V.PTCP')||has('V.MSDR')||has('NFIN');
 if(nominal)skip.add('V');
 if(has('V.MSDR')&&has('LGSPEC1'))skip.add('LGSPEC1');
 return parts.filter(x=>!skip.has(x)).map(x=>{
  if(x===tenseCode&&combinedTense)return combinedTense;
  if(x==='V.MSDR'&&has('LGSPEC1'))return 'supinum';
  if(x==='V.PTCP'&&has('PASS')&&has('FUT'))return 'gerundivum';
  return x.split('+').map(y=>LATIN_FEATURES[y]||y).join(' / ');
 }).join(' · ');
}
export const formatLatinReference=(tags?: string[] | null)=>(tags||[]).join(' · ');
export const formatLatinPreview=(record: GrammarLabel)=>LATIN_PREVIEW[record.label]||LATIN_FEATURES[record.pos]||record.label;


/** Omit lexical POS and unambiguous gender already displayed by the base.
 * Keep specific form types, inflection details and ambiguous readings intact.
 */
export function formatLatinMatchedFeature(feature: string, baseGrammar: readonly GrammarLabel[]) {
  const full = formatLatinFeature(feature);
  const pos = feature.split(';')[0];
  const generic = LATIN_FEATURES[pos];
  const [first, ...details] = full.split(' · ');
  const lexicalPos = [
    'N',
    'ADJ',
    'PROPN',
    'V',
    'ADV',
    'PRON',
    'ADP',
    'CONJ',
    'INTJ',
    'PART',
    'NUM',
  ];
  if (
    !lexicalPos.includes(pos) ||
    !generic ||
    first !== generic ||
    !baseGrammar.length ||
    !baseGrammar.every((label) => label.pos === pos)
  ) {
    return full;
  }
  const baseLabels = baseGrammar.map(formatLatinPreview);
  const baseCoversPos = baseLabels.some(
    (text) => text === generic || text.startsWith(generic + ' '),
  );
  if (!baseCoversPos) return full;
  const genders = [
    ...new Set(baseLabels.filter((text) => ['masculinum', 'femininum', 'neutrum'].includes(text))),
  ];
  // A single lexical gender is shared; alternatives or combined form genders
  // are meaningful distinctions and must remain visible.
  return details.filter((detail) => genders.length !== 1 || detail !== genders[0]).join(' · ');
}
