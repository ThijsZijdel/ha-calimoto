import { CheckCircleIcon, WarningIcon } from '@phosphor-icons/react';
import { formatDateTime, formatExact, formatNumber, MISSING } from '../lib/format';
import type { Loadable } from '../lib/useJson';
import type { Ride, RidePoints } from '../types';
import { numberColumn, type Column } from './DataTable';
import { DetailHeader } from './DetailHeader';
import { CopyField, Field, FieldList } from './FieldList';
import { Resource } from './Resource';
import { StatusBadge } from './StatusBadge';

const gpsDeltaPercent = (ride: Ride) =>
  ride.distance_km ? ((ride.gps_distance_km - ride.distance_km) / ride.distance_km) * 100 : undefined;

const DELTA_WARNING_PERCENT = 5;

function textColumn(key: string, header: string, value: (ride: Ride) => string | undefined): Column<Ride> {
  return { key, header, sortValue: value, render: (ride) => value(ride) || MISSING };
}

/** Skipped rides, repeat saves of the same recording, and GPX uploads. */
export const needsReview = (ride: Ride) => !ride.valid || ride.bundleSkipReason !== undefined || ride.duplicateOf !== undefined || ride.imported;

const statusSortValue = (ride: Ride) => {
  if (!ride.valid) return `skipped ${ride.skipReason ?? ''}`;
  if (ride.duplicateOf) return 'repeat';
  return ride.imported ? 'imported' : 'valid';
};

export const rideSearchText = (ride: Ride) =>
  [ride.id, ride.title, formatDateTime(ride.date), ride.date, ride.typeTrack, ride.regionCode, ride.device, ride.objectId]
    .join(' ')
    .toLowerCase();

export const rideColumns: Column<Ride>[] = [
  textColumn('id', 'ID', (ride) => ride.id),
  { key: 'date', header: 'Date', sortValue: (ride) => ride.date, render: (ride) => formatDateTime(ride.date) },
  textColumn('title', 'Title', (ride) => ride.title),
  {
    key: 'valid',
    header: 'Status',
    sortValue: statusSortValue,
    render: (ride) => <StatusBadge ride={ride} />,
  },
  textColumn('month', 'Month', (ride) => ride.month),
  numberColumn('distance', 'Distance km', (ride) => ride.distance_km, 2),
  numberColumn('gps', 'GPS km', (ride) => ride.gps_distance_km, 2),
  {
    key: 'delta',
    header: 'GPS Δ %',
    numeric: true,
    sortValue: gpsDeltaPercent,
    render: (ride) => {
      const delta = gpsDeltaPercent(ride);
      return delta !== undefined && Math.abs(delta) > DELTA_WARNING_PERCENT ? (
        <span className="badge badge-bad"><WarningIcon weight="fill" />{formatNumber(delta, 1)}</span>
      ) : (
        formatNumber(delta, 1)
      );
    },
  },
  { key: 'duration', header: 'Duration', numeric: true, sortValue: (ride) => ride.durationSec, render: (ride) => ride.duration },
  numberColumn('durationSec', 'Seconds', (ride) => ride.durationSec),
  numberColumn('distanceM', 'Meters', (ride) => ride.distanceM),
  numberColumn('speedMax', 'Max km/h', (ride) => ride.speedMaxKmh, 1),
  numberColumn('speedAvg', 'Avg km/h', (ride) => ride.speedAvgKmh, 1),
  numberColumn('altMin', 'Alt min m', (ride) => ride.altitudeMin),
  numberColumn('altMax', 'Alt max m', (ride) => ride.altitudeMax),
  numberColumn('incline', 'Ascent m', (ride) => ride.altitudeIncline),
  numberColumn('decline', 'Descent m', (ride) => ride.altitudeDecline),
  textColumn('typeTrack', 'Type', (ride) => ride.typeTrack),
  textColumn('region', 'Region', (ride) => ride.regionCode),
  textColumn('device', 'Device', (ride) => ride.device),
  numberColumn('nPoints', 'Points', (ride) => ride.nPoints),
];

