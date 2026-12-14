/** Calimoto API client, for use with your own account. */

/** Production server, and the keys that identify the Calimoto app. */
export const PARSE_SERVER = "https://parse-server.prod.calimoto.com/parse";
export const PARSE_APP_ID = "E5wspJcHRFQpuyh7f6dsDvo69p75sq3gExyBMl8X";
export const PARSE_CLIENT_KEY = "5xo5HmdZ33bL9FEAhjZxakv8Sfbm2MV7JgNghxgr";

export interface ParseUser {
  objectId: string;
  username: string;
  email?: string;
  sessionToken: string;
  usernameDisplay?: string;
  emailVerified?: boolean;
  createdAt?: string;
  updatedAt?: string;
  [k: string]: unknown;
}

export interface ParseFileRef {
  __type: "File";
  name: string;
  url: string;
}

export interface ParseDate {
  __type: "Date";
  iso: string;
}

/**
 * A recorded ride (`tblTracks`). `userId`/`creatorId` are plain strings (the owner's
 * `objectId`), not pointers. `distance` is metres, `duration` seconds, speeds m/s,
 * altitudes metres. Geometry lives in the `points` File (`{points:[[lat,lon],…]}`);
 * `altitudes`, `dates` (ms since the start) and `speeds` align with it index for index.
 */
export interface TrackRecord {
  objectId: string;
  name?: string;
  distance?: number;
  duration?: number;
  speedMax?: number;
  speedAverage?: number;
  altitudeMax?: number;
  altitudeMin?: number;
  altitudeIncline?: number;
  altitudeDecline?: number;
  typeTrack?: string;
  regionCode?: string;
  regionCodes?: string[];
  ratingRoadCondition?: number;
  device?: string;
  language?: string;
  userId?: string;
  creatorId?: string;
  points?: ParseFileRef;
  speeds?: ParseFileRef;
  dates?: ParseFileRef;
  altitudes?: ParseFileRef;
  image?: ParseFileRef;
  timeCreated?: ParseDate;
  createdAt?: string;
  updatedAt?: string;
  [k: string]: unknown;
}

/** A planned route (`tblRoutes`). `distance` metres, `duration` seconds. */
export interface RouteRecord {
  objectId: string;
  name?: string;
  distance?: number;
  duration?: number;
  type?: string;
  regionCode?: string;
  startLat?: number;
  startLon?: number;
  endLat?: number;
  endLon?: number;
  startInfo?: unknown;
  endInfo?: unknown;
  viaPoints?: unknown;
  calimeter?: unknown;
  points?: ParseFileRef;
  device?: string;
  userId?: string;
  creatorId?: string;
  timeCreated?: ParseDate;
  createdAt?: string;
  updatedAt?: string;
  [k: string]: unknown;
}

/** A bike (`tblBikes`). Referenced by the user's `bikes` pointer array. */
export interface BikeRecord {
  objectId: string;
  brand?: string;
  model?: string;
  nickName?: string;
  type?: string;
  color?: string;
  buildYear?: number;
  picture?: ParseFileRef;
  device?: string;
  userId?: string;
  creatorId?: string;
  timeCreated?: ParseDate;
  createdAt?: string;
  updatedAt?: string;
  [k: string]: unknown;
}

/** The per-point `File` columns of a track. Each body is `{ [column]: number[] }`. */
export type TrackSeriesColumn = "altitudes" | "dates" | "speeds";

export class CalimotoApiError extends Error {
  status: number;
  code?: number;
  body: unknown;
  constructor(status: number, body: unknown, message: string) {
    super(message);
    this.name = "CalimotoApiError";
    this.status = status;
    this.body = body;
    if (body && typeof body === "object" && "code" in body) {
      // Parse error bodies carry a numeric `code`; it is passed through unchecked.
      this.code = (body as { code?: number }).code;
    }
  }
}

const READ_ATTEMPTS = 4;
const REQUEST_TIMEOUT_MS = 30_000;

/** Worth retrying: network failures, timeouts, truncated bodies, rate limits and server errors. */
export function isTransient(error: unknown): boolean {
  return !(error instanceof CalimotoApiError) || error.status === 429 || error.status >= 500;
}

export interface ClientOptions {
  server?: string;
  sessionToken?: string | null;
  fetchImpl?: typeof fetch;
  /** Delay before the first retry of a read; doubles on each further retry. */
  retryDelayMs?: number;
}

export class CalimotoClient {
  readonly server: string;
  private sessionToken: string | null;
  private fetchImpl: typeof fetch;
  private retryDelayMs: number;

  constructor(opts: ClientOptions = {}) {
    this.server = (opts.server ?? PARSE_SERVER).replace(/\/$/, "");
    this.sessionToken = opts.sessionToken ?? null;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.retryDelayMs = opts.retryDelayMs ?? 500;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    const headers: Record<string, string> = {
      "X-Parse-Application-Id": PARSE_APP_ID,
      "X-Parse-Client-Key": PARSE_CLIENT_KEY,
      Accept: "application/json",
      ...extra,
    };
    if (this.sessionToken) headers["X-Parse-Session-Token"] = this.sessionToken;
    return headers;
  }

