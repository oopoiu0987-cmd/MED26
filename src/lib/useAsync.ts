import { useCallback, useEffect, useState } from 'react';

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
  reload: () => void;
}

/**
 * Runs `load` whenever `key` changes or `reload()` is called. Previous data stays
 * visible while reloading, and is cleared when the key changes.
 */
export function useAsync<T>(load: () => Promise<T>, key: string): AsyncState<T> {
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{ key: string; data?: T; loading: boolean; error: Error | null }>({
    key,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let active = true;
    setState((s) => ({ key, data: s.key === key ? s.data : undefined, loading: true, error: null }));
    load().then(
      (data) => {
        if (active) setState({ key, data, loading: false, error: null });
      },
      (error: unknown) => {
        if (active) {
          setState({ key, data: undefined, loading: false, error: error instanceof Error ? error : new Error(String(error)) });
        }
      },
    );
    return () => {
      active = false;
    };
    // `load` is re-created on every render; only the key and reload tick should restart the request.
  }, [key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  if (state.key !== key) return { data: undefined, loading: true, error: null, reload };
  return { data: state.data, loading: state.loading, error: state.error, reload };
}
