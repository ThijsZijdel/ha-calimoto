import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";

function checkout(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "calimoto-export-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(new URL("../src", import.meta.url), join(dir, "src"), { recursive: true });
  const replyWithFixture = new URL("./fixtures/calimoto.mjs", import.meta.url);

  return {
    dir,
    run(command: "login" | "download", session: string, ...args: string[]) {
      return spawnSync(process.execPath, ["--import", replyWithFixture.href, `src/${command}.ts`, ...args], {
        cwd: dir,
        env: { ...process.env, CALIMOTO_PASSWORD: "test-password", FIXTURE_SESSION: session },
        encoding: "utf8",
        timeout: 15_000,
      });
    },
  };
}

test("login saves the token with owner-only permissions", { skip: process.platform === "win32" }, (t) => {
  const { dir, run } = checkout(t);
  const path = join(dir, "tokens.json");

  for (const existing of [false, true]) {
    if (existing) {
      rmSync(path);
      writeFileSync(path, '{"sessionToken":"old"}', { mode: 0o644 });
    }
    const login = run("login", "initial", "rider@example.com");
    assert.equal(login.status, 0, login.stderr);
    assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { sessionToken: "test-session" });
    assert.equal(statSync(path).mode & 0o777, 0o600);
  }
});

test("export refreshes elevation and keeps the last snapshot when a rerun fails", (t) => {
  const { dir, run } = checkout(t);
  writeFileSync(join(dir, "tokens.json"), '{"sessionToken":"test-session"}');
  const gpxDir = join(dir, "out", "gpx");
  const accountPath = join(dir, "out", "data", "account.json");
  const summaryPath = join(dir, "out", "data", "summary.json");

  const first = run("download", "initial");
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(readdirSync(gpxDir), ["001_hill-loop.gpx"]);
  const gpxPath = join(gpxDir, "001_hill-loop.gpx");
  assert.match(readFileSync(gpxPath, "utf8"), /<ele>120<\/ele>/);

  const corrected = run("download", "new-elevation");
  assert.equal(corrected.status, 0, corrected.stderr);
  assert.match(readFileSync(gpxPath, "utf8"), /<ele>140<\/ele>/);
  const account = readFileSync(accountPath, "utf8");
  const summary = readFileSync(summaryPath, "utf8");
  assert.equal(JSON.parse(account).username, "New name");
  const { rides_exported, rides_skipped, rides_bundled } = JSON.parse(summary);
  assert.deepEqual([rides_exported, rides_skipped, rides_bundled], [1, 1, 0]);

  const interrupted = run("download", "interrupted");
  assert.equal(interrupted.status, 1, interrupted.stderr);
  assert.equal(readFileSync(accountPath, "utf8"), account);
  assert.equal(readFileSync(summaryPath, "utf8"), summary);
  assert.match(readFileSync(gpxPath, "utf8"), /<ele>140<\/ele>/);
});
