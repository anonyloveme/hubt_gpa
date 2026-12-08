/* =============================================================
   hubt-parser.js — Bộ đọc HTML của cổng tinchi.hubt.edu.vn
   Chạy được ở browser (DOMParser không cần) và Node (server proxy).
   Thuần chuỗi + regex, không phụ thuộc thư viện.
   ============================================================= */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HUBTParser = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const CODE_RE = /^(\d{9}|\d{5}[A-Z]\d{3})$/;
  const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

  function decode(s) {
    return String(s)
      .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(parseInt(d, 10)))
      .replace(/&([a-z]+);/gi, (m, n) => (ENT[n.toLowerCase()] !== undefined ? ENT[n.toLowerCase()] : m));
  }
  function stripTags(s) {
    return decode(String(s).replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " "))
      .replace(/[\u00a0\u2007\u202f]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* Lấy khối <table id="..."> ... </table> (tính cả bảng lồng nhau) */
  function tableById(html, id) {
    const re = new RegExp('<table[^>]*\\bid\\s*=\\s*["\']' + id + '["\'][^>]*>', "i");
    const m = re.exec(html);
    if (!m) return null;
    let i = m.index + m[0].length;
    let depth = 1;
    const reTag = /<(\/?)table\b[^>]*>/gi;
    reTag.lastIndex = i;
    let t;
    while ((t = reTag.exec(html))) {
      if (t[1] === "/") {
        depth--;
        if (depth === 0) return html.slice(m.index, t.index + t[0].length);
      } else depth++;
    }
    return html.slice(m.index);
  }

  /* Tách các dòng/cell của một bảng (có xử lý colspan/rowspan) */
  function parseTable(tableHtml) {
    const rows = [];
    const reRow = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let rm;
    while ((rm = reRow.exec(tableHtml))) {
      const cells = [];
      const reCell = /<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
      let cm;
      while ((cm = reCell.exec(rm[1]))) {
        const attrs = cm[2] || "";
        const cs = /colspan\s*=\s*["\']?(\d+)/i.exec(attrs);
        const rs = /rowspan\s*=\s*["\']?(\d+)/i.exec(attrs);
        cells.push({
          tag: cm[1].toLowerCase(),
          text: stripTags(cm[3]),
          colspan: cs ? Math.max(1, parseInt(cs[1], 10)) : 1,
          rowspan: rs ? Math.max(1, parseInt(rs[1], 10)) : 1,
        });
      }
      if (cells.length) rows.push(cells);
    }
    /* Dựng lại lưới để xử lý rowspan/colspan */
    const grid = [];
    rows.forEach((cells, ri) => {
      if (!grid[ri]) grid[ri] = [];
      let ci = 0;
      cells.forEach((cell) => {
        while (grid[ri][ci] !== undefined) ci++;
        for (let r = 0; r < cell.rowspan; r++) {
          for (let c = 0; c < cell.colspan; c++) {
            if (!grid[ri + r]) grid[ri + r] = [];
            grid[ri + r][ci + c] = r === 0 && c === 0 ? cell.text : "";
          }
        }
        ci += cell.colspan;
      });
    });
    return grid.map((r) => Array.from(r, (x) => (x === undefined ? "" : x)));
  }

  function codeIndex(cells) {
    for (let i = 0; i < cells.length; i++) if (CODE_RE.test(cells[i])) return i;
    return -1;
  }

  /* ---------------- Trang Điểm (Diem.aspx) ---------------- */
  function parseGrades(html) {
    const out = { meta: {}, grades: [], notYet: [], summary: {}, warnings: [] };

    const code = /(nav1_lblMa_sv[^>]*>)([\s\S]*?)<\//i.exec(html);
    if (code) out.meta.studentCode = stripTags(code[2]);
    const name = /(nav1_lblHo_ten[^>]*>)([\s\S]*?)<\//i.exec(html);
    if (name) out.meta.studentName = stripTags(name[2]);
    const title = /(lblTenCTDT[^>]*>)([\s\S]*?)<\//i.exec(html);
    if (title) out.meta.programTitle = stripTags(title[2]);

    const text = stripTags(html);
    const grab = (re) => { const m = re.exec(text); return m ? m[1].trim() : null; };
    out.summary = {
      gpa4Cum: grab(/TBC t[ií]ch lu[ỹy] thang đi[ểe]m 4:\s*([\d.,]+)/i),
      gpa4: grab(/TBC h[ọo]c t[ậa]p thang đi[ểe]m 4:\s*([\d.,]+)/i),
      gpa10: grab(/TBC h[ọo]c t[ậa]p thang đi[ểe]m 10:\s*([\d.,]+)/i),
      rank4: grab(/X[ếe]p lo[ạa]i h[ọo]c t[ậa]p thang 4:\s*([^:]+?)\s*TBC/i),
      rank10: grab(/X[ếe]p lo[ạa]i h[ọo]c t[ậa]p thang 10:\s*(.+?)\s*S[ốo] m[ôo]n/i),
      retakes: grab(/S[ốo] m[ôo]n thi l[ạa]i:\s*(\d+)/i),
      creditsEarned: grab(/S[ốo] t[ií]n ch[ỉi] đ[ãa] t[ií]ch lu[ỹy]:\s*(\d+)/i),
      studyingAgain: grab(/S[ốo] m[ôo]n h[ọo]c l[ạa]i:\s*(\d+)/i),
      pending: grab(/S[ốo] m[ôo]n ch[ờo] đi[ểe]m:\s*(\d+)/i),
    };

    const tGrade = tableById(html, "grdDiemDaTichLuy");
    if (!tGrade) out.warnings.push("Không tìm thấy bảng điểm grdDiemDaTichLuy trong HTML.");
    else {
      let term = null, year = null;
      parseTable(tGrade).forEach((cells) => {
        const i = codeIndex(cells);
        if (i < 0) return;
        if (i >= 2) { term = cells[0]; year = cells[1]; }
        else if (i === 1) { term = cells[0]; year = ""; }
        const code = cells[i], nm = cells[i + 1] || "";
        const cr = parseFloat((cells[i + 2] || "").replace(",", "."));
        const g10 = parseFloat((cells[i + 3] || "").replace(",", "."));
        const g4 = parseFloat((cells[i + 4] || "").replace(",", "."));
        const letter = (cells[i + 5] || "").toUpperCase();
        if (!isFinite(cr) || !isFinite(g10)) return;
        out.grades.push({
          term: term || "", year: year || "", code, name: nm,
          credits: cr, g10, g4: isFinite(g4) ? g4 : null, letter: letter || null,
        });
      });
    }

    const tNot = tableById(html, "grdDiemChuaTichLuy");
    if (tNot) {
      parseTable(tNot).forEach((cells) => {
        const i = codeIndex(cells);
        if (i < 0) return;
        const cr = parseFloat((cells[i + 3] || "").replace(",", "."));
        if (!isFinite(cr)) return;
        out.notYet.push({
          group: i > 0 ? cells[0] : "",
          code: cells[i], name: cells[i + 1] || "",
          term: parseInt(cells[i + 2], 10) || 0, credits: cr,
          required: (cells[i + 6] || "").toUpperCase() === "X",
          elective: (cells[i + 7] || "").toUpperCase() === "X",
        });
      });
    }
    return out;
  }

  /* ---------------- Trang CTĐT (ChuongTrinhDaoTaoSinhVien.aspx) ---------------- */
  function parseCurriculum(html) {
    const out = { meta: {}, courses: [] };
    const code = /(nav1_lblMa_sv[^>]*>)([\s\S]*?)<\//i.exec(html);
    if (code) out.meta.studentCode = stripTags(code[2]);
    const name = /(nav1_lblHo_ten[^>]*>)([\s\S]*?)<\//i.exec(html);
    if (name) out.meta.studentName = stripTags(name[2]);
    const title = /(lblTenCTDT[^>]*>)([\s\S]*?)<\//i.exec(html);
    if (title) out.meta.programTitle = stripTags(title[2]);

    const table = tableById(html, "GridViewCTDT");
    if (!table) { out.warning = "Không tìm thấy bảng CTĐT GridViewCTDT."; return out; }
    parseTable(table).forEach((cells) => {
      const i = codeIndex(cells);
      if (i < 0) return;
      const term = parseInt(cells[i + 2], 10);
      const cr = parseFloat(cells[i + 3]);
      if (!isFinite(cr)) return;
      out.courses.push({
        code: cells[i], name: cells[i + 1] || "",
        group: i > 0 ? cells[0] : "",
        term: isFinite(term) ? term : 0,
        credits: cr,
        periods: parseInt(cells[i + 4], 10) || 0,
        prereq: cells[i + 5] || "",
        required: (cells[i + 6] || "").toUpperCase() === "X",
        elective: (cells[i + 7] || "").toUpperCase() === "X",
        note: cells[i + 8] || "",
      });
    });
    return out;
  }

  /* ---------------- Form đăng nhập ASP.NET ---------------- */
  function parseForms(html) {
    const forms = [];
    const reForm = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
    let fm;
    while ((fm = reForm.exec(html))) {
      const attrs = fm[1] || "";
      const action = (/action\s*=\s*["']([^"']*)["']/i.exec(attrs) || [])[1] || "";
      const method = ((/method\s*=\s*["']([^"']*)["']/i.exec(attrs) || [])[1] || "get").toLowerCase();
      const inputs = [];
      const reInput = /<input\b([^>]*)>/gi;
      let im;
      while ((im = reInput.exec(fm[2]))) {
        const a = im[1];
        const get = (n) => (new RegExp(n + '\\s*=\\s*["\']([^"\']*)["\']', "i").exec(a) || [])[1];
        inputs.push({
          name: get("name"), id: get("id"), type: (get("type") || "text").toLowerCase(),
          value: get("value") || "",
        });
      }
      const selects = [];
      const reSel = /<select\b([^>]*)>([\s\S]*?)<\/select>/gi;
      let sm;
      while ((sm = reSel.exec(fm[2]))) {
        const n = (/name\s*=\s*["']([^"']*)["']/i.exec(sm[1]) || [])[1];
        const opt = /<option\b[^>]*value\s*=\s*["']([^"']*)["'][^>]*selected/i.exec(sm[2]) ||
                    /<option\b[^>]*selected[^>]*value\s*=\s*["']([^"']*)["']/i.exec(sm[2]) ||
                    /<option\b[^>]*value\s*=\s*["']([^"']*)["']/i.exec(sm[2]);
        selects.push({ name: n, value: opt ? opt[1] : "" });
      }
      forms.push({ action, method, inputs: inputs.filter((x) => x.name), selects });
    }
    return forms;
  }

  return { decode, stripTags, tableById, parseTable, codeIndex, parseGrades, parseCurriculum, parseForms, CODE_RE };
});
