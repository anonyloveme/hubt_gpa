#!/usr/bin/env node
/* =============================================================
   server.mjs — Máy chủ nội bộ cho HUBT GPA
   - Phục vụ giao diện tĩnh (index.html, assets/…)
   - POST /api/login   : đăng nhập hộ tinchi.hubt.edu.vn rồi tải trang điểm
   - GET  /api/debug/last : log chẩn đoán 10 lần đăng nhập gần nhất
   Không lưu mật khẩu, không ghi mật khẩu vào log.
   Chạy:  node server.mjs        (mặc định http://127.0.0.1:5173)
   ============================================================= */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || "127.0.0.1";

const HUBT_ORIGIN = process.env.HUBT_ORIGIN || "https://tinchi.hubt.edu.vn";
const LOGIN_URL = process.env.HUBT_LOGIN_URL || HUBT_ORIGIN + "/";
const GRADES_URL = process.env.HUBT_GRADES_URL || HUBT_ORIGIN + "/KetQuaHocTap.aspx";
const GRADES_FALLBACK = ["/KetQuaHocTap.aspx", "/Diem.aspx", "/XemDiem.aspx"];
const CURRICULUM_URL = process.env.HUBT_CTDT_URL || HUBT_ORIGIN + "/ChuongTrinhDaoTaoSinhVien.aspx";

const LOG_DIR = path.join(ROOT, "logs");
const LOG_FILE = path.join(LOG_DIR, "login-debug.log");
fs.mkdirSync(LOG_DIR, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".md": "text/markdown; charset=utf-8",
};

/* ---------------- Ghi log chẩn đoán ---------------- */
const attempts = [];
function logLine(s) {
  const line = "[" + new Date().toISOString() + "] " + s;
  console.log(line);
  try { fs.appendFileSync(LOG_FILE, line + "\n"); } catch (e) { /* bỏ qua */ }
}
function maskUser(u) {
  const s = String(u || "");
  return s.length <= 4 ? "***" : s.slice(0, 3) + "***" + s.slice(-2);
}

