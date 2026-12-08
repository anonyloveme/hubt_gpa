import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const P = require("../assets/hubt-parser.js");
const E = require("../assets/engine.js");

/* Fixtures (2 trang HTML lưu từ cổng trường) chứa thông tin cá nhân nên KHÔNG commit.
   Đặt file vào ./fixtures/ (xem fixtures/README.md) hoặc để ở thư mục gốc như lúc phát triển. */
function readFirst(paths) {
  for (const p of paths) {
    try { return fs.readFileSync(new URL(p, import.meta.url), "utf8"); } catch (e) { /* thử file tiếp theo */ }
  }
  return null;
}
const CUR_HTML = readFirst(["../fixtures/ctdt.html", "../Phần mềm quản lý đào tạo tín chỉ UniSoft - Thiên An.html"]);
const DIEM_HTML = readFirst(["../fixtures/diem.html", "../Diem.html"]);

const SKIP = !CUR_HTML || !DIEM_HTML
  ? "Thiếu fixtures/ctdt.html + fixtures/diem.html (xem fixtures/README.md)"
  : false;
/** test có tự bỏ qua khi thiếu dữ liệu cá nhân */
const t = (name, fn) => test(name, { skip: SKIP }, fn);

const DATA = JSON.parse(fs.readFileSync(new URL("../data/curriculum.json", import.meta.url), "utf8"));

const grades = P.parseGrades(DIEM_HTML);
const active = DATA.courses;
const noGpa = new Set(active.filter((c) => c.noGpa).map((c) => c.code));

t("đọc đúng bảng CTĐT từ cổng trường", () => {
  const c = P.parseCurriculum(CUR_HTML);
  assert.equal(c.courses.length, 105);
  assert.ok(c.meta.studentCode && c.meta.studentCode.length >= 8);   // không hard-code dữ liệu cá nhân
  const phucHinh1 = c.courses.find((x) => x.code === "191394054");
  assert.equal(phucHinh1.name, "Phục hình 1");
  assert.equal(phucHinh1.credits, 4);
  assert.equal(phucHinh1.required, true);
});

t("đọc đúng bảng điểm + các chỉ số tổng hợp của trường", () => {
  assert.equal(grades.grades.length, 48);
  assert.equal(grades.summary.gpa4Cum, "2.42");
  assert.equal(grades.summary.gpa4, "2.28");
  assert.equal(grades.summary.gpa10, "6.1");
  assert.equal(grades.summary.creditsEarned, "109");
  assert.equal(grades.notYet.length, 59);
});

test("quy đổi thang 10 -> chữ -> hệ 4 đúng biên Sổ tay", () => {
  const cases = [
    [10, "A", 4], [8.5, "A", 4], [8.4, "B+", 3.5], [7.8, "B+", 3.5],
    [7.7, "B", 3], [7.0, "B", 3], [6.9, "C+", 2.5], [6.3, "C+", 2.5],
    [6.2, "C", 2], [5.5, "C", 2], [5.4, "D+", 1.5], [4.8, "D+", 1.5],
    [4.7, "D", 1], [4.0, "D", 1], [3.9, "F", 0], [0, "F", 0],
  ];
  for (const [s, letter, g4] of cases) {
    assert.equal(E.letterFrom10(s), letter, "hệ 10 = " + s);
    assert.equal(E.g4From10(s), g4, "hệ 4 của " + s);
  }
  assert.equal(E.isPassLetter("D"), true);
  assert.equal(E.isPassLetter("F"), false);
});

t("TBC tích lũy / TBC học tập khớp trang điểm của trường (trừ GDTC, GDQP)", () => {
  const s = E.summarize(grades.grades, { excludeNoGpa: true, noGpaCodes: noGpa });
  assert.equal(s.gpa4Cum, 2.42);   // trường ghi 2.42
  assert.equal(s.gpa4, 2.28);      // trường ghi 2.28
  assert.equal(s.gpa10, 6.1);      // trường ghi 6.1
  assert.equal(s.credits4Cum, 109);
  assert.equal(s.credits4, 116);
});