  private async parse<T>(res: Response): Promise<T> {
    const text = await res.text();
    let body: unknown = undefined;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch (cause) {
        if (res.ok) throw new Error(`Response is not valid JSON: ${res.url}`, { cause });
        body = text;
      }
    }
    if (!res.ok) {
      const message =
        (body && typeof body === "object" && "error" in body && body.error) ||
        `HTTP ${res.status}`;
      throw new CalimotoApiError(res.status, body, String(message));
    }
    return body as T;
  }

  /** GET with a timeout, retrying transient failures. Writes are never retried. */
  private async get<T>(url: string, headers?: Record<string, string>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await this.fetchImpl(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
        return await this.parse<T>(res);
      } catch (error) {
        if (attempt === READ_ATTEMPTS || !isTransient(error)) throw error;
        await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs * 2 ** (attempt - 1)));
      }
    }
  }

  /** Stores the session token on the client. Calimoto accounts use the email as the Parse username. */
  async login(email: string, password: string): Promise<ParseUser> {
    const res = await this.fetchImpl(`${this.server}/login`, {
      method: "POST",
      headers: this.headers({
        "Content-Type": "application/json",
        "X-Parse-Revocable-Session": "1",
      }),
      body: JSON.stringify({ username: email, password }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const user = await this.parse<ParseUser>(res);
    if (user.sessionToken) this.sessionToken = user.sessionToken;
    return user;
  }

  async me(): Promise<ParseUser> {
    if (!this.sessionToken) throw new Error("Not logged in (no session token).");
    return this.get<ParseUser>(`${this.server}/users/me`, this.headers());
  }

  async query<T = unknown>(
    className: string,
    opts: { where?: unknown; limit?: number; skip?: number; order?: string; include?: string; keys?: string } = {},
  ): Promise<{ results: T[] }> {
    const params = new URLSearchParams();
    if (opts.where) params.set("where", JSON.stringify(opts.where));
    if (opts.limit != null) params.set("limit", String(opts.limit));
    if (opts.skip != null) params.set("skip", String(opts.skip));
    if (opts.order) params.set("order", opts.order);
    if (opts.include) params.set("include", opts.include);
    if (opts.keys) params.set("keys", opts.keys);
    return this.get(`${this.server}/classes/${encodeURIComponent(className)}?${params}`, this.headers());
  }

  async callFunction<T = unknown>(name: string, params: Record<string, unknown> = {}): Promise<T> {
    const res = await this.fetchImpl(`${this.server}/functions/${encodeURIComponent(name)}`, {
      method: "POST",
      headers: this.headers({ "Content-Type": "application/json" }),
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const body = await this.parse<{ result: T }>(res);
    return body.result;
  }

  async count(className: string, where?: unknown): Promise<number> {
    const params = new URLSearchParams({ count: "1", limit: "0" });
    if (where) params.set("where", JSON.stringify(where));
    const body = await this.get<{ count: number }>(
      `${this.server}/classes/${encodeURIComponent(className)}?${params}`,
      this.headers(),
    );
    return body.count;
  }

  /**
   * Query every matching row, paging with skip until the class is exhausted.
   * Order defaults to `createdAt`. `objectId` breaks ties, so rows that share a
   * sort value can't be repeated or lost across a page boundary.
   */
  async queryAll<T = unknown>(
    className: string,
    opts: { where?: unknown; order?: string; include?: string; keys?: string; pageSize?: number } = {},
  ): Promise<T[]> {
    const { pageSize = 100, order = "createdAt", ...rest } = opts;
    const rows: T[] = [];
    for (let skip = 0; ; skip += pageSize) {
      const page = await this.query<T>(className, { ...rest, order: `${order},objectId`, limit: pageSize, skip });
      rows.push(...page.results);
      if (page.results.length < pageSize) return rows;
    }
  }

  async getRides(
    userId: string,
    opts: { order?: string; keys?: string } = {},
  ): Promise<TrackRecord[]> {
    return this.queryAll<TrackRecord>("tblTracks", {
      where: { userId },
      order: opts.order ?? "timeCreated",
      keys: opts.keys,
    });
  }

  async getRoutes(
    userId: string,
    opts: { order?: string; keys?: string } = {},
  ): Promise<RouteRecord[]> {
    return this.queryAll<RouteRecord>("tblRoutes", {
      where: { userId },
      order: opts.order ?? "timeCreated",
      keys: opts.keys,
    });
  }

  /**
   * Fetch bikes by objectId. Pass the ids from the user's `bikes` pointer array
   * (`me().bikes`); an unfiltered `tblBikes` query hides other fields via ACL.
   */
  async getBikes(objectIds: string[]): Promise<BikeRecord[]> {
    const where = { objectId: { $in: objectIds } };
    const bikes = await this.queryAll<BikeRecord>("tblBikes", { where });
    const byId = new Map(bikes.map((b) => [b.objectId, b]));
    return objectIds.map((id) => byId.get(id)).filter((b): b is BikeRecord => b != null);
  }

  /** Parse `File` objects are public S3 URLs and need no Parse headers. */
  async fetchFile<T = unknown>(ref: ParseFileRef | string): Promise<T> {
    return this.get<T>(typeof ref === "string" ? ref : ref.url);
  }

  /** Decode a ride's or route's `points` File into `[lat, lon]` pairs; empty if the body has none. */
  async getPoints(record: { points?: ParseFileRef }): Promise<[number, number][]> {
    if (!record.points) throw new Error("Record has no points File.");
    const body = await this.fetchFile<{ points?: [number, number][] }>(record.points);
    return body.points ?? [];
  }

  /** Decode one of a track's per-point Files; null when the track doesn't have it. */
  async getTrackSeries(track: TrackRecord, column: TrackSeriesColumn): Promise<number[] | null> {
    const ref = track[column];
    if (!ref) return null;
    const body = await this.fetchFile<Partial<Record<TrackSeriesColumn, number[]>>>(ref);
    return body[column] ?? null;
  }
}
