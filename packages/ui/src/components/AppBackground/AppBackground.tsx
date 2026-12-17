import type { HTMLAttributes, ReactNode } from 'react';
import styles from './AppBackground.module.css';

export type AppBackgroundProps = HTMLAttributes<HTMLDivElement> & {
  children?: ReactNode;
};

export function AppBackground({ children, className, ...props }: AppBackgroundProps) {
  const classes = [styles.background, className].filter(Boolean).join(' ');

  return (
    <div className={classes} {...props}>
      {children}
    </div>
  );
}
