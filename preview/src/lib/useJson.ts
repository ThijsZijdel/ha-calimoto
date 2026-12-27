import { useEffect, useState } from 'react';
import type { ZodType } from 'zod';

export type Loadable<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T };

export function useJson<T>(url: string | null, schema: ZodType<T>): Loadable<T> {
  const [result, setResult] = useState<{ url: string; state: Loadable<T> } | null>(null);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404) throw new Error('File not found. Run npm run download from the repository root.');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = schema.safeParse(await response.json());
        if (!result.success) {
          const issue = result.error.issues[0];
          const field = issue?.path.join('.');
          throw new Error(`Invalid export${field ? ` at ${field}` : ''}. Run the download again.`);
        }
        setResult({ url, state: { status: 'ready', data: result.data } });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message = `Could not load ${url}: ${error instanceof Error ? error.message : String(error)}`;
        setResult({ url, state: { status: 'error', message } });
      });
    return () => controller.abort();
  }, [url, schema]);

  // A result for a previous url must never be shown under the current one.
  return result && result.url === url ? result.state : { status: 'loading' };
}
