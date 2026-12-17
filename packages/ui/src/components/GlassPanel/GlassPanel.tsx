import { useState, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import styles from './GlassPanel.module.css';

export type GlassPanelElement = 'div' | 'section' | 'article' | 'aside';
export type GlassPanelVariant = 'default' | 'elevated' | 'interactive';
export type GlassPanelPadding = 'none' | 'sm' | 'md' | 'lg';

export type GlassPanelProps = HTMLAttributes<HTMLElement> & {
  as?: GlassPanelElement;
  variant?: GlassPanelVariant;
  padding?: GlassPanelPadding;
  children?: ReactNode;
};

export function GlassPanel({
  as: Element = 'div',
  variant = 'default',
  padding = 'md',
  className,
  children,
  onClick,
  onKeyDown,
  onKeyUp,
  ...props
}: GlassPanelProps) {
  const [spacePressed, setSpacePressed] = useState(false);
  const isKeyboardButton = variant === 'interactive' && onClick !== undefined;
  const classes = [styles.panel, styles[variant], styles[`padding-${padding}`], className]
    .filter(Boolean)
    .join(' ');

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    onKeyDown?.(event);
    if (!isKeyboardButton || event.defaultPrevented || event.repeat) return;

    if (event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.click();
    } else if (event.key === ' ') {
      event.preventDefault();
      setSpacePressed(true);
    }
  }

  function handleKeyUp(event: KeyboardEvent<HTMLElement>) {
    onKeyUp?.(event);
    if (!isKeyboardButton || event.defaultPrevented || event.key !== ' ') return;

    event.preventDefault();
    if (spacePressed) event.currentTarget.click();
    setSpacePressed(false);
  }

  return (
    <Element
      {...props}
      className={classes}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      role={isKeyboardButton ? 'button' : props.role}
      tabIndex={isKeyboardButton ? 0 : props.tabIndex}
    >
      {children}
    </Element>
  );
}
