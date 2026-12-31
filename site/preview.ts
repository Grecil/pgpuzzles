// Serves dist/ the way a static host does. Usage: bun run preview
import path from "node:path";
const DIST = path.resolve(import.meta.dir, "../dist");
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.PORT ?? 4173),
  async fetch(req) {
    const file = path.join(DIST, decodeURIComponent(new URL(req.url).pathname));
    if (file !== DIST && !file.startsWith(DIST + path.sep)) return new Response("Not found", { status: 404 });
    for (const f of [file, path.join(file, "index.html")]) {
      const b = Bun.file(f);
      if (await b.exists()) return new Response(b, { headers: { "cache-control": "no-store" } });
    }
    return new Response(Bun.file(path.join(DIST, "404.html")), { status: 404, headers: { "cache-control": "no-store" } });
  },
});
console.log(`PGPuzzles is at ${server.url}`);
