// Serves the built renderer on loopback so e2e can open it inside the packaged Chef window.
// e2e refuses file: URLs, which is how the packaged window loads the same files.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../desktop/dist/renderer/", import.meta.url));
const port = Number(process.argv[2]);

if (!Number.isSafeInteger(port) || port <= 0) throw new Error("Usage: serve-renderer.mjs <port>");

const types = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

createServer(async (request, response) => {
  const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
  const file = path.join(root, pathname === "/" ? "index.html" : pathname);

  if (
    !file.startsWith(root) ||
    !(await stat(file).then(
      (entry) => entry.isFile(),
      () => false,
    ))
  ) {
    response.writeHead(404).end();

    return;
  }

  response.writeHead(200, {
    "content-type": types[path.extname(file)] ?? "application/octet-stream",
    "cache-control": "no-store",
  });

  createReadStream(file).pipe(response);
}).listen(port, "127.0.0.1");
