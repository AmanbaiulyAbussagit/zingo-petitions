// node serve.mjs   then open http://127.0.0.1:8080/web/      (only this computer can open it)
//
// Serves the checking page and the two files it imports, and nothing else of this folder.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
/** The files the page needs. One folder level, no "..": no test, no Rust source, no other file is reachable. */
const SERVED = [
  /^web\/[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(html|css|mjs|json)$/,
  /^pkg\/namesig(_bg)?\.(js|wasm)$/,
  /^petition\.mjs$/,
];
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
};

/** The server, not yet listening. It answers only requests addressed to 127.0.0.1 or localhost on its own port. */
export function createApp() {
  const server = createServer(async (request, response) => {
    const send = (status, body, headers = {}) =>
      response
        .writeHead(status, {
          "content-type": "text/plain; charset=utf-8",
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer",
          "cache-control": "no-store",
          ...headers,
        })
        .end(request.method === "HEAD" ? undefined : body);

    // A page on another site can point a name of its own at 127.0.0.1 (DNS rebinding). Its requests then carry
    // that name in Host, and are refused here.
    const { port } = server.address();
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(request.headers.host))
      return send(421, `Open http://127.0.0.1:${port}/web/ instead.\n`);
    if (request.method !== "GET" && request.method !== "HEAD")
      return send(405, "Not allowed.\n", { allow: "GET, HEAD" });

    let path;
    try {
      path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    } catch {
      return send(400, "Bad address.\n");
    }
    if (path === "/") return send(302, "", { location: "/web/" });
    if (path.endsWith("/")) path += "index.html";
    const name = path.slice(1);
    if (!SERVED.some((rule) => rule.test(name)) || name.includes("..")) return send(404, "Not found.\n");
    try {
      const body = await readFile(join(ROOT, ...name.split("/")));
      return send(200, body, { "content-type": TYPES[extname(name)] });
    } catch {
      return send(404, "Not found.\n");
    }
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("PORT must be a number from 1 to 65535.");
    process.exit(2);
  }
  createApp().listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/web/`));
}
