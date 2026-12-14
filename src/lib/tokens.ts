import { readFileSync } from "node:fs";

const TOKENS_PATH = new URL("../../tokens.json", import.meta.url);

export function loadTokens(): { sessionToken: string } {
  let text: string;
  try {
    text = readFileSync(TOKENS_PATH, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new Error("No tokens.json — run `npm run login` first.");
    }
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch {
    // The parser's own message quotes the file, which could print the session token.
    throw new Error("tokens.json is not valid JSON — run `npm run login` again.");
  }
}
