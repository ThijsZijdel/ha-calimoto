import type { LatLon } from '../types';

export const MISSING = '—';

const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export function formatDateTime(iso: string | undefined): string {
  const date = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(date) ? dateTime.format(date) : MISSING;
}

export function formatNumber(value: number | undefined, decimals = 0): string {
  if (value === undefined) return MISSING;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Unrounded, so detail views show exactly what was exported. */
export function formatExact(value: number | undefined, unit: string): string {
  return value === undefined ? MISSING : `${value.toLocaleString('en-US', { maximumFractionDigits: 20 })} ${unit}`;
}

/** Milliseconds as h:mm:ss. */
export function formatElapsed(ms: number | undefined): string {
  if (ms === undefined) return MISSING;
  const seconds = Math.round(ms / 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${Math.floor(seconds / 3600)}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
}

export function formatBoolean(value: boolean | undefined): string {
  return value === undefined ? MISSING : value ? 'Yes' : 'No';
}

export function formatLatLon(point: LatLon | undefined): string {
  return point ? `${point[0]}, ${point[1]}` : MISSING;
}
