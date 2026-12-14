/**
 * Show your Calimoto account + a sample of your data, using the saved session.
 *
 *   node src/me.ts            # account summary
 *   node src/me.ts --json     # raw current-user object, without its tokens
 *   node src/me.ts --rides    # also list your 10 latest recorded rides
 */
import { CalimotoClient, type TrackRecord } from "./lib/client.ts";
import { formatDuration } from "./lib/ride.ts";
import { loadTokens } from "./lib/tokens.ts";

async function main() {
  const json = process.argv.includes("--json");
  const withRides = process.argv.includes("--rides");
  const client = new CalimotoClient({ sessionToken: loadTokens().sessionToken });

  const me = await client.me();
  if (json) {
    const { sessionToken, newsletterToken, ...shareable } = me;
    console.log(JSON.stringify(shareable, null, 2));
    return;
  }

  console.log("Account");
  console.log(`  id       : ${me.objectId}`);
  console.log(`  username : ${me.username}`);
  console.log(`  display  : ${me.usernameDisplay ?? "(none)"}`);
  console.log(`  email    : ${me.email ?? "(none)"}${me.emailVerified ? " ✓" : ""}`);
  for (const field of ["birthYear", "gender", "language", "bikes", "cars", "premium", "registeredVia"]) {
    if (field in me) console.log(`  ${field.padEnd(9)}: ${JSON.stringify(me[field])}`);
  }
  console.log(`  created  : ${me.createdAt ?? "?"}`);

  if (withRides) {
    const where = { userId: me.objectId };
    const [total, { results }] = await Promise.all([
      client.count("tblTracks", where),
      client.query<TrackRecord>("tblTracks", { where, order: "-timeCreated", limit: 10 }),
    ]);
    console.log(`\nLatest rides (${results.length} of ${total}):`);
    for (const ride of results) {
      const date = ride.timeCreated?.iso.slice(0, 10) ?? "no date";
      const km = ((ride.distance ?? 0) / 1000).toFixed(1).padStart(7);
      console.log(`  ${date}  ${km} km  ${formatDuration(ride.duration ?? 0)}  ${ride.name ?? ride.objectId}`);
    }
  }
}

main().catch((e) => {
  console.error("✗", e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
