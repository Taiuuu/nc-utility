import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/external', () => ({
  openExternal: vi.fn().mockResolvedValue(undefined),
}));

import { openExternal } from '../../lib/external';
import { SocialLinks } from './SocialLinks';

const mockedOpenExternal = vi.mocked(openExternal);

describe('SocialLinks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('opens TikTok and Instagram through the URL wrapper', async () => {
    const user = userEvent.setup();
    render(<SocialLinks />);

    await user.click(screen.getByRole('button', { name: /TikTok.*@nicooptimizaciones/ }));
    await user.click(screen.getByRole('button', { name: /Instagram.*@nicooptimizaciones/ }));

    expect(mockedOpenExternal).toHaveBeenNthCalledWith(
      1,
      'https://www.tiktok.com/@nicooptimizaciones',
    );
    expect(mockedOpenExternal).toHaveBeenNthCalledWith(
      2,
      'https://www.instagram.com/nicooptimizaciones/',
    );
  });

  it('keeps YouTube disabled and does not open it', async () => {
    const user = userEvent.setup();
    render(<SocialLinks />);
    const youtube = screen.getByRole('button', { name: /YouTube/ });

    expect(youtube).toHaveAttribute('aria-disabled', 'true');
    expect(youtube).toBeDisabled();
    await user.click(youtube);

    expect(mockedOpenExternal).not.toHaveBeenCalled();
    expect(youtube).toHaveTextContent('Próximamente');
  });

  it('shows a non-blocking status if opening a link fails', async () => {
    const user = userEvent.setup();
    mockedOpenExternal.mockRejectedValueOnce(new Error('Plugin error'));
    render(<SocialLinks />);

    await user.click(screen.getByRole('button', { name: /TikTok.*@nicooptimizaciones/ }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'No se pudo abrir el enlace. Probá de nuevo más tarde.',
    );
  });
});
