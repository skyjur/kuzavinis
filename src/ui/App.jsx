import React, { useImperativeHandle, useState } from 'react';
import { AppShell } from './AppShell.jsx';

/** React owns the view model. The controller requests atomic view patches through this boundary. */
export function App({ initialModel, ref }) {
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
