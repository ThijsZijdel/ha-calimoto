/**
 * Headless, read-only download of your own Calimoto rides.
 *
 *   node src/download.ts                 # download everything, write bundle + GPX + QA data
 *   node src/download.ts --out DIR       # output directory (default ./out)
 *   node src/download.ts --keep-repeats  # also export repeat saves of one recording
 *
 * Writes, under the output directory:
 *   calimoto-YYYY-MM-DD.roads.json.gz  — `roads-calimoto` v1 bundle for the sibling /roads
 *                                        project's scripts/import_calimoto.py.
 *   gpx/<id>_<slug>.gpx                — one track per exported ride, with elevation and time.
 *   data/{account,bikes,rides,routes,summary}.json and data/{points,routes}/<objectId>.json
 *                                      — everything the QA preview app renders offline.
 *
 * Read-only: it only issues Parse queries and fetches public S3 files. Geometry is cached on disk,
 * so a re-run resumes and only downloads what changed. If a ride can't be downloaded because of a
 * network or server problem, no bundle is written: a bundle never silently misses rides.
 * Repeat saves are left out of the bundle and GPX on purpose, and listed at the end of the run.
 */
import { randomUUID } from "node:crypto";
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import {
  CalimotoClient,
  CalimotoApiError,
  type ParseFileRef,
  type RouteRecord,
  type TrackRecord,
  type TrackSeriesColumn,
} from "./lib/client.ts";
import {
  findDuplicates,
  formatDuration,
  haversineKm,
  round2,
  slug,
  toGpx,
  usableSeries,
  validPoints,
  type LatLon,
  type RideSeries,
} from "./lib/ride.ts";
import { loadTokens } from "./lib/tokens.ts";

const CONCURRENCY = 6;

function outputDir(): string {
  const flag = process.argv.indexOf("--out");
  if (flag === -1) return fileURLToPath(new URL("../out", import.meta.url));
  const dir = process.argv[flag + 1];
  if (!dir || dir.startsWith("--")) throw new Error("--out needs a directory.");
  return dir;
}

function monthOf(track: TrackRecord): string {
  const iso = track.timeCreated?.iso ?? track.createdAt ?? "";
  const match = iso.match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : "";
}

