/* =============================================================
   functions/api/login.js — Cloudflare Pages Function
   Proxy đăng nhập tinchi.hubt.edu.vn (thay cho server.mjs khi deploy Cloudflare)
   - Nhận POST JSON {username, password}
   - Trả { ok, gradesHtml, studentCode, studentName } — client tự bóc tách HTML
   - Không lưu mật khẩu, không ghi log
   Chạy được cả trong Workers và Node (chỉ dùng fetch/URL/URLSearchParams).
   ============================================================= */

const ORIGIN = "https://tinchi.hubt.edu.vn";
const LOGIN_URL = ORIGIN + "/";
const GRADE_URLS = ["/KetQuaHocTap.aspx", "/Diem.aspx", "/XemDiem.aspx"];
const UA = "Mozilla/5.0 (compatible; HUBT-GPA/1.0)";

function jar() {
  const map = new Map();
  return {
    names: () => [...map.keys()],
    header: () => [...map.entries()].map(([k, v]) => k + "=" + v).join("; "),
    absorb(res) {
      const list = typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : (res.headers.get("set-cookie") ? [res.headers.get("set-cookie")] : []);
      for (const line of list) {
        const first = String(line).split(";")[0];
        const eq = first.indexOf("=");
        if (eq > 0) map.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
      }
    },
  };
}

async function go(url, opts, c, trace, depth = 0) {
  const init = Object.assign({}, opts, { headers: Object.assign({ "User-Agent": UA }, opts && opts.headers), redirect: "manual" });
  if (c) { const h = c.header(); if (h) init.headers.Cookie = h; }
  const res = await fetch(url, init);
  if (c) c.absorb(res);
  if (trace) trace.push({ step: (opts && opts.method) || "GET", url, status: res.status, cookies: c ? c.names() : [] });
  const loc = res.headers.get("location");
  if (res.status >= 300 && res.status < 400 && loc && depth < 5) {
    return go(new URL(loc, url).toString(), { method: "GET" }, c, trace, depth + 1);
  }
  return res;
}

