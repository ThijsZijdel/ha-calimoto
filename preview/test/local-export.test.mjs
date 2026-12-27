import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { build, dev } from "astro";

test("the local preview serves exports without copying them into builds", async (t) => {
  const checkout = await mkdtemp(join(tmpdir(), "calimoto-preview-"));
  const cwd = process.cwd();
  const exportDir = process.env.CALIMOTO_EXPORT_DIR;
  delete process.env.CALIMOTO_EXPORT_DIR;
  t.after(async () => {
    process.chdir(cwd);
    if (exportDir !== undefined) process.env.CALIMOTO_EXPORT_DIR = exportDir;
    await rm(checkout, { recursive: true, force: true });
  });
  const root = join(checkout, "preview");
  await mkdir(root);
  for (const name of ["astro.config.mjs", "package.json", "src", "tsconfig.json"]) {
    await cp(new URL(`../${name}`, import.meta.url), join(root, name), { recursive: true });
  }
  await cp(new URL("../../src", import.meta.url), join(checkout, "src"), { recursive: true });
  await symlink(new URL("../node_modules", import.meta.url), join(root, "node_modules"), "junction");
  const exports = join(checkout, "out", "data");
  const account = { objectId: "test-user", username: "Synthetic Rider" };
  await mkdir(exports, { recursive: true });
  await writeFile(join(exports, "account.json"), JSON.stringify(account));

  process.chdir(root);
  const server = await dev({ logLevel: "silent", server: { host: "127.0.0.1", port: 0 } });
  try {
    const url = `http://127.0.0.1:${server.address.port}/data`;
    const response = await fetch(`${url}/account.json`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), account);
    const missing = await fetch(`${url}/summary.json`);
    assert.equal(missing.status, 404);
    assert.match(await missing.text(), /npm run download/);
  } finally {
    await server.stop();
  }

  await mkdir(join(root, "public"));
  await symlink(exports, join(root, "public", "data"), "junction");
  await build({ logLevel: "silent" });
  const files = await readdir(join(root, "dist"));
  assert.ok(files.includes("index.html"));
  assert.ok(!files.includes("data"), "a legacy data symlink must never enter a static build");
});
