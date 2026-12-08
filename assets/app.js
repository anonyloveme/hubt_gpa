/* =============================================================
   app.js — Giao diện HUBT GPA (Khóa 28 · Răng Hàm Mặt)
   Dữ liệu lưu tại localStorage, không gửi đi đâu.
   ============================================================= */
(function () {
  "use strict";

  const E = window.HUBTEngine;
  const P = window.HUBTParser;
  const DATA = window.HUBT_DATA || { courses: [], meta: {} };
  const LS_KEY = "hubt-gpa-v1";

  const COURSES = (DATA.courses || []).filter((c) => !c.superseded);
  const BY_CODE = new Map(COURSES.map((c) => [c.code, c]));
  const NO_GPA = new Set(COURSES.filter((c) => c.noGpa).map((c) => c.code));
  const GRAD_CODES = new Set(COURSES.filter((c) => c.isGraduationOption).map((c) => c.code));

  /* ---------------- Trạng thái ---------------- */
  function freshState() {
    return {
      meta: { studentName: "", studentCode: "", programTitle: DATA.meta && DATA.meta.programTitle || "" },
      scores: {},                 // mã HP -> điểm hệ 10 (điểm cao nhất)
      planTerms: {},              // mã HP -> số thứ tự kỳ dự kiến (1..N)
      settings: Object.assign({}, E.DEFAULTS, { pickedElectives: [] }),
      school: null,               // các chỉ số đọc được từ trang điểm của trường
      ui: { tab: "grades", filter: "all", search: "", planNumTerms: 0, planTargetG10: 7 },
    };
  }
  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return freshState();
      const s = JSON.parse(raw);
      const base = freshState();
      return {
        meta: Object.assign(base.meta, s.meta || {}),
        scores: s.scores || {},
        planTerms: s.planTerms || {},
        settings: Object.assign(base.settings, s.settings || {}),
        school: s.school || null,
        ui: Object.assign(base.ui, s.ui || {}),
      };
    } catch (e) {
      return freshState();
    }
  }
  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  function esc(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function fmt(n, d) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    return Number(n).toFixed(d === undefined ? 2 : d).replace(".", ",");
  }
  const $ = (sel) => document.querySelector(sel);

  /* ---------------- Tính toán ---------------- */
  function gradesArray() {
    const out = [];
    Object.keys(state.scores).forEach((code) => {
      const g10 = Number(state.scores[code]);
      if (!isFinite(g10)) return;
      const c = BY_CODE.get(code);
      if (!c) return;
      out.push({ code, name: c.name, credits: c.credits, g10 });
    });
    return out;
  }
  function settingsForAudit() {
    const s = Object.assign({}, state.settings);
    s.retakeCredits = s.retakeCredits === "" || s.retakeCredits === null || s.retakeCredits === undefined
      ? null : Number(s.retakeCredits);
    return s;
  }
  function electiveOk(a) {
    return a.electiveMode === "all" ? a.electiveMissing.length === 0 : a.electiveEarned >= a.electiveRequired;
  }

  function runAudit() {
    return E.audit({ courses: COURSES, grades: gradesArray(), settings: settingsForAudit() });
  }

  /* ---------------- Thẻ tổng quan ---------------- */
  function renderCards(a) {
    const school = state.school;
    const cls = a.currentClass;
    const cards = [
      {
        k: "TBC tích lũy (hệ 4)", v: fmt(a.sum.gpa4Cum), cls: "accent",
        d: "Trường ghi: " + (school && school.gpa4Cum ? school.gpa4Cum : "—") + " · " + cls.name,
      },
      {
        k: "TBC học tập (hệ 4)", v: fmt(a.sum.gpa4), cls: "",
        d: "Trường ghi: " + (school && school.gpa4 ? school.gpa4 : "—") + " · mọi lần học",
      },
      {
        k: "TBC học tập (hệ 10)", v: fmt(a.sum.gpa10, 1), cls: "",
        d: "Trường ghi: " + (school && school.gpa10 ? school.gpa10 : "—"),
      },
      {
        k: "Tín chỉ đã tích lũy", v: a.earnedCredits + "/" + a.totalCredits, cls: "good",
        d: "Không kể GDTC, GDQP · còn " + a.creditsToGo + " TC",
      },
      {
        k: "Học phần tự chọn", v: a.electiveEarned + "/" + a.electiveRequired,
        cls: electiveOk(a) ? "good" : "warn",
        d: a.remainingElectiveCredits > 0
          ? "Còn " + a.remainingElectiveCredits + " TC (" + a.electiveMissing.length + " học phần)"
          : "Đã hoàn thành",
      },
      {
        k: "Học phần chưa đạt", v: String(a.failed.length), cls: a.failed.length ? "bad" : "good",
        d: a.failed.length ? a.failed.map((r) => r.course.name).slice(0, 2).join(", ") : "Không có điểm F",
      },
    ];
    $("#summaryCards").innerHTML = cards.map((c, i) =>
      '<div class="card ' + c.cls + (i === 0 ? " feature" : "") + '"><div class="k">' + esc(c.k) + '</div>' +
      '<div class="v">' + esc(c.v) + '</div><div class="d">' + esc(c.d) + '</div></div>'
    ).join("");
  }

  /* ---------------- Bảng học phần ---------------- */
  function courseStatus(a, code) {
    const row = a.rows.find((r) => r.course.code === code);
    if (!row) return "empty";
    return row.status;
  }
  function renderTable(a) {
    const q = (state.ui.search || "").toLowerCase().trim();
    const filter = state.ui.filter || "all";
    const rows = COURSES.filter((c) => {
      if (q && c.name.toLowerCase().indexOf(q) < 0 && c.code.indexOf(q) < 0) return false;
      const st = courseStatus(a, c.code);
      if (filter === "passed") return st === "passed";
      if (filter === "failed") return st === "failed";
      if (filter === "todo") return st !== "passed";
      if (filter === "required") return c.required && !c.isGraduationOption;
      if (filter === "elective") return c.elective && !c.isGraduationOption;
      return true;
    });
    rows.sort((x, y) => (x.term - y.term) || x.name.localeCompare(y.name, "vi"));

    const body = rows.map((c) => {
      const st = courseStatus(a, c.code);
      const val = state.scores[c.code];
      const g10 = isFinite(Number(val)) && val !== "" && val !== undefined ? Number(val) : null;
      const band = g10 === null ? null : E.bandOf10(g10);
      const statusPill =
        st === "passed" ? '<span class="pill ok">Đạt</span>' :
        st === "failed" ? '<span class="pill bad">Không đạt</span>' :
        '<span class="pill grey">Chưa học</span>';
      const kind = c.isGraduationOption ? '<span class="tag">Tốt nghiệp</span>' :
        c.elective ? '<span class="tag">Tự chọn</span>' : "";
      const noGpa = c.noGpa ? ' <span class="tag" title="Không tính vào TBC">Không tính TBC</span>' : "";
      return '<tr class="' + (st !== "passed" ? "is-todo" : "") + '">' +
        '<td class="term">' + (c.term === 0 ? "Kỳ 0" : "Kỳ " + c.term) + "</td>" +
        '<td class="code">' + esc(c.code) + "</td>" +
        "<td>" + esc(c.name) + " " + kind + "</td>" +
        '<td class="grp col-group">' + esc(c.group || "") + "</td>" +
        '<td class="num">' + c.credits + "</td>" +
        '<td class="num"><input class="score" type="number" min="0" max="10" step="0.1" data-code="' +
          esc(c.code) + '" value="' + (g10 === null ? "" : g10) + '" placeholder="—" /></td>' +
        '<td class="num mono col-g4">' + (band ? fmt(band.g4, 1) : "—") + "</td>" +
        "<td>" + (band ? '<span class="pill info">' + band.letter + "</span>" : "—") + "</td>" +
        "<td>" + statusPill + noGpa + "</td>" +
        "</tr>";
    }).join("");

    const cards = rows.map((c) => {
      const st = courseStatus(a, c.code);
      const val = state.scores[c.code];
      const g10 = isFinite(Number(val)) && val !== "" && val !== undefined ? Number(val) : null;
      const band = g10 === null ? null : E.bandOf10(g10);
      const kind = c.isGraduationOption ? "Tốt nghiệp" : c.elective ? "Tự chọn" : "Bắt buộc";
      return '<div class="cCard ' + (st === "passed" ? "done" : "") + '">' +
        '<div class="cMain"><div class="cName">' + esc(c.name) + "</div>" +
        '<div class="cMeta"><span class="code">' + esc(c.code) + "</span> · " +
          (c.term === 0 ? "Kỳ 0" : "Kỳ " + c.term) + " · " + c.credits + " TC · " + kind +
          (c.noGpa ? " · không tính TBC" : "") + "</div></div>" +
        '<div class="cRight">' +
          '<input class="score" type="number" min="0" max="10" step="0.1" inputmode="decimal" data-code="' +
          esc(c.code) + '" value="' + (g10 === null ? "" : g10) + '" placeholder="—" />' +
          (band ? '<span class="pill info">' + band.letter + " · " + fmt(band.g4, 1) + "</span>" : "") +
          (st === "passed" ? '<span class="pill ok">Đạt</span>' :
            st === "failed" ? '<span class="pill bad">Không đạt</span>' :
              '<span class="pill grey">Chưa học</span>') +
        "</div></div>";
    }).join("");
    if ($("#courseCards")) $("#courseCards").innerHTML = cards ||
      '<div class="muted small" style="padding:14px">Không có học phần nào khớp bộ lọc.</div>';

    $("#courseTable").querySelector("tbody").innerHTML = body ||
      '<tr><td colspan="9" class="muted" style="padding:18px">Không có học phần nào khớp bộ lọc.</td></tr>';
    $("#tableFoot").textContent =
      "Hiển thị " + rows.length + "/" + COURSES.length + " học phần · Điểm nhập là điểm cao nhất của học phần (thi lại/học lại lấy điểm cao hơn).";
  }


  /* ---------------- Cách ra con số (minh bạch phép tính) ---------------- */
  function renderCalc(a) {
    const rows = [];
    Object.keys(state.scores).forEach((code) => {
      const c = BY_CODE.get(code);
      if (!c) return;
      const g10 = Number(state.scores[code]);
      if (!isFinite(g10)) return;
      const band = E.bandOf10(g10);
      if (!band) return;
      rows.push({ c, g10, band, counted: !c.noGpa, pts: band.g4 * c.credits, passed: E.isPassLetter(band.letter) });
    });
    rows.sort((x, y) => (y.c.credits - x.c.credits) || x.c.name.localeCompare(y.c.name, "vi"));

    const used = rows.filter((r) => r.counted);
    const passed = used.filter((r) => r.passed);
    const excluded = rows.filter((r) => !r.counted);
    const sum = (arr, f) => arr.reduce((t, x) => t + f(x), 0);
    const tc = sum(used, (r) => r.c.credits);
    const p4 = sum(used, (r) => r.pts);
    const p10 = sum(used, (r) => r.c.credits * r.g10);
    const tcPass = sum(passed, (r) => r.c.credits);
    const p4Pass = sum(passed, (r) => r.pts);

    const table = rows.map((r) => "<tr" + (r.counted ? "" : ' style="opacity:.55"') + ">" +
      '<td class="code">' + esc(r.c.code) + "</td>" +
      "<td>" + esc(r.c.name) + "</td>" +
      '<td class="num">' + r.c.credits + "</td>" +
      '<td class="num">' + fmt(r.g10, 1) + "</td>" +
      "<td>" + r.band.letter + "</td>" +
      '<td class="num">' + fmt(r.band.g4, 1) + "</td>" +
      '<td class="num">' + fmt(r.pts, 1) + "</td>" +
      "<td>" + (r.counted
        ? (r.passed ? '<span class="pill ok">tính</span>' : '<span class="pill bad">F – không tính tích lũy</span>')
        : '<span class="pill grey">loại khỏi TBC</span>') + "</td></tr>").join("");

    const html = '<div class="panel"><div class="panelHead"><h2>Cách ra con số này</h2>' +
      '<span class="hint">App tự cộng từ ' + rows.length + " học phần bạn đã nhập — không lấy sẵn số của trường</span></div>" +
      '<div class="calc">' +
      "TBC học tập (hệ 4)  = Σ(TC × hệ 4) / ΣTC = <b>" + fmt(p4, 2) + "</b> / " + tc + " = <b>" + fmt(p4 / (tc || 1), 2) + "</b><br>" +
      "TBC học tập (hệ 10) = Σ(TC × điểm 10) / ΣTC = <b>" + fmt(p10, 2) + "</b> / " + tc + " = <b>" + fmt(p10 / (tc || 1), 2) + "</b><br>" +
      "TBC tích lũy (hệ 4) = Σ(TC × hệ 4 của HP đạt) / ΣTC đạt = <b>" + fmt(p4Pass, 2) + "</b> / " + tcPass + " = <b>" +
        fmt(p4Pass / (tcPass || 1), 2) + "</b>" +
      (a.failed.length ? ' <span class="dim">(học phần F không vào tích lũy)</span>' : "") +
      "</div>" +
      (excluded.length
        ? '<div class="tableFoot">Loại khỏi TBC theo quy chế: ' +
          excluded.map((r) => esc(r.c.name) + " (" + r.c.credits + " TC)").join(", ") + "</div>"
        : "") +
      "<details class='calcDetails' style='margin-top:10px'><summary>Xem từng học phần (" + rows.length + " dòng cộng)</summary>" +
      '<div class="tableWrap" style="max-height:340px"><table class="grid small"><thead><tr>' +
      "<th>Mã HP</th><th>Học phần</th><th class='num'>TC</th><th class='num'>Điểm 10</th><th>Chữ</th>" +
      "<th class='num'>Hệ 4</th><th class='num'>TC × hệ 4</th><th>Vào TBC</th></tr></thead><tbody>" +
      (table || '<tr><td colspan="8" class="muted">Chưa nhập điểm.</td></tr>') +
      "</tbody></table></div></details></div>";

    if ($("#calcPanel")) $("#calcPanel").innerHTML = html;
  }

  /* ---------------- Báo cáo xét tốt nghiệp ---------------- */
  function checkItem(ok, title, sub) {
    return '<div class="checkItem ' + (ok ? "ok" : "no") + '">' +
      '<div class="mark">' + (ok ? "✓" : "✕") + "</div>" +
      '<div><div class="t">' + title + "</div>" + (sub ? '<div class="s">' + sub + "</div>" : "") + "</div></div>";
  }
  function progressBar(label, cur, total, done, variant) {
    const pct = total > 0 ? Math.min(100, Math.round((cur / total) * 100)) : 0;
    return '<div style="margin:12px 0">' +
      '<div class="legend"><span><b>' + esc(label) + "</b></span><span>" + fmt(cur, 0) + " / " + fmt(total, 0) + " TC · " + pct + "%</span></div>" +
      '<div class="progress ' + (done ? "ok" : (variant || "")) + '"><i style="width:' + pct + '%"></i></div></div>';
  }

  function renderGrad(a) {
    const missing = a.missingRequired.slice().sort((x, y) => (x.course.term - y.course.term) || x.course.name.localeCompare(y.course.name, "vi"));
    const missingRows = missing.map((r) => {
      const c = r.course;
      return "<tr>" +
        '<td class="term">' + (c.term === 0 ? "Kỳ 0" : "Kỳ " + c.term) + "</td>" +
        '<td class="code">' + esc(c.code) + "</td>" +
        "<td>" + esc(c.name) + "</td>" +
        '<td class="grp col-group">' + esc(c.group || "") + "</td>" +
        '<td class="num">' + c.credits + "</td>" +
        "<td>" + (r.status === "failed" ? '<span class="pill bad">Điểm F – phải học lại</span>' : '<span class="pill grey">Chưa học</span>') + "</td>" +
        "</tr>";
    }).join("");

    const failedRows = a.failed.map((r) => "<tr>" +
      '<td class="code">' + esc(r.course.code) + "</td><td>" + esc(r.course.name) + "</td>" +
      '<td class="num">' + r.course.credits + "</td>" +
      '<td class="num">' + (r.g10 === null ? "—" : fmt(r.g10, 1)) + "</td>" +
      '<td><span class="pill bad">' + esc(r.letter || "F") + "</span></td>" +
      '<td class="grp col-note">Cần thi lại hoặc học lại để tích lũy</td></tr>').join("");

    const elecPool = a.electivePool.slice().sort((x, y) => (y.course.credits - x.course.credits) || x.course.name.localeCompare(y.course.name, "vi"));
    const picked = new Set(state.settings.pickedElectives || []);
    const allMode = a.electiveMode === "all";
    const elecItems = elecPool.map((r) => {
      const c = r.course;
      const isPassed = r.status === "passed";
      if (allMode) {
        return '<div class="elecItem ' + (isPassed ? "done" : "") + '">' +
          (isPassed ? '<span class="tick">✓</span>' : '<span class="tick empty">•</span>') +
          "<span>" + esc(c.name) + " " +
          (isPassed ? '<span class="pill ok">đã đạt</span>' : r.status === "failed" ? '<span class="pill bad">điểm F</span>' : '<span class="pill grey">chưa học</span>') +
          "</span>" +
          '<span class="cr">' + c.credits + " TC</span></div>";
      }
      const isPicked = isPassed || picked.has(c.code);
      return '<label class="elecItem ' + (isPassed ? "done" : "") + '">' +
        '<input type="checkbox" data-elec="' + esc(c.code) + '" ' + (isPicked ? "checked" : "") + (isPassed ? " disabled" : "") + " />" +
        "<span>" + esc(c.name) + (isPassed ? ' <span class="pill ok">đã đạt</span>' : "") + "</span>" +
        '<span class="cr">' + c.credits + " TC</span></label>";
    }).join("");

    const cls = a.currentClass;
    const targetRows = a.forecast.targets.map((t) => {
      const stateTxt = t.guaranteed ? '<span class="pill ok">Chắc chắn đạt</span>'
        : t.feasible ? '<span class="pill warn">Cần nỗ lực</span>'
        : '<span class="pill bad">Không khả thi</span>';
      return "<tr class=\"" + (t.feasible ? "feasible" : "infeasible") + "\">" +
        "<td><b>" + esc(t.name) + '</b><div class="grp">≥ ' + fmt(t.minGpa4, 2) + "</div></td>" +
        '<td class="num col-m-hide">' + fmt(t.minGpa4, 2) + "</td>" +
        '<td class="num">' + (t.guaranteed ? "đã đạt" : t.neededGpa4 === null ? "—" : (t.feasible ? fmt(t.neededGpa4, 2) : "&gt; 4,00")) + "</td>" +
        '<td class="num col-m-hide">' + (t.guaranteed ? "—" : t.neededGpa10 === null ? "—" : (t.feasible ? "≈ " + fmt(t.neededGpa10, 1) : "không thể")) + "</td>" +
        "<td>" + (t.guaranteed ? "—" : (t.neededLetter && t.feasible ? "≥ " + esc(t.neededLetter) : "—")) + "</td>" +
        "<td>" + stateTxt + "</td></tr>";
    }).join("");

    const warnings = a.configWarnings.map((w) => '<div class="note warn" style="margin-bottom:8px">' + esc(w) + "</div>").join("");
    const demoteHtml = a.demote
      ? '<div class="note warn">Hạng tốt nghiệp bị <b>hạ một mức</b> do ' +
        (a.demoteByRetake ? "số tín chỉ phải thi lại/học lại (" + a.retakeCredits + " TC) vượt quá 5% tổng chương trình (" +
          fmt(a.retakeLimit, 2) + " TC)" : "") +
        (a.demoteByRetake && a.demoteByDiscipline ? " và " : "") +
        (a.demoteByDiscipline ? "đã bị kỷ luật từ mức cảnh cáo trở lên" : "") +
        ". Hạng sau khi hạ: <b>" + esc(a.awardedClass.name) + "</b>.</div>"
      : '<div class="note ok">Không thuộc trường hợp hạ hạng: số TC thi lại/học lại ' + a.retakeCredits +
        " TC ≤ 5% tổng chương trình (" + fmt(a.retakeLimit, 2) + " TC) và không bị kỷ luật từ cảnh cáo trở lên.</div>";

    /* Chi tiết tín chỉ học lại: nêu rõ môn nào đang được tính (kể cả môn đã qua sau khi học lại) */
    const retakeNote = (a.retakeBreakdown && a.retakeBreakdown.length)
      ? '<div class="note" style="margin-top:8px">Tín chỉ học lại đang tính: <b>' + fmt(a.retakeCredits, 0) + " / " +
        fmt(a.retakeLimit, 2) + " TC</b> (ngưỡng 5% của " + a.totalCredits + " TC) — " +
        a.retakeBreakdown.map((r) => esc(r.name) + " (" + r.credits + " TC" +
          (r.passedNow ? ", đã qua sau khi học lại" : ", đang F") + ")").join("; ") +
        ". Một học phần vẫn được tính dù đã học lại và qua.</div>"
      : "";

    const html =
      '<div class="panel"><div class="panelHead"><h2>Kết luận xét tốt nghiệp</h2>' +
        '<button class="btn sm noPrint" data-print="1">In / Lưu PDF</button></div>' +
        '<div class="bigClass"><div class="badge" style="background:' +
        (a.eligible ? a.awardedClass.color : (a.qualifiesGpa ? "#b45309" : "#b91c1c")) + '">' +
        esc(a.eligible ? a.awardedClass.name : (a.qualifiesGpa ? "Chưa đủ điều kiện" : "Chưa đạt")) + "</div>" +
        "<div><div style=\"font-weight:700\">" + esc(state.meta.studentName || "Sinh viên") + " · " + esc(state.meta.studentCode || "—") + "</div>" +
        '<div class="s muted">' + esc(state.meta.programTitle || "K28 · Răng Hàm Mặt") + "</div></div></div>" +
        '<div class="statRow stats">' +
        "<div>TBC tích lũy hệ 4<b>" + fmt(a.sum.gpa4Cum, 2) + "</b></div>" +
        "<div>Tín chỉ tích lũy<b>" + a.earnedCredits + " / " + a.totalCredits + "</b></div>" +
        "<div>Tín chỉ còn phải học<b>" + a.creditsToGo + "</b></div>" +
        "<div>Học phần còn thiếu<b>" + missing.length + "</b></div>" +
        "<div>Hạng hiện tại<b>" + esc(cls.name) + "</b></div>" +
        "</div>" +
        progressBar("Tín chỉ bắt buộc", a.requiredPassedCredits, a.requiredTotal, a.requiredPassedCredits >= a.requiredTotal) +
        progressBar("Tín chỉ tự chọn", Math.min(a.electiveEarned, a.electiveRequired), a.electiveRequired, electiveOk(a), "elec") +
        progressBar("Tổng tín chỉ", a.earnedCredits, a.totalCredits, a.earnedCredits >= a.totalCredits, "total") +
        warnings +
        '</div>' +

      '<div class="panel"><div class="panelHead"><h2>Điều kiện tốt nghiệp</h2>' +
        '<span class="hint">Phương án: ' + esc(a.gradOption.name) + " (" + a.gradOption.credits + " TC)</span></div>" +
        '<div class="checkSummary">Đã đạt <b>' + [
          a.qualifiesGpa, missing.length === 0, electiveOk(a),
          a.remainingGradCredits === 0, a.earnedCredits + a.gradEarned >= a.totalCredits,
          a.failed.length === 0, a.missingNoGpa.length === 0,
        ].filter(Boolean).length + "/7</b> điều kiện" +
        ([a.qualifiesGpa, missing.length === 0, electiveOk(a),
          a.remainingGradCredits === 0, a.earnedCredits + a.gradEarned >= a.totalCredits,
          a.failed.length === 0, a.missingNoGpa.length === 0].filter(Boolean).length < 7
          ? ' — còn điều kiện chưa đạt bên dưới' : " — đủ điều kiện tốt nghiệp") + "</div>" +
        '<div class="checklist">' +
        checkItem(a.qualifiesGpa, "Điểm TBC tích lũy toàn khóa ≥ 2,00 (hệ 4)",
          "Hiện tại " + fmt(a.sum.gpa4Cum, 2) + (a.qualifiesGpa ? " – đạt" : " – chưa đạt")) +
        checkItem(missing.length === 0, "Hoàn thành toàn bộ học phần bắt buộc",
          missing.length ? "Còn " + missing.length + " học phần (" + a.remainingRequiredCredits + " TC)" : "Đã hoàn thành") +
        checkItem(electiveOk(a),
          a.electiveMode === "all" ? "Hoàn thành toàn bộ học phần tự chọn" : "Đủ tín chỉ tự chọn",
          a.electiveEarned + "/" + a.electiveRequired + " TC" +
            (a.remainingElectiveCredits
              ? " – còn " + a.electiveMissing.length + " học phần (" + a.remainingElectiveCredits + " TC)"
              : " – đủ")) +
        checkItem(a.remainingGradCredits === 0, "Hoàn thành " + esc(a.gradOption.name) + " (" + a.gradOption.credits + " TC)",
          a.remainingGradCredits ? "Còn " + a.remainingGradCredits + " TC" : "Đã hoàn thành") +
        checkItem(a.earnedCredits + a.gradEarned >= a.totalCredits, "Đủ tổng tín chỉ " + a.totalCredits + " TC (không kể GDTC, GDQP)",
          "Hiện có " + (a.earnedCredits + a.gradEarned) + " TC") +
        checkItem(a.failed.length === 0, "Không còn học phần điểm F",
          a.failed.length ? a.failed.length + " học phần phải thi lại/học lại" : "Không có") +
        checkItem(a.missingNoGpa.length === 0, "Hoàn thành GDTC và GDQP-AN",
          a.missingNoGpa.length ? "Còn " + a.missingNoGpa.length + " học phần" : "Đã hoàn thành") +
        "</div></div>" +

      (failedRows ? '<div class="panel"><div class="panelHead"><h2>Học phần phải thi lại / học lại</h2>' +
        '<span class="hint">Điểm F không được tính vào TBC tích lũy</span></div>' +
        '<div class="tableWrap" style="max-height:280px"><table class="grid"><thead><tr><th>Mã</th><th>Học phần</th>' +
        '<th class="num">TC</th><th class="num">Điểm 10</th><th>Chữ</th><th class="col-note">Ghi chú</th></tr></thead><tbody>' +
        failedRows + "</tbody></table></div></div>" : "") +

      '<div class="panel"><div class="panelHead"><h2>Học phần bắt buộc còn phải học</h2>' +
        '<span class="hint">' + missing.length + " học phần · " + a.remainingRequiredCredits + " TC</span></div>" +
        (missing.length ? '<div class="tableWrap" style="max-height:460px"><table class="grid"><thead><tr><th>Kỳ</th><th>Mã HP</th>' +
          '<th>Tên học phần</th><th>Khối kiến thức</th><th class="num">TC</th><th>Trạng thái</th></tr></thead><tbody>' +
          missingRows + "</tbody></table></div>" : '<div class="note ok">Bạn đã hoàn thành toàn bộ học phần bắt buộc.</div>') +
        "</div>" +

      '<div class="panel"><div class="panelHead"><h2>Học phần tự chọn</h2>' +
        '<span class="hint">' + (a.electiveMode === "all"
          ? "Phải hoàn thành tất cả " + a.electivePool.length + " học phần (" + a.electiveRequired + " TC)"
          : "Cần tích lũy " + a.electiveRequired + " TC") +
        " · đã đạt " + a.electiveEarned + " TC</span></div>" +
        (a.remainingElectiveCredits > 0
          ? '<div class="note warn" style="margin-bottom:10px">' +
            (a.electiveMode === "all"
              ? "Còn <b>" + a.electiveMissing.length + " học phần</b> tự chọn (" + a.remainingElectiveCredits +
                " TC) chưa hoàn thành — theo CTĐT phải học hết."
              : "Còn thiếu <b>" + a.remainingElectiveCredits + " TC</b> tự chọn.") + "</div>"
          : '<div class="note ok" style="margin-bottom:10px">Đã hoàn thành toàn bộ học phần tự chọn.</div>') +
        '<div class="elecList">' + (elecItems || '<span class="muted small">Không có học phần tự chọn.</span>') + "</div>" +
        '<div class="tableFoot">' + (a.electiveMode === "all"
          ? "Danh sách " + a.electivePool.length + " học phần (" + a.electiveRequired + " TC) — tất cả đều phải tích lũy."
          : "Đã chọn " + a.electivePlannedCredits + "/" + a.electiveRequired + " TC.") + "</div></div>" +

      '<div class="panel"><div class="panelHead"><h2>Hạng tốt nghiệp &amp; dự báo</h2>' +
        '<span class="hint">' + a.forecast.remainingCredits + " TC còn lại được tính vào TBC</span></div>" +
        demoteHtml +
        retakeNote +
        (a.rows.filter((r) => r.status === "passed" && E.canImprove(r.letter, !!a.settings.includeCplusImprove)).length
          ? '<div class="note" style="margin-top:10px">Có <b>' +
            a.rows.filter((r) => r.status === "passed" && E.canImprove(r.letter, !!a.settings.includeCplusImprove)).length +
            '</b> học phần điểm C/D đủ điều kiện <b>học cải thiện</b> để nâng TBC tích lũy — mô phỏng ở tab <b>Cải thiện điểm</b>.' +
            (a.failed.length ? " Học phần điểm F thì bắt buộc học lại." : "") + "</div>"
          : "") +
        '<div class="tableWrap" style="border:0"><table class="targets" style="margin-top:12px"><thead><tr><th>Hạng</th><th class="num col-m-hide">Ngưỡng TBC hệ 4</th>' +
        '<th class="num">Cần đạt (hệ 4)</th><th class="num col-m-hide">Tương đương hệ 10</th><th>Chữ tối thiểu</th><th>Khả năng</th></tr></thead>' +
        "<tbody>" + targetRows + "</tbody></table></div>" +
        '<div class="note" style="margin-top:12px">Nếu tất cả ' + a.forecast.remainingCredits +
        " TC còn lại đều đạt 4,0 (điểm A) thì TBC cuối khóa tối đa là <b>" + fmt(a.forecast.maxGpa, 2) +
        "</b>. Nếu đều đạt 0 (F) thì thấp nhất là <b>" + fmt(a.forecast.minGpa, 2) + "</b>.</div></div>";

    $("#gradReport").innerHTML = html;
  }

  /* ---------------- Tab dự báo ---------------- */
  function renderForecast(a) {
    const fc = a.forecast;
    const avg10 = Number(state.ui.scenario || 7);
    const avg4 = E.g4From10(avg10);
    const final4 = E.finalGpaIf(fc, avg4);
    const finalCls = E.classify(final4);
    const W = fc.creditsNow, R = fc.remainingCredits;
    const final10 = (W + R) > 0
      ? (a.sum.gpa10Cum * W + avg10 * R) / (W + R)
      : 0;

    const targetRows = fc.targets.map((t) => {
      const tag = t.guaranteed ? '<span class="pill ok">Chắc chắn đạt</span>'
        : t.feasible ? '<span class="pill warn">Cần nỗ lực</span>'
        : '<span class="pill bad">Không khả thi</span>';
      const need4 = t.guaranteed ? '<span class="muted">đã đủ</span>'
        : t.feasible ? fmt(t.neededGpa4, 2) : "&gt; 4,00";
      return "<tr class=\"" + (t.feasible ? "feasible" : "infeasible") + "\">" +
        "<td><b>" + esc(t.name) + "</b><div class=\"grp\">TBC tích lũy ≥ " + fmt(t.minGpa4, 2) + "</div></td>" +
        '<td class="num">' + need4 + "</td>" +
        '<td class="num col-m-hide">' + (t.guaranteed || !t.feasible ? "" : "≈ " + fmt(t.neededGpa10, 1)) + "</td>" +
        "<td>" + (t.guaranteed || !t.feasible ? "" : "≥ " + esc(t.neededLetter)) + "</td>" +
        "<td>" + tag + "</td></tr>";
    }).join("");

    const html =
      '<div class="panel"><div class="panelHead"><h2>Nếu các môn còn lại đều đạt mức</h2>' +
        '<span class="hint">Còn ' + fc.remainingCredits + " TC phải học (được tính vào TBC)</span></div>" +
        '<div class="sliderRow">' +
        '<div class="sliderWrap"><label class="lbl" for="scenario">Điểm trung bình (hệ 10) của ' +
        fc.remainingCredits + " TC còn lại</label>" +
        '<input type="range" id="scenario" min="0" max="10" step="0.1" value="' + avg10 + '" />' +
        '<div class="scale"><span>0</span><span>5</span><span>10</span></div></div>' +
        '<div class="bigOut" id="scenarioVal">' + fmt(avg10, 1) + "</div></div>" +
        '<div class="grid2" style="margin-top:10px">' +
        '<div><div class="k muted small">TBC tích lũy cuối khóa (hệ 4)</div><div class="bigOut" id="scenarioGpa" style="color:' + finalCls.color + '">' + fmt(final4, 2) + "</div>" +
        '<div>Tương đương hệ 10: <b id="scenarioGpa10">' + fmt(final10, 1) + "</b></div></div>" +
        '<div><div class="k muted small">Hạng tốt nghiệp dự kiến</div><div class="bigOut" id="scenarioCls" style="color:' + finalCls.color + '">' + esc(finalCls.name) + "</div>" +
        "<div>" + (finalCls.key === "KĐ" ? "Chưa đạt ngưỡng tốt nghiệp 2,00" : "Đạt ngưỡng hạng " + esc(finalCls.name)) + "</div></div>" +
        "</div></div>" +

      '<div class="panel"><div class="panelHead"><h2>Mốc cần đạt để có từng hạng</h2>' +
        '<span class="hint">Điểm trung bình cần có ở ' + fc.remainingCredits + " TC còn lại</span></div>" +
        '<div class="tableWrap" style="border:0"><table class="targets"><thead><tr><th>Hạng muốn đạt</th><th class="num">Điểm TB cần</th>' +
        '<th class="num col-m-hide">Quy ra hệ 10</th><th>Chữ tối thiểu</th><th>Khả năng</th></tr></thead><tbody>' +
        targetRows + "</tbody></table></div>" +
        '<div class="note" style="margin-top:12px">' +
        (fc.targets[0].feasible
          ? "Ngay cả hạng Xuất sắc vẫn còn khả thi nếu các môn còn lại đạt trung bình " + fmt(fc.targets[0].neededGpa4, 2) + " (hệ 4)."
          : "Hạng <b>Xuất sắc</b> hiện <b>không khả thi</b>: cần trung bình " + fmt(fc.targets[0].neededGpa4, 2) +
            " hệ 4 ở " + fc.remainingCredits + " TC còn lại, vượt mức tối đa 4,00. Tối đa có thể đạt là <b>" + fmt(fc.maxGpa, 2) + "</b>.") +
        "</div>" +
        '<div class="tableFoot">Công thức: TBC cuối = (điểm hiện có + điểm các môn còn lại × số TC còn lại) / tổng TC tính điểm.</div></div>' +

      '<div class="panel"><div class="panelHead"><h2>Cấu trúc tín chỉ còn lại</h2></div>' +
        '<div class="statRow stats">' +
        "<div>Tín chỉ đã tính TBC<b>" + a.sum.credits4Cum + "</b></div>" +
        "<div>Bắt buộc còn lại<b>" + a.remainingRequiredCredits + "</b></div>" +
        "<div>Tự chọn còn thiếu<b>" + a.remainingElectiveCredits + "</b></div>" +
        "<div>Tốt nghiệp còn lại<b>" + a.remainingGradCredits + "</b></div>" +
        "<div>Tổng TC phải học<b>" + a.creditsToGo + "</b></div>" +
        "</div></div>";

    $("#forecastPane").innerHTML = html;
  }

  /* ---------------- Tab kế hoạch học tập theo kỳ dự kiến ---------------- */
  /** Số kỳ gợi ý: ~22 TC/kỳ (tải thực tế của HUBT), kẹp 1..10 */
  function suggestPlanTerms(a) {
    const tc = Number(a && a.creditsToGo) || 0;
    return Math.max(1, Math.min(10, Math.ceil(tc / 22) || 1));
  }

  function renderPlan(a) {
    const pane = $("#planPane");
    if (!pane) return;
    /* 0 = tự gợi ý số kỳ theo khối lượng còn lại (~22 TC/kỳ, thực tế của HUBT) */
    const remainingTc = Number(a.creditsToGo) || 0;
    const suggestedTerms = suggestPlanTerms(a);
    const numTerms = Math.max(1, Math.min(10, Number(state.ui.planNumTerms) || suggestedTerms));
    const targetG10 = isFinite(Number(state.ui.planTargetG10)) ? Number(state.ui.planTargetG10) : 7;

    const p = E.planSemesters({
      auditResult: a,
      assignments: state.planTerms || {},
      numTerms,
      targetG10,
      autoFill: false,
    });

    const termCards = p.terms.map((t) => {
      const kindMap = {};
      t.items.forEach((it) => { kindMap[it.kind] = (kindMap[it.kind] || 0) + 1; });
      const kindSummary = Object.keys(kindMap).map((k) => k + ": " + kindMap[k]).join(" · ") || "Chưa gán môn";
      return '<div class="card">' +
        '<div class="k">Kỳ dự kiến ' + t.term + '</div>' +
        '<div class="v">' + t.creditsAll + ' TC <span class="small muted">(' + t.count + ' môn)</span></div>' +
        '<div class="d">TBC sau kỳ: <b>' + fmt(t.gpaAfter, 2) + '</b> (' + esc(t.classAfter.name) + ')</div>' +
        '<div class="d muted">' + esc(kindSummary) + "</div>" +
        "</div>";
    }).join("");

    const optsHtml = (cur) => {
      let s = '<option value="">— Chưa xếp kỳ —</option>';
      for (let i = 1; i <= numTerms; i++) {
        s += '<option value="' + i + '"' + (Number(cur) === i ? " selected" : "") + ">Kỳ dự kiến " + i + "</option>";
      }
      return s;
    };

    const itemRows = p.items.map((it) => {
      const c = it.course;
      const curTerm = (state.planTerms || {})[c.code] || "";
      const kindPill = it.kind === "Nợ điểm F" ? '<span class="pill bad">' + esc(it.kind) + "</span>"
        : it.kind === "Tốt nghiệp" ? '<span class="pill info">' + esc(it.kind) + "</span>"
        : it.kind === "Tự chọn" ? '<span class="pill warn">' + esc(it.kind) + "</span>"
        : '<span class="pill grey">' + esc(it.kind) + "</span>";
      return "<tr>" +
        '<td class="term">' + (c.term === 0 ? "Kỳ 0" : "Kỳ " + c.term) + "</td>" +
        '<td class="code">' + esc(c.code) + "</td>" +
        "<td>" + esc(c.name) + (c.noGpa ? ' <span class="tag">Không tính TBC</span>' : "") + "</td>" +
        "<td>" + kindPill + "</td>" +
        '<td class="num">' + c.credits + "</td>" +
        '<td><select data-plan-term="' + esc(c.code) + '">' + optsHtml(curTerm) + "</select></td>" +
        "</tr>";
    }).join("");

    const cardHtml = p.items.map((it) => {
      const c = it.course;
      const curTerm = (state.planTerms || {})[c.code] || "";
      const kindPill = it.kind === "Nợ điểm F" ? '<span class="pill bad">' + esc(it.kind) + "</span>"
        : it.kind === "Tốt nghiệp" ? '<span class="pill info">' + esc(it.kind) + "</span>"
        : it.kind === "Tự chọn" ? '<span class="pill warn">' + esc(it.kind) + "</span>"
        : '<span class="pill grey">' + esc(it.kind) + "</span>";
      return '<div class="mCard">' +
        '<div class="mCardHead"><div class="mCardTitle">' + esc(c.name) + "</div>" + kindPill + "</div>" +
        '<div class="mCardMeta"><span class="code">' + esc(c.code) + "</span> · " +
          (c.term === 0 ? "Kỳ 0" : "Kỳ " + c.term) + " · <b>" + c.credits + " TC</b>" +
          (c.noGpa ? ' <span class="tag">Không tính TBC</span>' : "") + "</div>" +
        '<div class="mCardCtrl"><select data-plan-term="' + esc(c.code) + '">' + optsHtml(curTerm) + "</select></div>" +
        "</div>";
    }).join("");

    /* Hộp cảnh báo: thứ tự môn (nhóm đánh số / kỳ CTĐT), tải tín chỉ, kỳ trống, môn chưa xếp */
    const wlist = p.warnings || [];
    const planWarnHtml = wlist.length
      ? '<div class="note warn" style="margin-bottom:12px"><b>' + wlist.length + " lưu ý về kế hoạch:</b><ul style=\"margin:6px 0 0 18px;padding:0\">" +
        wlist.map((w) => "<li>" + esc(w.message) + "</li>").join("") + "</ul></div>"
      : '<div class="note ok" style="margin-bottom:12px">Không thấy vấn đề về thứ tự môn hay tải tín chỉ từng kỳ.</div>';
    const planNote =
      '<div class="note" style="margin-bottom:0">CTĐT của trường không ghi học phần tiên quyết, nên app chỉ kiểm tra ' +
      "thứ tự theo nhóm môn đánh số (… 1, 2, 3) và theo kỳ trong CTĐT; ngưỡng tải mỗi kỳ là " + p.termMaxCredits +
      " TC. Bạn nên đối chiếu lại với thời khoá biểu / cố vấn học tập.<br>" +
      "TBC sau mỗi kỳ là <b>một kịch bản</b>: giả định mọi học phần còn lại đều đạt đúng điểm mục tiêu (" +
      fmt(p.targetG10, 1) + " hệ 10), nên chỉ là mốc tham chiếu — xem khoảng cao/thấp ở tab <b>Dự báo hạng</b>.</div>";

    const html =
      '<div class="panel"><div class="panelHead"><h2>Kế hoạch học tập theo kỳ dự kiến</h2>' +
        '<span class="hint">' + p.items.length + " học phần còn lại · Tổng " +
        p.items.reduce((s, it) => s + it.course.credits, 0) + " TC</span></div>" +
        '<div class="importRow" style="margin-bottom:12px">' +
        '<label style="font-size:13px">Số kỳ dự kiến còn lại <input type="number" id="planNumTerms" min="1" max="10" step="1" style="width:74px" value="' + numTerms + '" /></label>' +
        '<label style="font-size:13px">Điểm mục tiêu (hệ 10) <input type="number" id="planTargetG10" min="0" max="10" step="0.1" style="width:82px" value="' + targetG10 + '" /></label>' +
        '<button class="btn primary sm" id="btnPlanAuto">Tự động chia đều theo kỳ</button>' +
        '<button class="btn sm" id="btnPlanClear">Xóa phân kỳ</button>' +
        '<span class="hint">Ưu tiên môn nợ F &amp; môn kỳ thấp vào các kỳ đầu; Thực tập / Tốt nghiệp xếp vào kỳ cuối (' + p.targetLetter + " = " + fmt(p.targetG4, 1) + "). Gợi ý ~22 TC/kỳ ⇒ " + suggestedTerms + " kỳ.</span>" +
        "</div>" +
        planWarnHtml +
        '<div class="cards" style="margin-bottom:0">' + termCards + "</div>" +
        "</div>" +

      '<div class="panel">' + planNote + "</div>" +

      '<div class="panel"><div class="panelHead"><h2>Phân bổ chi tiết từng học phần còn lại</h2>' +
        '<span class="hint">Chưa xếp kỳ: ' + p.unassigned.length + " học phần</span></div>" +
        (p.items.length
          ? '<div class="mobileCards">' + cardHtml + "</div>" +
            '<div class="tableWrap desktopTableWrap" style="max-height:520px"><table class="grid"><thead><tr>' +
            '<th>Kỳ CTĐT</th><th>Mã HP</th><th>Tên học phần</th><th>Nhóm</th><th class="num">TC</th><th>Kỳ dự kiến</th>' +
            "</tr></thead><tbody>" + itemRows + "</tbody></table></div>"
          : '<div class="note ok">Bạn đã hoàn thành toàn bộ học phần — không còn môn nào cần xếp kỳ!</div>') +
        "</div>";

    pane.innerHTML = html;
  }

  /* ---------------- Tab học cải thiện ---------------- */
  function renderImprove(a) {
    const picks = state.ui.improvePicks || {};
    const target = Number(state.ui.improveTarget) || 8;
    const includeCplus = !!state.settings.includeCplusImprove;

    const eligible = a.rows.filter((r) => r.status === "passed" && E.canImprove(r.letter, includeCplus));
    const eligibleCredits = eligible.reduce((t, r) => t + r.course.credits, 0);
    const justCplus = a.rows.filter((r) => r.status === "passed" && r.letter === "C+");
    const failed = a.failed;

    const plan = E.planImprove({
      courses: COURSES,
      grades: gradesArray(),
      settings: settingsForAudit(),
      picks,
    });

    const allChecked = eligible.length > 0 && eligible.every((r) => {
      const v = picks[r.course.code];
      return v !== undefined && v !== null && v !== "";
    });
    const rowHtml = eligible.map((r) => {
      const c = r.course;
      const pickVal = picks[c.code];
      const checked = pickVal !== undefined && pickVal !== null && pickVal !== "";
      const planRow = plan.rows.find((x) => x.course.code === c.code);
      return "<tr>" +
        '<td><input type="checkbox" data-imp="' + esc(c.code) + '" ' + (checked ? "checked" : "") + " /></td>" +
        '<td class="code">' + esc(c.code) + "</td>" +
        "<td>" + esc(c.name) + "</td>" +
        '<td class="num">' + c.credits + "</td>" +
        '<td class="num">' + fmt(r.g10, 1) + "</td>" +
        "<td><span class=\"pill " + (r.letter === "C+" ? "warn" : "info") + '">' + esc(r.letter) + "</span></td>" +
        '<td class="num col-g4">' + fmt(r.g4, 1) + "</td>" +
        '<td><input class="score" type="number" min="0" max="10" step="0.1" data-impscore="' + esc(c.code) +
          '" value="' + (checked ? Number(pickVal) : "") + '" placeholder="' + target + '" /></td>' +
        '<td class="num mono">' + (planRow ? (planRow.deltaPoints > 0 ? "+" + fmt(planRow.deltaPoints, 1) : "0,0") : "—") + "</td>" +
        "</tr>";
    }).join("");

    /* Gợi ý tối ưu: cải thiện dần các môn lên A cho tới khi lên hạng */
    const nextCls = E.nextClass(plan.classBefore.key);
    let advisor = "";
    if (!eligible.length) {
      advisor = '<div class="note">Không có học phần nào thuộc diện được học cải thiện. Học phần điểm F thì bắt buộc học lại (xem tab Xét tốt nghiệp).</div>';
    } else if (plan.classBefore.key === "XS") {
      advisor = '<div class="note ok">Bạn đang ở hạng cao nhất (Xuất sắc) — không cần cải thiện để lên hạng.</div>';
    } else {
      const sorted = eligible.slice().sort((x, y) => (y.course.credits * (4 - y.g4)) - (x.course.credits * (4 - x.g4)));
      const simPicks = {};                 // gợi ý độc lập với các môn đang tick
      let used = [];
      let reached = null;
      for (const r of sorted) {
        simPicks[r.course.code] = 10;          // giả định cải thiện lên A
        used.push(r);
        const p = E.planImprove({ courses: COURSES, grades: gradesArray(), settings: settingsForAudit(), picks: simPicks });
        if (p.classAfter.key !== plan.classBefore.key) { reached = { p, used: used.slice() }; break; }
      }
      if (reached) {
        advisor = '<div class="note ok">Chỉ tính riêng các học phần C/D (không kể lựa chọn đang tick): để lên hạng <b>' +
          esc(nextCls ? nextCls.name : "cao hơn") + "</b>, cần cải thiện " +
          "<b>" + reached.used.length + " học phần</b> (" + reached.used.reduce((t, r) => t + r.course.credits, 0) +
          " TC) lên điểm A: " +
          reached.used.map((r) => esc(r.course.name) + " (" + esc(r.course.code) + ", " + r.course.credits + " TC)").join(", ") +
          ". Khi đó TBC tích lũy ≈ <b>" + fmt(reached.p.gpaAfter, 2) + "</b> → " + esc(reached.p.classAfter.name) + ".</div>";
      } else {
        const allPicks = Object.assign({}, picks);
        eligible.forEach((r) => { allPicks[r.course.code] = 10; });
        const maxPlan = E.planImprove({ courses: COURSES, grades: gradesArray(), settings: settingsForAudit(), picks: allPicks });
        advisor = '<div class="note warn">Cải thiện <b>toàn bộ ' + eligible.length + " học phần</b> (" + eligibleCredits +
          " TC) lên điểm A thì TBC tích lũy tối đa chỉ đạt <b>" + fmt(maxPlan.gpaAfter, 2) + "</b> — chưa đủ lên hạng " +
          esc(nextCls ? nextCls.name : "cao hơn") + ". Cần thêm tín chỉ mới hoặc điểm cao ở các học phần còn lại.</div>";
      }
    }

    const improveCardsHtml = eligible.map((r) => {
      const c = r.course;
      const pickVal = picks[c.code];
      const checked = pickVal !== undefined && pickVal !== null && pickVal !== "";
      const planRow = plan.rows.find((x) => x.course.code === c.code);
      return '<div class="mCard ' + (checked ? "done" : "") + '">' +
        '<div class="mCardHead">' +
          '<input type="checkbox" data-imp="' + esc(c.code) + '" ' + (checked ? "checked" : "") + " />" +
          '<div class="mCardTitle">' + esc(c.name) + "</div>" +
          '<span class="pill ' + (r.letter === "C+" ? "warn" : "info") + '">' + esc(r.letter) + " (" + fmt(r.g10, 1) + ")</span>" +
        "</div>" +
        '<div class="mCardMeta"><span class="code">' + esc(c.code) + "</span> · <b>" + c.credits + " TC</b> · Hệ 4: " + fmt(r.g4, 1) +
          (planRow && planRow.deltaPoints > 0 ? ' · <b style="color:var(--ok)">+' + fmt(planRow.deltaPoints, 1) + " đ</b>" : "") + "</div>" +
        '<div class="mCardCtrl"><span class="small muted">Điểm dự kiến:</span>' +
          '<input class="score" type="number" min="0" max="10" step="0.1" inputmode="decimal" data-impscore="' + esc(c.code) +
          '" value="' + (checked ? Number(pickVal) : "") + '" placeholder="' + target + '" /></div>' +
        "</div>";
    }).join("");

    const html =
      '<div class="panel"><div class="panelHead"><h2>Điều kiện học cải thiện</h2>' +
        '<span class="hint">Sổ tay sinh viên HUBT</span></div>' +
        '<div class="checklist">' +
        '<div class="checkItem ok"><div class="mark">✓</div><div><div class="t">Được học cải thiện: điểm C (5,5–6,2) và D (4,0–5,4)</div>' +
          '<div class="s">' + eligible.length + " học phần trong bảng điểm của bạn (" + eligibleCredits + " TC) — dùng điểm cao nhất để tính TBC tích lũy.</div></div></div>" +
        '<div class="checkItem ' + (failed.length ? "no" : "ok") + '"><div class="mark">' + (failed.length ? "!" : "✓") + "</div><div>" +
          '<div class="t">Điểm F: bắt buộc học lại</div><div class="s">' +
          (failed.length ? failed.map((r) => esc(r.course.name)).join(", ") + " — học phần bắt buộc phải học lại, tự chọn thì học lại hoặc đổi học phần tương đương."
            : "Không có học phần điểm F.") + "</div></div></div>" +
        '<div class="checkItem ok"><div class="mark">✓</div><div><div class="t">Điểm cao nhất trong các lần học được tính vào TBC tích lũy</div>' +
          '<div class="s">Mọi lần học vẫn được lưu trong hồ sơ học tập.</div></div></div>' +
        "</div>" +
        (justCplus.length
          ? '<label class="check" style="margin-top:12px"><input type="checkbox" id="impCplus" ' +
            (includeCplus ? "checked" : "") + " /> Cho phép cải thiện cả học phần điểm C+ (6,3–6,9) — ngoài phạm vi Sổ tay nêu, cần hỏi Phòng QLĐT</label>"
          : "") +
        '<div class="note" style="margin-top:12px">' + esc(E.IMPROVE.postponeNote) + "</div>" +
        "</div>" +

      '<div class="panel"><div class="panelHead"><h2>Mô phỏng cải thiện</h2>' +
        '<span class="hint">Chọn học phần, nhập điểm dự kiến — TBC cập nhật ngay</span></div>' +
        '<div class="importRow" style="margin-bottom:10px">' +
        '<button class="btn sm" id="impAll">Chọn tất cả</button>' +
        '<button class="btn sm" id="impNone">Bỏ chọn</button>' +
        '<label style="font-size:13px">Điểm mục tiêu <input type="number" id="impTarget" min="0" max="10" step="0.1" style="width:90px" value="' + target + '" /></label>' +
        '<button class="btn sm" id="impApply">Áp dụng cho môn đã chọn</button>' +
        '<span class="hint" style="flex-basis:100%">' + eligible.length + " học phần đủ điều kiện cải thiện · " +
        eligibleCredits + " TC</span></div>" +
        (eligible.length
          ? '<div class="mobileCards">' + improveCardsHtml + "</div>" +
            '<div class="tableWrap desktopTableWrap"><table class="grid"><thead><tr>' +
            '<th style="width:34px"><input type="checkbox" id="impAllBox" ' + (allChecked ? "checked" : "") +
            ' title="Chọn/bỏ chọn tất cả" /></th>' +
            "<th>Mã HP</th><th>Học phần</th><th class='num'>TC</th><th class='num'>Điểm hiện tại</th>" +
            "<th>Chữ</th><th class='num'>Hệ 4</th><th style='width:110px'>Điểm dự kiến</th><th class='num' title='(Điểm hệ 4 mới − cũ) × số tín chỉ'>Δ điểm (TC × hệ 4)</th>" +
            "</tr></thead><tbody>" + rowHtml + "</tbody></table></div>" +
            '<div class="tableFoot">Tick ô đầu dòng để đưa học phần vào mô phỏng — “Điểm dự kiến” là điểm bạn định đạt khi học lại.</div>'
          : '<div class="note">Không có học phần nào đủ điều kiện cải thiện.</div>') +
        "</div>" +

      '<div class="panel"><div class="panelHead"><h2>Kết quả mô phỏng</h2></div>' +
        (plan.rows.length === 0
          ? '<div class="note" style="margin-bottom:12px">Chưa chọn học phần nào — bảng trên đang ở trạng thái mô phỏng trống.</div>'
          : "") +
        '<div class="grid2">' +
        "<div><div class='kLabel'>TBC tích lũy hiện tại</div><div class='bigOut'>" + fmt(plan.gpaBefore, 2) +
          ' <span class="muted" style="font-size:16px">→ ' + fmt(plan.gpaAfter, 2) + "</span></div>" +
          "<div>Hạng: <b>" + esc(plan.classBefore.name) + "</b> → <b>" + esc(plan.classAfter.name) + "</b>" +
          (plan.deltaGpa > 0 ? ' <span class="pill ok">+' + fmt(plan.deltaGpa, 2) + "</span>" : "") + "</div></div>" +
        "<div><div class='kLabel'>Quy mô cải thiện</div><div class='" +
          (plan.rows.length ? "bigOut" : "mediumOut") + "'>" + plan.rows.length + " môn</div>" +
          "<div>" + plan.improvedCredits + " TC · tổng Δ điểm = " + fmt(plan.deltaPoints, 2) + "</div></div>" +
        "</div>" +
        (plan.rows.length
          ? '<div class="tableFoot">Chi tiết: ' + plan.rows.map((r) => esc(r.course.name) + " " + fmt(r.oldG10, 1) + "→" + fmt(r.newG10, 1)).join(" · ") + "</div>"
          : "") +
        "</div>" +

      '<div class="panel"><div class="panelHead"><h2>Gợi ý để lên hạng</h2></div>' + advisor + "</div>";

    if ($("#improvePane")) $("#improvePane").innerHTML = html;
  }

  /* ---------------- Tab quy đổi ---------------- */
  function renderConvert() {
    const raw = $("#cv10") ? String($("#cv10").value).replace(",", ".").trim() : "7.5";
    const v = Number(raw === "" ? NaN : raw);
    const band = isFinite(v) ? E.bandOf10(Math.max(0, Math.min(10, v))) : null;
    if ($("#cvOut")) {
      $("#cvOut").innerHTML = band
        ? 'Điểm chữ <b>' + band.letter + "</b> · Hệ 4 <b>" + fmt(band.g4, 1) + "</b> · " +
          (E.isPassLetter(band.letter) ? '<span class="pill ok">Đạt</span>' : '<span class="pill bad">Không đạt</span>') +
          ' · <span class="muted">' + band.rank + "</span>"
        : "—";
    }
    const tb = $("#cvTable");
    const curLetter = isFinite(v) ? E.letterFrom10(Math.max(0, Math.min(10, v))) : null;
    if (tb) {
      tb.innerHTML = E.BANDS.map((b) =>
        "<tr" + (curLetter === b.letter ? ' class="hl"' : "") + ">" +
        "<td><b>" + b.letter + "</b></td><td>" + esc(b.rank) + "</td>" +
        '<td class="num">' + (b.letter === "F" ? "&lt; 4,0" : fmt(b.min, 1) + " – " + fmt(b.max, 1)) + "</td>" +
        '<td class="num">' + fmt(b.g4, 1) + "</td>" +
        "<td>" + (E.isPassLetter(b.letter) ? '<span class="pill ok">Đạt</span>' : '<span class="pill bad">Không đạt</span>') + "</td></tr>"
      ).join("");
    }
  }

  /* ---------------- Tab cài đặt ---------------- */
  function renderSettings() {
    const s = state.settings;
    const a = runAudit();
    const set = (id, val) => { const el = $(id); if (el) el.value = val; };
    set("#setName", state.meta.studentName || "");
    set("#setCode", state.meta.studentCode || "");
    set("#setProgram", state.meta.programTitle || "");
    if ($("#setProgram")) $("#setProgram").title = state.meta.programTitle || "";
    set("#setTotal", a.totalCredits);
    set("#setElective", s.electiveCredits);
    set("#setElectiveMode", s.electiveMode || "all");
    if ($("#setElective")) $("#setElective").disabled = (s.electiveMode || "all") === "all";
    set("#setGradOption", s.gradOption);
    set("#setRetake", s.retakeCredits === null || s.retakeCredits === undefined ? "" : s.retakeCredits);
    if ($("#setExcludeNoGpa")) $("#setExcludeNoGpa").checked = !!s.excludeNoGpa;
    if ($("#setDiscipline")) $("#setDiscipline").checked = !!s.disciplineSanctioned;

    const box = $("#configSum");
    if (box) {
      const ok = Math.abs(a.plannedTotal - a.totalCredits) < 0.01;
      box.className = "configSum" + (ok ? "" : " bad");
      box.innerHTML = (a.electiveMode === "all" ? "Học hết CTĐT: " : "Cấu hình tự chọn: ") + "<b>" + a.requiredTotal + " TC bắt buộc</b> + <b>" +
        a.electiveRequired + " TC tự chọn</b> + <b>" + a.gradOption.credits +
        " TC tốt nghiệp</b> = <b>" + a.plannedTotal + " TC</b>" +
        (ok ? ' <span class="pill ok">tổng dùng để xét: ' + a.totalCredits + " TC</span>"
            : ' <span class="pill bad">tổng đang đặt: ' + s.totalCredits + " TC</span>");
    }
  }


  /* ---------------- Báo cáo in / PDF ---------------- */
  function reportStyles() {
    return `
    @page { size: A4; margin: 12mm 10mm 14mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { background: #fff; margin: 0; }
    body { font: 11.5px/1.45 "Segoe UI", Roboto, Arial, sans-serif; color: #16202e; padding: 0; }
    .sheet { max-width: 190mm; margin: 0 auto; padding: 6mm 0; }
    .rhead { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      border-bottom: 2px solid #0d4c8c; padding-bottom: 8px; margin-bottom: 10px; }
    .rhead .brand { font-size: 9.5px; letter-spacing: .4px; text-transform: uppercase; color: #4d5b70; font-weight: 700; }
    .rhead h1 { font-size: 17px; margin: 3px 0 2px; letter-spacing: -.2px; }
    .rhead .sub { font-size: 10.5px; color: #4d5b70; }
    .rhead .meta { text-align: right; font-size: 10px; color: #4d5b70; white-space: nowrap; }
    .who { display: flex; flex-wrap: wrap; gap: 4px 18px; font-size: 11.5px; margin-bottom: 10px; }
    .who b { font-size: 12.5px; }
    h2 { font-size: 12.5px; margin: 14px 0 6px; padding-left: 7px; border-left: 3px solid #16a3a0;
      text-transform: uppercase; letter-spacing: .3px;
      break-after: avoid; page-break-after: avoid; break-inside: avoid; }
    table { break-before: avoid; }
    table caption { caption-side: top; text-align: left; font-size: 10px; color: #55627a; padding-bottom: 3px; }
    .verdict { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 8px 0 2px; }
    .badge { font-size: 15px; font-weight: 800; color: #fff; padding: 7px 12px; border-radius: 7px; }
    .verdict .note { font-size: 11px; color: #4d5b70; }
    .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 8px 0 4px; }
    .stats div { border: 1px solid #d8e1ee; border-radius: 6px; padding: 5px 8px;
      display: flex; flex-direction: column; justify-content: space-between; min-height: 34px; }
    .stats .k { font-size: 9px; text-transform: uppercase; letter-spacing: .2px; color: #55627a; font-weight: 700; line-height: 1.25; }
    .stats .v { font-size: 14px; font-weight: 800; margin-top: 2px; }
    ul.cond { margin: 4px 0 0; padding: 0; list-style: none; }
    ul.cond li { display: flex; gap: 6px; padding: 2.5px 0; border-bottom: 1px dotted #dbe3ee; font-size: 11px; }
    ul.cond li .m { width: 12px; font-weight: 800; }
    .ok { color: #15803d; }
    .no { color: #b91c1c; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; margin-top: 4px; }
    thead { display: table-header-group; }
    th { text-align: left; background: #eef3fa; border: 1px solid #cfd9e6; padding: 4px 6px;
      font-size: 9px; text-transform: uppercase; letter-spacing: .2px; color: #3c4a5e; }
    td { border: 1px solid #dbe3ee; padding: 3.5px 6px; vertical-align: top; }
    tbody tr:nth-child(even) td { background: #f9fbfe; }
    tr { page-break-inside: avoid; }
    td.num, th.num { text-align: right; }
    .mono { font-family: Consolas, "Courier New", monospace; font-size: 10px; }
    .summary { font-size: 10.5px; color: #3c4a5e; margin: 4px 0 0; }
    .foot { margin-top: 14px; padding-top: 6px; border-top: 1px solid #cfd9e6; font-size: 9px; color: #6b7a90;
      display: flex; justify-content: space-between; gap: 10px; }
    .pagebreak { page-break-before: always; }
    @media screen { body { background: #eef2f8; } .sheet { background: #fff; padding: 10mm 10mm 12mm;
      box-shadow: 0 4px 24px rgba(16,24,40,.12); margin: 16px auto; max-width: 210mm; } }
    @media print { .sheet { padding: 0; margin: 0; max-width: none; } }
    `;
  }

  function buildReportHtml(a) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const dateStr = pad(now.getDate()) + "/" + pad(now.getMonth() + 1) + "/" + now.getFullYear() +
      " " + pad(now.getHours()) + ":" + pad(now.getMinutes());
    const cls = a.currentClass;
    const verdictText = a.eligible ? a.awardedClass.name : (a.qualifiesGpa ? "Chưa đủ điều kiện" : "Chưa đạt");
    const verdictColor = a.eligible ? a.awardedClass.color : (a.qualifiesGpa ? "#b45309" : "#b91c1c");

    const stats = [
      ["TBC tích lũy (hệ 4)", fmt(a.sum.gpa4Cum)],
      ["TBC học tập (hệ 4)", fmt(a.sum.gpa4)],
      ["TBC học tập (hệ 10)", fmt(a.sum.gpa10, 1)],
      ["Tín chỉ tích lũy", a.earnedCredits + "/" + a.totalCredits],
      ["Tín chỉ còn phải học", String(a.creditsToGo)],
      ["Hạng hiện tại", cls.name],
    ].map((p) => '<div><div class="k">' + esc(p[0]) + '</div><div class="v">' + esc(p[1]) + "</div></div>").join("");

    const conds = [
      [a.qualifiesGpa, "Điểm TBC tích lũy toàn khóa ≥ 2,00 (hệ 4)", "Hiện tại " + fmt(a.sum.gpa4Cum, 2)],
      [a.missingRequired.length === 0, "Hoàn thành toàn bộ học phần bắt buộc",
        a.missingRequired.length ? "Còn " + a.missingRequired.length + " HP (" + a.remainingRequiredCredits + " TC)" : "Đã hoàn thành"],
      [a.electiveMode === "all" ? a.electiveMissing.length === 0 : a.electiveEarned >= a.electiveRequired,
        a.electiveMode === "all" ? "Hoàn thành toàn bộ học phần tự chọn" : "Đủ tín chỉ tự chọn",
        a.electiveEarned + "/" + a.electiveRequired + " TC" + (a.remainingElectiveCredits ? " · còn " + a.remainingElectiveCredits + " TC" : "")],
      [a.remainingGradCredits === 0, "Hoàn thành " + a.gradOption.name + " (" + a.gradOption.credits + " TC)",
        a.remainingGradCredits ? "Còn " + a.remainingGradCredits + " TC" : "Đã hoàn thành"],
      [a.earnedCredits + a.gradEarned >= a.totalCredits, "Đủ tổng " + a.totalCredits + " TC (không kể GDTC, GDQP)",
        "Hiện có " + (a.earnedCredits + a.gradEarned) + " TC"],
      [a.failed.length === 0, "Không còn học phần điểm F",
        a.failed.length ? a.failed.length + " HP phải thi lại/học lại" : "Không có"],
      [a.missingNoGpa.length === 0, "Hoàn thành GDTC và GDQP-AN",
        a.missingNoGpa.length ? "Còn " + a.missingNoGpa.length + " HP" : "Đã hoàn thành"],
    ].map((c) => '<li><span class="m ' + (c[0] ? "ok" : "no") + '">' + (c[0] ? "✓" : "✗") + "</span>" +
      "<span>" + esc(c[1]) + " — <i>" + esc(c[2]) + "</i></span></li>").join("");

    const missing = a.missingRequired.slice().sort((x, y) =>
      (x.course.term - y.course.term) || x.course.name.localeCompare(y.course.name, "vi"));
    const missingTc = missing.reduce((s, r) => s + r.course.credits, 0);
    const missingTable = missing.length
      ? '<table><thead><tr><th style="width:38px">Kỳ</th><th style="width:86px">Mã HP</th><th>Học phần</th>' +
        '<th style="width:96px">Khối kiến thức</th><th class="num" style="width:34px">TC</th><th style="width:70px">Trạng thái</th></tr></thead><tbody>' +
        missing.map((r) => "<tr><td>" + (r.course.term === 0 ? "0" : r.course.term) + '</td><td class="mono">' +
          esc(r.course.code) + "</td><td>" + esc(r.course.name) + "</td><td>" + esc(r.course.group || "") +
          '</td><td class="num">' + r.course.credits + "</td><td>" +
          (r.status === "failed" ? "Điểm F" : "Chưa học") + "</td></tr>").join("") +
        "</tbody></table>"
      : '<div class="summary">Đã hoàn thành toàn bộ học phần bắt buộc.</div>';

    const failedTable = a.failed.length
      ? '<h2>Học phần phải thi lại / học lại</h2><table><thead><tr><th style="width:86px">Mã HP</th><th>Học phần</th>' +
        '<th class="num" style="width:34px">TC</th><th class="num" style="width:60px">Điểm 10</th><th style="width:44px">Chữ</th></tr></thead><tbody>' +
        a.failed.map((r) => '<tr><td class="mono">' + esc(r.course.code) + "</td><td>" + esc(r.course.name) +
          '</td><td class="num">' + r.course.credits + '</td><td class="num">' + fmt(r.g10, 1) +
          "</td><td>" + esc(r.letter || "F") + "</td></tr>").join("") +
        "</tbody></table>"
      : "";

    const elecMissing = a.electiveMissing ? a.electiveMissing.slice().sort((x, y) => x.course.name.localeCompare(y.course.name, "vi")) : [];
    const elecTable = elecMissing.length
      ? '<h2>Học phần tự chọn chưa hoàn thành (' + elecMissing.length + " HP · " +
        elecMissing.reduce((s, r) => s + r.course.credits, 0) + " TC)</h2>" +
        '<table><thead><tr><th style="width:86px">Mã HP</th><th>Học phần</th>' +
        '<th class="num" style="width:34px">TC</th><th style="width:70px">Trạng thái</th></tr></thead><tbody>' +
        elecMissing.map((r) => '<tr><td class="mono">' + esc(r.course.code) + "</td><td>" + esc(r.course.name) +
          '</td><td class="num">' + r.course.credits + "</td><td>" +
          (r.status === "failed" ? "Điểm F" : "Chưa học") + "</td></tr>").join("") +
        "</tbody></table>"
      : "";

    const targets = a.forecast.targets.map((t) => "<tr>" +
      "<td><b>" + esc(t.name) + "</b></td><td>" + fmt(t.minGpa4, 2) + "</td>" +
      "<td>" + (t.guaranteed ? "đã đủ" : t.feasible ? fmt(t.neededGpa4, 2) : "> 4,00") + "</td>" +
      "<td>" + (t.guaranteed || !t.feasible ? "—" : "≈ " + fmt(t.neededGpa10, 1)) + "</td>" +
      "<td>" + (t.guaranteed ? "Chắc chắn đạt" : t.feasible ? "Còn khả thi" : "Không khả thi") + "</td></tr>").join("");

    const graded = a.rows.filter((r) => r.status !== "empty").slice().sort((x, y) =>
      (x.course.term - y.course.term) || x.course.name.localeCompare(y.course.name, "vi"));
    const transcriptTable = graded.length
      ? '<h2>Kết quả học tập (' + graded.length + " học phần)</h2>" +
        '<table><thead><tr><th style="width:34px">Kỳ</th><th style="width:84px">Mã HP</th><th>Học phần</th>' +
        '<th class="num" style="width:30px">TC</th><th class="num" style="width:46px">Điểm 10</th>' +
        '<th style="width:32px">Chữ</th><th class="num" style="width:38px">Hệ 4</th></tr></thead><tbody>' +
        graded.map((r) => "<tr><td>" + (r.course.term === 0 ? "0" : r.course.term) + '</td><td class="mono">' +
          esc(r.course.code) + "</td><td>" + esc(r.course.name) + (r.course.noGpa ? ' <i>(không tính TBC)</i>' : "") +
          '</td><td class="num">' + r.course.credits + '</td><td class="num">' + fmt(r.g10, 1) +
          "</td><td>" + esc(r.letter || "—") + '</td><td class="num">' + fmt(r.g4, 1) + "</td></tr>").join("") +
        "</tbody></table>"
      : "";

    const demote = a.demote
      ? '<div class="summary">Hạng bị hạ một mức: ' +
        (a.demoteByRetake ? "tín chỉ thi lại/học lại (" + a.retakeCredits + " TC) vượt 5% (" + fmt(a.retakeLimit, 2) + " TC). " : "") +
        (a.demoteByDiscipline ? "Đã bị kỷ luật từ cảnh cáo trở lên." : "") + "</div>"
      : "";
    const retakeNote = (a.retakeBreakdown && a.retakeBreakdown.length)
      ? '<div class="note">Tín chỉ học lại đang tính: <b>' + a.retakeCredits + " / " + fmt(a.retakeLimit, 2) +
        " TC</b> (ngưỡng 5%) — " + a.retakeBreakdown.map((r) => esc(r.name) + " (" + r.credits + " TC" +
        (r.passedNow ? ", đã qua sau khi học lại" : ", đang F") + ")").join("; ") + ".</div>"
      : "";

    return '<!doctype html><html lang="vi"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      "<title>Báo cáo học tập – " + esc(state.meta.studentName || "sinh viên") + "</title>" +
      "<style>" + reportStyles() + "</style></head><body><div class=\"sheet\">" +

      '<div class="rhead"><div><div class="brand">HUBT · Trường Đại học Kinh doanh và Công nghệ Hà Nội</div>' +
      "<h1>Báo cáo học tập &amp; điều kiện tốt nghiệp</h1>" +
      '<div class="sub">Khóa 28 · Ngành Răng – Hàm – Mặt · Quy chế đào tạo theo tín chỉ</div></div>' +
      '<div class="meta">Xuất ngày ' + dateStr + "<br>MSV " + esc(state.meta.studentCode || "—") + "</div></div>" +

      '<div class="who"><span>Họ tên: <b>' + esc(state.meta.studentName || "—") + "</b></span>" +
      "<span>Chương trình: " + esc((state.meta.programTitle || "Đại học chính quy – Khóa 28 – Răng Hàm Mặt")).slice(0, 120) + "</span></div>" +

      '<div class="verdict"><div class="badge" style="background:' + verdictColor + '">' + esc(verdictText) + "</div>" +
      '<div class="note">' + (a.eligible
        ? "Đủ điều kiện tốt nghiệp theo dữ liệu hiện có" + (a.demote ? " (đã tính hạ hạng)" : "")
        : "Còn " + a.creditsToGo + " TC và " + (a.missingRequired.length + (a.electiveMissing ? a.electiveMissing.length : 0)) +
          " học phần chưa hoàn thành") + "</div></div>" +
      '<div class="stats">' + stats + "</div>" +

      '<h2>Điều kiện tốt nghiệp</h2><ul class="cond">' + conds + "</ul>" +
      (a.configWarnings.length ? '<div class="summary" style="color:#b45309">' + esc(a.configWarnings.join(" ")) + "</div>" : "") +

      '<h2>Học phần bắt buộc còn phải học (' + missing.length + " HP · " + missingTc + " TC)</h2>" + missingTable +
      failedTable +
      elecTable +

      '<h2>Dự báo hạng tốt nghiệp</h2>' +
      '<table><thead><tr><th>Hạng</th><th class="num">Ngưỡng TBC hệ 4</th><th class="num">Cần đạt ở ' +
      a.forecast.remainingCredits + ' TC còn lại</th><th class="num">Quy ra hệ 10</th><th>Khả năng</th></tr></thead><tbody>' +
      targets + "</tbody></table>" +
      '<div class="summary">TBC cuối khóa tối đa có thể đạt: <b>' + fmt(a.forecast.maxGpa, 2) +
      "</b> (nếu " + a.forecast.remainingCredits + " TC còn lại đều đạt A). " +
      "Điểm cao nhất trong các lần học được dùng tính TBC tích lũy.</div>" +
      demote +
      retakeNote +
      transcriptTable +

      '<div class="foot"><span>Công cụ tham khảo — không thay thế kết quả chính thức của Phòng Quản lý Đào tạo.</span>' +
      "<span>Quy chế: Sổ tay sinh viên HUBT · " + a.totalCredits + " TC · " + dateStr + "</span></div>" +
      "</div></body></html>";
  }

  function openReport() {
    const a = runAudit();
    const html = buildReportHtml(a);
    const w = window.open("", "_blank");
    if (!w) { toast("Trình duyệt chặn cửa sổ in. Hãy cho phép popup rồi thử lại.", "warn"); return; }
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => { try { w.print(); } catch (e) { /* người dùng tự bấm Ctrl+P */ } }, 400);
  }

  /* ---------------- Render tổng ---------------- */
  function renderAll() {
    const a = runAudit();
    renderCards(a);
    renderCalc(a);
    renderTable(a);
    renderGrad(a);
    renderForecast(a);
    renderPlan(a);
    renderImprove(a);
    renderConvert();
    renderSettings();
    const empty = Object.keys(state.scores).length === 0;
    if ($("#emptyBox")) $("#emptyBox").classList.toggle("hidden", !empty);
    document.querySelectorAll(".cards, .ctaRow").forEach((el) => el.classList.toggle("hidden", empty));
    $("#whoName").textContent = state.meta.studentName || "Chưa có dữ liệu";
    $("#whoCode").textContent = state.meta.studentCode
      ? "MSV " + state.meta.studentCode + " · " + E.classify(a.sum.gpa4Cum).name
      : "Nhập hoặc đăng nhập để bắt đầu";
  }


  /* ---------------- Thông báo nhỏ ---------------- */
  let toastTimer = null;
  function toast(msg, kind) {
    let el = document.getElementById("toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.style.cssText = "position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:99;" +
        "padding:11px 16px;border-radius:10px;font-size:13.5px;font-weight:600;box-shadow:0 8px 30px rgba(0,0,0,.2);" +
        "max-width:min(520px,92vw);text-align:center;transition:opacity .2s";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.background = kind === "bad" ? "#b91c1c" : kind === "warn" ? "#b45309" : "#0d4c8c";
    el.style.color = "#fff";
    el.style.opacity = "1";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.style.opacity = "0"; }, 4200);
  }

  /* ---------------- Nhập dữ liệu ---------------- */
  function applyGrades(list) {
    const out = { total: 0, added: 0, changed: 0, same: 0, unknown: [] };
    list.forEach((g) => {
      out.total++;
      const c = BY_CODE.get(g.code);
      if (!c) { out.unknown.push(g.code); return; }      // HP đã hủy / không thuộc CTĐT
      const g10 = Number(g.g10);
      if (!isFinite(g10)) return;
      const prev = state.scores[g.code];
      if (prev === undefined) { state.scores[g.code] = g10; out.added++; }
      else if (g10 > Number(prev) + 1e-9) { state.scores[g.code] = g10; out.changed++; }
      else out.same++;
    });
    window.__lastImport = out;
    return out;
  }

  function importGradesHtml(html, source) {
    let res;
    try { res = P.parseGrades(html); } catch (e) { res = { grades: [], notYet: [] }; }
    if (!res.grades || !res.grades.length) {
      toast("Không tìm thấy bảng điểm trong nội dung này. Hãy lưu đúng trang KetQuaHocTap.aspx của tinchi.hubt.edu.vn.", "bad");
      return false;
    }
    // Đổi sinh viên (khác mã SV) thì xoá điểm cũ để không trộn dữ liệu
    const newCode = res.meta && res.meta.studentCode ? res.meta.studentCode : "";
    if (newCode && state.meta.studentCode && newCode !== state.meta.studentCode) {
      state.scores = {};
      state.school = null;
    }
    const r = applyGrades(res.grades);
    if (res.meta && res.meta.studentName) state.meta.studentName = res.meta.studentName;
    if (res.meta && res.meta.studentCode) state.meta.studentCode = res.meta.studentCode;
    if (res.meta && res.meta.programTitle && res.meta.programTitle.length > 20) state.meta.programTitle = res.meta.programTitle;
    state.school = res.summary && res.summary.gpa4Cum ? res.summary : null;
    save();
    renderAll();

    console.log("[import]", source, r, res.summary);
    if (r.unknown.length) {
      console.warn("[import] mã học phần không có trong CTĐT:", r.unknown);
      toast("Đọc được " + r.total + " học phần nhưng " + r.unknown.length +
        " mã không có trong CTĐT (ví dụ " + r.unknown.slice(0, 3).join(", ") + ").", "warn");
    } else if (r.added === 0 && r.changed === 0) {
      toast("Đã đọc " + r.total + " học phần — tất cả đã có sẵn trong bảng điểm, không có điểm mới.", "ok");
    } else {
      toast("Đã nhập " + (r.added + r.changed) + " điểm (" + r.added + " mới, " + r.changed +
        " cập nhật) từ " + (source || "dữ liệu nhập") + ".", "ok");
    }
    return true;
  }

  /* ---------------- Đăng nhập cổng trường ---------------- */
  const CAN_LOGIN = location.protocol === "http:" || location.protocol === "https:";

  function openLoginModal() {
    if (!CAN_LOGIN) {
      openPasteModal("Cần chạy qua máy chủ nội bộ",
        "Tính năng đăng nhập cần máy chủ đi kèm (node server.mjs) vì trình duyệt không được phép gọi trực tiếp tinchi.hubt.edu.vn. " +
        "Nếu đang mở trực tiếp file index.html, hãy dùng cách nhập từ file HTML đã lưu — không cần mật khẩu.", null);
      return;
    }
    const box = document.createElement("div");
    box.className = "modal open";
    box.id = "loginModal";
    box.innerHTML =
      '<div class="modalBox" style="max-width:460px">' +
      "<h3>Đăng nhập tinchi.hubt.edu.vn</h3>" +
      '<p class="muted small" style="margin:6px 0 12px">Tài khoản được gửi thẳng tới máy chủ của trường qua HTTPS. ' +
      "Công cụ không lưu mật khẩu ở bất kỳ đâu.</p>" +
      '<div class="formGrid" style="grid-template-columns:1fr">' +
      '<label>Mã sinh viên<input type="text" id="lgUser" autocomplete="username" placeholder="2823…" /></label>' +
      '<label>Mật khẩu<input type="password" id="lgPass" autocomplete="current-password" /></label>' +
      "</div>" +
      '<div id="lgStatus" class="small muted" style="margin-top:10px"></div>' +
      '<div class="modalActions"><button class="btn" id="lgCancel">Hủy</button>' +
      '<button class="btn primary" id="lgOk">Đăng nhập &amp; lấy điểm</button></div></div>';
    document.body.appendChild(box);
    const close = () => box.remove();
    box.querySelector("#lgCancel").onclick = close;
    box.addEventListener("click", (e) => { if (e.target === box) close(); });
    const status = box.querySelector("#lgStatus");
    const doSubmit = async () => {
      const user = box.querySelector("#lgUser").value.trim();
      const passEl = box.querySelector("#lgPass");
      const pass = passEl.value;
      if (!user || !pass) { status.textContent = "Nhập đủ mã sinh viên và mật khẩu."; return; }
      const btn = box.querySelector("#lgOk");
      btn.disabled = true;
      status.textContent = "Đang đăng nhập và tải bảng điểm…";
      try {
        const r = await fetch("api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: user, password: pass }),
        });
        passEl.value = "";
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) throw new Error(j.error || ("Máy chủ trả về lỗi " + r.status));
        if (j.studentName || j.studentCode) {
          state.meta.studentName = j.studentName || state.meta.studentName;
          state.meta.studentCode = j.studentCode || state.meta.studentCode;
          save();
        }
        if (j.gradesHtml) {
          importGradesHtml(j.gradesHtml, "tinchi.hubt.edu.vn");
          const gTab = document.querySelector('.tab[data-tab="grades"]');
          if (gTab) gTab.click();
        } else { renderAll(); toast("Đã đăng nhập nhưng chưa đọc được bảng điểm.", "warn"); }
        status.textContent = "Thành công.";
        setTimeout(close, 700);
      } catch (e) {
        passEl.value = "";
        const hint = /fetch|network|Failed|JSON/i.test(String(e.message))
          ? " Kiểm tra máy chủ trung gian đã chạy chưa (node server.mjs)."
          : "";
        status.textContent = "Lỗi: " + e.message + hint;
        btn.disabled = false;
      }
    };
    box.querySelector("#lgOk").onclick = doSubmit;
    box.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.target.id === "lgUser" || e.target.id === "lgPass")) {
        e.preventDefault();
        doSubmit();
      }
    });
    box.querySelector("#lgUser").focus();
  }

  /* ---------------- Modal dán HTML ---------------- */
  let modalCb = null;
  function openPasteModal(title, desc, cb) {
    $("#modalTitle").textContent = title || "Dán HTML trang điểm";
    $("#modalDesc").textContent = desc ||
      "Mở trang điểm của trường, nhấn Ctrl+U (xem mã nguồn), Ctrl+A rồi Ctrl+C và dán vào đây.";
    $("#modalText").value = "";
    $("#modalText").classList.toggle("hidden", cb === null);
    $("#modalOk").classList.toggle("hidden", cb === null);
    $("#modalOk").textContent = cb === null ? "Đã hiểu" : "Nhập dữ liệu";
    modalCb = cb || null;
    $("#modal").classList.add("open");
    if (cb !== null) setTimeout(() => $("#modalText").focus(), 50);
  }
  function closeModal() { $("#modal").classList.remove("open"); modalCb = null; }

  /* ---------------- Gắn sự kiện ---------------- */
  function bind() {
    document.querySelectorAll(".tab").forEach((t) => {
      t.addEventListener("click", () => {
        if (location.hash !== "#" + t.dataset.tab) history.replaceState(null, "", "#" + t.dataset.tab);
        document.querySelectorAll(".tab").forEach((x) => x.classList.remove("active"));
        document.querySelectorAll(".pane").forEach((x) => x.classList.remove("active"));
        t.classList.add("active");
        const pane = document.getElementById("pane-" + t.dataset.tab);
        if (pane) pane.classList.add("active");
        state.ui.tab = t.dataset.tab;
        save();
      });
    });

    $("#fileHtml").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => importGradesHtml(String(rd.result), f.name);
      rd.readAsText(f, "utf-8");
      e.target.value = "";
    });

    $("#btnPaste").addEventListener("click", () => openPasteModal(null, null, function (txt) {
      if (importGradesHtml(txt, "HTML dán tay")) closeModal();
    }));
    $("#modalCancel").addEventListener("click", closeModal);
    $("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });
    $("#modalOk").addEventListener("click", () => {
      const txt = $("#modalText").value;
      if (!txt.trim()) { toast("Chưa dán nội dung nào.", "warn"); return; }
      if (modalCb) modalCb(txt); else if (importGradesHtml(txt, "HTML dán tay")) closeModal();
    });

    document.addEventListener("click", (e) => {
      const g = e.target.closest("[data-goto]");
      if (!g) return;
      const t = document.querySelector('.tab[data-tab="' + g.dataset.goto + '"]');
      if (t) t.click();
    });

    ["#btnLogin", "#btnLoginTop", "#btnLoginEmpty"].forEach((sel) => {
      const el = $(sel);
      if (el) el.addEventListener("click", openLoginModal);
    });
    $("#btnReset").addEventListener("click", () => {
      if (!confirm("Xóa toàn bộ điểm và thông tin đã nhập trên máy này?")) return;
      state = freshState();
      save();
      renderAll();
      toast("Đã làm mới.", "ok");
    });

    $("#search").addEventListener("input", (e) => { state.ui.search = e.target.value; renderTable(runAudit()); });
    $("#filter").addEventListener("change", (e) => { state.ui.filter = e.target.value; renderTable(runAudit()); });

    document.addEventListener("change", (e) => {
      const inp = e.target.closest("input.score");
      if (!inp) return;
      const code = inp.dataset.code;
      const v = inp.value.trim();
      if (v === "") delete state.scores[code];
      else {
        let n = Number(v.replace(",", "."));
        if (!isFinite(n)) delete state.scores[code];
        else state.scores[code] = Math.max(0, Math.min(10, Math.round(n * 10) / 10));
      }
      save();
      renderAll();
      const again = [...document.querySelectorAll('input.score[data-code="' + code + '"]')]
        .find((el) => el.offsetParent !== null);
      if (again) { again.focus(); again.select(); }
    });

    $("#gradReport").addEventListener("change", (e) => {
      const cb = e.target.closest("input[data-elec]");
      if (!cb) return;
      const code = cb.dataset.elec;
      const set = new Set(state.settings.pickedElectives || []);
      if (cb.checked) set.add(code); else set.delete(code);
      state.settings.pickedElectives = Array.from(set);
      const list = document.querySelector(".elecList");
      const sc = list ? list.scrollTop : 0;
      save();
      renderAll();
      const again = document.querySelector(".elecList");
      if (again) again.scrollTop = sc;
    });

    $("#forecastPane").addEventListener("input", (e) => {
      if (e.target.id !== "scenario") return;
      state.ui.scenario = Number(e.target.value);
      const a = runAudit();
      const avg4 = E.g4From10(state.ui.scenario);
      const final4 = E.finalGpaIf(a.forecast, avg4);
      const cls = E.classify(final4);
      const W = a.forecast.creditsNow, R = a.forecast.remainingCredits;
      const final10 = (W + R) ? (a.sum.gpa10Cum * W + state.ui.scenario * R) / (W + R) : 0;
      const setTxt = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
      setTxt("scenarioVal", fmt(state.ui.scenario, 1));
      setTxt("scenarioGpa", fmt(final4, 2));
      setTxt("scenarioCls", cls.name);
      setTxt("scenarioGpa10", fmt(final10, 1));
      const c1 = document.getElementById("scenarioGpa");
      if (c1) c1.style.color = cls.color;
      const c2 = document.getElementById("scenarioCls");
      if (c2) c2.style.color = cls.color;
      save();
    });

    $("#improvePane").addEventListener("change", (e) => {
      const allBox = e.target.closest("#impAllBox");
      if (allBox) {
        const picks2 = {};
        if (allBox.checked) {
          const t2 = Number(state.ui.improveTarget) || 8;
          runAudit().rows.filter((r) => r.status === "passed" && E.canImprove(r.letter, !!state.settings.includeCplusImprove))
            .forEach((r) => { picks2[r.course.code] = Math.max(t2, Number(r.g10)); });
        }
        state.ui.improvePicks = picks2;
        save(); renderImprove(runAudit());
        return;
      }
      const cb = e.target.closest("input[data-imp]");
      const sc = e.target.closest("input[data-impscore]");
      const cp = e.target.closest("#impCplus");
      if (cp) {
        state.settings.includeCplusImprove = cp.checked;
        save(); renderAll(); return;
      }
      const picks = state.ui.improvePicks || {};
      if (cb) {
        const code = cb.dataset.imp;
        if (cb.checked) picks[code] = Number(state.ui.improveTarget) || 8;
        else delete picks[code];
      } else if (sc) {
        const code = sc.dataset.impscore;
        const v = sc.value.trim();
        if (v === "") delete picks[code];
        else {
          const n = Number(v.replace(",", "."));
          if (!isFinite(n)) delete picks[code];
          else picks[code] = Math.max(0, Math.min(10, Math.round(n * 10) / 10));
        }
      } else return;
      state.ui.improvePicks = picks;
      save();
      renderImprove(runAudit());
    });

    $("#improvePane").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.id === "impTarget" || b.id === "impApply" || b.id === "impAll" || b.id === "impNone") {
        const picks = state.ui.improvePicks || {};
        if (b.id === "impNone") { state.ui.improvePicks = {}; save(); renderImprove(runAudit()); return; }
        if (b.id === "impApply") {
          const t = Number(state.ui.improveTarget) || 8;
          Object.keys(picks).forEach((code) => { picks[code] = t; });
          state.ui.improvePicks = picks; save(); renderImprove(runAudit()); return;
        }
        if (b.id === "impAll") {
          const t = Number(state.ui.improveTarget) || 8;
          const a2 = runAudit();
          a2.rows.filter((r) => r.status === "passed" && E.canImprove(r.letter, !!state.settings.includeCplusImprove))
            .forEach((r) => { picks[r.course.code] = Math.max(t, Number(r.g10)); });
          state.ui.improvePicks = picks; save(); renderImprove(runAudit()); return;
        }
      }
    });

    $("#improvePane").addEventListener("input", (e) => {
      if (e.target.id === "impTarget") {
        state.ui.improveTarget = Number(e.target.value) || 8;
        save();
      }
    });

    if ($("#planPane")) {
      $("#planPane").addEventListener("change", (e) => {
        const sel = e.target.closest("select[data-plan-term]");
        if (sel) {
          const code = sel.dataset.planTerm;
          const v = sel.value;
          state.planTerms = state.planTerms || {};
          if (!v) delete state.planTerms[code];
          else state.planTerms[code] = Number(v);
          save();
          renderPlan(runAudit());
          return;
        }
        if (e.target.id === "planNumTerms") {
          const fallback = suggestPlanTerms(runAudit());
          state.ui.planNumTerms = Math.max(1, Math.min(10, Number(e.target.value) || fallback));
          save();
          renderPlan(runAudit());
        } else if (e.target.id === "planTargetG10") {
          state.ui.planTargetG10 = Math.max(0, Math.min(10, Number(e.target.value) || 0));
          save();
          renderPlan(runAudit());
        }
      });

      $("#planPane").addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.id === "btnPlanAuto") {
          const auditNow = runAudit();
          const numTerms = Math.max(1, Math.min(10, Number(state.ui.planNumTerms) || suggestPlanTerms(auditNow)));
          const targetG10 = isFinite(Number(state.ui.planTargetG10)) ? Number(state.ui.planTargetG10) : 7;
          const p = E.planSemesters({
            auditResult: auditNow,
            assignments: {},
            numTerms,
            targetG10,
            autoFill: true,
          });
          state.planTerms = p.assignments;
          save();
          renderPlan(runAudit());
          toast("Đã tự động chia " + p.items.length + " học phần vào " + numTerms + " kỳ dự kiến.", "ok");
        } else if (b.id === "btnPlanClear") {
          state.planTerms = {};
          save();
          renderPlan(runAudit());
        }
      });
    }

    $("#cv10").addEventListener("input", renderConvert);

    const bindSet = (sel, key, isNum) => {
      const el = $(sel);
      if (!el) return;
      el.addEventListener("change", () => {
        let v = el.type === "checkbox" ? el.checked : el.value;
        if (isNum) v = v === "" ? null : Number(v);
        state.settings[key] = v;
        save();
        renderAll();
      });
    };
    bindSet("#setElective", "electiveCredits", true);
    bindSet("#setElectiveMode", "electiveMode", false);
    bindSet("#setGradOption", "gradOption", false);
    bindSet("#setRetake", "retakeCredits", true);
    bindSet("#setExcludeNoGpa", "excludeNoGpa", false);
    bindSet("#setDiscipline", "disciplineSanctioned", false);

    [["#setName", "studentName"], ["#setCode", "studentCode"], ["#setProgram", "programTitle"]].forEach((pair) => {
      const el = $(pair[0]);
      if (!el) return;
      el.addEventListener("change", () => { state.meta[pair[1]] = el.value; save(); renderAll(); });
    });

    $("#btnExport").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state, null, 1)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "hubt-gpa-" + (state.meta.studentCode || "sinhvien") + ".json";
      a.click();
      URL.revokeObjectURL(a.href);
    });
    $("#fileJson").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const s = JSON.parse(String(rd.result));
          state = Object.assign(freshState(), s);
          state.settings = Object.assign({}, E.DEFAULTS, s.settings || {});
          state.meta = Object.assign(freshState().meta, s.meta || {});
          state.ui = Object.assign(freshState().ui, s.ui || {});
          save(); renderAll();
          toast("Đã nhập dữ liệu JSON.", "ok");
        } catch (err) { toast("File JSON không hợp lệ.", "bad"); }
      };
      rd.readAsText(f, "utf-8");
      e.target.value = "";
    });
    $("#btnPrint").addEventListener("click", openReport);
    $("#gradReport").addEventListener("click", (e) => {
      if (e.target.closest("[data-print]")) openReport();
    });

    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
  }

  /* ---------------- Khởi động ---------------- */
  function init() {
    bind();
    if ($("#search")) $("#search").value = state.ui.search || "";
    if ($("#filter")) $("#filter").value = state.ui.filter || "all";
    const hashTab = (location.hash || "").replace("#", "");
    const tab = (hashTab && document.getElementById("pane-" + hashTab)) ? hashTab : (state.ui.tab || "grades");
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x.dataset.tab === tab));
    document.querySelectorAll(".pane").forEach((x) => x.classList.toggle("active", x.id === "pane-" + tab));
    if ($("#importNote")) {
      $("#importNote").textContent = CAN_LOGIN
        ? "Máy chủ nội bộ đã sẵn sàng cho đăng nhập."
        : "Đang mở trực tiếp file — dùng nhập từ file HTML, hoặc chạy node server.mjs để đăng nhập.";
    }
    window.addEventListener("hashchange", () => {
      const id = (location.hash || "").replace("#", "");
      const t = document.querySelector('.tab[data-tab="' + id + '"]');
      if (t && !t.classList.contains("active")) t.click();
    });
    if (/[?&]login=1/.test(location.search)) setTimeout(openLoginModal, 150);
    if (/[?&]report=1/.test(location.search)) {
      const html = buildReportHtml(runAudit());
      document.open();
      document.write(html);
      document.close();
      return;
    }
    if (/[?&]measure=1/.test(location.search)) {
      const d = document.createElement("div");
      d.style.cssText = "position:fixed;bottom:0;left:0;right:0;background:#000;color:#0f0;font:11px monospace;padding:6px;z-index:999;white-space:pre-wrap";
      const cw = document.documentElement.clientWidth;
      const bad = [...document.body.querySelectorAll("*")]
        .filter((el) => !el.closest(".tableWrap") && el.getBoundingClientRect().right > cw + 1)
        .slice(0, 6)
        .map((el) => el.tagName.toLowerCase() + "." + String(el.className).split(" ")[0] + "@" + Math.round(el.getBoundingClientRect().right));
      d.textContent = "cw=" + cw + " sw=" + document.documentElement.scrollWidth + " | " + bad.join(" ; ");
      document.body.appendChild(d);
    }
    renderAll();
    const v = document.getElementById("footVersion");
    if (v) v.textContent = "Quy chế: Sổ tay SV HUBT · CTĐT K28 RHM · " + runAudit().totalCredits + " TC";
  }

  window.HUBTReport = { build: () => buildReportHtml(runAudit()), open: openReport };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
