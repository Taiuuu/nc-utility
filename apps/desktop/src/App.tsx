import { useEffect, useState } from 'react';
import type { AppInfo } from '@nc/shared';
import { getAppInfo } from './lib/tauri';

function App() {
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
    <main>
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

export default App;
