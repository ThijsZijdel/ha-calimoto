import { useState } from 'react';
import type { Loadable } from '../lib/useJson';
import type { Ride, Route, Summary } from '../types';
import { DataTable } from './DataTable';
import { Resource } from './Resource';
import { needsReview, rideColumns, rideSearchText } from './RideViews';
import { routeColumns, routeSearchText } from './RouteViews';
import { Stage } from './Stage';

interface ExplorerProps {
  view: 'rides' | 'routes';
  summary: Loadable<Summary>;
  rides: Loadable<Ride[]>;
  routes: Loadable<Route[]>;
  showImagery: boolean;
}

const reviewFilter = { label: 'Needs review', test: needsReview };

export function Explorer({ view, summary, rides, routes, showImagery }: ExplorerProps) {
  const [rideId, setRideId] = useState<string | null>(null);
  const [routeId, setRouteId] = useState<string | null>(null);

  const ride = rides.status === 'ready' ? rides.data.find((item) => item.objectId === rideId) : undefined;
  const route = routes.status === 'ready' ? routes.data.find((item) => item.objectId === routeId) : undefined;

  return (
    <>
      <Stage view={view} summary={summary} ride={ride} route={route} onSelectRide={setRideId} onSelectRoute={setRouteId} showImagery={showImagery} />

      <section className="card list" aria-label="Rides" hidden={view !== 'rides'}>
        <Resource state={rides} label="rides">
          {(data) => (
            <DataTable noun="rides" columns={rideColumns} rows={data} searchText={rideSearchText} filter={reviewFilter}
              rowKey={(item) => item.objectId} selectedKey={rideId} onSelect={setRideId} />
          )}
        </Resource>
      </section>
      <section className="card list" aria-label="Planned routes" hidden={view !== 'routes'}>
        <Resource state={routes} label="planned routes">
          {(data) => (
            <DataTable noun="planned routes" columns={routeColumns} rows={data} searchText={routeSearchText}
              rowKey={(item) => item.objectId} selectedKey={routeId} onSelect={setRouteId} />
          )}
        </Resource>
      </section>
    </>
  );
}
