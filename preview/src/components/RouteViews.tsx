import { CaretRightIcon } from '@phosphor-icons/react';
import { Collapsible } from 'radix-ui';
import { formatDateTime, formatExact, formatLatLon, formatNumber, MISSING } from '../lib/format';
import type { Loadable } from '../lib/useJson';
import type { LatLon, Route, RoutePoints } from '../types';
import { numberColumn, type Column } from './DataTable';
import { DetailHeader } from './DetailHeader';
import { CopyField, Field, FieldList } from './FieldList';

/** Straight segments between the stops, for a route whose own geometry can't be loaded. */
export const waypointLine = (route: Route): LatLon[] => [
  ...(route.start ? [route.start] : []),
  ...route.viaPoints,
  ...(route.end ? [route.end] : []),
];

export const routeSearchText = (route: Route) =>
  [route.name, formatDateTime(route.date), route.date, route.type, route.regionCode, route.objectId].join(' ').toLowerCase();

export const routeColumns: Column<Route>[] = [
  { key: 'name', header: 'Name', sortValue: (route) => route.name, render: (route) => route.name ?? `Route ${route.objectId}` },
  numberColumn('distance', 'Distance km', (route) => route.distance_km, 2),
  { key: 'duration', header: 'Duration', numeric: true, sortValue: (route) => route.durationSec, render: (route) => route.duration },
  { key: 'type', header: 'Type', sortValue: (route) => route.type, render: (route) => route.type },
  { key: 'region', header: 'Region', sortValue: (route) => route.regionCode, render: (route) => route.regionCode },
  { key: 'date', header: 'Date', sortValue: (route) => route.date, render: (route) => formatDateTime(route.date) },
  numberColumn('via', 'Via points', (route) => route.viaPoints.length),
];

interface RouteDetailProps {
  route: Route;
  points: Loadable<RoutePoints>;
  onClose: () => void;
}

export function RouteDetail({ route, points, onClose }: RouteDetailProps) {
  return (
    <>
      <DetailHeader title={route.name ?? `Route ${route.objectId}`} record={route} onClose={onClose}>
        <span className="muted">Planned route</span>
      </DetailHeader>
      <p className="muted">{formatDateTime(route.date)}</p>
      <dl className="figures">
        <Field label="Distance">{formatNumber(route.distance_km, 1)}<span className="unit"> km</span></Field>
        <Field label="Duration">{route.duration}</Field>
      </dl>
      {points.status === 'loading' && <p className="status" role="status">Loading route…</p>}
      {points.status === 'error' && (
        <p className="notice" role="alert">
          Road geometry is unavailable. {waypointLine(route).length >= 2 && 'The map joins the available stops. '}
          Run the download again to fetch it.
        </p>
      )}
      {points.status === 'ready' && (
        <p className="points-status" role="status">{formatNumber(points.data.points.length)} points drawn</p>
      )}
      <FieldList title="Route">
        <Field label="Distance">{formatExact(route.distance_km, 'km')}</Field>
        <Field label="Duration, raw">{formatExact(route.durationSec, 's')}</Field>
        <Field label="Start">{formatLatLon(route.start)}</Field>
        <Field label="End">{formatLatLon(route.end)}</Field>
      </FieldList>
      <FieldList title="Record">
        <CopyField label="Object ID" value={route.objectId} />
        <CopyField label="Date (ISO)" value={route.date} />
        <Field label="Type">{route.type || MISSING}</Field>
        <Field label="Region">{route.regionCode || MISSING}</Field>
        <CopyField label="Points URL" value={route.pointsUrl} />
      </FieldList>
      {route.viaPoints.length > 0 && (
        <Collapsible.Root className="via">
          <Collapsible.Trigger className="via-trigger">
            <CaretRightIcon weight="bold" />
            {formatNumber(route.viaPoints.length)} via points
          </Collapsible.Trigger>
          <Collapsible.Content asChild>
            <ol>
              {route.viaPoints.map((point, index) => (
                <li key={index}>{formatLatLon(point)}</li>
              ))}
            </ol>
          </Collapsible.Content>
        </Collapsible.Root>
      )}
    </>
  );
}
