export function createWordListView({
  ui,
  lists,
  dictionary,
  notify,
  refreshArticle,
  refreshResults,
  renderResults,
  entryProps,
  goHome,
}) {
  const { engine, keys, loadDictionary } = dictionary;
  let activeWordList = null;
  function nameList(list = null) {
    const name = prompt(
      list ? 'Naujas sąrašo pavadinimas' : 'Sąrašo pavadinimas',
      list?.name || '',
    );
    return lists.nameList(list, name);
  }
  function chooseLists(word, onClose) {
    function refreshBookmarks() {
      refreshArticle();
      refreshResults();
      draw();
    }
    function draw() {
      ui.update({
        wordListDialog: {
          word,
          lists: lists.lists,
          onToggle: (list, checked) => {
            lists.toggle(list, word, checked);
            refreshBookmarks();
          },
          onNew: () => {
            const list = nameList();
            if (list) {
              lists.toggle(list, word, true);
              refreshBookmarks();
            }
          },
          onClose: () => {
            ui.update({ wordListDialog: null });
            onClose?.();
          },
        },
      });
    }
    draw();
    document.querySelector<HTMLDialogElement>('.word-list-dialog').showModal();
  }
  async function printList(list) {
    if (!list.words.length) {
      notify('Sąrašas tuščias');
      return;
    }
    if (dictionary.state !== 'ready') await loadDictionary();
    if (dictionary.state !== 'ready') {
      notify('Žodyno straipsniai neįkelti');
      return;
    }
    ui.update({
      print: { name: list.name, ids: lists.ids(list), engine, keys },
    });
    window.addEventListener('afterprint', () => ui.update({ print: null }), { once: true });
    window.print();
  }
  function renderSavedList() {
    const list = lists.lists.includes(activeWordList) ? activeWordList : null;
    ui.saved(
      {
        ...entryProps(),
        list,
        ids: list ? lists.ids(list) : [],
        dictionaryState: dictionary.state,
        onRetry: loadDictionary,
        onHome: goHome,
        onPrint: () => printList(list),
        onRename: () => {
          if (nameList(list)) renderResults({ keepScroll: true });
        },
        onDelete: () => {
          if (confirm('Ištrinti sąrašą „' + list.name + '“?')) {
            lists.remove(list);
            activeWordList = null;
            goHome();
          }
        },
        onClose: () => renderResults({ keepScroll: true }),
      },
      list ? list.words.length + ' įrašų' : '',
    );
  }
  return {
    chooseLists,
    renderSavedList,
    select(list) {
      activeWordList = list;
    },
  };
}
