import React from 'react';
import { Button } from '../../shared/Button.jsx';
import { closeOutside } from '../../shared/dialog.mjs';

export function History({ recent, onEntry, onClear }) {
  return (
    <dialog id="historyDialog" aria-labelledby="historyTitle" onClick={closeOutside}>
      <div className="dialog-head">
        <h2 id="historyTitle">Žiūrėti žodžiai</h2>
        <Button
          variant="icon"
          id="historyClose"
          aria-label="Uždaryti"
          onClick={(event) => event.currentTarget.closest('dialog').close()}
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
            onClick={() => onEntry(item.key)}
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