/** Run `fn` over `items` with at most `limit` concurrent calls, preserving order. */
async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (let i = next++; i < items.length; i = next++) {
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

interface RideInfo {
  id: string;
  objectId: string;
  title: string;
  month: string;
  date: string | undefined;
  distance_km: number;
  gps_distance_km: number;
  duration: string;
  distanceM: number | undefined;
  durationSec: number | undefined;
  speedMaxKmh: number | undefined;
  speedAvgKmh: number | undefined;
  altitudeMax: number | undefined;
  altitudeMin: number | undefined;
  altitudeIncline: number | undefined;
  altitudeDecline: number | undefined;
  typeTrack: string | undefined;
  regionCode: string | undefined;
  device: string | undefined;
  nPoints: number;
  pointsFile: string | undefined;
  valid: boolean;
  skipReason?: string;
  bundleSkipReason?: string;
  /** Uploaded as a GPX file: `date` is the upload date, speed and duration are estimates. */
  imported: boolean;
  /** Set when this ride is a repeat save of another one: that ride's objectId. */
  duplicateOf?: string;
}

interface RideGeometry extends RideSeries {
  points: LatLon[];
}

interface RideResult {
  ride: RideInfo;
  geometry: RideGeometry | null;
}

type ExportableRide = RideResult & { geometry: RideGeometry };

const kmh = (metresPerSecond: number | undefined) =>
  typeof metresPerSecond === "number" ? round2(metresPerSecond * 3.6) : undefined;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const sumKm = (results: RideResult[]) => round2(results.reduce((km, { ride }) => km + ride.distance_km, 0));

async function main() {
  const outDir = outputDir();
  mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const stage = mkdtempSync(`${outDir}/.export-`);
  try {
    await download(outDir, stage);
  } finally {
    // Keep the previous snapshot if the filesystem could not restore it.
    if (!existsSync(`${stage}/previous`)) rmSync(stage, { recursive: true, force: true });
  }
}

async function download(outDir: string, stage: string) {
  const dataDir = `${stage}/data`;
  const pointsDir = `${dataDir}/points`;
  const routesDir = `${dataDir}/routes`;
  const cacheDir = `${outDir}/.cache`;
  const gpxDir = `${outDir}/gpx`;
  const keepRepeats = process.argv.includes("--keep-repeats");
  for (const dir of [pointsDir, routesDir, `${cacheDir}/points`, `${cacheDir}/routes`]) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  const client = new CalimotoClient({ sessionToken: loadTokens().sessionToken });

  const me = await client.me();
  const uid = me.objectId;
  console.log(`Account ${me.usernameDisplay ?? me.username} (${uid})`);

  const { sessionToken, newsletterToken, ...account } = me;
  writeFileSync(`${dataDir}/account.json`, JSON.stringify(account, null, 2));

  // `bikes` is untyped on ParseUser; Parse stores it as an array of pointers.
  const bikePointers = Array.isArray(me.bikes) ? (me.bikes as { objectId: string }[]) : [];
  const bikes = bikePointers.length ? await client.getBikes(bikePointers.map((bike) => bike.objectId)) : [];
  writeFileSync(`${dataDir}/bikes.json`, JSON.stringify(bikes, null, 2));
  console.log(`Bikes: ${bikes.map((bike) => `${bike.brand} ${bike.model}`).join(", ") || "(none)"}`);

  const routes = await client.getRoutes(uid);
  writeFileSync(`${dataDir}/routes.json`, JSON.stringify(routes.map(exportRoute), null, 2));
  console.log(`Planned routes: ${routes.length} — fetching geometry…`);
  const failedRoutes = await downloadRouteGeometry(client, routes, routesDir, `${cacheDir}/routes`);

  const tracks = await client.getRides(uid);
  console.log(`Recorded rides: ${tracks.length} — fetching GPS tracks…`);
  const results = await downloadRides(client, tracks, pointsDir, `${cacheDir}/points`);

  const { kept, skipped, duplicates } = selectRides(results, keepRepeats);
  const bundleCandidates = results.filter((result): result is ExportableRide =>
    result.geometry !== null && result.ride.valid && !result.ride.bundleSkipReason);
  const bundleDuplicates = findDuplicates(bundleCandidates.map(({ ride }) => ride));
  const bundled = keepRepeats ? bundleCandidates : bundleCandidates.filter(({ ride }) => !bundleDuplicates.has(ride.objectId));
  writeFileSync(`${dataDir}/rides.json`, JSON.stringify(results.map(({ ride }) => ride), null, 2));

  const exportedAt = new Date().toISOString();
  const localDate = new Date().toLocaleDateString("sv-SE"); // Swedish dates are YYYY-MM-DD.
  const bundleName = `calimoto-${localDate}.roads.json.gz`;
  const bundlePath = `${outDir}/${bundleName}`;
  writeBundle(`${stage}/${bundleName}`, exportedAt, bundled);

  const imported = kept.filter(({ ride }) => ride.imported);
  const summary = {
    exported_at: exportedAt,
    account: { objectId: uid, display: me.usernameDisplay ?? me.username },
    rides_total: tracks.length,
    rides_exported: kept.length,
    rides_skipped: skipped.length,
    rides_bundled: bundled.length,
    duplicates_total: duplicates.length,
    duplicates_distance_km: sumKm(duplicates),
    duplicates_exported: keepRepeats,
    imported_total: imported.length,
    imported_distance_km: sumKm(imported),
    routes_total: routes.length,
    bikes_total: bikes.length,
    total_distance_km: sumKm(kept),
    total_points: kept.reduce((count, { ride }) => count + ride.nPoints, 0),
    bundle: bundleName,
  };
  writeFileSync(`${dataDir}/summary.json`, JSON.stringify(summary, null, 2));

  mkdirSync(gpxDir, { recursive: true, mode: 0o700 });
  writeGpxFiles(kept, gpxDir);
  renameSync(`${stage}/${bundleName}`, bundlePath);
  publishSnapshot(outDir, stage);

  console.log(
    `\nExported ${summary.rides_exported}/${summary.rides_total} rides (${summary.total_distance_km.toLocaleString("en-US")} km, ` +
      `${summary.total_points.toLocaleString("en-US")} GPS points).`,
  );
  if (skipped.length) {
    console.log(`Skipped ${skipped.length} GPX files:`);
    for (const { ride } of skipped) console.log(`  ${ride.month || "??????"}  ${ride.title} — ${ride.skipReason}`);
  }
  const bundleExcluded = kept.filter(({ ride }) => ride.bundleSkipReason);
  if (bundleExcluded.length) {
    console.log(`Exported as GPX only (${bundleExcluded.length}):`);
    for (const { ride } of bundleExcluded) console.log(`  ${ride.title} — ${ride.bundleSkipReason}`);
  }
  if (duplicates.length) {
    console.log(
      `${duplicates.length} rides are repeat saves of another ride (${summary.duplicates_distance_km} km), ` +
        (keepRepeats ? "included:" : "left out; use --keep-repeats to include them:"),
    );
    for (const { ride } of duplicates) {
      console.log(`  ${ride.date?.slice(0, 10)}  ${ride.title} — ${ride.distance_km} km, same recording as ${ride.duplicateOf}`);
    }
  }
  if (imported.length) {
    console.log(
      `${imported.length} rides (${summary.imported_distance_km} km) are GPX uploads, not recordings: ` +
        `their date is the upload date, and speed and duration are estimates.`,
    );
  }
  if (failedRoutes.length) {
    console.warn(`\n${failedRoutes.length} planned routes have no geometry:\n  ${failedRoutes.join("\n  ")}`);
  }
  console.log(`\nBundle : ${bundlePath}`);
  console.log(`GPX    : ${gpxDir}/`);
  console.log(`QA data: ${outDir}/data/`);
  console.log(
    `\nImport into /roads with:\n  cd ../roads && python3 scripts/import_calimoto.py ${bundlePath} --profile <name>`,
  );
}

function publishSnapshot(outDir: string, stage: string) {
  const current = `${outDir}/data`;
  const previous = `${stage}/previous`;
  const replace = existsSync(current);
  if (replace) renameSync(current, previous);
  try {
    renameSync(`${stage}/data`, current);
  } catch (error) {
    if (replace && !existsSync(current)) renameSync(previous, current);
    throw error;
  }
  if (replace) rmSync(previous, { recursive: true });
}

function exportRoute(route: RouteRecord) {
  return {
    objectId: route.objectId,
    name: route.name,
    distance_km: typeof route.distance === "number" ? round2(route.distance / 1000) : undefined,
    durationSec: route.duration,
    duration: typeof route.duration === "number" ? formatDuration(route.duration) : undefined,
    type: route.type,
    regionCode: route.regionCode,
    date: route.timeCreated?.iso ?? route.createdAt,
    start: typeof route.startLat === "number" ? [route.startLat, route.startLon] : undefined,
    end: typeof route.endLat === "number" ? [route.endLat, route.endLon] : undefined,
    viaPoints: extractVia(route.viaPoints),
    pointsUrl: route.points?.url,
  };
}

/** Cache every route's geometry; returns one message per route that failed. */
async function downloadRouteGeometry(client: CalimotoClient, routes: RouteRecord[], routesDir: string, cacheDir: string) {
  const outcomes = await mapPool(routes, CONCURRENCY, async (route) => {
    const label = route.name ?? route.objectId;
    if (!route.points) return { warning: `${label}: no points file` };
    const filename = `${route.objectId}.json`;
    const path = `${cacheDir}/${filename}`;
    try {
      const { points } = await cached(path, [route.points], () => client.getPoints(route).then((points) => ({ points })));
      if (!validPoints(points)) {
        rmSync(path, { force: true });
        return { warning: `${label}: invalid points` };
      }
      writeFileSync(`${routesDir}/${filename}`, JSON.stringify({ name: route.points.name, points }));
      return {};
    } catch (error) {
      if (missingFile(error)) return { warning: `${label}: points file is gone` };
      return { failure: `${label}: ${messageOf(error)}` };
    }
  });
  const failures = outcomes.flatMap(({ failure }) => failure ? [failure] : []);
  if (failures.length) throw new Error(`Could not download route geometry:\n  ${failures.join("\n  ")}`);
  return outcomes.flatMap(({ warning }) => warning ? [warning] : []);
}

function missingFile(error: unknown): boolean {
  return error instanceof CalimotoApiError && [404, 410].includes(error.status);
}

async function downloadRides(client: CalimotoClient, tracks: TrackRecord[], pointsDir: string, cacheDir: string) {
  let done = 0;
  const failed: string[] = [];
  const results = await mapPool(tracks, CONCURRENCY, async (track): Promise<RideResult> => {
    const ride = describeRide(track);
    let geometry: RideGeometry | null = null;
    try {
      if (track.points) {
        const filename = `${track.objectId}.json`;
        geometry = await loadRide(client, track, `${cacheDir}/${filename}`);
        checkRide(ride, geometry.points);
        if (ride.valid) {
          const { points, altitudes, times, speeds } = geometry;
          writeFileSync(`${pointsDir}/${filename}`, JSON.stringify({
            name: track.points.name, points, altitudes, times, speeds,
          }));
        }
        else rmSync(`${cacheDir}/${filename}`, { force: true });
      } else {
        ride.skipReason = "no points file";
      }
    } catch (error) {
      ride.skipReason = messageOf(error);
      if (!missingFile(error)) failed.push(`${ride.title}: ${ride.skipReason}`);
    }
    done++;
    if (done % 25 === 0 || done === tracks.length) console.log(`  ${done}/${tracks.length}`);
    return { ride, geometry };
  });

  if (failed.length) {
    throw new Error(
      `${failed.length} of ${tracks.length} rides could not be downloaded, so no bundle was written. ` +
        `Run the download again; finished rides are cached.\n  ${failed.join("\n  ")}`,
    );
  }
  return results;
}

/** Split into exported and skipped rides, setting `duplicateOf` and `id` on the way. */
function selectRides(results: RideResult[], keepRepeats: boolean) {
  // checkRide only marks a ride valid once its geometry has loaded.
  const valid = results.filter((result): result is ExportableRide => result.ride.valid);
  const skipped = results.filter(({ ride }) => !ride.valid);
  const originalOf = findDuplicates(valid.map(({ ride }) => ride));
  for (const { ride } of valid) ride.duplicateOf = originalOf.get(ride.objectId);
  const duplicates = valid.filter(({ ride }) => ride.duplicateOf);

  // Chronological ids over the exported rides (ascending — same as /roads).
  const kept = keepRepeats ? valid : valid.filter(({ ride }) => !ride.duplicateOf);
  kept.forEach(({ ride }, i) => (ride.id = String(i + 1).padStart(3, "0")));
  return { kept, skipped, duplicates };
}

function writeGpxFiles(rides: ExportableRide[], gpxDir: string) {
  const written = new Set<string>();
  for (const { ride, geometry } of rides) {
    const series = ride.imported ? { ...geometry, times: null } : geometry;
    const file = `${ride.id}_${slug(ride.title)}.gpx`;
    writeFileSync(`${gpxDir}/${file}`, toGpx(ride.title, ride.date, geometry.points, series));
    written.add(file);
  }
  // Ids shift when rides are added or deleted, which would leave the old names behind.
  for (const file of readdirSync(gpxDir)) {
    if (/^\d{3,}_.*\.gpx$/.test(file) && !written.has(file)) rmSync(`${gpxDir}/${file}`);
  }
}

function writeBundle(path: string, exportedAt: string, rides: ExportableRide[]) {
  const bundle = {
    format: "roads-calimoto",
    version: 1,
    exported_at: exportedAt,
    rides: rides.map(({ ride, geometry }) => ({
      title: ride.title,
      month: ride.month,
      distance_km: ride.distance_km,
      duration: ride.duration,
      gps_distance_km: ride.gps_distance_km,
      points: geometry.points,
    })),
  };
  writeFileSync(path, gzipSync(JSON.stringify(bundle), { level: 6 }));
}

/** Waypoint [lat, lon] list from a route's `viaPoints` blob, for drawing it on a map. */
function extractVia(via: unknown): [number, number][] {
  if (typeof via !== "object" || via === null || !("viaPoints" in via) || !Array.isArray(via.viaPoints)) return [];
  const waypoints: [number, number][] = [];
  for (const waypoint of via.viaPoints) {
    if (!waypoint || typeof waypoint !== "object") continue;
    const lat = waypoint.lat;
    const lon = waypoint.lon;
    if (typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon)) {
      waypoints.push([lat, lon]);
    }
  }
  return waypoints;
}

