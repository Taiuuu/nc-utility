import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GlassPanel } from './GlassPanel';
import styles from './GlassPanel.module.css';

describe('GlassPanel', () => {
  it('renders the requested variant and semantic element', () => {
    const { container } = render(
      <GlassPanel as="section" variant="elevated">
        Content
      </GlassPanel>,
    );

    const elevatedClass = styles.elevated;
    if (elevatedClass === undefined) throw new Error('Missing elevated CSS module class');

    expect(container.querySelector('section')).toHaveClass(elevatedClass);
    expect(screen.getByText('Content').tagName).toBe('SECTION');
  });

  it('supports keyboard activation when interactive and clickable', () => {
    const onClick = vi.fn();
    render(
      <GlassPanel variant="interactive" onClick={onClick}>
        Open panel
      </GlassPanel>,
    );
    const panel = screen.getByRole('button', { name: 'Open panel' });

    panel.focus();
    fireEvent.keyDown(panel, { key: 'Enter' });
    fireEvent.keyDown(panel, { key: ' ' });
    fireEvent.keyUp(panel, { key: ' ' });

    expect(onClick).toHaveBeenCalledTimes(2);
  });
});
