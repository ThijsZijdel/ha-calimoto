import { useEffect, useMemo, useRef, useState } from 'react';
import { useJson, type Loadable } from '../lib/useJson';
import { ridePointsSchema, routePointsSchema, type Ride, type Route, type Summary } from '../types';
import { MapView, type MapGeometry } from './MapView';
import { Overview } from './Overview';
import { Resource } from './Resource';
import { RideProfile } from './RideProfile';
import { RideDetail } from './RideViews';
import { RouteDetail, waypointLine } from './RouteViews';

interface StageProps {
  view: 'rides' | 'routes';
  summary: Loadable<Summary>;
  ride: Ride | undefined;
  route: Route | undefined;
  showImagery: boolean;
  onSelectRide: (objectId: string | null) => void;
  onSelectRoute: (objectId: string | null) => void;
}

/** The map with the selected ride or route. Holds the chart cursor, so moving it never re-renders the tables. */
export function Stage({ view, summary, ride, route, showImagery, onSelectRide, onSelectRoute }: StageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState<{ rideId: string; index: number } | null>(null);
  const ridePoints = useJson(ride ? `/data/points/${encodeURIComponent(ride.objectId)}.json` : null, ridePointsSchema);
  const routePoints = useJson(route ? `/data/routes/${encodeURIComponent(route.objectId)}.json` : null, routePointsSchema);

  const geometry = useMemo<MapGeometry | null>(() => {
    if (view === 'rides') return ridePoints.status === 'ready' ? { line: ridePoints.data.points, waypoints: [] } : null;
    if (!route || routePoints.status === 'loading') return null;
    const line = routePoints.status === 'ready' ? routePoints.data.points : waypointLine(route);
    return line.length ? { line, waypoints: route.viaPoints } : null;
  }, [view, route, ridePoints, routePoints]);

  const selectedId = view === 'rides' ? ride?.objectId : route?.objectId;
  useEffect(() => {
    if (selectedId) stageRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);

  const loadedRide = view === 'rides' && ride && ridePoints.status === 'ready' ? ridePoints.data : null;
  const cursorIndex = loadedRide && cursor && cursor.rideId === ride?.objectId ? cursor.index : null;

  return (
    <>
      <div className="stage" ref={stageRef}>
        <MapView
          geometry={geometry}
          showImagery={showImagery}
          cursor={cursorIndex === null ? null : (loadedRide?.points[cursorIndex] ?? null)}
          label={view === 'rides' ? 'Map of the selected ride' : 'Map of the selected route'}
        />
        {loadedRide && ride && (
          <RideProfile
            ride={loadedRide}
            cursor={cursorIndex}
            onCursorChange={(index) => setCursor(index === null ? null : { rideId: ride.objectId, index })}
          />
        )}
      </div>
      <aside key={selectedId} className="card detail" aria-label="Selection details" tabIndex={0}>
        {view === 'rides' && ride && <RideDetail ride={ride} points={ridePoints} onSelectRide={onSelectRide} />}
        {view === 'routes' && route && (
          <RouteDetail route={route} points={routePoints} onClose={() => onSelectRoute(null)} />
        )}
        {!selectedId && (
          <Resource state={summary} label="summary">
            {(data) => <Overview summary={data} />}
          </Resource>
        )}
      </aside>
    </>
  );
}
