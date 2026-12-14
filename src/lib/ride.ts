/** Pure helpers for turning Calimoto tracks into validated, exportable rides. */

export type LatLon = [lat: number, lon: number];

/** Per-point arrays, index-aligned with the ride's points. Null when Calimoto has none. */
export interface RideSeries {
  /** Metres. */
  altitudes: number[] | null;
  /** Milliseconds since the start of the ride. */
  times: number[] | null;
  /** Metres per second. */
  speeds: number[] | null;
}

/** Great-circle distance in km of a [lat, lon] polyline. Identical to /roads' formula. */
export function haversineKm(points: LatLon[]): number {
  const rad = Math.PI / 180;
  let km = 0;
  for (let i = 1; i < points.length; i++) {
    const [lat1, lon1] = points[i - 1];
    const [lat2, lon2] = points[i];
    const h =
      Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
    km += 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  return km;
}

/** Validate geometry the way /roads' export.mjs + import_calimoto.py do. */
export function validPoints(points: unknown): points is LatLon[] {
  if (!Array.isArray(points) || points.length < 2) return false;
  for (const p of points) {
    if (!Array.isArray(p) || p.length < 2) return false;
    const [lat, lon] = p;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
    if (Math.abs(lat) > 85.051129 || Math.abs(lon) > 180) return false;
  }
  return true;
}

/**
 * Whether a per-point array holds real values for every point. Rides recorded without a sensor
 * reading get a file filled with zeros, which is not data.
 */
export function usableSeries(values: number[] | null, nPoints: number): values is number[] {
  return values?.length === nPoints && values.every(Number.isFinite) && values.some((value) => value !== 0);
}

/** Seconds → "HH:MM h" (matches the duration strings /roads expects). */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")} h`;
}

export function slug(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase()
      .slice(0, 48) || "ride"
  );
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function toGpx(name: string, startIso: string | undefined, points: LatLon[], series: RideSeries): string {
  const start = startIso ? Date.parse(startIso) : NaN;
  const times = Number.isNaN(start) ? null : series.times;
  const { altitudes } = series;
  const segment = points
    .map(([lat, lon], i) => {
      const ele = altitudes ? `<ele>${altitudes[i]}</ele>` : "";
      const time = times ? `<time>${new Date(start + times[i]).toISOString()}</time>` : "";
      return `      <trkpt lat="${lat}" lon="${lon}">${ele}${time}</trkpt>`;
    })
    .join("\n");
  const metadata = startIso ? `  <metadata><time>${escapeXml(startIso)}</time></metadata>\n` : "";
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<gpx version="1.1" creator="calimoto-download" xmlns="http://www.topografix.com/GPX/1/1">\n` +
    metadata +
    `  <trk><name>${escapeXml(name)}</name><trkseg>\n${segment}\n    </trkseg></trk>\n` +
    `</gpx>\n`
  );
}

/**
 * Find rides that are repeat saves of one recording. Start times are recorded to the
 * millisecond, so two rides sharing one came from the same recording. The copy with the most
 * points is the original (first in input order on a tie).
 * Returns duplicate objectId → original objectId.
 */
export function findDuplicates(
  rides: { objectId: string; date: string | undefined; nPoints: number }[],
): Map<string, string> {
  const originals = new Map<string, { objectId: string; nPoints: number }>();
  for (const ride of rides) {
    if (!ride.date) continue;
    const best = originals.get(ride.date);
    if (!best || ride.nPoints > best.nPoints) originals.set(ride.date, ride);
  }
  const duplicates = new Map<string, string>();
  for (const ride of rides) {
    const original = ride.date ? originals.get(ride.date) : undefined;
    if (original && original.objectId !== ride.objectId) duplicates.set(ride.objectId, original.objectId);
  }
  return duplicates;
}
