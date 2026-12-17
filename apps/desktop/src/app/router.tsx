import { createMemoryRouter, Navigate, type RouteObject } from 'react-router';
import { comingSoonSections } from '../config/navigation';
import { AppShell } from '../features/shell/AppShell';
import { ComingSoonPage } from '../pages/ComingSoonPage';
import { HomePage } from '../pages/HomePage';

const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      ...comingSoonSections.map((section) => ({
        path: section.path.slice(1),
        element: <ComingSoonPage section={section} />,
      })),
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];

export function createAppRouter(initialEntries: string[] = ['/']) {
  return createMemoryRouter(routes, { initialEntries });
}
