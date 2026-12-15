"use client";

import { useCallback, useSyncExternalStore } from "react";

const memoryCache = new Map<string, unknown>();
const listenersMap = new Map<string, Set<() => void>>();

function subscribeKey(key: string, listener: () => void): () => void {
  let set = listenersMap.get(key);
  if (!set) {
    set = new Set();
    listenersMap.set(key, set);
  }
  set.add(listener);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === key) {
      memoryCache.delete(key);
      listener();
    }
  };
  window.addEventListener("storage", handleStorage);

  return () => {
    set?.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

function notifyKey(key: string): void {
  const set = listenersMap.get(key);
  if (!set) return;
  for (const listener of set) {
    listener();
  }
}

const subscribeNoop = () => () => {};

/** Returns false during SSR/initial hydration and true immediately on the client. */
export function useIsMounted(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
}

/**
 * SSR-safe localStorage hook powered by useSyncExternalStore.
 * Avoids hydration mismatches and synchronous setState-in-effect cascades.
 */
export function useLocalStore<T>(
  key: string,
  serverFallback: T,
  getInitialClientValue: () => T,
): [T, (updater: T | ((prev: T) => T)) => void] {
  const getSnapshot = useCallback((): T => {
    if (memoryCache.has(key)) {
      return memoryCache.get(key) as T;
    }

    let resolved: T;
    try {
      const raw = window.localStorage.getItem(key);
      resolved = raw !== null ? (JSON.parse(raw) as T) : getInitialClientValue();
    } catch {
      resolved = getInitialClientValue();
    }

    memoryCache.set(key, resolved);
    return resolved;
  }, [key, getInitialClientValue]);

  const getServerSnapshot = useCallback((): T => serverFallback, [serverFallback]);

  const subscribe = useCallback(
    (listener: () => void) => subscribeKey(key, listener),
    [key],
  );

  const value = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setValue = useCallback(
    (updater: T | ((prev: T) => T)) => {
      const current = getSnapshot();
      const next =
        typeof updater === "function"
          ? (updater as (prev: T) => T)(current)
          : updater;

      memoryCache.set(key, next);
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Ignore storage quota or private-mode errors
      }
      notifyKey(key);
    },
    [key, getSnapshot],
  );

  return [value, setValue];
}