t("engine tự cộng ra 2,28 / 2,42 (không chép số có sẵn của trường)", () => {
  // Cộng tay hoàn toàn độc lập với engine.summarize: chỉ dùng điểm chữ -> hệ 4
  const grade4 = { A: 4, "B+": 3.5, B: 3, "C+": 2.5, C: 2, "D+": 1.5, D: 1, F: 0 };
  let points = 0, credits = 0, pointsPass = 0, creditsPass = 0;
  for (const g of grades.grades) {
    if (noGpa.has(g.code)) continue;                 // loại GDTC, GDQP-AN
    const p = grade4[g.letter] * g.credits;
    points += p; credits += g.credits;
    if (g.letter !== "F") { pointsPass += p; creditsPass += g.credits; }
  }
  assert.equal(points, 264);
  assert.equal(credits, 116);
  assert.equal(pointsPass, 264);
  assert.equal(creditsPass, 109);
  assert.equal(Math.round((points / credits) * 100) / 100, 2.28);      // khớp bảng điểm trường
  assert.equal(Math.round((pointsPass / creditsPass) * 100) / 100, 2.42);

  const s = E.summarize(grades.grades, { excludeNoGpa: true, noGpaCodes: noGpa });
  assert.equal(s.points4, points);
  assert.equal(s.credits4, credits);
  assert.equal(s.points4Cum, pointsPass);
  assert.equal(s.credits4Cum, creditsPass);
});

t("điểm mới nhập làm thay đổi phép cộng (không phải số đọc sẵn)", () => {
  const edited = grades.grades
    .filter((g) => g.code !== "211392073")            // bỏ điểm F cũ của "Dụng cụ và Thiết bị nha khoa"
    .concat([{ code: "211392073", credits: 2, g10: 9.0, letter: "A" }]);
  const s = E.summarize(edited, { excludeNoGpa: true, noGpaCodes: noGpa });
  assert.equal(s.credits4Cum, 111);
  assert.equal(s.gpa4Cum, 2.45);
});

t("GDTC/GDQP bị loại khỏi TBC nhưng vẫn tính là tín chỉ đã tích lũy", () => {
  const s = E.summarize(grades.grades, { excludeNoGpa: true, noGpaCodes: noGpa });
  assert.equal(s.perCode.get("211062001").counted, false);
  const a = E.audit({ courses: active, grades: grades.grades, settings: {} });
  assert.equal(a.earnedCredits, 109); // 117 TC đạt - 8 TC GDTC/GDQP
  assert.equal(a.gradOption.credits, 11);
  // Mô hình "học hết tất cả học phần trong CTĐT": 224 bắt buộc + 42 tự chọn + 11 tốt nghiệp
  assert.equal(a.electiveMode, "all");
  assert.equal(a.electiveRequired, 42);
  assert.equal(a.requiredTotal + a.electiveRequired + a.gradOption.credits, 277);
  assert.equal(a.totalCredits, 277);   // tổng tự suy ra từ CTĐT, không đặt tay
});

t("mô hình chuẩn: phải học hết TẤT CẢ học phần trong CTĐT", () => {
  const a = E.audit({ courses: active, grades: grades.grades, settings: {} });
  assert.equal(a.electiveMode, "all");
  assert.equal(a.electivePool.length, 19);            // 19 HP tự chọn (chưa kể nhóm tốt nghiệp)
  assert.equal(a.electiveRequired, 42);
  assert.equal(a.electiveEarned, 1);                  // Lịch sử nha khoa
  assert.equal(a.electiveMissing.length, 18);
  assert.equal(a.remainingElectiveCredits, 41);
  assert.equal(a.requiredTotal, 224);
  assert.equal(a.totalCredits, 277);
  assert.equal(a.configWarnings.length, 0);
});

t("chế độ 'credits' chỉ cần đủ số TC tự chọn; đổi tổng thì cảnh báo", () => {
  const a = E.audit({ courses: active, grades: grades.grades, settings: { electiveMode: "credits", electiveCredits: 20 } });
  assert.equal(a.electiveRequired, 20);
  assert.equal(a.remainingElectiveCredits, 19);
  assert.equal(a.totalCredits, 224 + 20 + 11);
  assert.equal(a.plannedTotal, a.totalCredits);
  const b = E.audit({ courses: active, grades: grades.grades, settings: { totalCredits: 300 } });
  assert.equal(b.totalCredits, 300);
  assert.equal(b.configWarnings.length, 1);
});

t("không còn học phần bắt buộc bị hủy trong kết quả kiểm tra", () => {
  const a = E.audit({ courses: active, grades: grades.grades, settings: {} });
  const codes = a.missingRequired.map((r) => r.course.code);
  for (const c of ["211393060", "211394040", "211394080"]) assert.ok(!codes.includes(c));
});

