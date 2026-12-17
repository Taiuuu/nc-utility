import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandLogo } from './BrandLogo';
import styles from './BrandLogo.module.css';

describe('BrandLogo', () => {
  it('renders the logo with its default accessible name', () => {
    render(<BrandLogo />);

    expect(screen.getByRole('img', { name: 'NC Utility' })).toHaveAttribute(
      'src',
      expect.stringContaining('logo-nc.png'),
    );
  });

  it('hides decorative logos from assistive technology', () => {
    const { container } = render(<BrandLogo decorative />);
    const image = container.querySelector('img');

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(image).toHaveAttribute('alt', '');
    expect(image).toHaveAttribute('aria-hidden', 'true');
  });

  it('applies the class for the selected size', () => {
    render(<BrandLogo size="lg" />);

    const largeClass = styles.lg;
    if (largeClass === undefined) throw new Error('Missing CSS module class for large logo');

    expect(screen.getByRole('img', { name: 'NC Utility' })).toHaveClass(largeClass);
  });
});
