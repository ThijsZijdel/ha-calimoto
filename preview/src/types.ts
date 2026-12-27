import { z } from 'zod';

const text = z.string();
const number = z.number();
const flag = z.boolean();
const objectId = text.min(1);
const record = z.looseObject;
const parseDate = record({ iso: text });
const coordinates = z.tuple([number.min(-90).max(90), number.min(-180).max(180)]);
export type LatLon = z.infer<typeof coordinates>;

export const summarySchema = record({
  exported_at: text,
  account: record({ objectId, display: text }),
  rides_total: number,
  rides_exported: number,
  rides_skipped: number,
  duplicates_total: number,
  duplicates_distance_km: number,
  duplicates_exported: flag,
  imported_total: number,
  imported_distance_km: number,
  routes_total: number,
  bikes_total: number,
  total_distance_km: number,
  total_points: number,
  bundle: text,
});
export type Summary = z.infer<typeof summarySchema>;

const purchaseSchema = record({
  purchaseType: text.optional(),
  premiumType: text.optional(),
  periodType: text.optional(),
  device: text.optional(),
  sandbox: flag.optional(),
  expiration: parseDate.optional(),
  recurringOrderId: text.optional(),
  purchaseId: text,
});
export type Purchase = z.infer<typeof purchaseSchema>;

export const accountSchema = record({
  objectId,
  username: text.optional(),
  usernameDisplay: text.optional(),
  email: text.optional(),
  emailVerified: flag.optional(),
  createdAt: text.optional(),
  updatedAt: text.optional(),
  language: text.optional(),
  registeredVia: text.optional(),
  birthYear: number.optional(),
  gender: text.optional(),
  isSubscriber: flag.optional(),
  newsletter: flag.optional(),
  hasApp: flag.optional(),
  lastTrial: parseDate.optional(),
  bikes: z.array(record({ className: text, objectId })).optional(),
  purchaseInfo: z.array(purchaseSchema).optional(),
});
export type Account = z.infer<typeof accountSchema>;

const bikeSchema = record({
  objectId,
  brand: text.optional(),
  model: text.optional(),
  nickName: text.optional(),
  type: text.optional(),
  color: text.optional(),
  buildYear: number.optional(),
  device: text.optional(),
  picture: record({ name: text, url: z.url({ protocol: /^https?$/ }) }).optional(),
  timeCreated: parseDate.optional(),
  createdAt: text.optional(),
  updatedAt: text.optional(),
});
export const bikesSchema = z.array(bikeSchema);
export type Bike = z.infer<typeof bikeSchema>;

const rideSchema = record({
  id: text,
  objectId,
  title: text,
  month: text,
  date: text.optional(),
  distance_km: number,
  gps_distance_km: number,
  duration: text,
  distanceM: number.optional(),
  durationSec: number.optional(),
  speedMaxKmh: number.optional(),
  speedAvgKmh: number.optional(),
  altitudeMax: number.optional(),
  altitudeMin: number.optional(),
  altitudeIncline: number.optional(),
  altitudeDecline: number.optional(),
  typeTrack: text.optional(),
  regionCode: text.optional(),
  device: text.optional(),
  nPoints: number,
  pointsFile: text.optional(),
  valid: flag,
  skipReason: text.optional(),
  bundleSkipReason: text.optional(),
  imported: flag,
  duplicateOf: text.optional(),
});
export const ridesSchema = z.array(rideSchema);
export type Ride = z.infer<typeof rideSchema>;

const routeSchema = record({
  objectId,
  name: text.optional(),
  distance_km: number.optional(),
  durationSec: number.optional(),
  duration: text.optional(),
  type: text.optional(),
  regionCode: text.optional(),
  date: text.optional(),
  start: coordinates.optional(),
  end: coordinates.optional(),
  viaPoints: z.array(coordinates),
  pointsUrl: text.optional(),
});
export const routesSchema = z.array(routeSchema);
export type Route = z.infer<typeof routeSchema>;

export const routePointsSchema = record({
  points: z.array(coordinates).min(2),
});
export type RoutePoints = z.infer<typeof routePointsSchema>;

const series = z.array(number).nullable();

export const ridePointsSchema = routePointsSchema.extend({
  altitudes: series,
  times: series,
  speeds: series,
}).refine(
  ({ points, altitudes, times, speeds }) =>
    [altitudes, times, speeds].every((values) => values === null || values.length === points.length),
  'Ride measurements must align with the GPS points',
);
export type RidePoints = z.infer<typeof ridePointsSchema>;
