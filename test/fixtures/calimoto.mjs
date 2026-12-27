const session = process.env.FIXTURE_SESSION;
const updatedElevation = session !== "initial";
const interrupted = session === "interrupted";

function file(name) {
  return { __type: "File", name, url: `https://files.test/${name}` };
}

globalThis.fetch = async (input) => {
  const { pathname } = new URL(input);
  const endpoint = pathname.split("/").at(-1);
  switch (endpoint) {
    case "login":
      return Response.json({ objectId: "user", username: "Rider", sessionToken: "test-session" });
    case "me":
      return Response.json({
        objectId: "user",
        username: interrupted ? "Unpublished name" : updatedElevation ? "New name" : "Rider",
      });
    case "tblRoutes":
      return Response.json({ results: [] });
    case "tblTracks":
      return Response.json({
        results: [
          {
            objectId: "hill",
            name: "Hill loop",
            createdAt: "2026-07-12T10:00:00Z",
            distance: 5000,
            points: file(interrupted ? "points-missing" : "points"),
            altitudes: file(updatedElevation ? "elevation-corrected" : "elevation"),
          },
          { objectId: "no-geometry", name: "No geometry", createdAt: "2026-07-13T10:00:00Z" },
        ],
      });
    case "points":
      return Response.json({ points: [[52, 4], [52.01, 4]] });
    case "points-missing":
      return Response.json({ error: "Storage unavailable" }, { status: 503 });
    case "elevation":
      return Response.json({ altitudes: [120, 130] });
    case "elevation-corrected":
      return Response.json({ altitudes: [140, 150] });
    default:
      throw new Error(`Unexpected fixture request: ${pathname}`);
  }
};
