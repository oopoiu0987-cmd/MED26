import { useEffect, useState } from 'react';

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
}

/** Runs `load` when `key` changes and tracks loading/error state. */
export function useAsync<T>(load: () => Promise<T>, key: string): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>({ data: undefined, loading: true, error: null });

  useEffect(() => {
    let active = true;
    setState({ data: undefined, loading: true, error: null });
    load().then(
      (data) => active && setState({ data, loading: false, error: null }),
      (error: unknown) =>
        active && setState({ data: undefined, loading: false, error: error instanceof Error ? error : new Error(String(error)) }),
    );
    return () => {
      active = false;
    };
  }, [key]);

  return state;
}
