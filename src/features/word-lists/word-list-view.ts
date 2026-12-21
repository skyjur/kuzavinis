import type { ComponentProps } from 'react';
import type { WordList, createWordLists } from './word-lists.ts';
import type { SavedList, WordListDialog, PrintList } from './WordLists.tsx';
import type { EntryProps } from '../dictionary/Article.tsx';
import type { createDictionarySession } from '../dictionary/dictionary.ts';

export type WordListUpdates = {
  wordListDialog?: ComponentProps<typeof WordListDialog> | null;
  print?: ComponentProps<typeof PrintList> | null;
};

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
}: {
  ui: {
    update: (patch: WordListUpdates) => void;
    saved: (props: ComponentProps<typeof SavedList>, count: string) => void;
  };
  lists: ReturnType<typeof createWordLists>;
  dictionary: ReturnType<typeof createDictionarySession>;
  notify: (message: string) => void;
  refreshArticle: () => void;
  refreshResults: () => void;
  renderResults: (options: { keepScroll: boolean }) => void;
  entryProps: () => EntryProps;
  goHome: () => void;
}) {
  const { engine, keys, loadDictionary } = dictionary;
  let activeWordList: WordList | null = null;
  function nameList(list: WordList | null = null) {
    const name = prompt(
      list ? 'Naujas sąrašo pavadinimas' : 'Sąrašo pavadinimas',
      list?.name || '',
    );
    return lists.nameList(list, name);
  }
  function chooseLists(word: string, onClose?: () => void) {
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
    document.querySelector<HTMLDialogElement>('.word-list-dialog')?.showModal();
  }
  async function printList(list: WordList) {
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
    const list = activeWordList && lists.lists.includes(activeWordList) ? activeWordList : null;
    ui.saved(
      {
        ...entryProps(),
        list,
        ids: list ? lists.ids(list) : [],
        dictionaryState: dictionary.state,
        onRetry: loadDictionary,
        onHome: goHome,
        onPrint: () => {
          if (list) printList(list);
        },
        onRename: () => {
          if (list && nameList(list)) renderResults({ keepScroll: true });
        },
        onDelete: () => {
          if (list && confirm('Ištrinti sąrašą „' + list.name + '“?')) {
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
    select(list: WordList) {
      activeWordList = list;
    },
  };
}
