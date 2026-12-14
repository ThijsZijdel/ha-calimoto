/**
 * Calimoto login CLI.
 *
 *   node src/login.ts                      # prompts for email, then password (masked)
 *   node src/login.ts you@example.com      # email as arg, prompts password
 *   CALIMOTO_PASSWORD=… node src/login.ts you@example.com   # fully non-interactive
 *
 * The password is never stored. On success the session token and account are
 * written to ./tokens.json (gitignored).
 */
import { stdin, stdout, env, argv } from "node:process";
import { emitKeypressEvents } from "node:readline";
import { writeFileSync } from "node:fs";
import { CalimotoClient, CalimotoApiError } from "./lib/client.ts";

const TOKENS_PATH = new URL("../tokens.json", import.meta.url);

/** Reads one line in raw mode, so that hidden input can be echoed as "*". */
function prompt(label: string, hidden = false): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!stdin.isTTY) {
      reject(new Error("stdin is not a TTY — pass email as an arg and set CALIMOTO_PASSWORD."));
      return;
    }
    stdout.write(label);
    emitKeypressEvents(stdin);
    stdin.setRawMode(true);
    stdin.resume();
    let value = "";
    const done = (settle: () => void) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("keypress", onKey);
      stdout.write("\n");
      settle();
    };
    const onKey = (ch: string | undefined, key: { name?: string; ctrl?: boolean; meta?: boolean }) => {
      if (key.name === "return" || key.name === "enter") {
        done(() => resolve(value));
      } else if (key.ctrl && key.name === "c") {
        done(() => process.exit(1));
      } else if (key.name === "backspace" || key.name === "delete") {
        if (value.length) {
          value = value.slice(0, -1);
          if (!hidden) stdout.write("\b \b");
        }
      } else if (ch && !key.ctrl && !key.meta) {
        value += ch;
        stdout.write(hidden ? "*" : ch);
      }
    };
    stdin.on("keypress", onKey);
  });
}

async function main() {
  const email = (argv[2] ?? (await prompt("Calimoto email: "))).trim();
  if (!email) throw new Error("No email given.");

  const password = env.CALIMOTO_PASSWORD ?? (await prompt("Password: ", true));
  if (!password) throw new Error("No password given.");

  const client = new CalimotoClient();
  console.log(`\nLogging in as ${email} …`);
  const user = await client.login(email, password);

  writeFileSync(
    TOKENS_PATH,
    JSON.stringify(
      {
        sessionToken: user.sessionToken,
        objectId: user.objectId,
        username: user.username,
        email: user.email,
      },
      null,
      2,
    ),
  );

  console.log("\n✓ Logged in.");
  console.log(`  account : ${user.email ?? user.username} (${user.objectId})`);
  console.log(`  display : ${user.usernameDisplay ?? "(none)"}`);
  console.log(`  token   : saved to ${TOKENS_PATH.pathname}`);
  console.log("\nNext: npm run me -- --rides");
}

main().catch((e) => {
  if (e instanceof CalimotoApiError) {
    console.error(`\n✗ Login failed (HTTP ${e.status}, Parse code ${e.code ?? "?"}): ${e.message}`);
    if (e.code === 101) {
      console.error("  Code 101 = invalid username/password. If the password is right,");
      console.error("  the account's login username may differ from your email.");
    }
    if (e.body) console.error("  body:", JSON.stringify(e.body));
  } else {
    console.error("\n✗", e instanceof Error ? e.message : e);
  }
  process.exitCode = 1;
});
