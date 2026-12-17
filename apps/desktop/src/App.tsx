import { lazy, Suspense } from 'react';
import { RouterProvider } from 'react-router';
import { createAppRouter } from './app/router';

const DesignGallery = import.meta.env.DEV
  ? lazy(() =>
      import('./features/design-gallery/DesignGallery').then((module) => ({
        default: module.DesignGallery,
      })),
    )
  : null;

const router = createAppRouter();

function App() {
  if (
    import.meta.env.DEV &&
    import.meta.env.VITE_SHOW_GALLERY === 'true' &&
    DesignGallery !== null
  ) {
    return (
      <Suspense fallback={<p role="status">Cargando galería...</p>}>
        <DesignGallery />
      </Suspense>
    );
  }

  return <RouterProvider router={router} />;
}

export default App;
