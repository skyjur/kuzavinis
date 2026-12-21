import React, { useImperativeHandle, useState } from 'react';
import { AppShell } from './AppShell.tsx';
import type { WordListUpdates } from '../features/word-lists/word-list-view.ts';
import type { RecentEntry } from '../features/navigation/recent-entries.ts';
import type { SearchDockProps } from '../features/search/SearchDock.tsx';

export interface AppHandle {
  update(patch: Partial<AppModel>): void;
}
export interface AppModel extends SearchDockProps, WordListUpdates {
  version: string;
  license: string;
  home: boolean;
  recent: RecentEntry[];
  count: string;
  results: React.ReactNode;
  article: React.ReactNode;
  indexBook?: boolean;
  toast?: string;
  abbr?: string;
  onAbout?: () => void;
  onHistoryEntry?: (key: string) => void;
  onClearHistory?: () => void;
  installModel?: React.ComponentProps<
    typeof import('../features/installation/InstallHelp.tsx').InstallHelp
  >['model'];
}

/** React owns the view model. The controller requests atomic view patches through this boundary. */
export function App({ initialModel, ref }: { initialModel: AppModel; ref: React.Ref<AppHandle> }) {
  const [model, setModel] = useState(initialModel);
  useImperativeHandle(
    ref,
    () => ({
      update(patch) {
        setModel((previous) => ({ ...previous, ...patch }));
      },
    }),
    [],
  );
  return <AppShell model={model} />;
}
