import type { CSSProperties, HTMLAttributes } from 'react';
import styles from './ProgressBar.module.css';

export type ProgressBarTone = 'accent' | 'success' | 'warning' | 'danger';

export type ProgressBarProps = Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
  value: number;
  tone?: ProgressBarTone;
  label?: string;
  showValue?: boolean;
};

export function ProgressBar({
  value,
  tone = 'accent',
  label,
  showValue = false,
  className,
  style,
  ...props
}: ProgressBarProps) {
  const boundedValue = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
  const classes = [styles.root, className].filter(Boolean).join(' ');
  const progressStyle: CSSProperties & { '--nc-progress-value': string } = {
    ...style,
    '--nc-progress-value': `${boundedValue}%`,
  };

  return (
    <div className={styles.container}>
      {(label || showValue) && (
        <div className={styles.caption}>
          {label && <span>{label}</span>}
          {showValue && <span>{Math.round(boundedValue)}%</span>}
        </div>
      )}
      <div
        {...props}
        className={classes}
        role="progressbar"
        aria-label={label ?? props['aria-label'] ?? 'Progreso'}
        aria-valuenow={boundedValue}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className={`${styles.fill} ${styles[tone]}`} style={progressStyle} />
      </div>
    </div>
  );
}
