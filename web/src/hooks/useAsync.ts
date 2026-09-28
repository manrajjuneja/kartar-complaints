import { useCallback, useEffect, useRef, useState } from 'react';
import { useRefreshSignal } from './useRefresh';

interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

/**
 * Loads data on mount and whenever `deps` change, with the in-flight request
 * cancelled if the screen moves on first. Returns `reload` so a screen can
 * refresh itself after an action without a full remount.
 *
 * Also re-runs when the header's refresh button is tapped, which is how every
 * screen picks up work created by somebody else.
 */
export function useAsync<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  deps: unknown[] = []
): AsyncState<T> & { reload: () => void; setData: (value: T) => void } {
  const [state, setState] = useState<AsyncState<T>>({ data: null, loading: true, error: null });
  const [nonce, setNonce] = useState(0);
  const refreshSignal = useRefreshSignal();
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    setState((previous) => ({ ...previous, loading: true, error: null }));

    loaderRef
      .current(controller.signal)
      .then((data) => {
        if (active) setState({ data, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof Error && error.name === 'AbortError') return;
        setState({
          data: null,
          loading: false,
          error: error instanceof Error ? error.message : 'Could not load this page.',
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce, refreshSignal]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const setData = useCallback((value: T) => setState({ data: value, loading: false, error: null }), []);

  return { ...state, reload, setData };
}