interface RideDetailProps {
  ride: Ride;
  points: Loadable<RidePoints>;
  onSelectRide: (objectId: string | null) => void;
}

export function RideDetail({ ride, points, onSelectRide }: RideDetailProps) {
  const { duplicateOf } = ride;
  return (
    <>
      <DetailHeader title={ride.title} record={ride} onClose={() => onSelectRide(null)}>
        {ride.id && <span className="plate">{ride.id}</span>}
        <StatusBadge ride={ride} />
      </DetailHeader>
      <p className="muted">{formatDateTime(ride.date)}</p>
      <dl className="figures">
        <Field label="Distance">{formatNumber(ride.distance_km, 1)}<span className="unit"> km</span></Field>
        <Field label="Duration">{ride.duration}</Field>
        <Field label="Average">{formatNumber(ride.speedAvgKmh)}<span className="unit"> km/h</span></Field>
        <Field label="Top speed">{formatNumber(ride.speedMaxKmh)}<span className="unit"> km/h</span></Field>
      </dl>
      {duplicateOf && (
        <p className="notice">
          Repeat save: it has the same start time as another ride.{' '}
          <button type="button" className="link" onClick={() => onSelectRide(duplicateOf)}>Show the original</button>
        </p>
      )}
      {ride.bundleSkipReason && <p className="notice">Excluded from the Roads bundle: {ride.bundleSkipReason}.</p>}
      {ride.imported && (
        <p className="notice">
          Uploaded as a GPX file, not recorded. The date is the upload date; speed and duration are estimates.
        </p>
      )}
      <PointsStatus ride={ride} points={points} />
      <FieldList title="Distance and time">
        <Field label="Distance">{formatExact(ride.distance_km, 'km')}</Field>
        <Field label="GPS distance">{formatExact(ride.gps_distance_km, 'km')}</Field>
        <Field label="Distance, raw">{formatExact(ride.distanceM, 'm')}</Field>
        <Field label="Duration, raw">{formatExact(ride.durationSec, 's')}</Field>
        <Field label="Average speed">{formatExact(ride.speedAvgKmh, 'km/h')}</Field>
        <Field label="Top speed">{formatExact(ride.speedMaxKmh, 'km/h')}</Field>
      </FieldList>
      <FieldList title="Elevation">
        <Field label="Lowest">{formatExact(ride.altitudeMin, 'm')}</Field>
        <Field label="Highest">{formatExact(ride.altitudeMax, 'm')}</Field>
        <Field label="Ascent">{formatExact(ride.altitudeIncline, 'm')}</Field>
        <Field label="Descent">{formatExact(ride.altitudeDecline, 'm')}</Field>
      </FieldList>
      <FieldList title="Record">
        <Field label="Export ID">{ride.id || 'Not exported'}</Field>
        <CopyField label="Object ID" value={ride.objectId} />
        <CopyField label="Date (ISO)" value={ride.date} />
        <Field label="Month">{ride.month || MISSING}</Field>
        <Field label="Type">{ride.typeTrack ?? MISSING}</Field>
        <Field label="Region">{ride.regionCode || MISSING}</Field>
        <Field label="Device">{ride.device || MISSING}</Field>
        <Field label="Points">{formatNumber(ride.nPoints)}</Field>
        <CopyField label="Source file" value={ride.pointsFile} />
        <CopyField label="Repeat of" value={duplicateOf} />
        <Field label="Valid">{ride.valid ? 'Yes' : `No: ${ride.skipReason ?? 'no reason given'}`}</Field>
      </FieldList>
    </>
  );
}

function PointsStatus({ ride, points }: { ride: Ride; points: Loadable<RidePoints> }) {
  return (
    <Resource state={points} label="GPS points">
      {(data) => {
        const loaded = data.points.length;
        const matches = loaded === ride.nPoints;
        return (
          <p className="points-status" role="status">
            {matches ? <CheckCircleIcon className="good" weight="fill" /> : <WarningIcon className="bad" weight="fill" />}
            {formatNumber(loaded)} points drawn, {matches ? 'matching the record' : `but the record says ${formatNumber(ride.nPoints)}`}
          </p>
        );
      }}
    </Resource>
  );
}
