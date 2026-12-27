import * as maplibregl from 'maplibre-gl';
import type { FilterSpecification, GeoJSONSource, RasterSourceSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Feature, FeatureCollection } from 'geojson';
import { useEffect, useRef, useState } from 'react';
import type { LatLon } from '../types';

maplibregl.setWorkerUrl(workerUrl);

export interface MapGeometry {
  line: LatLon[];
  /** Stops to mark with dots, in addition to the start and end of the line. */
  waypoints: LatLon[];
}

// MapLibre paint properties cannot read CSS custom properties or oklch().
const LINE = '#d9202e';
const CASING = '#ffffff';
const START = '#0b7a3b';
const END = '#111318';

const osm: RasterSourceSpecification = {
  type: 'raster',
  tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
  tileSize: 256,
  maxzoom: 19,
  attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
};

const toLngLat = ([lat, lon]: LatLon): [number, number] => [lon, lat];

function toFeatures(geometry: MapGeometry | null): FeatureCollection {
  if (!geometry) return { type: 'FeatureCollection', features: [] };
  const point = (at: LatLon, role: string): Feature => ({
    type: 'Feature',
    properties: { role },
    geometry: { type: 'Point', coordinates: toLngLat(at) },
  });
  const { line, waypoints } = geometry;
  const first = line[0];
  const last = line.length > 1 ? line.at(-1) : undefined;
  const track: Feature[] = line.length < 2 ? [] : [
    { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line.map(toLngLat) } },
  ];
  return {
    type: 'FeatureCollection',
    features: [
      ...track,
      ...waypoints.map((at) => point(at, 'waypoint')),
      ...(last ? [point(last, 'end')] : []),
      ...(first ? [point(first, 'start')] : []),
    ],
  };
}

const toCursor = (at: LatLon | null): FeatureCollection => ({
  type: 'FeatureCollection',
  features: at ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: toLngLat(at) } }] : [],
});

function addOverlay(map: maplibregl.Map) {
  map.addSource('selection', { type: 'geojson', data: toFeatures(null) });
  const lineLayout = { 'line-cap': 'round', 'line-join': 'round' } as const;
  const isLine: FilterSpecification = ['==', ['geometry-type'], 'LineString'];
  map.addLayer({
    id: 'casing', type: 'line', source: 'selection', filter: isLine, layout: lineLayout,
    paint: { 'line-color': CASING, 'line-width': 7 },
  });
  map.addLayer({
    id: 'line', type: 'line', source: 'selection', filter: isLine, layout: lineLayout,
    paint: { 'line-color': LINE, 'line-width': 3.5 },
  });
  map.addLayer({
    id: 'points', type: 'circle', source: 'selection', filter: ['==', ['geometry-type'], 'Point'],
    paint: {
      'circle-radius': ['match', ['get', 'role'], 'waypoint', 3.5, 6],
      'circle-color': ['match', ['get', 'role'], 'start', START, 'end', END, LINE],
      'circle-stroke-color': CASING,
      'circle-stroke-width': 2,
    },
  });
  map.addSource('cursor', { type: 'geojson', data: toCursor(null) });
  map.addLayer({
    id: 'cursor', type: 'circle', source: 'cursor',
    paint: { 'circle-radius': 8, 'circle-color': CASING, 'circle-stroke-color': LINE, 'circle-stroke-width': 4 },
  });
}

interface MapViewProps {
  geometry: MapGeometry | null;
  /** The spot being inspected in the charts. */
  cursor: LatLon | null;
  label: string;
  showImagery: boolean;
}

export function MapView({ geometry, cursor, label, showImagery }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: { version: 8, sources: {}, layers: [] },
        center: [6, 50],
        zoom: 4,
      });
    } catch (error) {
      console.error('Map could not start', error);
      setMapUnavailable(true);
      return;
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.once('load', () => {
      addOverlay(map);
      setLoaded(true);
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      setLoaded(false);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || !showImagery) return;
    const onError = () => setTileError(true);
    map.on('error', onError);
    setTileError(false);
    map.addSource('osm', osm);
    map.addLayer({ id: 'osm', type: 'raster', source: 'osm' }, 'casing');
    return () => {
      if (mapRef.current !== map) return;
      map.off('error', onError);
      map.removeLayer('osm');
      map.removeSource('osm');
    };
  }, [loaded, showImagery]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    map.getSource<GeoJSONSource>('selection')?.setData(toFeatures(geometry));
    const [first, ...rest] = geometry?.line.map(toLngLat) ?? [];
    if (!first) return;
    const bounds = rest.reduce((box, at) => box.extend(at), new maplibregl.LngLatBounds(first, first));
    map.resize();
    map.fitBounds(bounds, { padding: 40, maxZoom: 15, animate: false });
  }, [geometry, loaded]);

  useEffect(() => {
    if (loaded) mapRef.current?.getSource<GeoJSONSource>('cursor')?.setData(toCursor(cursor));
  }, [cursor, loaded]);

  return (
    <div className="map-panel">
      <div ref={containerRef} className="map" role="region" aria-label={label} />
      {mapUnavailable && <p className="map-notice" role="status">The map could not start. Ride and route details are still available.</p>}
      {!mapUnavailable && showImagery && tileError && <p className="map-notice" role="status">Some map tiles could not load.</p>}
      {!mapUnavailable && !showImagery && <p className="map-notice">Online map tiles are off.</p>}
    </div>
  );
}
