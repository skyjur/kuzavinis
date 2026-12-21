import type { ComponentProps } from 'react';
import type { IndexToolbar, IndexEntries, GrammarCategories } from './Indexes.tsx';
import type { WaitingForArticles } from '../dictionary/ArticleListEntry.tsx';
import type { EntryProps } from '../dictionary/Article.tsx';
import type { createDictionarySession } from '../dictionary/dictionary.ts';
import type { GrammarNode } from './source-grammar.ts';

export interface IndexViewModel {
  toolbar: ComponentProps<typeof IndexToolbar>;
  entries?: ComponentProps<typeof IndexEntries>;
  categories?: ComponentProps<typeof GrammarCategories>;
  waiting?: ComponentProps<typeof WaitingForArticles>;
  count: string;
}

export function createIndexView({
  ui,
  dictionary,
  entryProps,
  goHome,
  openAlphabet,
  openGrammar,
}: {
  ui: { index: (model: IndexViewModel) => void };
  dictionary: ReturnType<typeof createDictionarySession>;
  entryProps: () => EntryProps;
  goHome: () => void;
  openAlphabet: (prefix: string) => void;
  openGrammar: (tag?: string, prefix?: string) => void;
}) {
  const { getAlphabet, getGrammarAlphabet, getSourceGrammar, loadDictionary } = dictionary;
  function indexToolbar(
    prefix: string,
    tag: string | null,
    info: IndexViewModel['toolbar']['info'],
  ): IndexViewModel['toolbar'] {
    const trail: GrammarNode[] = [];
    let parent = '';
    if (tag !== null && dictionary.state === 'ready') {
      let node = getSourceGrammar().node(tag);
      parent = node?.parent || '';
      while (node && node.key) {
        trail.unshift(node);
        node = node.parent === undefined ? undefined : getSourceGrammar().node(node.parent);
      }
    }
    return {
      prefix,
      tag,
      info,
      trail,
      parent,
      onHome: goHome,
      onAlphabet: openAlphabet,
      onGrammar: openGrammar,
    };
  }
  function renderIndex(prefix: string, tag: string | null = null) {
    if (tag !== null && dictionary.state !== 'ready') {
      ui.index({
        toolbar: indexToolbar(prefix, tag, null),
        waiting: { dictionaryState: dictionary.state, onRetry: loadDictionary },
        count: '',
      });
      return;
    }
    if (tag !== null) {
      const index = getSourceGrammar(),
        node = index.node(tag);
      if (node?.children) {
        ui.index({
          toolbar: indexToolbar('', tag, null),
          categories: {
            tag,
            items: node.children.map((key) => index.node(key)).filter((item) => item !== undefined),
            onGrammar: openGrammar,
          },
          count: '',
        });
        return;
      }
    }
    const info = (tag === null ? getAlphabet() : getGrammarAlphabet(tag)).browse(prefix);
    ui.index({
      toolbar: indexToolbar(prefix, tag, info),
      entries: {
        ...entryProps(),
        info,
        dictionaryState: dictionary.state,
        onRetry: loadDictionary,
        onLevel: (part) => (tag === null ? openAlphabet(part) : openGrammar(tag, part)),
      },
      count: info.total + ' įrašų',
    });
  }
  return renderIndex;
}
