import { randomUUID } from "node:crypto";
import { closeSync, fchmodSync, fstatSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

const TOKENS_PATH = new URL("../../tokens.json", import.meta.url);

export function saveTokens(sessionToken: string): void {
  const temporary = new URL(`../../.tokens-${randomUUID()}.tmp`, import.meta.url);
  try {
    writeFileSync(temporary, JSON.stringify({ sessionToken }, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    renameSync(temporary, TOKENS_PATH);
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function loadTokens(): { sessionToken: string } {
  let fd: number;
  try {
    fd = openSync(TOKENS_PATH, "r");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new Error("No tokens.json — run `npm run login` first.");
    }
    throw error;
  }
  let saved: unknown;
  try {
    if (process.platform !== "win32" && (fstatSync(fd).mode & 0o077) !== 0) fchmodSync(fd, 0o600);
    const text = readFileSync(fd, "utf8");
    try {
      saved = JSON.parse(text);
    } catch {
      // The parser's own message can quote the session token.
      throw new Error("tokens.json is not valid JSON — run `npm run login` again.");
    }
  } finally {
    closeSync(fd);
  }
  if (!saved || typeof saved !== "object" || !("sessionToken" in saved) ||
      typeof saved.sessionToken !== "string" || !saved.sessionToken.trim()) {
    throw new Error("tokens.json has no session token — run `npm run login` again.");
  }
  return { sessionToken: saved.sessionToken };
}
