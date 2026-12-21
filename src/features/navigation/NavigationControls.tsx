import React from 'react';
import { Button } from '../../shared/Button.tsx';

type NavAction = 'back' | 'forward' | 'historyBtn';
export interface NavigationControlsProps {
  small: boolean;
  canBack?: boolean;
  canForward?: boolean;
  boot: boolean;
  showArticle?: boolean;
  onBack?: () => void;
  onForward?: () => void;
  onHistory?: () => void;
}
function NavButton({
  id,
  disabled,
  onClick,
}: {
  id: NavAction;
  disabled: boolean;
  onClick?: () => void;
}) {
  const title = { back: 'Atgal (Alt + ←)', forward: 'Pirmyn (Alt + →)', historyBtn: 'Istorija' }[
    id
  ];
  const label = { back: 'Atgal', forward: 'Pirmyn', historyBtn: 'Istorija' }[id];
  return (
    <Button
      id={id}
      type="button"
      variant="icon"
      className={id === 'back' ? 'dock-back' : ''}
      title={title}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {id === 'historyBtn' ? (
          <>
            <path d="M3 12a9 9 0 1 1 3 6.7M3 5v7h7" />
            <path d="M12 7v5l3 2" />
          </>
        ) : (
          <path d={id === 'back' ? 'M19 12H5m7-7-7 7 7 7' : 'M5 12h14m-7-7 7 7-7 7'} />
        )}
      </svg>
    </Button>
  );
}
export function NavigationControls({
  small,
  canBack,
  canForward,
  boot,
  showArticle,
  onBack,
  onForward,
  onHistory,
}: NavigationControlsProps) {
  const actions = { back: onBack, forward: onForward, historyBtn: onHistory };
  const order: NavAction[] = small
    ? ['historyBtn', 'forward', 'back']
    : ['back', 'forward', 'historyBtn'];
  return (
    <nav id="navControls" className="dock-nav" aria-label="Naršymas">
      {order.map((id) => (
        <NavButton
          key={id}
          id={id}
          onClick={actions[id]}
          disabled={
            id === 'historyBtn' ? boot : id === 'back' ? !canBack && !showArticle : !canForward
          }
        />
      ))}
    </nav>
  );
}
