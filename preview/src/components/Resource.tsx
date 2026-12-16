import type { ReactNode } from 'react';
import type { Loadable } from '../lib/useJson';

interface ResourceProps<T> {
  state: Loadable<T>;
  label: string;
  children: (data: T) => ReactNode;
}

export function Resource<T>({ state, label, children }: ResourceProps<T>) {
  if (state.status === 'loading') return <p className="status" role="status">Loading {label}…</p>;
  if (state.status === 'error') return <p className="status status-error" role="alert">{state.message}</p>;
  return children(state.data);
}
