import { useId, type ButtonHTMLAttributes, type MouseEvent } from 'react';
import styles from './Switch.module.css';

export type SwitchProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'checked' | 'onChange' | 'type'
> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
};

export function Switch({
  checked,
  onCheckedChange,
  disabled = false,
  label,
  id,
  className,
  onClick,
  ...props
}: SwitchProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const labelId = `${controlId}-label`;
  const classes = [styles.control, className].filter(Boolean).join(' ');

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    onClick?.(event);
    if (!event.defaultPrevented && !disabled) onCheckedChange(!checked);
  }

  return (
    <div className={styles.root}>
      <button
        {...props}
        id={controlId}
        className={classes}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={handleClick}
      >
        <span className={styles.thumb} aria-hidden="true" />
      </button>
      <label id={labelId} className={styles.label} htmlFor={controlId}>
        {label}
      </label>
    </div>
  );
}
