/* =============================================================
   engine.js — Lõi tính điểm HUBT (Khóa 28 – CTĐT Răng Hàm Mặt)
   Quy chế: Sổ tay sinh viên HUBT (đào tạo theo tín chỉ)
   Dùng được ở browser (window.HUBTEngine) và Node (module.exports)
   ============================================================= */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HUBTEngine = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ---------- Bảng quy đổi điểm học phần (Sổ tay SV) ---------- */
  const BANDS = [
    { letter: "A",  min: 8.5, max: 10,    g4: 4.0, rank: "Giỏi" },
    { letter: "B+", min: 7.8, max: 8.49,  g4: 3.5, rank: "Giỏi/Khá" },
    { letter: "B",  min: 7.0, max: 7.79,  g4: 3.0, rank: "Khá" },
    { letter: "C+", min: 6.3, max: 6.99,  g4: 2.5, rank: "Trung bình" },
    { letter: "C",  min: 5.5, max: 6.29,  g4: 2.0, rank: "Trung bình" },
    { letter: "D+", min: 4.8, max: 5.49,  g4: 1.5, rank: "Trung bình yếu" },
    { letter: "D",  min: 4.0, max: 4.79,  g4: 1.0, rank: "Trung bình yếu" },
    { letter: "F",  min: 0,   max: 3.99,  g4: 0.0, rank: "Kém – Không đạt" },
  ];
  const PASS_LETTERS = ["A", "B+", "B", "C+", "C", "D+", "D"];

  /* ---------- Hạng tốt nghiệp (Sổ tay SV – xét trên TBC tích lũy hệ 4) ---------- */
  const CLASSES = [
    { key: "XS", name: "Xuất sắc", short: "XS", minGpa4: 3.60, minGpa10: 9.0, color: "#7c3aed" },
    { key: "G",  name: "Giỏi",     short: "Giỏi", minGpa4: 3.20, minGpa10: 8.0, color: "#2563eb" },
    { key: "K",  name: "Khá",      short: "Khá", minGpa4: 2.50, minGpa10: 7.0, color: "#0891b2" },
    { key: "TB", name: "Trung bình", short: "TB", minGpa4: 2.00, minGpa10: 5.0, color: "#65a30d" },
    { key: "KĐ", name: "Không đạt", short: "KĐ", minGpa4: 0, minGpa10: 0, color: "#dc2626" },
  ];

  /* ---------- Học cải thiện / học lại (Sổ tay SV) ----------
     - Được học cải thiện: học phần đạt điểm C (5,5–6,2) hoặc D (4,0–5,4)
     - Điểm F: bắt buộc học lại (HP bắt buộc) / học lại hoặc đổi HP tương đương (HP tự chọn)
     - Điểm cao nhất trong các lần học được dùng tính TBC tích lũy (mọi lần vẫn lưu hồ sơ) */
  const IMPROVE = {
    letters: ["C", "D+", "D"],
    extraLetters: ["C+"],
    minScore: 4.0,
    maxScore: 6.2,
    note: "Sổ tay SV: học phần đạt điểm C (5,5–6,2) hoặc D (4,0–5,4) được đăng ký học cải thiện để nâng TBC tích lũy.",
    postponeNote: "Đã đủ điều kiện tốt nghiệp nhưng muốn học cải thiện học phần điểm D: nộp đơn xin hoãn công nhận tốt nghiệp cho Trưởng phòng Quản lý Đào tạo chậm nhất 7 ngày trước khi Hội đồng xét tốt nghiệp họp.",
  };
  function canImprove(letter, includeExtra) {
    const L = String(letter || "").toUpperCase();
    if (IMPROVE.letters.indexOf(L) >= 0) return true;
    return !!(includeExtra && IMPROVE.extraLetters.indexOf(L) >= 0);
  }
  function improveEligibleScore(score, includeExtra) {
    return canImprove(letterFrom10(score), includeExtra);
  }

  const DEFAULTS = {
    /* Tổng tín chỉ phải tích lũy: null = tự tính từ chính CTĐT
       (TC bắt buộc + TC tự chọn + TC phương án tốt nghiệp), không phụ thuộc tài liệu ngoài */
    totalCredits: null,
    /* Cách tính học phần tự chọn:
       "all"     = phải hoàn thành TẤT CẢ học phần tự chọn trong CTĐT (mặc định – đúng file CTĐT)
       "credits" = chỉ cần tích lũy đủ số TC tự chọn ở dưới */
    electiveMode: "all",
    electiveCredits: 12,
    /* Phương án tốt nghiệp: 'tt-tn' = Thực tập + Thi TN (11 TC) | 'kl-tn' = KLTN + Thi TN (12 TC) */
    gradOption: "tt-tn",
    /* GDTC, GDQP-AN không tính vào TBC (chuẩn Bộ GD&ĐT – đã kiểm chứng với trang điểm của trường) */
    excludeNoGpa: true,
    /* Hạ hạng tốt nghiệp */
    retakeCredits: null,          // null = tự tính từ các học phần F
    disciplineSanctioned: false,  // đã bị kỷ luật từ cảnh cáo trở lên
    retakeRatioLimit: 0.05,       // > 5% tổng tín chỉ CTĐT
    pickedElectives: [],          // mã HP tự chọn sinh viên dự định học
    includeCplusImprove: false,   // cho phép cải thiện cả C+ (ngoài phạm vi Sổ tay nêu)
  };

  const GRAD_OPTIONS = {
    "tt-tn": { name: "Thực tập + Thi tốt nghiệp", credits: 11, codes: ["23139B998"] },
    "kl-tn": { name: "Khóa luận tốt nghiệp + Thi tốt nghiệp", credits: 12, codes: ["191396999", "211396999"] },
  };

  /* ---------- Tiện ích ---------- */
  const round1 = (x) => Math.round((Number(x) + Number.EPSILON) * 10) / 10;
  const round2 = (x) => Math.round((Number(x) + Number.EPSILON) * 100) / 100;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  function bandOf10(score) {
    if (score === null || score === undefined || score === "" || isNaN(score)) return null;
    const v = round1(score);
    if (v >= 8.5) return BANDS[0];
    if (v >= 7.8) return BANDS[1];
    if (v >= 7.0) return BANDS[2];
    if (v >= 6.3) return BANDS[3];
    if (v >= 5.5) return BANDS[4];
    if (v >= 4.8) return BANDS[5];
    if (v >= 4.0) return BANDS[6];
    return BANDS[7];
  }
  function letterFrom10(s) { const b = bandOf10(s); return b ? b.letter : null; }
  function bandOfLetter(l) { return BANDS.find((b) => b.letter === String(l).toUpperCase()) || null; }
  function g4FromLetter(l) { const b = bandOfLetter(l); return b ? b.g4 : null; }
  function g4From10(s) { const b = bandOf10(s); return b ? b.g4 : null; }
  function isPassLetter(l) { return PASS_LETTERS.indexOf(String(l).toUpperCase()) >= 0; }
  /* Điểm hệ 4 -> "loại chữ" gần nhất (dùng để diễn giải điểm cần đạt) */
  function letterForG4(g4) {
    for (let i = 0; i < BANDS.length; i++) {
      if (BANDS[i].g4 <= g4 + 1e-9) return BANDS[i].letter;
    }
    return "F";
  }
  function bandNameForG4(g4) {
    const l = letterForG4(g4);
    const b = bandOfLetter(l);
    return b ? b.rank : "Kém";
  }

  /* ---------- Tổng hợp điểm ---------- */
  /**
   * grades: [{code, name, credits, g10, letter?, counted?:bool, term?}]
   * options: {excludeNoGpa:bool, noGpaCodes:Set}
   */
  function summarize(grades, options) {
    const opt = options || {};
    const excludeNoGpa = opt.excludeNoGpa !== false;
    const noGpaCodes = opt.noGpaCodes || new Set();
    const attempts = new Map(); // code -> {best, all:[], anyPass}

    grades.forEach((g) => {
      if (g.letter === undefined || g.letter === null || g.letter === "") {
        g = Object.assign({}, g, { letter: letterFrom10(g.g10) });
      }
      if (g.g4 === undefined || g.g4 === null || g.g4 === "") {
        g = Object.assign({}, g, { g4: g4FromLetter(g.letter) });
      }
      if (!(g.letter in { A: 1, "B+": 1, B: 1, "C+": 1, C: 1, "D+": 1, D: 1, F: 1 })) return;
      const rec = attempts.get(g.code) || { best: null, all: [], anyPass: false };
      rec.all.push(g);
      if (!rec.best || Number(g.g10) > Number(rec.best.g10)) rec.best = g;
      if (isPassLetter(g.letter)) rec.anyPass = true;
      attempts.set(g.code, rec);
    });

    let points4 = 0, credits4 = 0, points10 = 0, credits10 = 0;   // "học tập" (mọi lần học, tính 1 lần/HP)
    let pPass = 0, cPass = 0, p10Pass = 0, c10Pass = 0;           // "tích lũy" (chỉ HP đạt)
    const perCode = new Map();

    attempts.forEach((rec, code) => {
      const best = rec.best;
      const credits = Number(best.credits) || 0;
      const counted = !(excludeNoGpa && noGpaCodes.has(code));
      if (!counted) { perCode.set(code, { best, counted: false, passed: rec.anyPass }); return; }
      // TBC học tập: lấy điểm cao nhất của mỗi học phần (quy chế: thi lại/học lại lấy điểm cao nhất)
      points4 += best.g4 * credits; credits4 += credits;
      points10 += Number(best.g10) * credits; credits10 += credits;
      if (rec.anyPass) {
        pPass += best.g4 * credits; cPass += credits;
        p10Pass += Number(best.g10) * credits; c10Pass += credits;
      }
      perCode.set(code, { best, counted: true, passed: rec.anyPass });
    });

    const safe = (a, b) => (b > 0 ? a / b : 0);
    return {
      gpa4: round2(safe(points4, credits4)),
      gpa10: round2(safe(points10, credits10)),
      gpa4Cum: round2(safe(pPass, cPass)),
      gpa10Cum: round2(safe(p10Pass, c10Pass)),
      points4, credits4, points10, credits10,
      points4Cum: pPass, credits4Cum: cPass,
      perCode,
      attempts,
    };
  }

  /* ---------- Xếp hạng tốt nghiệp ---------- */
  function classify(gpa4) {
    for (let i = 0; i < CLASSES.length; i++) {
      if (gpa4 + 1e-9 >= CLASSES[i].minGpa4) return CLASSES[i];
    }
    return CLASSES[CLASSES.length - 1];
  }
  function classByKey(key) { return CLASSES.find((c) => c.key === key) || null; }
  function nextClass(key) {
    const i = CLASSES.findIndex((c) => c.key === key);
    return i > 0 ? CLASSES[i - 1] : null;
  }
  function lowerClass(key) {
    const i = CLASSES.findIndex((c) => c.key === key);
    return i >= 0 && i < CLASSES.length - 2 ? CLASSES[i + 1] : null;
  }

  /* ---------- Dự báo ---------- */
  /**
   * Cho điểm hiện tại (P điểm hệ 4 / W tín chỉ đã tính) và R tín chỉ còn phải học (được tính GPA)
   * Trả về: GPA cuối khóa, điểm TB cần đạt ở các môn còn lại để đạt từng hạng.
   */
  function forecast(state) {
    const { points4, credits4, remainingCredits } = state;
    const W = credits4, P = points4, R = Math.max(0, remainingCredits || 0);
    const Wtot = W + R;
    const currentGpa = W > 0 ? P / W : 0;
    const maxGpa = Wtot > 0 ? (P + 4 * R) / Wtot : 0;
    const minGpa = Wtot > 0 ? P / Wtot : 0;

    const targets = CLASSES.filter((c) => c.key !== "KĐ").map((c) => {
      const T = c.minGpa4;
      let needed = null, feasible = true, guaranteed = false, needed10 = null;
      if (R <= 0) {
        feasible = currentGpa + 1e-9 >= T;
        guaranteed = feasible;
      } else {
        needed = (T * Wtot - P) / R;
        feasible = needed <= 4 + 1e-9;
        guaranteed = currentGpa + 1e-9 >= T;
        if (needed <= 0) needed = 0;
        // Điểm hệ 10 tương ứng (nếu mọi môn còn lại cùng một mức điểm)
        needed10 = g4To10Approx(clamp(needed, 0, 4));
      }
      return {
        key: c.key, name: c.name, minGpa4: T,
        neededGpa4: needed === null ? null : round2(needed),
        neededGpa4Raw: needed,
        neededGpa10: needed === null ? null : (needed10 === null ? null : round1(needed10)),
        neededLetter: needed === null ? null : (needed <= 0 ? "—" : letterForG4(clamp(needed, 0, 4))),
        feasible, guaranteed,
      };
    });
    return {
      creditsNow: W, pointsNow: P, remainingCredits: R,
      currentGpa: round2(currentGpa), maxGpa: round2(maxGpa), minGpa: round2(minGpa),
      finalIfMax: round2(maxGpa),
      targets,
    };
  }
  /* Xấp xỉ điểm hệ 10 từ điểm hệ 4 (dùng cận dưới của khoảng quy đổi) */
  function g4To10Approx(g4) {
    if (g4 >= 4) return 8.5;
    if (g4 >= 3.5) return 7.8;
    if (g4 >= 3.0) return 7.0;
    if (g4 >= 2.5) return 6.3;
    if (g4 >= 2.0) return 5.5;
    if (g4 >= 1.5) return 4.8;
    if (g4 >= 1.0) return 4.0;
    return 0;
  }
  /* Điểm GPA cuối khóa nếu các môn còn lại đều đạt `avg4` */
  function finalGpaIf(state, avg4) {
    const W = state.credits4 !== undefined ? state.credits4 : state.creditsNow;
    const P = state.points4 !== undefined ? state.points4 : state.pointsNow;
    const R = Math.max(0, state.remainingCredits || 0);
    const tot = W + R;
    return tot > 0 ? round2((P + avg4 * R) / tot) : 0;
  }

  /* ---------- Mô phỏng học cải thiện ---------- */
  /**
   * input: { courses, grades, settings, picks: {mã HP: điểm dự kiến} }
   * Trả về GPA hiện tại, GPA sau cải thiện, chênh lệch và đóng góp từng học phần.
   */
  function planImprove(input) {
    const settings = Object.assign({}, DEFAULTS, input.settings || {});
    const courses = input.courses || [];
    const grades = input.grades || [];
    const picks = input.picks || {};
    const noGpaCodes = new Set(courses.filter((c) => c.noGpa).map((c) => c.code));

    const before = summarize(grades, { excludeNoGpa: settings.excludeNoGpa, noGpaCodes });
    const newGrades = grades.map((g) => {
      const pick = picks[g.code];
      if (pick === undefined || pick === null || pick === "") return g;
      const val = Number(pick);
      if (!isFinite(val)) return g;
      const best = Math.max(val, Number(g.g10));
      const band = bandOf10(best);
      return Object.assign({}, g, { g10: best, letter: band ? band.letter : g.letter, g4: band ? band.g4 : g.g4 });
    });
    const after = summarize(newGrades, { excludeNoGpa: settings.excludeNoGpa, noGpaCodes });

    const rows = [];
    Object.keys(picks).forEach((code) => {
      const c = courses.find((x) => x.code === code);
      if (!c) return;
      const b = before.perCode.get(code);
      const af = after.perCode.get(code);
      if (!b || !b.best) return;
      rows.push({
        course: c,
        oldG10: Number(b.best.g10), oldLetter: b.best.letter, oldG4: Number(b.best.g4),
        newG10: Number(af.best.g10), newLetter: af.best.letter, newG4: Number(af.best.g4),
        deltaPoints: (Number(af.best.g4) - Number(b.best.g4)) * c.credits,
        deltaCredits: 0,
      });
    });
    rows.sort((x, y) => y.deltaPoints - x.deltaPoints);

    return {
      before, after, rows,
      gpaBefore: before.gpa4Cum, gpaAfter: after.gpa4Cum,
      gpa10Before: before.gpa10Cum, gpa10After: after.gpa10Cum,
      deltaGpa: round2(after.gpa4Cum - before.gpa4Cum),
      deltaPoints: round2(after.points4Cum - before.points4Cum),
      classBefore: classify(before.gpa4Cum),
      classAfter: classify(after.gpa4Cum),
      improvedCredits: rows.reduce((t, r) => t + r.course.credits, 0),
    };
  }

  /* ---------- Kiểm tra tốt nghiệp ---------- */
  /**
   * input: { courses, grades, settings }
   *  courses: CTĐT đã lọc (bỏ học phần bị hủy) – mỗi HP: code,name,credits,required,elective,
   *           isGraduationOption,noGpa,group,term
   *  grades:  [{code, credits, g10}]
   */
  function audit(input) {
    const settings = Object.assign({}, DEFAULTS, input.settings || {});
    const courses = input.courses || [];
    const grades = input.grades || [];
    const byCode = new Map();
    courses.forEach((c) => byCode.set(c.code, c));
    const noGpaCodes = new Set(courses.filter((c) => c.noGpa).map((c) => c.code));

    const sum = summarize(grades, { excludeNoGpa: settings.excludeNoGpa, noGpaCodes });

    const gradOpt = GRAD_OPTIONS[settings.gradOption] || GRAD_OPTIONS["tt-tn"];
    const isGradCode = (c) => !!c.isGraduationOption;
    const picked = new Set(settings.pickedElectives || []);

    const rows = courses.map((c) => {
      const rec = sum.perCode.get(c.code) || null;
      let status = "empty";                       // empty | passed | failed
      if (rec) status = rec.passed ? "passed" : "failed";
      return {
        course: c,
        status,
        g10: rec && rec.best ? Number(rec.best.g10) : null,
        g4: rec && rec.best ? Number(rec.best.g4) : null,
        letter: rec && rec.best ? rec.best.letter : null,
        counted: !c.noGpa,
      };
    });

    const missingRequired = rows.filter((r) => r.course.required && !isGradCode(r.course) && !r.course.noGpa && r.status !== "passed");
    const missingNoGpa = rows.filter((r) => r.course.noGpa && r.status !== "passed");
    const failed = rows.filter((r) => r.status === "failed");
    const requiredPassedCredits = rows
      .filter((r) => r.course.required && !isGradCode(r.course) && r.status === "passed")
      .reduce((s, r) => s + r.course.credits, 0);
    const requiredTotal = courses
      .filter((c) => c.required && !isGradCode(c) && !c.noGpa)
      .reduce((s, c) => s + c.credits, 0);

    /* Tự chọn: toàn bộ HP tự chọn (không kể nhóm tốt nghiệp) */
    const electivePool = rows.filter((r) => r.course.elective && !isGradCode(r.course));
    const electivePoolTotal = electivePool.reduce((s, r) => s + r.course.credits, 0);
    const electiveMissing = electivePool.filter((r) => r.status !== "passed");
    const electiveEarned = electivePool
      .filter((r) => r.status === "passed")
      .reduce((s, r) => s + r.course.credits, 0);
    const electiveMode = settings.electiveMode === "credits" ? "credits" : "all";
    const electiveRequired = electiveMode === "all" ? electivePoolTotal : (Number(settings.electiveCredits) || 0);
    const electivePlannedCredits = electivePool
      .filter((r) => r.status === "passed" || picked.has(r.course.code))
      .reduce((s, r) => s + r.course.credits, 0);

    /* Nhóm tốt nghiệp (chọn 1 phương án) */
    const gradCourses = courses.filter(isGradCode);
    const gradSelected = gradCourses.filter((c) => gradOpt.codes.indexOf(c.code) >= 0);
    const gradEarned = gradSelected
      .map((c) => rows.find((r) => r.course.code === c.code))
      .filter((r) => r && r.status === "passed")
      .reduce((s, r) => s + r.course.credits, 0);

    /* Tín chỉ đã tích lũy (tính vào tổng 247) */
    const earnedCredits = rows
      .filter((r) => r.status === "passed" && !r.course.noGpa && !isGradCode(r.course))
      .reduce((s, r) => s + r.course.credits, 0);
    const earnedCreditsAll = rows
      .filter((r) => r.status === "passed")
      .reduce((s, r) => s + r.course.credits, 0);

    /* Tín chỉ còn phải học để đủ tổng */
    const remainingRequiredCredits = missingRequired.reduce((s, r) => s + r.course.credits, 0);
    const remainingElectiveCredits = electiveMode === "all"
      ? electiveMissing.reduce((s, r) => s + r.course.credits, 0)
      : Math.max(0, electiveRequired - electiveEarned);
    const remainingGradCredits = Math.max(0, gradOpt.credits - gradEarned);
    const creditsToGo = remainingRequiredCredits + remainingElectiveCredits + remainingGradCredits;

    /* Tín chỉ còn phải học CÓ TÍNH GPA (dùng cho dự báo) */
    const remainingGpaCredits = missingRequired.reduce(
      (s, r) => s + (r.course.noGpa ? 0 : r.course.credits), 0
    ) + remainingElectiveCredits + Math.max(0, remainingGradCredits);

    /* Tổng tín chỉ: suy ra từ CTĐT (bắt buộc + tự chọn + tốt nghiệp) */
    const plannedTotal = requiredTotal + electiveRequired + gradOpt.credits;
    const totalCredits = Number(settings.totalCredits) > 0 ? Number(settings.totalCredits) : plannedTotal;

    /* Hạng hiện tại & dự báo */
    const currentClass = classify(sum.gpa4Cum);
    const fc = forecast({
      points4: sum.points4Cum, credits4: sum.credits4Cum,
      remainingCredits: remainingGpaCredits,
    });
    /* Nếu tín chỉ tự chọn đã chọn nhiều hơn mức tối thiểu, R không đổi (điểm vẫn tính) */

    /* Hạ hạng tốt nghiệp (tính cả HP đang F và HP từng có lần thi F trước đó) */
    let autoRetakeCredits = 0;
    const retakeBreakdown = [];
    sum.attempts.forEach((rec, code) => {
      const c = byCode.get(code);
      if (!c) return;
      const hadF = rec.all.some((att) => String(att.letter || "").toUpperCase() === "F");
      if (hadF) {
        autoRetakeCredits += c.credits;
        retakeBreakdown.push({
          code: c.code,
          name: c.name,
          credits: c.credits,
          passedNow: rec.best && String(rec.best.letter || "").toUpperCase() !== "F",
        });
      }
    });
    retakeBreakdown.sort((x, y) => y.credits - x.credits || x.code.localeCompare(y.code));
    const retakeCredits = settings.retakeCredits === null || settings.retakeCredits === undefined
      ? autoRetakeCredits
      : Number(settings.retakeCredits) || 0;
    const retakeLimit = totalCredits * settings.retakeRatioLimit;
    const demoteByRetake = retakeCredits > retakeLimit + 1e-9;
    const demoteByDiscipline = !!settings.disciplineSanctioned;
    const demote = (demoteByRetake || demoteByDiscipline);

    const qualifiesGpa = sum.gpa4Cum + 1e-9 >= 2.0;
    const noMissingRequired = missingRequired.length === 0 && failed.length === 0;
    const noMissingNoGpa = missingNoGpa.length === 0;
    const enoughElective = electiveMode === "all" ? electiveMissing.length === 0 : electiveEarned >= electiveRequired;
    const enoughTotal = earnedCredits + gradEarned >= totalCredits;
    const eligible = qualifiesGpa && noMissingRequired && noMissingNoGpa && enoughElective && enoughTotal;

    let awardedClass = currentClass;
    if (demote && (currentClass.key === "XS" || currentClass.key === "G")) {
      awardedClass = lowerClass(currentClass.key) || currentClass;
    }

    /* Kiểm tra tính nhất quán cấu hình */
    const configWarnings = [];
    if (Math.abs(plannedTotal - totalCredits) > 0.01) {
      configWarnings.push(
        "Cấu hình hiện tại: " + requiredTotal + " TC bắt buộc + " + electiveRequired +
        " TC tự chọn + " + gradOpt.credits + " TC tốt nghiệp = " + plannedTotal +
        " TC, nhưng tổng đang đặt là " + totalCredits + " TC. Hãy chỉnh ở tab Cài đặt."
      );
    }
    if (remainingElectiveCredits > 0 && electivePool.length === 0) {
      configWarnings.push("Không có học phần tự chọn nào trong CTĐT.");
    }

    return {
      settings, gradOption: gradOpt,
      sum,
      rows,
      requiredTotal,
      requiredPassedCredits,
      missingRequired,
      missingNoGpa,
      noMissingNoGpa,
      failed,
      electivePool,
      electivePoolTotal,
      electiveMissing,
      electiveMode,
      electiveRequired,
      electiveEarned,
      electivePlannedCredits,
      remainingElectiveCredits,
      remainingRequiredCredits,
      remainingGradCredits,
      gradEarned,
      creditsToGo,
      remainingGpaCredits,
      earnedCredits,
      earnedCreditsAll,
      plannedTotal,
      totalCredits,
      currentClass,
      awardedClass,
      forecast: fc,
      retakeCredits,
      retakeLimit,
      retakeBreakdown,
      demoteByRetake,
      demoteByDiscipline,
      demote,
      qualifiesGpa,
      noMissingRequired,
      enoughElective,
      enoughTotal,
      eligible,
      progress: {
        required: requiredTotal ? requiredPassedCredits / requiredTotal : 1,
        elective: electiveRequired ? Math.min(1, electiveEarned / electiveRequired) : 1,
        total: totalCredits ? Math.min(1, earnedCredits / totalCredits) : 1,
      },
      configWarnings,
    };
  }

  /* ---------- Lập kế hoạch học tập theo kỳ dự kiến ---------- */
  /**
   * Chia các học phần còn phải học vào N kỳ dự kiến và tính TBC tích lũy lũy kế.
   * input: { auditResult, assignments: {code: termNum}, numTerms, targetG10, autoFill }
   */
  function planSemesters(input) {
    const a = input.auditResult;
    const numTerms = Math.max(1, Math.min(10, Number(input.numTerms) || 4));
    const targetG10 = clamp(Number(input.targetG10 !== undefined ? input.targetG10 : 7.0), 0, 10);
    const targetBand = bandOf10(targetG10) || BANDS[2];
    const targetG4 = targetBand.g4;
    const assignments = Object.assign({}, input.assignments || {});
    const isGradCode = (c) => !!c.isGraduationOption;
    const gradOpt = a.gradOption || GRAD_OPTIONS["tt-tn"];

    // Gom danh sách học phần còn phải hoàn thành (không trùng lặp)
    const todoMap = new Map();
    const addTodo = (course, kind, priority, status) => {
      if (!course || todoMap.has(course.code)) return;
      todoMap.set(course.code, { course, kind, priority, status });
    };

    a.failed.forEach((r) => addTodo(r.course, "Nợ điểm F", 1, r.status));
    a.missingNoGpa.forEach((r) => addTodo(r.course, "ĐKTN (GDTC/QP)", 2, r.status));
    a.missingRequired.forEach((r) => {
      const p = r.course.term > 0 ? 10 + r.course.term : 30;
      addTodo(r.course, "Bắt buộc", p, r.status);
    });

    if (a.electiveMode === "all") {
      a.electiveMissing.forEach((r) => addTodo(r.course, "Tự chọn", 40, r.status));
    } else if (a.remainingElectiveCredits > 0) {
      const picked = new Set(a.settings.pickedElectives || []);
      let acc = 0;
      a.electiveMissing.forEach((r) => {
        if (picked.has(r.course.code)) {
          addTodo(r.course, "Tự chọn", 40, r.status);
          acc += r.course.credits;
        }
      });
      a.electiveMissing.forEach((r) => {
        if (acc < a.remainingElectiveCredits && !todoMap.has(r.course.code)) {
          addTodo(r.course, "Tự chọn", 41, r.status);
          acc += r.course.credits;
        }
      });
    }

    // Nhóm tốt nghiệp theo phương án đã chọn
    a.rows.forEach((r) => {
      if (isGradCode(r.course) && gradOpt.codes.indexOf(r.course.code) >= 0 && r.status !== "passed") {
        addTodo(r.course, "Tốt nghiệp", 99, r.status);
      }
    });

    const items = Array.from(todoMap.values()).sort((x, y) =>
      (x.priority - y.priority) || (y.course.credits - x.course.credits) || x.course.name.localeCompare(y.course.name, "vi")
    );

    const termOf = (code) => Number(assignments[code]) || 0;
    const familyOf = (name) => {
      const m = /^(.*?)[\s\-–—:.]*(\d{1,2})$/.exec(String(name || "").trim());
      if (!m) return null;
      const base = m[1].toLowerCase().replace(/\s+/g, " ").trim();
      return base.length >= 4 ? { base: base, n: Number(m[2]) } : null;
    };

    if (input.autoFill) {
      // Xếp nhóm Tốt nghiệp ở kỳ cuối; các môn còn lại chia đều tín chỉ vào các kỳ 1..numTerms (hoặc 1..numTerms-1 nếu có >1 kỳ)
      const regularItems = items.filter((it) => it.kind !== "Tốt nghiệp");
      const gradItems = items.filter((it) => it.kind === "Tốt nghiệp");
      const regularBuckets = numTerms > 1 && gradItems.length ? numTerms - 1 : numTerms;
      const bucketLoad = Array(regularBuckets).fill(0);

      // Duyệt theo thứ tự ưu tiên: môn F & môn kỳ thấp vào các kỳ đầu, cân bằng tải tín chỉ
      const totalRegTc = regularItems.reduce((s, it) => s + it.course.credits, 0);
      const targetPerTerm = regularBuckets > 0 ? totalRegTc / regularBuckets : totalRegTc;

      let curBucket = 0;
      regularItems.forEach((it) => {
        if (curBucket < regularBuckets - 1 && bucketLoad[curBucket] >= targetPerTerm && bucketLoad[curBucket] > 0) {
          curBucket++;
        }
        assignments[it.course.code] = curBucket + 1;
        bucketLoad[curBucket] += it.course.credits;
      });
      gradItems.forEach((it) => {
        assignments[it.course.code] = numTerms;
      });

      /* Sửa thứ tự trong cùng nhóm môn đánh số: "… 1" phải ở kỳ ≤ "… 2" */
      const famAuto = new Map();
      regularItems.forEach((it) => {
        const f = familyOf(it.course.name);
        if (!f) return;
        if (!famAuto.has(f.base)) famAuto.set(f.base, []);
        famAuto.get(f.base).push({ it: it, n: f.n });
      });
      famAuto.forEach((list) => {
        if (list.length < 2) return;
        list.sort((x, y) => x.n - y.n);
        // giữ nguyên tập kỳ của nhóm, nhưng gán lại theo thứ tự số tăng dần
        const buckets = list.map((x) => Number(assignments[x.it.course.code]) || 0).sort((a, b) => a - b);
        list.forEach((x, i) => {
          if (buckets[i]) assignments[x.it.course.code] = buckets[i];
        });
      });
    }

    // Tổng hợp từng kỳ + tính GPA lũy kế
    const terms = [];
    let cumPts4 = a.sum.points4Cum;
    let cumCred4 = a.sum.credits4Cum;
    let cumTotalCred = a.earnedCredits + a.gradEarned;

    for (let t = 1; t <= numTerms; t++) {
      const termItems = items.filter((it) => Number(assignments[it.course.code]) === t);
      const termTcAll = termItems.reduce((s, it) => s + it.course.credits, 0);
      const termTcGpa = termItems.reduce((s, it) => s + (it.course.noGpa ? 0 : it.course.credits), 0);
      const termTcEarned = termItems.reduce((s, it) => s + (it.course.noGpa ? 0 : it.course.credits), 0);
      cumPts4 += termTcGpa * targetG4;
      cumCred4 += termTcGpa;
      cumTotalCred += termTcEarned;
      const gpaAfter = cumCred4 > 0 ? round2(cumPts4 / cumCred4) : 0;
      terms.push({
        term: t,
        items: termItems,
        count: termItems.length,
        creditsAll: termTcAll,
        creditsGpa: termTcGpa,
        gpaAfter,
        classAfter: classify(gpaAfter),
        cumTotalCred,
      });
    }

    const unassigned = items.filter((it) => {
      const t = Number(assignments[it.course.code]);
      return !t || t < 1 || t > numTerms;
    });

    /* ---------- Kiểm tra thứ tự & tải tín chỉ ----------
       CTĐT của trường không ghi học phần tiên quyết, nên app kiểm tra 2 tín hiệu gián tiếp:
       (a) nhóm môn đánh số ở cuối tên ("Nha chu 1" -> "Nha chu 2"): số nhỏ phải học trước; )
       (b) kỳ trong CTĐT: môn kỳ sớm không nên xếp sau môn kỳ muộn.
       Ngoài ra cảnh báo kỳ quá nặng tín chỉ và kỳ bỏ trống. */
    const warnings = [];
    const TERM_MAX_TC = 25;

    const fams = new Map();
    const isCore = (it) => it.kind === "Bắt buộc" || it.kind === "Nợ điểm F" || it.kind === "ĐKTN (GDTC/QP)";
    items.forEach((it) => {
      if (!isCore(it) || it.status !== "empty") return;   // môn đã học (đang F) thì thứ tự không còn quan trọng
      const f = familyOf(it.course.name);
      if (!f) return;
      if (!fams.has(f.base)) fams.set(f.base, []);
      fams.get(f.base).push({ it: it, n: f.n });
    });
    fams.forEach((list) => {
      if (list.length < 2 || !items.some((it) => termOf(it.course.code) > 0)) return;
      list.sort((x, y) => x.n - y.n);
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1], cur = list[i];
        const tp = termOf(prev.it.course.code), tc = termOf(cur.it.course.code);
        if (tp && tc && tc < tp) {
          warnings.push({
            kind: "order",
            message: "«" + cur.it.course.name + "» đang ở kỳ " + tc + " nhưng «" + prev.it.course.name +
              "» (phải học trước) ở kỳ " + tp + " — cùng nhóm môn đánh số, nên đảo lại.",
          });
        }
      }
    });

    /* GDTC / GDQP-AN được cố ý xếp sớm nên không tính vào kiểm tra đảo thứ tự */
    const isOrdered = (it) => (it.kind === "Bắt buộc" || it.kind === "Nợ điểm F") && it.status === "empty";
    const withTerm = items
      .filter((it) => isOrdered(it) && it.course.term > 0 && termOf(it.course.code))
      .sort((x, y) => x.course.term - y.course.term || termOf(x.course.code) - termOf(y.course.code));
    const inversions = [];
    for (let i = 0; i < withTerm.length; i++) {
      for (let j = i + 1; j < withTerm.length; j++) {
        const early = withTerm[i], late = withTerm[j];
        if (early.course.term < late.course.term && termOf(early.course.code) > termOf(late.course.code)) {
          inversions.push({ early: early, late: late });
        }
      }
    }
    inversions.slice(0, 2).forEach((p) => {
      warnings.push({
        kind: "order",
        message: "«" + p.late.course.name + "» (kỳ " + p.late.course.term + " trong CTĐT) đang xếp trước «" +
          p.early.course.name + "» (kỳ " + p.early.course.term + ") — kiểm tra lại thứ tự môn nền.",
      });
    });
    if (inversions.length > 2) {
      warnings.push({ kind: "order", message: "Còn " + (inversions.length - 2) + " cặp học phần khác bị đảo thứ tự so với kỳ trong CTĐT." });
    }

    const anyAssigned = items.some((it) => termOf(it.course.code) > 0);
    if (items.length && !anyAssigned) {
      warnings.push({
        kind: "unassigned",
        message: "Chưa xếp kỳ cho học phần nào — bấm «Tự động chia đều theo kỳ» để app chia hộ, hoặc chọn kỳ cho từng môn.",
      });
    }
    (anyAssigned ? terms : []).forEach((t) => {
      if (t.creditsAll > TERM_MAX_TC) {
        warnings.push({
          kind: "load",
          message: "Kỳ " + t.term + " có " + t.creditsAll + " TC (> " + TERM_MAX_TC +
            " TC) — thường không khả thi, nên tăng số kỳ dự kiến hoặc san bớt môn.",
        });
      }
    });
    if (items.length && anyAssigned) {
      terms.forEach((t) => {
        if (!t.count) warnings.push({ kind: "empty", message: "Kỳ " + t.term + " chưa có học phần nào." });
      });
    }
    if (unassigned.length && anyAssigned) {
      warnings.push({
        kind: "unassigned",
        message: unassigned.length + " học phần chưa được xếp kỳ (bấm «Tự động chia đều» hoặc chọn kỳ cho từng môn).",
      });
    }

    return {
      numTerms,
      targetG10,
      targetG4,
      targetLetter: targetBand.letter,
      termMaxCredits: TERM_MAX_TC,
      items,
      terms,
      unassigned,
      assignments,
      warnings,
    };
  }

  return {
    BANDS, CLASSES, PASS_LETTERS, DEFAULTS, GRAD_OPTIONS, IMPROVE,
    canImprove, improveEligibleScore, planImprove, planSemesters,
    round1, round2, clamp,
    bandOf10, letterFrom10, bandOfLetter, g4FromLetter, g4From10, isPassLetter,
    letterForG4, bandNameForG4, g4To10Approx,
    summarize, classify, classByKey, nextClass, lowerClass,
    forecast, finalGpaIf, audit,
  };
});