/* ---------------- Cookie jar tối giản ---------------- */
function makeJar() {
  const jar = new Map();
  return {
    names() { return Array.from(jar.keys()); },
    header() { return Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; "); },
    absorb(res) {
      const list = typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : (res.headers.get("set-cookie") ? [res.headers.get("set-cookie")] : []);
      for (const line of list) {
        const first = String(line).split(";")[0];
        const eq = first.indexOf("=");
        if (eq > 0) jar.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
      }
    },
  };
}

/* request có theo dõi redirect từng bước */
async function request(url, options, jar, trace, depth) {
  const t0 = Date.now();
  const opts = Object.assign({}, options, { redirect: "manual" });
  opts.headers = Object.assign({}, options && options.headers);
  if (jar) { const c = jar.header(); if (c) opts.headers.Cookie = c; }
  let res;
  try {
    res = await fetch(url, opts);
  } catch (e) {
    if (trace) trace.push({ step: (options && options.method) || "GET", url, error: e.message, ms: Date.now() - t0 });
    throw e;
  }
  if (jar) jar.absorb(res);
  if (trace) trace.push({ step: (options && options.method) || "GET", url, status: res.status, ms: Date.now() - t0, cookies: jar ? jar.names() : [] });
  const loc = res.headers.get("location");
  if (res.status >= 300 && res.status < 400 && loc && (depth || 0) < 6) {
    return request(new URL(loc, url).toString(), { method: "GET" }, jar, trace, (depth || 0) + 1);
  }
  return res;
}

/* ---------------- Đăng nhập ---------------- */
function pickLoginFields(html) {
  const P = requireParser();
  const forms = P.parseForms(html);
  let best = null;
  for (const f of forms) {
    if (f.inputs.some((i) => i.type === "password")) { best = f; break; }
  }
  if (!best && forms.length) best = forms[0];
  if (!best) return null;

  const isUserLike = (i) =>
    i.type !== "hidden" && i.type !== "password" && i.type !== "submit" &&
    /user|taikhoan|tendang|dangnhap|login|email|masv|mahv|ma_sv|account/i.test((i.name || "") + " " + (i.id || ""));

  const pw = best.inputs.find((i) => i.type === "password");
  let user = best.inputs.find(isUserLike);
  if (!user && pw) {
    const idx = best.inputs.indexOf(pw);
    for (let k = idx - 1; k >= 0; k--) {
      const cand = best.inputs[k];
      if (cand.type !== "hidden" && cand.type !== "submit") { user = cand; break; }
    }
  }
  if (!user) user = best.inputs.find((i) => i.type === "text");
  return { form: best, user, password: pw };
}

function buildBody(form, userField, pwField, username, password) {
  const parts = [];
  for (const i of form.inputs) {
    if (i === userField) { parts.push([i.name, username]); continue; }
    if (i === pwField) { parts.push([i.name, password]); continue; }
    if (i.type === "submit" || i.type === "button" || i.type === "image") {
      if (i.name && !parts.some(([n]) => n === i.name)) parts.push([i.name, i.value || ""]);
      continue;
    }
    if (i.name) parts.push([i.name, i.value || ""]);
  }
  for (const s of form.selects || []) if (s.name) parts.push([s.name, s.value || ""]);
  return new URLSearchParams(parts).toString();
}

function extractPortalAlert(html) {
  const m = /alert\(\s*(['"])([\s\S]*?)\1\s*\)/i.exec(String(html || ""));
  if (m && m[2]) {
    const msg = m[2].replace(/\\n/g, " ").replace(/\s+/g, " ").trim();
    if (msg) return msg;
  }
  return "";
}

async function loginAndFetchGrades(username, password, trace) {
  const jar = makeJar();
  const P = requireParser();
  let loggedIn = false;

  try {
    // 1) Trang đăng nhập (thử LOGIN_URL, fallback sang /Login.aspx nếu cần)
    let activeLoginUrl = LOGIN_URL;
    let pageRes = await request(activeLoginUrl, { method: "GET", headers: { "User-Agent": "Mozilla/5.0 HUBT-GPA" } }, jar, trace, 0);
    let loginHtml = await pageRes.text();
    let fields = pageRes.ok ? pickLoginFields(loginHtml) : null;

    if ((!fields || !fields.user || !fields.password) && !/Login\.aspx$/i.test(activeLoginUrl)) {
      activeLoginUrl = HUBT_ORIGIN + "/Login.aspx";
      pageRes = await request(activeLoginUrl, { method: "GET", headers: { "User-Agent": "Mozilla/5.0 HUBT-GPA" } }, jar, trace, 0);
      loginHtml = await pageRes.text();
      fields = pageRes.ok ? pickLoginFields(loginHtml) : null;
    }

    if (!pageRes.ok) throw new Error("Không tải được trang đăng nhập của trường (HTTP " + pageRes.status + ").");
    if (!fields || !fields.user || !fields.password) {
      throw new Error("Không nhận diện được ô đăng nhập trên trang của trường. Hãy dùng cách nhập từ file HTML.");
    }
    if (trace) trace.push({ step: "form", url: activeLoginUrl, action: fields.form.action || "(rỗng)",
      fields: fields.form.inputs.map((i) => i.name).filter(Boolean),
      userField: fields.user.name, passwordField: fields.password.name });

    // 2) POST đăng nhập
    const action = new URL(fields.form.action || activeLoginUrl, activeLoginUrl).toString();
    const body = buildBody(fields.form, fields.user, fields.password, username, password);
    const postRes = await request(action, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 HUBT-GPA",
        Referer: activeLoginUrl,
      },
      body,
    }, jar, trace, 0);
    const postHtml = await postRes.text();
    const postAlert = extractPortalAlert(postHtml);
    const stillOnLogin = /type\s*=\s*["']password["']/i.test(postHtml);
    if (trace) trace.push({ step: "post-result", status: postRes.status, len: postHtml.length, hasPassword: stillOnLogin, alert: postAlert || undefined });

    if (stillOnLogin && postAlert) {
      const err = new Error(postAlert);
      err.detail = { status: postRes.status, sawLoginForm: true };
      throw err;
    }
    if (!stillOnLogin) loggedIn = true;

    // 3) Trang điểm
    let gHtml = "", gStatus = 0;
    const candidates = [GRADES_URL].concat(GRADES_FALLBACK.map((p) => new URL(p, HUBT_ORIGIN).toString()))
      .filter((v, i, a) => a.indexOf(v) === i);
    for (const url of candidates) {
      const r = await request(url, { method: "GET", headers: { "User-Agent": "Mozilla/5.0 HUBT-GPA", Referer: activeLoginUrl } }, jar, trace, 0);
      if (!gStatus) gStatus = r.status;
      const html = await r.text();
      const n = P.parseGrades(html).grades.length;
      if (trace) trace.push({ step: "grades-page", url, status: r.status, len: html.length, gradesFound: n });
      if (n) { gHtml = html; loggedIn = true; break; }
      if (!gHtml || /type\s*=\s*["']password["']/i.test(html)) gHtml = html;
    }
    const parsed = P.parseGrades(gHtml);

    if (!parsed.grades.length) {
      const loginPage = /type\s*=\s*["']password["']/i.test(gHtml);
      const alertMsg = extractPortalAlert(gHtml) || postAlert;
      const hint = alertMsg
        ? alertMsg
        : loginPage
          ? "Sai mã sinh viên hoặc mật khẩu, hoặc tài khoản đang bị khóa."
          : "Đã đăng nhập nhưng trang điểm không có dữ liệu (có thể tài khoản có thông báo đánh giá giảng viên hoặc chưa mở quyền xem điểm).";
      const err = new Error(hint);
      err.detail = { status: gStatus, sawLoginForm: loginPage };
      throw err;
    }

    // 4) CTĐT (không bắt buộc)
    let ctdtHtml = null;
    try {
      const cRes = await request(CURRICULUM_URL, { method: "GET", headers: { "User-Agent": "Mozilla/5.0 HUBT-GPA" } }, jar, trace, 0);
      const cHtml = await cRes.text();
      const cc = P.parseCurriculum(cHtml).courses.length;
      if (trace) trace.push({ step: "ctdt-page", url: CURRICULUM_URL, status: cRes.status, courses: cc });
      if (cc) ctdtHtml = cHtml;
    } catch (e) {
      if (trace) trace.push({ step: "ctdt-page", error: e.message });
    }

    // Lưu HTML thô để chẩn đoán (chỉ trên máy này)
    try {
      fs.writeFileSync(path.join(LOG_DIR, "last-grades.html"), gHtml);
      if (ctdtHtml) fs.writeFileSync(path.join(LOG_DIR, "last-ctdt.html"), ctdtHtml);
    } catch (e) { /* bỏ qua */ }

    return {
      ok: true,
      studentName: parsed.meta.studentName || "",
      studentCode: parsed.meta.studentCode || "",
      gradesHtml: gHtml,
      curriculumHtml: ctdtHtml,
      count: parsed.grades.length,
      notYetCount: parsed.notYet.length,
      summary: parsed.summary,
      gradeSample: parsed.grades.slice(0, 3),
    };
  } finally {
    if (loggedIn) {
      try {
        await Promise.race([
          request(HUBT_ORIGIN + "/logout.aspx", { method: "GET", headers: { "User-Agent": "Mozilla/5.0 HUBT-GPA" } }, jar, trace, 0),
          new Promise((r) => setTimeout(r, 3000)),
        ]);
      } catch (e) { /* bỏ qua lỗi khi đăng xuất */ }
    }
  }
}

let parserModule = null;
function requireParser() {
  if (parserModule) return parserModule;
  const src = fs.readFileSync(path.join(ROOT, "assets", "hubt-parser.js"), "utf8");
  const module = { exports: {} };
  new Function("module", "exports", src)(module, module.exports);
  parserModule = module.exports;
  return parserModule;
}

/* ---------------- HTTP ---------------- */
function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}

function readBody(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(new Error("Payload quá lớn")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function serveStatic(res, pathname) {
  const safe = path.normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, "");
  const file = path.join(ROOT, safe === "" ? "index.html" : safe);
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end("Forbidden"); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Không tìm thấy: " + safe);
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
  const pathname = url.pathname;

  if (pathname === "/api/health") return json(res, 200, { ok: true, service: "hubt-gpa", version: 2 });

  if (pathname === "/api/debug/last") {
    return json(res, 200, { count: attempts.length, attempts: attempts.slice(-10) });
  }

  if (pathname === "/api/login" && req.method === "POST") {
    let data;
    try { data = JSON.parse(await readBody(req)); } catch (e) { return json(res, 400, { ok: false, error: "Body không hợp lệ." }); }
    const username = String(data.username || "").trim();
    const password = String(data.password || "");
    const trace = [];
    const rec = { ts: new Date().toISOString(), user: maskUser(username), ua: req.headers["user-agent"], steps: trace, result: null };
    attempts.push(rec);
    if (attempts.length > 20) attempts.shift();
    logLine("ĐĂNG NHẬP " + rec.user + " bắt đầu");
    if (!username || !password) return json(res, 400, { ok: false, error: "Thiếu mã sinh viên hoặc mật khẩu." });
    try {
      const out = await loginAndFetchGrades(username, password, trace);
      rec.result = { ok: true, studentCode: out.studentCode, studentName: out.studentName,
        count: out.count, notYet: out.notYetCount, summary: out.summary, grades: out.gradeSample };
      logLine("THÀNH CÔNG " + rec.user + " · " + out.studentCode + " · " + out.count + " học phần · TBC trường: " +
        (out.summary && out.summary.gpa4Cum) + " / " + (out.summary && out.summary.gpa4));
      return json(res, 200, out);
    } catch (e) {
      rec.result = { ok: false, error: e.message, detail: e.detail || null };
      logLine("THẤT BẠI " + rec.user + ": " + e.message);
      return json(res, 401, { ok: false, error: e.message, detail: e.detail || null });
    }
  }

  if (pathname.startsWith("/api/")) return json(res, 404, { ok: false, error: "API không tồn tại." });
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); res.end("Method not allowed"); return; }
  return serveStatic(res, pathname);
});

server.listen(PORT, HOST, () => {
  logLine("HUBT GPA chạy tại http://" + HOST + ":" + PORT + " · log: logs/login-debug.log");
});
