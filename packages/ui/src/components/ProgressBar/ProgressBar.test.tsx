import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProgressBar } from './ProgressBar';

describe('ProgressBar', () => {
  it.each([
    [-10, 0],
    [50, 50],
    [150, 100],
  ])('bounds %i to %i and exposes progress ARIA values', (value, expected) => {
    render(<ProgressBar value={value} label="Progress" />);

    expect(screen.getByRole('progressbar', { name: 'Progress' })).toHaveAttribute(
      'aria-valuenow',
      String(expected),
    );
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemin', '0');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '100');
  });

  it('provides an accessible name when no label is supplied', () => {
    render(<ProgressBar value={25} />);

    expect(screen.getByRole('progressbar', { name: 'Progreso' })).toBeInTheDocument();
  });
});
