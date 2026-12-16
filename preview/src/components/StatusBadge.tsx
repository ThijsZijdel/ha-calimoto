import { CheckCircleIcon, CopySimpleIcon, UploadSimpleIcon, WarningIcon } from '@phosphor-icons/react';
import type { Ride } from '../types';

export function StatusBadge({ ride }: { ride: Ride }) {
  if (!ride.valid) {
    return <span className="badge badge-bad"><WarningIcon weight="fill" />Skipped: {ride.skipReason ?? 'no reason given'}</span>;
  }
  if (ride.duplicateOf) return <span className="badge badge-note"><CopySimpleIcon weight="bold" />Repeat save</span>;
  if (ride.imported) return <span className="badge badge-note"><UploadSimpleIcon weight="bold" />GPX upload</span>;
  return <span className="badge badge-good"><CheckCircleIcon weight="fill" />Valid</span>;
}
