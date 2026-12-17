import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  it('fires onClick when enabled', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onClick).toHaveBeenCalledOnce();
  });

  it('does not fire onClick when disabled or loading', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <Button disabled onClick={onClick}>
        Disabled
      </Button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Disabled' }));

    rerender(
      <Button loading onClick={onClick}>
        Loading
      </Button>,
    );
    const loadingButton = screen.getByRole('button', { name: 'Loading' });
    fireEvent.click(loadingButton);

    expect(onClick).not.toHaveBeenCalled();
    expect(loadingButton).toHaveAttribute('aria-busy', 'true');
  });
});