t("xét tốt nghiệp: đủ điều kiện hay chưa + danh sách môn còn thiếu", () => {
  const a = E.audit({ courses: active, grades: grades.grades, settings: {} });
  assert.equal(a.eligible, false);
  assert.equal(a.noMissingRequired, false);
  assert.equal(a.qualifiesGpa, true);
  assert.equal(a.missingRequired.length, 35);
  assert.equal(a.remainingRequiredCredits, 116);
  assert.equal(a.failed.length, 2);
  assert.deepEqual(a.failed.map((r) => r.course.code).sort(), ["191395021", "211392073"]);
  assert.equal(a.electiveEarned, 1);          // Lịch sử nha khoa
  assert.equal(a.remainingElectiveCredits, 41);
  assert.equal(a.electiveMissing.length, 18);
  assert.equal(a.creditsToGo, 168);           // 116 bắt buộc + 41 tự chọn + 11 tốt nghiệp
});

t("dự báo hạng: XS không khả thi, TB chắc chắn đạt", () => {
  const a = E.audit({ courses: active, grades: grades.grades, settings: {} });
  const t = Object.fromEntries(a.forecast.targets.map((x) => [x.key, x]));
  assert.equal(t.XS.feasible, false);
  assert.equal(t.G.feasible, true);
  assert.ok(Math.abs(t.G.neededGpa4 - 3.7) < 0.01);
  assert.ok(Math.abs(t.K.neededGpa4 - 2.55) < 0.01);
  assert.equal(t.TB.guaranteed, true);
  assert.equal(a.forecast.maxGpa, 3.38);
  assert.equal(a.forecast.remainingCredits, 168);
});

t("forecast: điểm cần vượt 4,00 -> báo không khả thi", () => {
  const fc = E.forecast({ points4: 264, credits4: 109, remainingCredits: 168 });
  const xs = fc.targets.find((t) => t.key === "XS");
  assert.equal(xs.feasible, false);
  assert.ok(xs.neededGpa4 > 4);
  assert.equal(E.finalGpaIf({ points4: 264, credits4: 109, remainingCredits: 168 }, 4), 3.38);
});

t("hạ hạng tốt nghiệp: quá 5% tín chỉ thi lại", () => {
  const manyF = grades.grades.concat([
    { code: "191394054", name: "Phục hình 1", credits: 4, g10: 3, letter: "F" },
    { code: "191394082", name: "Nắn chỉnh răng 2", credits: 4, g10: 2, letter: "F" },
    { code: "191394083", name: "Nắn chỉnh răng 3", credits: 4, g10: 1, letter: "F" },
  ]);
  const a = E.audit({ courses: active, grades: manyF, settings: { retakeCredits: 20 } });
  assert.ok(a.retakeLimit > 13.8 && a.retakeLimit < 13.9); // 5% của 277 = 13,85
  assert.equal(a.demoteByRetake, true);
  const b = E.audit({ courses: active, grades: manyF, settings: { retakeCredits: 13 } });
  assert.equal(b.demoteByRetake, false);
  const c = E.audit({ courses: active, grades: grades.grades, settings: { disciplineSanctioned: true } });
  assert.equal(c.demoteByDiscipline, true);
});

test("học cải thiện: chỉ C, D+, D nằm trong phạm vi Sổ tay", () => {
  for (const l of ["C", "D+", "D"]) assert.equal(E.canImprove(l), true, l);
  for (const l of ["A", "B+", "B", "C+", "F"]) assert.equal(E.canImprove(l), false, l);
  assert.equal(E.canImprove("C+", true), true);
  assert.equal(E.improveEligibleScore(5.5), true);
  assert.equal(E.improveEligibleScore(4.0), true);
  assert.equal(E.improveEligibleScore(6.2), true);
  assert.equal(E.improveEligibleScore(6.3), false);
  assert.equal(E.improveEligibleScore(3.9), false);
});

