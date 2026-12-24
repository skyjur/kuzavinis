export function createIndexView({ ui, dictionary, entryProps, goHome, openAlphabet, openGrammar }) {
  const { getAlphabet, getGrammarAlphabet, getSourceGrammar, loadDictionary } = dictionary;
  function indexToolbar(prefix, tag, info) {
    const trail = [];
    let parent = '';
    if (tag !== null && dictionary.state === 'ready') {
      let node = getSourceGrammar().node(tag);
      parent = node?.parent || '';
      while (node && node.key) {
        trail.unshift(node);
        node = getSourceGrammar().node(node.parent);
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
  function renderIndex(
    prefix,
    tag = null,
    { limit, onMore }: { limit: number; onMore: () => void },
  ) {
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
            items: node.children.map((key) => index.node(key)),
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
        limit,
        onMore,
        dictionaryState: dictionary.state,
        onRetry: loadDictionary,
        onLevel: (part) => (tag === null ? openAlphabet(part) : openGrammar(tag, part)),
      },
      count: info.total + ' įrašų',
    });
  }
  return renderIndex;
}
