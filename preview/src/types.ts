export type LatLon = [lat: number, lon: number];

export interface ParseDate {
  __type: 'Date';
  iso: string;
}

export interface Summary {
  exported_at: string;
  account: { objectId: string; display: string };
  rides_total: number;
  rides_exported: number;
  rides_skipped: number;
  duplicates_total: number;
  duplicates_distance_km: number;
  duplicates_exported: boolean;
  imported_total: number;
  imported_distance_km: number;
  routes_total: number;
  bikes_total: number;
  total_distance_km: number;
  total_points: number;
  bundle: string;
}

export interface Purchase {
  purchaseType: string;
  premiumType: string;
  periodType: string;
  device: string;
  sandbox: boolean;
  expiration: ParseDate;
  recurringOrderId: string;
  purchaseId: string;
}

export interface Account {
  objectId: string;
  username: string;
  usernameDisplay: string;
  email: string;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
  language: string;
  registeredVia: string;
  birthYear: number;
  gender: string;
  isSubscriber: boolean;
  newsletter: boolean;
  hasApp: boolean;
  lastTrial?: ParseDate;
  bikes: { __type: 'Pointer'; className: string; objectId: string }[];
  purchaseInfo: Purchase[];
}

export interface Bike {
  objectId: string;
  brand: string;
  model: string;
  nickName: string;
  type: string;
  color: string;
  buildYear: number;
  device: string;
  picture?: { __type: 'File'; name: string; url: string };
  timeCreated: ParseDate;
  createdAt: string;
  updatedAt: string;
}

export interface Ride {
  id: string;
  objectId: string;
  title: string;
  month: string;
  date: string;
  distance_km: number;
  gps_distance_km: number;
  duration: string;
  distanceM: number;
  durationSec: number;
  speedMaxKmh: number;
  speedAvgKmh: number;
  altitudeMax?: number;
  altitudeMin?: number;
  altitudeIncline?: number;
  altitudeDecline?: number;
  typeTrack?: 'TRACKING' | 'NAVIGATION';
  regionCode: string;
  device: string;
  nPoints: number;
  pointsFile: string;
  valid: boolean;
  skipReason?: string;
  imported: boolean;
  duplicateOf?: string;
}

export interface Route {
  objectId: string;
  name: string;
  distance_km: number;
  durationSec: number;
  duration: string;
  type: string;
  regionCode: string;
  date: string;
  start: LatLon;
  end?: LatLon;
  viaPoints: LatLon[];
  pointsUrl: string;
}

export interface RoutePoints {
  name: string;
  points: LatLon[];
}

/** The arrays align with `points`; null when Calimoto stored none for the ride. */
export interface RidePoints extends RoutePoints {
  altitudes: number[] | null;
  /** Milliseconds since the start. */
  times: number[] | null;
  /** Metres per second. */
  speeds: number[] | null;
}
