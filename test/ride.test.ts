import assert from "node:assert/strict";
import { test } from "node:test";
import { findDuplicates, formatDuration, haversineKm, slug, toGpx, usableSeries, validPoints } from "../src/lib/ride.ts";

const noSeries = { altitudes: null, times: null, speeds: null };

test("haversineKm measures one degree of latitude", () => {
  assert.ok(Math.abs(haversineKm([[52, 5], [53, 5]]) - 111.19) < 0.01);
});

test("validPoints rejects short, malformed and out-of-range tracks", () => {
  assert.equal(validPoints([[52, 5], [52.1, 5]]), true);
  assert.equal(validPoints([[52, 5]]), false);
  assert.equal(validPoints([[52, 5], [52]]), false);
  assert.equal(validPoints([[52, 5], [null, 5]]), false);
  assert.equal(validPoints([[52, 5], [89, 5]]), false);
  assert.equal(validPoints(undefined), false);
});

test("usableSeries rejects misaligned, incomplete and all-zero arrays", () => {
  assert.equal(usableSeries([0, 3], 2), true);
  assert.equal(usableSeries([0, 0], 2), false);
  assert.equal(usableSeries([1], 2), false);
  assert.equal(usableSeries([1, NaN], 2), false);
  assert.equal(usableSeries(null, 2), false);
});

test("formatDuration rounds to minutes and carries into hours", () => {
  assert.equal(formatDuration(3599), "01:00 h");
  assert.equal(formatDuration(0), "00:00 h");
});

test("slug strips accents and never returns an empty name", () => {
  assert.equal(slug("Çafé / Zürich!"), "cafe-zurich");
  assert.equal(slug("🏍"), "ride");
});

test("toGpx writes elevation and absolute time per point", () => {
  const gpx = toGpx("A & B", "2026-04-30T15:17:54.044Z", [[52, 5], [52.1, 5]], {
    altitudes: [3, -1],
    times: [0, 1500],
    speeds: null,
  });
  assert.match(gpx, /<name>A &amp; B<\/name>/);
  assert.match(gpx, /<trkpt lat="52.1" lon="5"><ele>-1<\/ele><time>2026-04-30T15:17:55.544Z<\/time>/);
});

test("toGpx leaves out what the ride doesn't have", () => {
  const points: [number, number][] = [[52, 5], [52.1, 5]];
  assert.doesNotMatch(toGpx("x", "2026-04-30T15:17:54.044Z", points, noSeries), /<ele>|<trkpt[^>]*><time>/);
  assert.doesNotMatch(toGpx("x", undefined, points, { ...noSeries, times: [0, 1] }), /<time>/);
});

test("findDuplicates keeps the copy with the most points", () => {
  const ride = (objectId: string, date: string | undefined, nPoints: number) => ({ objectId, date, nPoints });
  const duplicates = findDuplicates([
    ride("short", "2025-01-28T08:02:07.045Z", 597),
    ride("full", "2025-01-28T08:02:07.045Z", 641),
    ride("tie", "2025-01-28T08:02:07.045Z", 641),
    ride("other", "2025-01-28T08:02:07.046Z", 641),
    ride("undated-1", undefined, 5),
    ride("undated-2", undefined, 5),
  ]);
  assert.deepEqual([...duplicates], [["short", "full"], ["tie", "full"]]);
});
