import { lazy, Suspense, useEffect, useState } from 'react';
import type { AppInfo } from '@nc/shared';
import { BrandLogo } from '@nc/ui';
import { getAppInfo } from './lib/tauri';

const DesignGallery = import.meta.env.DEV
  ? lazy(() =>
      import('./features/design-gallery/DesignGallery').then((module) => ({
        default: module.DesignGallery,
      })),
    )
  : null;

function DesktopApp() {
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    getAppInfo()
      .then((info) => {
        if (active) {
          setAppInfo(info);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : 'Unable to load app information');
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="desktop-app">
      <BrandLogo decorative />
      <h1>NC Utility</h1>
      {appInfo ? (
        <p>{appInfo.version}</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : (
        <p role="status">Loading...</p>
      )}
    </main>
  );
}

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

  return <DesktopApp />;
}

export default App;
