import { useEffect, useState } from 'react';

export type Loadable<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T };

export function useJson<T>(url: string | null): Loadable<T> {
  const [result, setResult] = useState<{ url: string; state: Loadable<T> } | null>(null);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        // Not validated: every file fetched here is written by our own src/download.ts.
        const data = (await response.json()) as T;
        setResult({ url, state: { status: 'ready', data } });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message = `Could not load ${url}: ${error instanceof Error ? error.message : String(error)}`;
        setResult({ url, state: { status: 'error', message } });
      });
    return () => controller.abort();
  }, [url]);

  // A result for a previous url must never be shown under the current one.
  return result && result.url === url ? result.state : { status: 'loading' };
}
