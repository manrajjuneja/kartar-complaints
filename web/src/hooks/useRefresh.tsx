import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

interface RefreshContextValue {
  signal: number;
  refreshing: boolean;
  refresh: () => void;
}

/**
 * Tasks change under you: somebody delegates work while you are looking at your
 * list, and nothing tells the page about it. The header's refresh button bumps
 * `signal`, every `useAsync` loader watches it, so one tap re-reads whatever the
 * current screen shows without discarding the app and reloading the browser.
 */
const RefreshContext = createContext<RefreshContextValue>({
  signal: 0,
  refreshing: false,
  refresh: () => {},
});

export function RefreshProvider({ children }: { children: ReactNode }) {
  const [signal, setSignal] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const refresh = useCallback(() => {
    setSignal((value) => value + 1);

    // Loaders do not report back when they settle, so the spin runs for a fixed
    // beat instead: long enough to register as a response to the tap, short
    // enough that it never looks stuck if a request is slow.
    setRefreshing(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setRefreshing(false), 700);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const value = useMemo(() => ({ signal, refreshing, refresh }), [signal, refreshing, refresh]);

  return <RefreshContext.Provider value={value}>{children}</RefreshContext.Provider>;
}

export function useRefresh() {
  return useContext(RefreshContext);
}

/**
 * Only `useAsync` needs this. Screens get their reloading for free by loading
 * through that hook.
 */
export function useRefreshSignal() {
  return useContext(RefreshContext).signal;
}
