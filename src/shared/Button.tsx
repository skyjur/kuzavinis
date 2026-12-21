import React from 'react';

const VARIANT_CLASS = {
  compact: 'smallbtn',
  icon: 'iconbtn',
  fullWidth: 'more',
};

/**
 * Native button with one of the shared control styles.
 * Icon-only buttons must supply an accessible name; feature-specific layout
 * stays in the caller's className, not in this primitive.
 */
export function Button({
  variant = 'compact',
  className = '',
  type = 'button',
  children,
  ...props
}: React.ComponentPropsWithoutRef<'button'> & { variant?: keyof typeof VARIANT_CLASS }) {
  const classes = [VARIANT_CLASS[variant], className].filter(Boolean).join(' ');
  return (
    <button {...props} type={type} className={classes}>
      {children}
    </button>
  );
}