t("học cải thiện: mô phỏng nâng điểm làm tăng TBC tích lũy", () => {
  const a = E.audit({ courses: active, grades: grades.grades, settings: {} });
  const eligible = a.rows.filter((r) => r.status === "passed" && E.canImprove(r.letter));
  assert.equal(eligible.length, 20);                      // C (14) + D+ (6), chưa gồm C+
  const picks = {};
  eligible.forEach((r) => { picks[r.course.code] = 10; });
  const p = E.planImprove({
    courses: active, grades: grades.grades, settings: {}, picks,
  });
  assert.equal(p.gpaBefore, 2.42);
  assert.ok(p.gpaAfter > p.gpaBefore);
  assert.equal(p.rows.length, 20);
  assert.ok(p.deltaPoints > 0);
  assert.equal(Math.round(p.gpaAfter * 100) / 100, 3.38);  // cải thiện tất cả lên A
  assert.equal(p.classAfter.name, "Giỏi");                // 2,42 -> 3,38
  assert.equal(p.improvedCredits, eligible.reduce((t, r) => t + r.course.credits, 0));

  // Không chọn gì -> không đổi
  const none = E.planImprove({ courses: active, grades: grades.grades, settings: {}, picks: {} });
  assert.equal(none.gpaAfter, none.gpaBefore);
  assert.equal(none.rows.length, 0);
});

test("hạng tốt nghiệp: ngưỡng 3.60 / 3.20 / 2.50 / 2.00", () => {
  assert.equal(E.classify(3.6).name, "Xuất sắc");
  assert.equal(E.classify(3.59).name, "Giỏi");
  assert.equal(E.classify(3.2).name, "Giỏi");
  assert.equal(E.classify(3.19).name, "Khá");
  assert.equal(E.classify(2.5).name, "Khá");
  assert.equal(E.classify(2.49).name, "Trung bình");
  assert.equal(E.classify(2.0).name, "Trung bình");
  assert.equal(E.classify(1.99).name, "Không đạt");
});

t("thi lại/học lại: lấy điểm cao nhất của học phần", () => {
  const s = E.summarize([
    { code: "A", credits: 3, g10: 3.5, letter: "F" },
    { code: "A", credits: 3, g10: 7.2, letter: "B" },
  ], { excludeNoGpa: true, noGpaCodes: new Set() });
  assert.equal(s.gpa4, 3);
  assert.equal(s.gpa4Cum, 3);
  assert.equal(s.credits4, 3);
  assert.equal(s.credits4Cum, 3);
});

t("audit: đạt hết bắt buộc nhưng còn 18 HP tự chọn thì chưa đủ điều kiện", () => {
  const onlyRequired = active
    .filter((c) => !c.noGpa && !c.isGraduationOption && c.required)
    .map((c) => ({ code: c.code, credits: c.credits, g10: 8.0 }));
  const a = E.audit({ courses: active, grades: onlyRequired, settings: {} });
  assert.equal(a.remainingRequiredCredits, 0);
  assert.equal(a.electiveMissing.length, 19);      // chưa học HP tự chọn nào
  assert.equal(a.remainingElectiveCredits, 42);
  assert.equal(a.eligible, false);
  assert.equal(a.remainingGradCredits, 11);

  const allDone = active
    .filter((c) => !c.noGpa && !c.isGraduationOption)
    .map((c) => ({ code: c.code, credits: c.credits, g10: 8.0 }));
  const b = E.audit({ courses: active, grades: allDone, settings: {} });
  assert.equal(b.remainingRequiredCredits, 0);
  assert.equal(b.remainingElectiveCredits, 0);
  assert.equal(b.activeElectiveOk === undefined ? b.electiveMissing.length : 0, 0);
  assert.equal(b.eligible, false);                 // còn 11 TC phương án tốt nghiệp
  assert.equal(b.remainingGradCredits, 11);
});

t("audit: thiếu GDTC/GDQP-AN thì chưa đủ điều kiện tốt nghiệp dù đủ 277 TC", () => {
  const withoutNoGpa = active
    .filter((c) => !c.noGpa && (!c.isGraduationOption || c.code === "23139B998"))
    .map((c) => ({ code: c.code, credits: c.credits, g10: 8.0 }));
  const a1 = E.audit({ courses: active, grades: withoutNoGpa, settings: {} });
  assert.equal(a1.noMissingNoGpa, false);
  assert.equal(a1.eligible, false);

  const withNoGpa = withoutNoGpa.concat(
    active.filter((c) => c.noGpa).map((c) => ({ code: c.code, credits: c.credits, g10: 7.0 }))
  );
  const a2 = E.audit({ courses: active, grades: withNoGpa, settings: {} });
  assert.equal(a2.noMissingNoGpa, true);
  assert.equal(a2.eligible, true);
});

