import assert from "node:assert/strict";
import { test } from "node:test";
import { formatDateTime, MISSING } from "../src/lib/format.ts";
import { accountSchema, bikesSchema, ridePointsSchema, routePointsSchema, routesSchema } from "../src/types.ts";

test("older exports can omit account and bike metadata", () => {
  const account = { objectId: "ortiz", username: "Rider" };
  const garage = [{ objectId: "roadster", model: "Roadster" }];
  assert.deepEqual(accountSchema.parse(account), account);
  assert.deepEqual(bikesSchema.parse(garage), garage);
  assert.equal(formatDateTime("unknown recording date"), MISSING);
});

test("a route record can lack endpoints, but map lines need valid points", () => {
  const route = { objectId: "coast", viaPoints: [[52, 4]] };
  assert.deepEqual(routesSchema.parse([route]), [route]);
  assert.equal(routePointsSchema.safeParse({ points: [[52, 4]] }).success, false);
  assert.equal(routePointsSchema.safeParse({ points: [[52, 4], [91, 4]] }).success, false);

  const points = { points: [[52, 4], [52.01, 4]], altitudes: [120, 130], times: null, speeds: null };
  assert.deepEqual(ridePointsSchema.parse(points), points);
  assert.equal(ridePointsSchema.safeParse({ ...points, altitudes: [120] }).success, false);
});
