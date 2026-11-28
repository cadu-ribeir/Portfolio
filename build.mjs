/**
 * Build estático para GitHub Pages: EJS -> HTML/CSS/JS puros em ./dist
 *
 * O que ele faz:
 *  1. Renderiza cada src/views/pages/**\/*.ejs DENTRO do layout (src/views/layouts/main.ejs),
 *     exatamente como o express-ejs-layouts faz em tempo de execução.
 *  2. Gera caminhos RELATIVOS para CSS/JS/imagens/links (helpers asset() e url()),
 *     então o site funciona em qualquer endereço:
 *       https://usuario.github.io/Portfolio/   (project page)
 *       https://usuario.github.io/             (user page)
 *       domínio próprio, ou abrindo dist/index.html direto no navegador.
 *  3. Copia src/public/** para a raiz de dist/ (css, js, assets...).
 *  4. Junta os @import locais do CSS em UM arquivo (menos requisições e sem
 *     cadeia de dependências que possa falhar) e versiona css/js com hash
 *     (css/main.css?v=ab12cd34), evitando CSS antigo preso em cache.
 *  5. Cria dist/.nojekyll e valida se todo arquivo local referenciado existe.
 */
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ejs from "ejs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.join(ROOT, "src");
const PAGES_DIR = path.join(SRC_DIR, "views", "pages");
const LAYOUT_FILE = path.join(SRC_DIR, "views", "layouts", "main.ejs");
const DATA_DIR = path.join(SRC_DIR, "data");
const PUBLIC_DIR = path.join(SRC_DIR, "public");
const DIST_DIR = path.join(ROOT, "dist");

const toPosix = (p) => p.split(path.sep).join("/");

/** Lê todo src/data/*.json -> { profile: {...}, site: {...} } */
function loadDataFiles(dir) {
  const data = {};
  if (!fs.existsSync(dir)) return data;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith(".json")) continue;
    const raw = fs.readFileSync(path.join(dir, file), "utf-8");
    try {
      data[path.basename(file, ".json")] = JSON.parse(raw);
    } catch (err) {
      throw new Error(`JSON inválido em src/data/${file}: ${err.message}`);
    }
  }
  return data;
}

/** Lista recursivamente os .ejs de pages/ (arquivos iniciados com "_" são ignorados). */
function getPageFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return getPageFiles(full);
    if (entry.isFile() && entry.name.endsWith(".ejs") && !entry.name.startsWith("_")) {
      return [full];
    }
    return [];
  });
}

/** pages/home.ejs -> index.html | pages/projetos.ejs -> projetos.html | pages/a/b.ejs -> a/b.html */
function getOutputPath(relPath) {
  const noExt = toPosix(relPath).replace(/\.ejs$/, "");
  const name = path.posix.basename(noExt);
  if (name === "home" || name === "index") {
    return path.posix.join(path.posix.dirname(noExt), "index.html");
  }
  return `${noExt}.html`;
}

/** Nome lógico da página (usado no menu ativo e no título): "home", "projetos"... */
function getPageName(relPath) {
  const name = path.basename(relPath, ".ejs");
  return name === "index" ? "home" : name;
}

/** Prefixo relativo até a raiz do dist a partir de um arquivo de saída: "" | "../" | "../../" */
function getRootPrefix(outRelPath) {
  const depth = path.posix.dirname(outRelPath).split("/").filter((s) => s && s !== ".").length;
  return "../".repeat(depth);
}

/** Hash curto do conteúdo de dist/<p> (só para .css e .js). */
const versionCache = new Map();
function versionOf(p) {
  if (!/\.(css|js)$/i.test(p)) return "";
  if (!versionCache.has(p)) {
    const file = path.join(DIST_DIR, p);
    versionCache.set(
      p,
      fs.existsSync(file)
        ? crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex").slice(0, 8)
        : ""
    );
  }
  const v = versionCache.get(p);
  return v ? `?v=${v}` : "";
}

function makeHelpers(outRelPath) {
  const prefix = getRootPrefix(outRelPath);
  return {
    // asset('css/main.css') -> "css/main.css?v=ab12cd34" ou "../css/main.css?v=ab12cd34"
    asset: (p = "") => {
      const clean = String(p).replace(/^\/+/, "");
      return prefix + clean + versionOf(clean);
    },
    // url('projetos') -> "projetos.html" | url() -> "index.html" (ou "./" na raiz)
    url: (p = "") => {
      const clean = String(p).replace(/^\/+|\.html$/g, "");
      return prefix + (clean ? `${clean}.html` : "index.html");
    },
  };
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

async function renderPages(data) {
  const files = getPageFiles(PAGES_DIR);
  if (files.length === 0) {
    throw new Error(`Nenhuma página .ejs encontrada em ${path.relative(ROOT, PAGES_DIR)}`);
  }

  const written = new Map();
  for (const file of files) {
    const rel = path.relative(PAGES_DIR, file);
    const outRel = getOutputPath(rel);
    if (written.has(outRel)) {
      throw new Error(`Conflito: "${rel}" e "${written.get(outRel)}" geram o mesmo arquivo (${outRel}).`);
    }
    written.set(outRel, rel);

    const pageName = getPageName(rel);
    const locals = {
      ...data,
      ...makeHelpers(outRel),
      activePage: pageName,
      title: data.site?.pages?.[pageName] ?? capitalize(pageName),
    };

    // 1) renderiza só o conteúdo da página
    const body = await ejs.renderFile(file, locals);
    // 2) injeta no layout (equivalente ao express-ejs-layouts)
    const html = await ejs.renderFile(LAYOUT_FILE, { ...locals, body });

    const outPath = path.join(DIST_DIR, outRel);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, html, "utf-8");
    console.log(`  página   ${rel} -> dist/${outRel}`);
  }
}

