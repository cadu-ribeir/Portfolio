/**
 * Servidor de pré-visualização do ./dist que imita o GitHub Pages
 * (site de projeto servido em /NOME-DO-REPOSITORIO/).
 *
 *   npm run preview                   -> http://localhost:4173/Portfolio/
 *   node scripts/preview.mjs --base=/ -> http://localhost:4173/
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const arg = process.argv.find((a) => a.startsWith("--base="));
let base = arg ? arg.slice(7) : "/Portfolio/";
if (!base.startsWith("/")) base = "/" + base;
if (!base.endsWith("/")) base += "/";
const PORT = process.env.PORT || 4173;

const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webp": "image/webp",
  ".woff2": "font/woff2", ".pdf": "application/pdf",
};

http.createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (!pathname.startsWith(base)) {
    res.writeHead(302, { Location: base }).end();
    return;
  }
  let file = path.join(DIST, decodeURIComponent(pathname.slice(base.length)));
  if (!file.startsWith(DIST)) return res.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");

  if (!fs.existsSync(file)) {
    const notFound = path.join(DIST, "404.html");
    res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
    res.end(fs.existsSync(notFound) ? fs.readFileSync(notFound) : "404 - Não encontrado");
    console.log("404", pathname);
    return;
  }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Preview: http://localhost:${PORT}${base}`));