/* Tìm form đăng nhập + tên 2 ô cần điền */
function readLoginForm(html) {
  const formRe = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let m;
  while ((m = formRe.exec(html))) {
    const body = m[2];
    if (!/type\s*=\s*["']password["']/i.test(body)) continue;
    const action = (/action\s*=\s*["']([^"']*)["']/i.exec(m[1]) || [])[1] || "";
    const inputs = [];
    const inputRe = /<input\b([^>]*)>/gi;
    let i;
    while ((i = inputRe.exec(body))) {
      const a = i[1];
      const get = (n) => (new RegExp(n + '\\s*=\\s*["\']([^"\']*)["\']', "i").exec(a) || [])[1];
      const name = get("name");
      if (!name) continue;
      inputs.push({ name, id: get("id") || "", type: (get("type") || "text").toLowerCase(), value: get("value") || "" });
    }
    const pw = inputs.find((x) => x.type === "password");
    let user = inputs.find((x) => x.type !== "hidden" && x.type !== "password" && x.type !== "submit" &&
      /user|taikhoan|tendang|dangnhap|login|email|masv|mahv|account/i.test(x.name + " " + x.id));
    if (!user && pw) {
      const k = inputs.indexOf(pw);
      for (let j = k - 1; j >= 0; j--) {
        if (inputs[j].type !== "hidden" && inputs[j].type !== "submit") { user = inputs[j]; break; }
      }
    }
    if (!user) user = inputs.find((x) => x.type === "text");
    if (!user || !pw) continue;
    return { action, inputs, user, password: pw };
  }
  return null;
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function extractAlert(html) {
  const m = /alert\(\s*(['"])([\s\S]*?)\1\s*\)/i.exec(String(html || ""));
  return m && m[2] ? m[2].replace(/\\n/g, " ").replace(/\s+/g, " ").trim() : "";
}

export async function onRequestPost(context) {
  const t0 = Date.now();
  let body;
  try { body = await context.request.json(); } catch (e) { return jsonResponse({ ok: false, error: "Body không hợp lệ." }, 400); }
  const username = String(body.username || "").trim();
  const password = String(body.password || "");
  if (!username || !password) return jsonResponse({ ok: false, error: "Thiếu mã sinh viên hoặc mật khẩu." }, 400);

  const trace = [];
  const c = jar();
  let loggedIn = false;

  try {
    // 1) trang đăng nhập (thử trang chủ, fallback /Login.aspx)
    let activeLoginUrl = LOGIN_URL;
    let pageRes = await go(activeLoginUrl, { method: "GET" }, c, trace);
    let loginHtml = await pageRes.text();
    let form = readLoginForm(loginHtml);
    if (!form) {
      activeLoginUrl = ORIGIN + "/Login.aspx";
      pageRes = await go(activeLoginUrl, { method: "GET" }, c, trace);
      loginHtml = await pageRes.text();
      form = readLoginForm(loginHtml);
    }
    if (!form) return jsonResponse({ ok: false, error: "Không nhận diện được ô đăng nhập — hãy dùng cách nhập từ file HTML.", trace }, 401);

    // 2) POST đăng nhập
    const parts = [];
    for (const i of form.inputs) {
      if (i === form.user) parts.push([i.name, username]);
      else if (i === form.password) parts.push([i.name, password]);
      else if (i.type === "submit" || i.type === "button" || i.type === "image") { if (i.name) parts.push([i.name, i.value || ""]); }
      else parts.push([i.name, i.value || ""]);
    }
    const action = new URL(form.action || activeLoginUrl, activeLoginUrl).toString();
    const postRes = await go(action, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: activeLoginUrl },
      body: new URLSearchParams(parts).toString(),
    }, c, trace);
    const postHtml = await postRes.text();
    const postAlert = extractAlert(postHtml);
    const stillOnLogin = /type\s*=\s*["']password["']/i.test(postHtml);

    if (stillOnLogin && postAlert) {
      return jsonResponse({ ok: false, error: postAlert, trace }, 401);
    }
    if (!stillOnLogin) loggedIn = true;

    // 3) trang điểm
    let gHtml = "";
    const hasGradesMarker = (h) => h.indexOf("grdDiemDaTichLuy") >= 0 || h.indexOf("lblTBC_tich_luy4") >= 0;
    for (const p of GRADE_URLS) {
      const r = await go(ORIGIN + p, { method: "GET", headers: { Referer: activeLoginUrl } }, c, trace);
      const html = await r.text();
      const found = hasGradesMarker(html);
      if (trace) trace.push({ step: "grades", url: ORIGIN + p, status: r.status, hasTable: found });
      if (found) { gHtml = html; loggedIn = true; break; }
      if (!gHtml) gHtml = html;
    }

    if (!gHtml || !hasGradesMarker(gHtml)) {
      const isLogin = /type\s*=\s*["']password["']/i.test(gHtml || "");
      const alertMsg = extractAlert(gHtml) || postAlert;
      return jsonResponse({
        ok: false,
        error: alertMsg || (isLogin
          ? "Sai mã sinh viên hoặc mật khẩu, hoặc tài khoản đang bị khóa."
          : "Đã đăng nhập nhưng chưa thấy bảng điểm. Tài khoản có thể có thông báo đánh giá giảng viên hoặc chưa được mở quyền xem điểm."),
        trace,
      }, 401);
    }

    const code = (/nav1_lblMa_sv[^>]*>([\s\S]{0,80}?)</i.exec(gHtml) || [])[1];
    const name = (/nav1_lblHo_ten[^>]*>([\s\S]{0,120}?)</i.exec(gHtml) || [])[1];
    const clean = (s) => (s || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

    return jsonResponse({
      ok: true,
      studentCode: clean(code),
      studentName: clean(name),
      gradesHtml: gHtml,
      ms: Date.now() - t0,
      trace,
    });
  } catch (e) {
    return jsonResponse({ ok: false, error: "Lỗi kết nối tới cổng trường: " + (e && e.message ? e.message : e), trace }, 502);
  } finally {
    if (loggedIn) {
      try {
        await Promise.race([
          go(ORIGIN + "/logout.aspx", { method: "GET" }, c, trace),
          new Promise((r) => setTimeout(r, 2500)),
        ]);
      } catch (_) {}
    }
  }
}

/* GET /api/login → chỉ để kiểm tra function sống */
export async function onRequestGet() {
  return jsonResponse({ ok: true, service: "hubt-gpa-login", note: "POST JSON {username,password}" });
}
