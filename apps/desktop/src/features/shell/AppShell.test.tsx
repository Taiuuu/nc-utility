import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke } from '@tauri-apps/api/core';
import { RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppRouter } from '../../app/router';
import { comingSoonSections } from '../../config/navigation';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

function renderApp(path = '/') {
  return render(<RouterProvider router={createAppRouter([path])} />);
}

describe('AppShell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedInvoke.mockResolvedValue({ name: 'NC Utility', version: '0.0.0' });
  });

  it('renders all six navigation items and marks the active route', async () => {
    renderApp();

    const navigation = screen.getByRole('navigation', { name: 'Navegación principal' });
    expect(within(navigation).getAllByRole('link')).toHaveLength(6);
    expect(within(navigation).getByRole('link', { name: /^Inicio/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(await screen.findByText('v0.0.0')).toBeInTheDocument();
  });

  it('navigates to a coming-soon section with the keyboard', async () => {
    const user = userEvent.setup();
    renderApp();
    const monitorLink = screen.getByRole('link', { name: /^Monitor/ });

    monitorLink.focus();
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('heading', { name: 'Monitor' })).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByText('Próximamente')).toBeInTheDocument();
    expect(monitorLink).toHaveAttribute('aria-current', 'page');
  });

  it.each(comingSoonSections)('renders the placeholder for $label', async (section) => {
    renderApp(section.path);

    expect(await screen.findByRole('heading', { name: section.label })).toBeInTheDocument();
    expect(screen.getByText(section.description)).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByText('Próximamente')).toBeInTheDocument();
  });

  it('redirects unknown routes to Home', async () => {
    renderApp('/unknown');

    expect(
      await screen.findByRole('heading', { name: 'BIENVENIDO A NC UTILITY' }),
    ).toBeInTheDocument();
  });

  it('shows loading and a dash on version lookup failure', async () => {
    mockedInvoke.mockImplementation(() => new Promise<never>(() => {}));
    const { unmount } = renderApp();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando versión...');
    unmount();

    mockedInvoke.mockRejectedValueOnce(new Error('Backend unavailable'));
    renderApp();

    expect(await screen.findByLabelText('Versión no disponible')).toHaveTextContent('—');
    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();
  });
});
