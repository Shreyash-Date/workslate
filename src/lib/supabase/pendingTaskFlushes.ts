/** Tracks in-flight debounced task writes so /timer reads freshly flushed titles. */
const inflightFlushes = new Set<Promise<unknown>>();

export function trackTaskFlush(promise: Promise<unknown>): void {
  inflightFlushes.add(promise);
  void promise.finally(() => {
    inflightFlushes.delete(promise);
  });
}

export async function awaitPendingTaskFlushes(): Promise<void> {
  if (inflightFlushes.size === 0) return;
  await Promise.allSettled(Array.from(inflightFlushes));
}
