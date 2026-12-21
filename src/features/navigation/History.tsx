import React from 'react';
import type { RecentEntry } from './recent-entries.ts';
import { Button } from '../../shared/Button.tsx';
import { closeOutside } from '../../shared/dialog.ts';

export function History({
  recent,
  onEntry,
  onClear,
}: {
  recent: RecentEntry[];
  onEntry?: (key: string) => void;
  onClear?: () => void;
}) {
  return (
    <dialog id="historyDialog" aria-labelledby="historyTitle" onClick={closeOutside}>
      <div className="dialog-head">
        <h2 id="historyTitle">Žiūrėti žodžiai</h2>
        <Button
          variant="icon"
          id="historyClose"
          aria-label="Uždaryti"
          onClick={(event) => event.currentTarget.closest('dialog')?.close()}
        >
          ×
        </Button>
      </div>
      <div className="dialog-body" id="historyList">
        {!recent.length && <p>Istorija tuščia.</p>}
        {recent.map((item) => (
          <button
            key={item.key}
            type="button"
            className="history-row"
            onClick={() => onEntry?.(item.key)}
          >
            {item.key}
            <span>{new Date(item.time).toLocaleDateString('lt-LT')}</span>
          </button>
        ))}
      </div>
      <div className="dialog-foot">
        <Button id="clearHistory" variant="compact" disabled={!recent.length} onClick={onClear}>
          Išvalyti istoriją
        </Button>
      </div>
    </dialog>
  );
}