function describeRide(track: TrackRecord): RideInfo {
  const distanceM = track.distance && track.distance > 0 ? track.distance : undefined;
  return {
    id: "",
    objectId: track.objectId,
    title: track.name?.trim() || `Ride ${track.objectId}`,
    month: monthOf(track),
    date: track.timeCreated?.iso ?? track.createdAt,
    distance_km: distanceM ? round2(distanceM / 1000) : 0,
    gps_distance_km: 0,
    duration: formatDuration(track.duration ?? 0),
    distanceM,
    durationSec: track.duration,
    speedMaxKmh: kmh(track.speedMax),
    speedAvgKmh: kmh(track.speedAverage),
    altitudeMax: track.altitudeMax,
    altitudeMin: track.altitudeMin,
    altitudeIncline: track.altitudeIncline,
    altitudeDecline: track.altitudeDecline,
    typeTrack: track.typeTrack,
    regionCode: track.regionCode,
    device: track.device,
    nPoints: 0,
    pointsFile: track.points?.name,
    imported: track.device === "gpx-web",
    valid: false,
  };
}

function checkRide(ride: RideInfo, points: unknown) {
  if (!validPoints(points)) {
    ride.skipReason = "fewer than 2 valid points";
    return;
  }
  const gpsKm = haversineKm(points);
  ride.nPoints = points.length;
  ride.gps_distance_km = round2(gpsKm);
  ride.valid = true;
  if (ride.distanceM === undefined) ride.distance_km = round2(gpsKm);
  if (Math.abs(ride.distance_km - gpsKm) > Math.max(1.2, ride.distance_km * 0.02)) {
    ride.bundleSkipReason = `reported distance (${ride.distance_km} km) differs from GPS distance (${round2(gpsKm)} km)`;
  } else if (!ride.month) {
    ride.bundleSkipReason = "no ride date";
  }
}

