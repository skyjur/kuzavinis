import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Welcome } from './Welcome.jsx';

/**
 * Temporary integration boundary for the imperative shell.
 * The caller must dispose the root before replacing any of its children.
 */
export function mountWelcome(container, props) {
  const root = createRoot(container);
  // The legacy navigation code restores scroll and reads the DOM after rendering.
  flushSync(() => {
    root.render(<Welcome {...props} />);
  });
  return () => root.unmount();
}
