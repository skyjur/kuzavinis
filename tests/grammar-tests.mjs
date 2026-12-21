import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {formatLatinFeature,formatLatinReference,formatLatinPreview,formatLatinMatchedFeature,formatCompactLatinLabel,formatCompactLatinReadings} from '../src/features/dictionary/grammar.ts';
const features={
 'N;GEN;PL':'nomen substantivum · genetivus · pluralis',
 'ADJ;NOM;MASC+FEM;SG':'nomen adiectivum · nominativus · masculinum / femininum · singularis',
 'V;IND;ACT;PST;IPFV;1;SG':'verbum · indicativus · activum · imperfectum · persona prima · singularis',
 'V;IND;ACT;PST;PFV;1;SG':'verbum · indicativus · activum · perfectum · persona prima · singularis',
 'V;IND;ACT;PST;PRF;1;SG':'verbum · indicativus · activum · plusquamperfectum · persona prima · singularis',
 'V;IND;ACT;FUT;PRF;1;SG':'verbum · indicativus · activum · futurum exactum · persona prima · singularis',
 'V;SBJV;PASS;PRS;3;PL':'verbum · coniunctivus · passivum · praesens · persona tertia · pluralis',
 'V;NFIN;ACT;PST;PFV':'infinitivus · activum · perfectum',
 'V;V.PTCP;PASS;FUT':'gerundivum · passivum · futurum',
 'V;V.MSDR;ACC;LGSPEC1':'supinum · accusativus',
 'V;V.MSDR;GEN':'gerundium · genetivus'
};
test('Latin compound tenses, nominal forms and case/gender/person',()=>{
 for(const [code,label] of Object.entries(features))assert.equal(formatLatinFeature(code),label,code);
});
test('original Latin reference tags retained',()=>{
 assert.equal(formatLatinReference(['participium','perfectum']),'participium · perfectum');
 assert.equal(formatLatinReference([]),'');
});
test('complete current index has Latin labels for every feature and preview',()=>{
 const manifest=JSON.parse(fs.readFileSync(new URL('../src/asset-manifest.json',import.meta.url)));
 const data=JSON.parse(gunzipSync(fs.readFileSync(new URL('../src/'+manifest.index.path,import.meta.url))));
 assert.equal(data.features.length,298);
 for(const feature of data.features){
  const result=formatLatinFeature(feature);
  assert.ok(result.length,feature);
  assert.doesNotMatch(result,/\b[A-Z][A-Z0-9.]+\b/,feature);
 }
 const labels=new Set();
 function visit(x){
  if(Array.isArray(x)){x.forEach(visit);return;}
  if(x&&typeof x==='object'){
   if(x.grammar)for(const record of x.grammar){
    const text=formatLatinPreview(record);
    assert.ok(text&&text!==record.label,record.label);
    assert.doesNotMatch(text,/[ąčęėįšųūž]/i);
    labels.add(record.label);
   }
   Object.values(x).forEach(visit);
  }
 }
 visit(data.previews);visit(data.scopedPreviews);assert.equal(labels.size,19);
});


test('matched forms omit only a redundant, unambiguous base part of speech', () => {
  const verb = [{ pos: 'V', label: 'intranz. veiksmaž.' }];
  const noun = [{ pos: 'N', label: 'daiktav.' }, { pos: 'N', label: 'mot. g.' }];
  const present = 'V;PRS;IND;3;SG;ACT';
  assert.equal(formatLatinMatchedFeature(present, verb), 'praesens · indicativus · persona tertia · singularis · activum');
  assert.equal(formatLatinMatchedFeature('N;GEN;FEM;PL', noun), 'genetivus · pluralis');
  const ambiguousNoun = [...noun, { pos: 'N', label: 'vyr. g.' }];
  assert.equal(formatLatinMatchedFeature('N;GEN;FEM;PL', ambiguousNoun), 'genetivus · femininum · pluralis');
  assert.equal(formatLatinMatchedFeature('N;GEN;MASC+FEM;PL', noun), 'genetivus · masculinum / femininum · pluralis');
  assert.equal(formatLatinMatchedFeature('V', verb), '');
  // The actual inflection category is not the generic lexical POS.
  assert.equal(formatLatinMatchedFeature('V;NFIN;ACT;PST;PFV', verb), 'infinitivus · activum · perfectum');
  assert.equal(formatLatinMatchedFeature('V;V.PTCP;PASS;FUT', verb), 'gerundivum · passivum · futurum');
  assert.equal(formatLatinMatchedFeature(present, noun), formatLatinFeature(present));
  assert.equal(formatLatinMatchedFeature(present, [...verb, ...noun]), formatLatinFeature(present));
  assert.equal(formatLatinMatchedFeature(present, []), formatLatinFeature(present));
});


test('compact Latin morphology uses traditional abbreviations and grammatical order', () => {
  const format = (feature) => formatCompactLatinReadings([formatLatinFeature(feature)]);
  assert.equal(format('V;PRS;IND;3;SG;ACT'), 'v. ind. praes. act. 3 sg.');
  assert.equal(format('N;GEN;PL'), 'subst. gen. pl.');
  assert.equal(format('V.PTCP;NOM;MASC;PRF;SG;PASS'), 'part. perf. pass. nom. sg. m.');
  assert.equal(format('V;NFIN;PRS;PASS'), 'inf. praes. pass.');
  assert.equal(format('V;IND;FUT;PRF;1;SG;ACT'), 'v. ind. fut. ex. act. 1 sg.');
  assert.equal(formatCompactLatinLabel('verbum intransitivum'), 'v. intr.');
  assert.equal(formatCompactLatinLabel('participium · perfectum'), 'part. perf.');
  assert.equal(formatCompactLatinLabel('unrecognized'), 'unrecognized');
});

test('compact grouping preserves the relationship between case, number and gender', () => {
  const noun = [{ pos: 'N', label: 'daiktav.' }, { pos: 'N', label: 'mot. g.' }];
  const readings = [
    'N;GEN;FEM;SG', 'N;DAT;FEM;SG', 'N;NOM;FEM;PL', 'N;VOC;FEM;PL',
    'N;GEN+DAT;SG', 'N;NOM+VOC;PL',
  ];
  assert.equal(
    formatCompactLatinReadings(readings.map((feature) => formatLatinMatchedFeature(feature, noun))),
    'gen./dat. sg.; nom./voc. pl.'
  );
  const diagonal = ['nominativus · singularis · masculinum', 'accusativus · pluralis · femininum'];
  assert.equal(formatCompactLatinReadings(diagonal), 'nom. sg. m.; acc. pl. f.');
  assert.equal(
    formatCompactLatinReadings([
      'nominativus · singularis · masculinum',
      'accusativus · singularis · masculinum',
      'nominativus · pluralis · masculinum',
    ]),
    'nom./acc. sg. m.; nom. pl. m.'
  );
  assert.equal(
    formatCompactLatinReadings(['nominativus', 'nominativus · singularis', 'nominativus']),
    'nom.; nom. sg.'
  );
  assert.equal(formatCompactLatinReadings(['', '']), '');
});
