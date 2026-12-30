"use client";

import { useSyncExternalStore } from "react";

const subscribeNoop = () => () => {};

/** Returns false during SSR/initial hydration and true immediately on the client. */
export function useIsMounted(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
}
