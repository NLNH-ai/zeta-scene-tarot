import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
};
createServer(async (req, res) => {
  const file = req.url === "/" ? "demo.html" : req.url.slice(1);
  if (file === "favicon.ico") {
    res.writeHead(204).end();
    return;
  }
  if (
    req.method !== "GET" ||
    !/^(?:(?:art|icons)\/)?[a-z0-9-]+\.(?:html|css|js|svg|png|webp)$/.test(file)
  ) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(
      new URL("../extension/" + file, import.meta.url),
    );
    res.writeHead(200, {
      "Content-Type": types[extname(file)],
      "Content-Security-Policy":
        "default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'",
      "Cache-Control": "no-store",
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(4178, "127.0.0.1", () =>
  console.log("다음 한 장 연습방  http://127.0.0.1:4178/"),
);
