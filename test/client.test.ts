import assert from "node:assert/strict";
import { test } from "node:test";
import { CalimotoApiError, CalimotoClient } from "../src/lib/client.ts";

type Reply = Response | Error;

function clientWith(replies: Reply[]) {
  const urls: URL[] = [];
  const client = new CalimotoClient({
    server: "https://parse.test/parse",
    sessionToken: "test-session",
    retryDelayMs: 0,
    fetchImpl: async (input) => {
      urls.push(new URL(String(input)));
      const reply = replies.shift();
      if (!reply) throw new Error("unexpected request");
      if (reply instanceof Error) throw reply;
      return reply;
    },
  });
  return { client, urls };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

test("reads survive a dropped connection, a server error and a truncated body", async () => {
  const { client, urls } = clientWith([
    new TypeError("fetch failed"),
    json({ error: "busy" }, 503),
    new Response('{"points":[[52,'),
    json({ points: [[52, 5]] }),
  ]);
  const points = await client.getPoints({ points: { __type: "File", name: "a", url: "https://files.test/a" } });
  assert.deepEqual(points, [[52, 5]]);
  assert.equal(urls.length, 4);
});

test("reads give up after four attempts", async () => {
  const { client, urls } = clientWith(Array.from({ length: 5 }, () => json({}, 500)));
  await assert.rejects(client.me(), CalimotoApiError);
  assert.equal(urls.length, 4);
});

test("an invalid session fails at once", async () => {
  const { client, urls } = clientWith([json({ code: 209, error: "Invalid session token" }, 400)]);
  await assert.rejects(client.me(), { code: 209, message: "Invalid session token" });
  assert.equal(urls.length, 1);
});

test("cloud function calls are never retried", async () => {
  const { client, urls } = clientWith([json({}, 503)]);
  await assert.rejects(client.callFunction("anything"), CalimotoApiError);
  assert.equal(urls.length, 1);
});

test("queryAll pages to the end with a stable order", async () => {
  const { client, urls } = clientWith([json({ results: [1, 2] }), json({ results: [3] })]);
  assert.deepEqual(await client.queryAll("tblTracks", { order: "timeCreated", pageSize: 2 }), [1, 2, 3]);
  assert.deepEqual(urls.map((url) => url.searchParams.get("skip")), ["0", "2"]);
  assert.equal(urls[0].searchParams.get("order"), "timeCreated,objectId");
});