async function cached<T extends object>(
  path: string,
  sources: (ParseFileRef | undefined)[],
  fetchBody: () => Promise<T>,
): Promise<T> {
  const sourceKey = JSON.stringify(sources.map((source) => source?.name));
  if (existsSync(path)) {
    try {
      const stored = JSON.parse(readFileSync(path, "utf8"));
      if (stored?.sourceKey === sourceKey) return stored;
    } catch (error) {
      if (!(error instanceof SyntaxError) &&
          !(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
  }
  const body = await fetchBody();
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify({ sourceKey, ...body }), { mode: 0o600 });
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
  return body;
}

function loadRide(client: CalimotoClient, track: TrackRecord, path: string): Promise<RideGeometry> {
  return cached(path, [track.points, track.altitudes, track.dates, track.speeds], async () => {
    const points = await client.getPoints(track);
    const aligned = async (column: TrackSeriesColumn) => {
      const values = await client.getTrackSeries(track, column).catch((error: unknown) => {
        if (!missingFile(error)) throw error;
        return null;
      });
      return usableSeries(values, points.length) ? values : null;
    };
    const [altitudes, times, speeds] = await Promise.all([aligned("altitudes"), aligned("dates"), aligned("speeds")]);
    return { points, altitudes, times, speeds };
  });
}

main().catch((error) => {
  console.error("✗", messageOf(error));
  process.exitCode = 1;
});
