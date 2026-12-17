import type { HTMLAttributes } from 'react';
import styles from './Spinner.module.css';

export type SpinnerSize = 'sm' | 'md' | 'lg';

export type SpinnerProps = Omit<HTMLAttributes<HTMLSpanElement>, 'children'> & {
  size?: SpinnerSize;
};

export function Spinner({
  size = 'md',
  'aria-label': ariaLabel = 'Cargando',
  className,
  ...props
}: SpinnerProps) {
  const classes = [styles.spinner, styles[size], className].filter(Boolean).join(' ');

  return <span {...props} className={classes} role="status" aria-label={ariaLabel} />;
}