function copyPublic() {
  if (!fs.existsSync(PUBLIC_DIR)) {
    console.warn("  aviso: src/public não existe, nenhum CSS/JS/imagem copiado.");
    return;
  }
  fs.cpSync(PUBLIC_DIR, DIST_DIR, { recursive: true });
  console.log("  estático src/public/** -> dist/");
}

/* ---------- CSS: junta os @import locais em um único arquivo ---------- */

const IMPORT_RE = /@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?[^;]*;/gi;
const URL_RE = /url\(\s*(["']?)([^"')]+)\1\s*\)/gi;

/** Reescreve url(...) relativas para continuarem válidas depois que o CSS muda de pasta. */
function rewriteUrls(css, fromDir, toDir) {
  return css.replace(URL_RE, (full, quote, ref) => {
    if (EXTERNAL.test(ref.trim())) return full;
    const abs = path.resolve(fromDir, ref.trim());
    return `url(${quote}${toPosix(path.relative(toDir, abs))}${quote})`;
  });
}

function inlineImports(file, rootDir, remote, inlined, seen = new Set()) {
  if (seen.has(file)) return "";
  seen.add(file);
  const css = fs.readFileSync(file, "utf-8");

  return css.replace(IMPORT_RE, (full, ref) => {
    if (EXTERNAL.test(ref)) {
      remote.push(full.trim()); // @import remoto precisa ficar no topo do arquivo
      return "";
    }
    const target = path.resolve(path.dirname(file), ref);
    if (!fs.existsSync(target)) {
      console.warn(`  aviso: @import não encontrado: ${toPosix(path.relative(DIST_DIR, target))}`);
      return full;
    }
    inlined.add(target);
    const nested = inlineImports(target, rootDir, remote, inlined, seen);
    return `\n/* ${toPosix(path.relative(DIST_DIR, target))} */\n` + rewriteUrls(nested, path.dirname(target), rootDir);
  });
}

function bundleCss() {
  const entry = path.join(DIST_DIR, "css", "main.css");
  if (!fs.existsSync(entry)) return;

  const remote = [];
  const inlined = new Set();
  const body = inlineImports(entry, path.dirname(entry), remote, inlined);
  fs.writeFileSync(entry, [...new Set(remote), body].join("\n"), "utf-8");

  for (const file of inlined) fs.rmSync(file, { force: true });
  for (const dir of new Set([...inlined].map((f) => path.dirname(f)))) {
    if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  }
  console.log(`  css      main.css + ${inlined.size} @import(s) -> dist/css/main.css`);
}

/* ---------- Validação: todo arquivo local referenciado precisa existir ---------- */

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i; // http:, https:, mailto:, data:, //cdn, #ancora

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : [full];
  });
}

function checkReferences() {
  const problems = new Set();
  const patterns = {
    ".html": /\b(?:src|href)\s*=\s*["']([^"']+)["']/gi,
    ".css": /(?:@import\s+(?:url\(\s*)?|url\(\s*)["']?([^"')\s;]+)["']?/gi,
  };

  for (const file of walk(DIST_DIR)) {
    const regex = patterns[path.extname(file)];
    if (!regex) continue;
    const content = fs.readFileSync(file, "utf-8");

    for (const match of content.matchAll(regex)) {
      const ref = match[1].trim();
      if (!ref || EXTERNAL.test(ref)) continue;

      const clean = ref.split(/[?#]/)[0];
      if (!clean) continue;
      if (clean.startsWith("/")) {
        problems.add(`${toPosix(path.relative(DIST_DIR, file))}: "${ref}" começa com "/" e quebra em project pages (use caminho relativo)`);
        continue;
      }
      let target = path.resolve(path.dirname(file), clean);
      if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
        target = path.join(target, "index.html");
      }
      if (!fs.existsSync(target)) {
        problems.add(`${toPosix(path.relative(DIST_DIR, file))}: "${ref}" não encontrado`);
      }
    }
  }
  return [...problems];
}

async function build() {
  console.log("Iniciando build...");
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });

  const data = loadDataFiles(DATA_DIR);

  // Estáticos primeiro: o hash de versão dos css/js precisa existir antes de renderizar o HTML.
  copyPublic();
  bundleCss();
  await renderPages(data);

  // Impede o Jekyll do GitHub Pages de ignorar/alterar arquivos
  fs.writeFileSync(path.join(DIST_DIR, ".nojekyll"), "");

  const problems = checkReferences();
  if (problems.length) {
    console.warn(`\nAvisos (${problems.length}) - referências locais quebradas:`);
    for (const p of problems) console.warn(`  - ${p}`);
  }
  console.log("\nBuild concluído! Saída em ./dist");
}

build().catch((err) => {
  console.error("Erro no build:", err);
  process.exit(1);
});
