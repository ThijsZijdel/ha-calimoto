import { formatDateTime, formatNumber } from '../lib/format';
import type { Summary } from '../types';
import { CopyField, Field, FieldList } from './FieldList';

/** What the side panel shows while no ride or route is selected. */
export function Overview({ summary }: { summary: Summary }) {
  return (
    <>
      <h2>This export</h2>
      <p className="overview-total">
        {formatNumber(summary.total_distance_km)}<span className="unit"> km</span>
      </p>
      <p className="muted">
        over {formatNumber(summary.rides_exported)} rides. Select a row to see it on the map with every stored value.
      </p>
      <FieldList title="Rides">
        <Field label="Recorded">{formatNumber(summary.rides_total)}</Field>
        <Field label="Exported">{formatNumber(summary.rides_exported)}</Field>
        <Field label="Skipped">{formatNumber(summary.rides_skipped)}</Field>
        <Field label="Repeat saves">
          {formatNumber(summary.duplicates_total)}
          {summary.duplicates_total > 0 &&
            ` (${formatNumber(summary.duplicates_distance_km, 2)} km), ${summary.duplicates_exported ? 'included' : 'left out'}`}
        </Field>
        <Field label="GPX uploads">
          {formatNumber(summary.imported_total)}
          {summary.imported_total > 0 && ` (${formatNumber(summary.imported_distance_km, 2)} km)`}
        </Field>
        <Field label="Exact distance">{formatNumber(summary.total_distance_km, 2)} km</Field>
        <Field label="GPS points">{formatNumber(summary.total_points)}</Field>
      </FieldList>
      <FieldList title="Also downloaded">
        <Field label="Planned routes">{formatNumber(summary.routes_total)}</Field>
        <Field label="Bikes">{formatNumber(summary.bikes_total)}</Field>
      </FieldList>
      <FieldList title="File">
        <Field label="Exported">{formatDateTime(summary.exported_at)}</Field>
        <CopyField label="Export time" value={summary.exported_at} />
        <CopyField label="Bundle" value={summary.bundle} />
        <Field label="Account">{summary.account.display}</Field>
        <CopyField label="Account ID" value={summary.account.objectId} />
      </FieldList>
    </>
  );
}
