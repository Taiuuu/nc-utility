import { useEffect, useState } from 'react';
import { getAppInfo } from '../lib/tauri';

export type AppInfoState =
  | { status: 'loading' }
  | { status: 'success'; version: string }
  | { status: 'error'; message: string };

export function useAppInfo(): AppInfoState {
  const [state, setState] = useState<AppInfoState>({ status: 'loading' });

  useEffect(() => {
    let active = true;

    getAppInfo()
      .then(({ version }) => {
        if (active) setState({ status: 'success', version });
      })
      .catch((reason: unknown) => {
        if (!active) return;

        setState({
          status: 'error',
          message: reason instanceof Error ? reason.message : 'No se pudo cargar la versión.',
        });
      });

    return () => {
      active = false;
    };
  }, []);

  return state;
}