t("planSemesters: tự động chia đều môn còn lại vào N kỳ và tính GPA lũy kế", () => {
  const a = E.audit({ courses: active, grades: grades.grades, settings: {} });
  const plan = E.planSemesters({
    auditResult: a,
    assignments: {},
    numTerms: 4,
    targetG10: 7.3,
    autoFill: true,
  });
  assert.equal(plan.terms.length, 4);
  assert.equal(plan.unassigned.length, 0);
  // Nhóm tốt nghiệp (23139B998) phải được xếp vào kỳ cuối (kỳ 4)
  assert.equal(plan.assignments["23139B998"], 4);
  assert.ok(plan.terms[3].gpaAfter > a.sum.gpa4Cum);
});


/* ---------- Các bổ sung sau khi rà soát bản zip "updated" ---------- */

test("audit: TC học lại tính cả học phần từng F dù đã học lại và qua", () => {
  const all = active.filter((c) => !c.noGpa && (!c.isGraduationOption || c.code === "23139B998"))
    .map((c) => ({ code: c.code, credits: c.credits, g10: 8.0 }));
  all.push(...active.filter((c) => c.noGpa).map((c) => ({ code: c.code, credits: c.credits, g10: 7.0 })));
  const code = "191395021";                                  // Giải phẫu răng, 5 TC
  const i = all.findIndex((g) => g.code === code);
  all[i].g10 = 3.0;                                          // lần 1: F
  all.splice(i + 1, 0, { code, credits: 5, g10: 7.0 });      // lần 2: qua

  const a = E.audit({ courses: active, grades: all, settings: {} });
  assert.equal(a.retakeCredits, 5);
  const item = a.retakeBreakdown.find((r) => r.code === code);
  assert.ok(item, "phải có trong danh sách TC học lại");
  assert.equal(item.passedNow, true);
  assert.equal(a.demoteByRetake, false);                     // 5 TC < 5% của 277 TC
});

test("planSemesters: cảnh báo khi dồn quá nhiều tín chỉ vào một kỳ", () => {
  const partial = active.slice(0, 40).map((c) => ({ code: c.code, credits: c.credits, g10: 7.5 }));
  const a = E.audit({ courses: active, grades: partial, settings: {} });
  const one = E.planSemesters({ auditResult: a, assignments: {}, numTerms: 1, targetG10: 7, autoFill: true });
  assert.ok(one.warnings.some((w) => w.kind === "load"), "phải cảnh báo quá tải tín chỉ");

  const eight = E.planSemesters({ auditResult: a, assignments: {}, numTerms: 8, targetG10: 7, autoFill: true });
  assert.equal(eight.warnings.filter((w) => w.kind === "load").length, 0, "8 kỳ thì không quá tải");
  assert.equal(eight.unassigned.length, 0);
});

test("planSemesters: cảnh báo đảo thứ tự so với kỳ trong CTĐT", () => {
  const partial = active.slice(0, 40).map((c) => ({ code: c.code, credits: c.credits, g10: 7.5 }));
  const a = E.audit({ courses: active, grades: partial, settings: {} });
  const plan = E.planSemesters({ auditResult: a, assignments: {}, numTerms: 8, targetG10: 7, autoFill: true });
  const byTerm = plan.items.filter((it) => it.kind === "Bắt buộc" && it.course.term > 1);
  const first = byTerm[0], last = [...byTerm].sort((x, y) => y.course.term - x.course.term)[0];
  // xếp môn kỳ cuối vào kỳ 1 và môn kỳ đầu vào kỳ cuối -> phải bị cảnh báo
  const bad = E.planSemesters({
    auditResult: a,
    assignments: Object.assign({}, plan.assignments, { [first.course.code]: 8, [last.course.code]: 1 }),
    numTerms: 8,
    targetG10: 7,
    autoFill: false,
  });
  assert.ok(bad.warnings.some((w) => w.kind === "order"), "phải phát hiện đảo thứ tự");
});

test("planSemesters: số kỳ gợi ý ~22 TC/kỳ không gây quá tải", () => {
  const partial = active.slice(0, 40).map((c) => ({ code: c.code, credits: c.credits, g10: 7.5 }));
  const a = E.audit({ courses: active, grades: partial, settings: {} });
  const suggested = Math.max(1, Math.min(10, Math.ceil(a.creditsToGo / 22)));
  const p = E.planSemesters({ auditResult: a, assignments: {}, numTerms: suggested, targetG10: 7, autoFill: true });
  assert.equal(p.warnings.filter((w) => w.kind === "load").length, 0);
  assert.equal(p.unassigned.length, 0);
});
