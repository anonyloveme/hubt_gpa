#!/usr/bin/env node
/* =============================================================
   make-cf-dist.mjs — đóng gói bản tĩnh + Pages Function để deploy Cloudflare
   Kết quả: cf-dist/
     index.html
     assets/…        (app + data.js)
     functions/api/login.js
     _headers        (cache cho assets)
   Chạy: node tools/make-cf-dist.mjs
   Deploy: npx wrangler pages deploy cf-dist --project-name hubt-gpa
   ============================================================= */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, "cf-dist");

function copyFile(rel) {
  const src = path.join(ROOT, rel);
  const dest = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}
function copyDir(rel) {
  const src = path.join(ROOT, rel);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const r = path.join(rel, entry.name);
    if (entry.isDirectory()) copyDir(r);
    else copyFile(r);
  }
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

copyFile("index.html");
copyDir("assets");
copyDir("functions");

fs.writeFileSync(path.join(OUT, "_headers"), [
  "/assets/*",
  "  Cache-Control: public, max-age=3600",
  "/*",
  "  X-Content-Type-Options: nosniff",
  "  Referrer-Policy: same-origin",
  "",
].join("\n"));

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk(OUT);
const size = files.reduce((s, f) => s + fs.statSync(f).size, 0);
console.log("Đã tạo cf-dist: " + files.length + " file, " + (size / 1024).toFixed(0) + " KB");
files.forEach((f) => console.log("  " + path.relative(OUT, f)));
