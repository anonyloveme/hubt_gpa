# HANDOFF — HUBT GPA Calculator (Khóa 28 · Răng Hàm Mặt)

> Ghi chú bàn giao: mục tiêu, dữ liệu nguồn, quyết định kỹ thuật, số liệu đã kiểm chứng,
> các giả định cần xác nhận, và việc còn lại. Cập nhật: 2025 (phiên làm việc đầu tiên).

---

## 1. Yêu cầu gốc

Xây dựng web/app tính điểm GPA + quy đổi điểm **chuẩn thang điểm HUBT** (Sổ tay sinh viên),
dùng **đúng chương trình đào tạo Khóa 28 (nhập học 2023), ngành Răng Hàm Mặt**, để **bất kỳ sinh viên
nào của khóa/ngành này** nhập điểm và:

1. Quy đổi điểm hệ 10 ↔ điểm chữ ↔ hệ 4; tính TBC tích lũy, TBC học tập.
2. Bấm **“Xét tốt nghiệp”** → hiện môn còn thiếu, môn F phải thi lại, **tín chỉ tự chọn còn thiếu**,
   dự báo hạng bằng (Trung bình/Khá/Giỏi/Xuất sắc) và **mức điểm trung bình cần đạt ở các môn còn lại**;
   nếu không thể → hiện **“Không khả thi”**.
3. **Luồng đăng nhập** bằng tài khoản sinh viên của cổng trường để tự lấy điểm (đã được nhà trường cho phép
   theo người dùng).

## 2. Dữ liệu nguồn (2 file HTML người dùng để ở thư mục gốc)

| File | Nguồn thật | Dùng để |
|---|---|---|
| `Phần mềm quản lý đào tạo tín chỉ UniSoft - Thiên An.html` | `https://tinchi.hubt.edu.vn/ChuongTrinhDaoTaoSinhVien.aspx` | CTĐT 105 dòng (bảng `GridViewCTDT`) |
| `Diem.html` | `https://tinchi.hubt.edu.vn/KetQuaHocTap.aspx` | Bảng điểm 48 học phần + bảng “chưa tích lũy” 59 dòng |

Sinh viên dùng để đối chiếu: một sinh viên Khóa 28 – Khoa RHM (thông tin cá nhân **không** đưa vào repo; fixture nằm trong `fixtures/` và bị `.gitignore`).

### Số liệu trang điểm của trường (đã dùng làm “test chuẩn”)
- TBC tích lũy hệ 4: **2,42** · TBC học tập hệ 4: **2,28** · TBC học tập hệ 10: **6,1**
- Số TC đã tích lũy: **109** · số môn thi lại: **2** · môn học lại: 0 · chờ điểm: 0

**Engine tự cộng lại đúng 2,42 / 2,28 / 6,1 / 109** khi loại GDTC + GDQP-AN khỏi TBC:
- Σ(TC × hệ 4) = **264,00** trên **116 TC** → 264/116 = **2,2759 → 2,28** (TBC học tập)
- Σ(TC × điểm 10) = **708,10** trên 116 TC → **6,1043 → 6,10**
- Chỉ HP đạt: 264,00 / **109 TC** → **2,4220 → 2,42** (TBC tích lũy)
- Số "Trường ghi 2,42/2,28/6,1" chỉ là **nhãn đối chiếu** đọc từ trang điểm; con số hiển thị luôn do engine tính
  từ ma trận điểm đã nhập. Giao diện có khối **“Cách ra con số này”** in phép cộng + từng dòng để kiểm chứng,
  và test `engine tự cộng ra 2,28 / 2,42 (không chép số có sẵn của trường)` cộng tay độc lập để đối chiếu.

### Cấu trúc CTĐT sau khi làm sạch
- 105 dòng gốc; **3 dòng bị hủy** (ghi chú “hủy, chuyển …”): `211393060` Răng trẻ em 2,
  `211394040` Nha khoa công cộng, `211394080` Phẫu thuật hàm mặt và tạo hình → còn **102 học phần**.
- **224 TC bắt buộc** (77 HP, không kể GDTC/GDQP) · **12 TC tự chọn** · **11 TC tốt nghiệp**
  (`23139B998` Thực tập + Thi TN 11 TC; hoặc `191396999` KLTN 6 + `211396999` Thi TN 6 = 12 TC)
  → **224 + 12 + 11 = 247 TC**.
- **QUYẾT ĐỊNH 2 (theo yêu cầu người dùng): TẤT CẢ học phần trong file CTĐT đều phải học xong mới tốt nghiệp.**
  `settings.electiveMode = "all"` (mặc định) → 19 HP tự chọn (42 TC) là bắt buộc, tổng = **224 + 42 + 11 = 277 TC**
  (hoặc 278 với KLTN+Thi TN). Chế độ "credits" (chỉ đủ số TC) vẫn giữ để đổi nếu trường quy định khác.
  Số liệu mẫu theo mô hình mới: còn 168 TC (116 bắt buộc + 41 tự chọn + 11 tốt nghiệp); dự báo XS cần 4,36
  (không khả thi), Giỏi 3,70, Khá 2,55, tối đa 3,38.
- **QUYẾT ĐỊNH 1: lấy file CTĐT làm chuẩn duy nhất.** Tổng tín chỉ **không** nhập tay
  và **không** lấy từ tài liệu ngoài nữa: `settings.totalCredits = null` → engine tự cộng
  `TC bắt buộc + TC tự chọn + TC phương án tốt nghiệp` (= 247 với cấu hình mặc định). Sửa số TC tự chọn
  là tổng tự đổi (12 → 20 thì tổng 255). Chỉ khi người dùng cố tình đặt `totalCredits` thì engine mới dùng
  giá trị đó và cảnh báo nếu lệch với tổng cộng từ CTĐT.
- GDTC (`211062001`, `211062002`) + GDQP-AN (`211144001`) = 8 TC: **không tính TBC**, không nằm trong 247.
- Nhóm “Tốt nghiệp (KL/ĐA/Thi)” là nhóm **chọn 1 phương án**, không cộng dồn.
- 19 học phần tự chọn chuyên ngành (41 TC, kỳ 0) + `191391028` Lịch sử nha khoa (1 TC).

## 3. Kiến trúc

```
index.html                – 5 tab: Bảng điểm / Xét tốt nghiệp / Dự báo / Quy đổi / Cài đặt
assets/engine.js          – LÕI thuần JS (UMD): quy đổi, summarize, audit, forecast, classify
assets/hubt-parser.js     – parser HTML cổng trường (chạy cả browser & Node), xử lý ô trống/colspan
assets/app.js             – UI, import (file/paste/login), render báo cáo, localStorage
assets/data.js            – window.HUBT_DATA (CTĐT + điểm mẫu + summary) — file sinh tự động
server.mjs                – static server + POST /api/login (cookie jar thủ công, theo redirect)
data/curriculum.json      – CTĐT đã lọc
tools/build-data.py       – sinh lại data/curriculum.json + assets/data.js từ 2 file HTML gốc
tests/engine.test.mjs     – 13 test (node:test)
tools/ui-smoke-test.mjs   – smoke test giao diện bằng jsdom (cần server chạy + npm i jsdom)
```

Không dùng framework, không build step: mở `index.html` là chạy; `node server.mjs` để có đăng nhập.
Trạng thái lưu ở `localStorage` key `hubt-gpa-v1`.

### Vì sao cần server.mjs
`tinchi.hubt.edu.vn` không cho CORS → browser không POST form đăng nhập chéo được. Server làm proxy:
GET trang login (lấy cookie + `__VIEWSTATE`/`__EVENTVALIDATION`) → POST form → GET trang điểm → trả HTML thô
cho client tự parse (dùng lại `hubt-parser.js`). Mật khẩu chỉ nằm trong RAM của request, không log.

## 4. Quy tắc nghiệp vụ đã cài (engine.js)

1. **Quy đổi**: 8,5–10 → A (4,0); 7,8–8,4 → B+ (3,5); 7,0–7,7 → B (3,0); 6,3–6,9 → C+ (2,5);
   5,5–6,2 → C (2,0); 4,8–5,4 → D+ (1,5); 4,0–4,7 → D (1,0); < 4,0 → F (0,0). Làm tròn 1 chữ số.
2. **Đạt** = A…D; **F** = không đạt, không vào TBC tích lũy.
3. **TBC**: bình quân theo tín chỉ, **mỗi học phần lấy điểm cao nhất** (thi lại/học lại).
   - TBC học tập = mọi học phần đã học.
   - TBC tích lũy = chỉ học phần đạt.
   - **Loại GDTC, GDQP-AN** (cờ `excludeNoGpa`, mặc định bật) — khớp đúng số của trường.
4. **Hạng tốt nghiệp** theo TBC tích lũy hệ 4: XS ≥ 3,60; Giỏi ≥ 3,20; Khá ≥ 2,50; TB ≥ 2,00; dưới → không đạt.
5. **Hạ hạng**: nếu TC thi lại/học lại > 5% × 247 (= 12,35 TC) hoặc bị kỷ luật từ cảnh cáo → XS→Giỏi, Giỏi→Khá.
6. **Xét tốt nghiệp**: cần (a) TBC ≥ 2,00, (b) hết HP bắt buộc, (c) đủ 12 TC tự chọn,
   (d) hoàn thành phương án tốt nghiệp, (e) đủ 247 TC, (f) không còn F, (g) xong GDTC/GDQP.
7. **Dự báo**: với W TC đã tính điểm (P điểm) và R TC còn lại:
   `điểm TB cần = (ngưỡng × (W+R) − P) / R`; `R = 0` → so trực tiếp.
   `feasible = cần ≤ 4,00`; `guaranteed = TBC hiện tại ≥ ngưỡng`; `maxGpa = (P + 4R)/(W+R)`.
   Cần > 4,00 → giao diện in **“Không khả thi”** kèm mức tối đa có thể đạt.

### Giả định cần xác nhận với Phòng Đào tạo
- **12 TC tự chọn**: file CTĐT chỉ ghi cột “Tự chọn” (19 HP chuyên ngành 41 TC + Lịch sử nha khoa 1 TC),
  **không ghi số TC phải chọn**. Mặc định 12 TC để tổng = 247. Nếu trường quy định khác (ví dụ 20 TC),
  đổi ở tab **Cài đặt** (`electiveCredits`); tổng tín chỉ và mọi báo cáo tự tính lại.
- **Phương án tốt nghiệp** mặc định “Thực tập + Thi TN (11 TC)”; có thể chuyển sang “KLTN + Thi TN (12 TC)”.
- Điểm của học phần bị hủy trong CTĐT bị loại khỏi mọi phép tính (kể cả khi có trong bảng điểm cũ).

## 5. Luồng đăng nhập — những gì đã xác minh được (không cần tài khoản thật)

Đã kiểm tra trực tiếp trên site (chỉ đọc trang login, không dùng tài khoản thật):
- GET `https://tinchi.hubt.edu.vn/` → 200, có 1 form `action="./" method="post"` với các field:
  `__VIEWSTATE`, `__VIEWSTATEGENERATOR`, `__EVENTVALIDATION`,
  **`LoginControl1$txtusername`**, **`LoginControl1$txtpassword`**, `LoginControl1$chkremember`,
  `LoginControl1$btnDangNhap`.
- Chưa đăng nhập: `/KetQuaHocTap.aspx`, `/ChuongTrinhDaoTaoSinhVien.aspx` → 302 → `/Login.aspx`.
  `/Diem.aspx` → 404 (đúng, trang điểm thật là `/KetQuaHocTap.aspx`).
- `POST /api/login` với tài khoản sai → trả đúng thông báo *“Sai mã sinh viên hoặc mật khẩu…”*
  (server nhận ra form login sau redirect) ⇒ chuỗi GET → POST → GET hoạt động.
- **Chưa test với tài khoản đúng** (không có credential). Khi có, cần xác nhận:
  (a) POST xong có vào được `KetQuaHocTap.aspx` ngay hay phải qua trang menu;
  (b) bảng điểm có cần chọn “Chuyên ngành chính” bằng postback không;
  (c) `__EVENTTARGET`/`btnDangNhap` có bắt buộc không (hiện đã gửi kèm).
  Nếu trường đổi field, chỉ cần sửa heuristic `pickLoginFields()` trong `server.mjs`.

## 6. Trạng thái kiểm thử

- `node --test tests/engine.test.mjs` → **18/18 pass**. Bao gồm: parse CTĐT/điểm, biên quy đổi,
  đối chiếu 2,42/2,28/6,1/109, loại GDTC-GDQP, bỏ HP bị hủy, xét tốt nghiệp (35 HP/116 TC còn thiếu,
  2 môn F, tự chọn 1/12, còn 138 TC), dự báo (XS không khả thi, TB chắc chắn, maxGpa 3,30), hạ hạng,
  ngưỡng hạng, lấy điểm cao nhất khi thi lại, và **tổng tín chỉ tự suy ra từ CTĐT** (đổi tự chọn 20 → 255,
  override 300 → cảnh báo).
- `node tools/ui-smoke-test.mjs` (jsdom, server đang chạy) → không có JS error; kiểm tra: import HTML thật
  từ `Diem.html` cho đúng 2,42/2,28/109 TC, 35 môn thiếu, chọn tự chọn, chuyển tab, slider dự báo
  (TB 10 → 3,30 Giỏi; TB 0 → 1,07), đổi điểm một môn → TBC cập nhật, cấu hình 224+12+11=247 “khớp”.

## 7. Việc còn lại (gợi ý thứ tự)

1. Thử **đăng nhập bằng 1 tài khoản thật** (của người dùng) để chốt luồng proxy + parser.
2. Xác nhận **số TC tự chọn** và **phương án tốt nghiệp** với Phòng Đào tạo; nếu khác thì chỉnh default
   trong `assets/engine.js` (`DEFAULTS`) rồi sinh lại.
3. (Tuỳ chọn) thêm **học kỳ dự kiến** cho từng môn còn lại để lập kế hoạch học tập theo kỳ.
4. (Tuỳ chọn) xuất **PDF báo cáo** — hiện dùng `window.print()` với CSS in riêng.
5. (Tuỳ chọn) đóng gói 1 file `.exe`/`.html` tự chứa nếu cần phát cho sinh viên khác.

## 8. Lệnh thường dùng

```bash
node server.mjs                 # http://127.0.0.1:5173
python tools/build-data.py      # sinh lại data + assets/data.js từ 2 file HTML gốc
node --test tests/engine.test.mjs
node tools/ui-smoke-test.mjs    # cần server + npm i jsdom
```

Biến môi trường server: `PORT`, `HOST`, `HUBT_ORIGIN`, `HUBT_LOGIN_URL`, `HUBT_GRADES_URL`, `HUBT_CTDT_URL`.

## 7b. Học cải thiện / học lại (đã cài)

Quy định áp dụng (Sổ tay SV):
- Học cải thiện: HP đạt **C (5,5–6,2)** và **D (4,0–5,4)** → `E.canImprove(letter)` trả true cho `C, D+, D`.
  **C+ (6,3–6,9)** không nằm trong phạm vi văn bản nêu → mặc định loại, có công tắc
  `settings.includeCplusImprove` (checkbox “Cho phép cải thiện cả C+”).
- Điểm **F** bắt buộc học lại (bắt buộc) / học lại hoặc đổi HP tương đương (tự chọn).
- **Điểm cao nhất** trong các lần học được dùng tính TBC tích lũy; mọi lần học vẫn lưu hồ sơ.
- Đã đủ điều kiện TN mà muốn cải thiện điểm D → đơn xin hoãn công nhận TN cho Trưởng phòng QLĐT
  **chậm nhất 7 ngày** trước khi Hội đồng họp (hiện trong tab Cải thiện điểm).

Cài đặt kỹ thuật:
- `engine.js`: `IMPROVE`, `canImprove(letter, includeExtra)`, `improveEligibleScore(score, includeExtra)`,
  `planImprove({courses, grades, settings, picks})` → trả GPA trước/sau, Δ, hạng trước/sau, đóng góp từng HP.
- Tab **Cải thiện điểm** (`renderImprove`): bảng HP đủ điều kiện (tick + điểm dự kiến), “Chọn tất cả”,
  điểm mục tiêu, kết quả mô phỏng, và **gợi ý tối thiểu** (greedy theo `TC × (4 − hệ 4)`, giả định lên A,
  tính độc lập với các môn đang tick) để lên hạng kế tiếp; nếu cải thiện hết vẫn không lên hạng → báo rõ.
- Trạng thái mô phỏng lưu ở `state.ui.improvePicks` / `improveTarget` (localStorage).
- Test: `canImprove` đúng phạm vi; mô phỏng 20 HP C/D của dữ liệu mẫu: 2,42 → 3,38 (Giỏi);
  gợi ý thực tế cho mẫu: cải thiện “Sinh lý” (4 TC) lên A → 2,50 (Khá).
- Lưu ý: đây là **mô phỏng**, không sửa điểm thật trong bảng điểm.

## 8a. Bỏ “Dữ liệu mẫu” (theo yêu cầu)

- Nút “Dữ liệu mẫu” và hàm `loadSample()` đã **bị xoá**; `assets/data.js` không còn `sampleGrades`
  (bundle 37 KB → 22,5 KB). Dữ liệu đối chiếu chỉ dùng trong **test** (`Diem.html`, `data/curriculum.json`).
- Trạng thái rỗng có khối hướng dẫn `#emptyBox` + nút “Đăng nhập ngay”.
- (sửa lỗi) tab Quy đổi từng in ra chuỗi `style="background:#eef6ff"` vì chèn `style` **sau** thẻ `<tr>`;
  giờ dùng `<tr class="hl">` + CSS `table.grid tr.hl`.

## 8b. UI & chẩn đoán (cập nhật sau)

- Nút **Đăng nhập** nằm ở **góc phải topbar** (`.btn.login`, id `#btnLoginTop`); nút thứ hai
  trong hàng nhập liệu (`#btnLogin`). “Dữ liệu mẫu” đã hạ xuống hàng nhập liệu cạnh nút đăng nhập.
- Sau khi đăng nhập thành công: app tự chuyển sang tab **Bảng điểm**, thông báo dạng
  “Đã nhập X điểm (A mới, B cập nhật)”; nếu mã HP không khớp CTĐT thì cảnh báo và `console.warn`
  danh sách mã (xem `window.__lastImport`).
- Đổi mã sinh viên khác khi import → **xoá điểm cũ** trước khi nạp (tránh trộn dữ liệu 2 SV).
- Server ghi log chẩn đoán: `logs/login-debug.log` (từng bước GET/POST + tên field + số HP đọc được,
  **không ghi mật khẩu**), lưu HTML thô `logs/last-grades.html`, `logs/last-ctdt.html`.
  Xem nhanh: `curl http://127.0.0.1:5173/api/debug/last`.

## 8c. Rà soát UI/UX (đã làm)

Lỗi gốc người dùng báo: **ô Mật khẩu nhỏ hơn ô Mã sinh viên** — do CSS chỉ khai báo
`input[type="search"|"text"|"number"]`, thiếu `input[type="password"]` nên ô mật khẩu rơi về style mặc định
của trình duyệt. Đã gộp: text/number/password/email/tel/select/textarea dùng **cùng** border, padding,
`min-height:38px`, `width:100%`, focus ring; nút `.btn` cũng `min-height:38px`.

Các thay đổi khác (đã chụp màn hình bằng Chrome headless + kiểm bằng model vision):
- **Thứ bậc thị giác:** thẻ KPI đầu tiên (TBC tích lũy) có nền gradient nổi bật; mỗi panel có vạch nhấn
  trước tiêu đề; tab bar sticky; nhãn phụ `.hint` giới hạn đúng bề rộng (hết tràn ngang).
- **Trạng thái rỗng:** ẩn lưới 6 thẻ + hàng CTA, chỉ còn hộp hướng dẫn + 1 nút “Đăng nhập ngay”
  (bớt 3 CTA đăng nhập trùng nhau).
- **Nhập điểm:** nhóm nút “Đăng nhập (chính) | Nhập từ file | Dán HTML”; ghi chú chuyển xuống dòng riêng,
  thêm hộp “Mẹo…” viền nét đứt.
- **Bảng:** sọc so le, header dính, số canh phải `tabular-nums`, mã HP monospace, pill trạng thái rõ hơn.
- **Xét tốt nghiệp:** badge **màu theo trạng thái** (đạt = màu hạng, chưa đủ = hổ phách, chưa đạt = đỏ);
  hàng 5 số liệu chuyển thành lưới đều; thêm dòng “Đã đạt X/7 điều kiện”; 3 progress bar 3 màu
  (bắt buộc/tự chọn/tổng); bảng còn thiếu có ghi chú “bảng cuộn được”.
- **Dự báo:** slider có nhãn + thang 0–5–10; bảng mốc bỏ ô “— —” trùng, ghi “đã đủ” thay vì 0,00.
- **Cải thiện:** bảng bỏ giới hạn chiều cao (thấy đủ 20 dòng), thêm **checkbox chọn tất cả ở header**,
  Δ có tooltip công thức, thêm dòng “Tick ô đầu dòng…”, gợi ý kèm **mã HP**, trạng thái rỗng rõ ràng.
- **Cài đặt:** nhãn dài rút gọn để 4 ô nhập thẳng hàng; ô “Ngành/Chương trình” chiếm cả hàng (hết bị cắt);
  ô tổng TC read-only có ghi chú “Tự động (không sửa)”.
- **Quy đổi:** sửa lỗi `<tr>` + `style=` in ra chữ (dùng `class="hl"`); ô nhập nhận **dấu phẩy** (`7,5`),
  chặn >10 và giá trị không hợp lệ.
- **Điện thoại (≤760px):** tab **xuống dòng** thay vì cuộn ngang, lưới thẻ 2 cột, bảng cuộn trong khung,
  padding gọn; đã đo `documentElement.scrollWidth == clientWidth` → không tràn ngang.
- **Deep link:** mỗi tab có hash (`#graduation`, `#improve`, …); `?login=1` mở thẳng hộp đăng nhập;
  `?measure=1` hiện thanh debug đo bề rộng (chỉ dùng khi phát triển).
- Công cụ dev: `tools/seed-demo.html` (nạp bảng điểm `Diem.html` vào localStorage để chụp màn hình),
  `tools/measure.html` (đo tràn ngang trong iframe 420px).

## 8d. Triển khai Cloudflare hay VPS

Đã thêm sẵn đường Cloudflare (không phải viết lại gì khi deploy):
- `functions/api/login.js` — Pages Function, chạy được cả Node (đã test handler bằng Node với tài khoản sai:
  trả 401 “Sai mã sinh viên hoặc mật khẩu…”, trace đúng chuỗi GET → POST → GET KetQuaHocTap.aspx).
  Function chỉ `fetch` + kiểm tra chuỗi `grdDiemDaTichLuy`, **client tự parse HTML** → CPU gần 0, hợp gói Free.
- `tools/make-cf-dist.mjs` → `cf-dist/` (index.html, assets/, functions/, _headers) = 154 KB / 8 file.
- `wrangler.toml` + npm scripts `cf:build`, `cf:dev`, `cf:deploy`.
- **ĐÃ TEST TRÊN WORKERD** (`npx wrangler pages dev cf-dist`): outbound fetch OK, cookie phiên giữ được
  (`ASP.NET_SessionId`, `language`), POST sai mật khẩu trả 401 đúng, `_headers` áp dụng. Chỉ còn bước
  đăng nhập bằng tài khoản thật là chưa thử (không có credential).
- `server.mjs` vẫn là lựa chọn cho VPS; giữ nguyên (có log chẩn đoán, lưu HTML thô).

Quyết định kỹ thuật: **không** đặt `"type": "module"` trong package.json vì `tests/engine.test.mjs` dùng
`createRequire` cho `assets/engine.js` (UMD). Function Pages là ESM theo chuẩn của Pages, không cần đổi.

## 8e. Xuất PDF (làm lại)

Trước đây chỉ gọi `window.print()` → lỗi: bảng bị cắt vì `max-height` **inline** (460/420px) không bị CSS print ghi đè;
badge chữ trắng trên nền trắng khi trình duyệt không in background; không có đầu trang; tiêu đề mục bị “mồ côi”.

Đã thay bằng **báo cáo in riêng**:
- `buildReportHtml(a)` trong `assets/app.js` sinh 1 tài liệu HTML tự chứa (CSS inline, A4 `@page`), gồm:
  đầu trang (trường, tiêu đề, ngày xuất, MSV) → badge kết luận → 6 ô số liệu (2 hàng × 3) → 7 điều kiện tốt nghiệp →
  bảng **học phần bắt buộc còn thiếu** → **phải thi lại** → **tự chọn chưa hoàn thành** → **dự báo hạng** →
  **kết quả học tập 48 HP** → footer.
- `openReport()` mở cửa sổ mới, ghi tài liệu rồi gọi `print()`; nếu popup bị chặn thì báo toast.
  Nút “In / Lưu PDF” ở tab Xét tốt nghiệp và tab Cài đặt đều dùng hàm này.
- `?report=1` xuất thẳng báo cáo trên tab hiện tại (in bằng Ctrl+P, cũng là cách kiểm thử).
- CSS in: `thead { display: table-header-group }` (lặp header mỗi trang), `tr { page-break-inside: avoid }`,
  `h2 { break-after: avoid }`, `* { print-color-adjust: exact }`.
- Đã kiểm chứng: `--print-to-pdf` → **4 trang**, đủ 8 mục, **103 mã HP** (35 thiếu + 18 tự chọn + 2 thi lại + 48 bảng điểm),
  footer ở trang cuối; ảnh chụp xác nhận ô số liệu 1 dòng/nhãn và không còn tiêu đề mồ côi.
- Fallback khi người dùng tự bấm Ctrl+P trong app: đã thêm `max-height: none !important`, ép in màu, badge đổi sang
  nền sáng/chữ đen để không mất chữ.

## 8f. Kiểm thử mobile (đã làm lại)

Cách đo: `tools/mobile-check.html?w=<px>&tab=<tab>&h=<cao>` nhúng app trong **iframe đúng bề rộng** (Chrome headless
trên Windows có viewport tối thiểu ~500px nên không đo trực tiếp được) và in ra `clientWidth/scrollWidth`,
danh sách phần tử tràn, vùng chạm < 32px, cỡ chữ ô nhập, bề rộng bảng.

Kết quả **6 tab × 6 bề rộng (320/360/390/414/430/768) + trang report**: **không tràn ngang ở đâu**,
ô nhập ≥ 16px, vùng chạm ≥ 32px.

Lỗi đã sửa trong đợt này:
- 320px: `table.targets` (Dự báo + Xét tốt nghiệp) và bảng Quy đổi **không có khung cuộn** → tràn 411/405px.
  Đã bọc `.tableWrap` + `min-width: 420px` cho `.targets`.
- Ô nhập 13–15px trên mobile làm **iOS tự zoom** khi focus → đặt 16px cho mọi text/number/select/textarea
  (kể cả ô điểm trong bảng và card).
- **Danh sách học phần chuyển sang card** ở ≤ 560px (`#courseCards`, ẩn `#courseTableWrap`): tên + mã · kỳ · TC · loại,
  ô điểm và nhãn Đạt/Chưa học/Điểm F; sự kiện nhập điểm gắn ở `document` để dùng chung cho cả bảng và card.
- Ẩn bớt cột trên mobile: `.col-group`, `.col-g4`, `.col-note` (Khối, Hệ 4, Ghi chú).
- Tab bar xuống dòng (không cuộn ngang), CTA full-width, `env(safe-area-inset-*)`, `-webkit-text-size-adjust`.

## 8h. Tab "Kế hoạch học tập" (cập nhật từ bản zip của người dùng)

- Engine thêm `planSemesters({auditResult, assignments, numTerms, targetG10, prioritizeFailed})`:
  chia các HP còn lại vào N kỳ, ưu tiên môn nợ F & môn kỳ thấp trước, TT/KL tốt nghiệp xếp cuối;
  trả về từng kỳ (danh sách HP, TC, TBC hệ 10 dự kiến) + `unscheduled`.
- `state.planTerms` lưu phân kỳ theo mã HP (`{}` = chưa can thiệp, tự chia đều),
  `state.ui.planNumTerms` (1..10, mặc định 4) và `state.ui.planTargetG10` (mặc định 7).
- UI tab `plan`: ô "Số kỳ dự kiến", "Điểm mục tiêu", nút *Tự động chia đều* / *Xóa phân kỳ*,
  chọn kỳ cho từng HP, cảnh báo nếu kế hoạch không đạt mục tiêu.
- CSS thêm lớp `col-m-hide` để ẩn cột phụ trên mobile ở bảng dự báo; `#setProgram` đổi sang `textarea`.
- `functions/api/login.js`: thêm `extractAlert()` (đọc thông báo lỗi trong `alert(...)` của trang trường),
  thử trang chủ rồi fallback `/Login.aspx`, cờ `loggedIn` chống dò sai hướng.
- Test: 21 test (thêm 2 test cho `planSemesters`), đều pass khi có fixtures.

## 8i. Vá 3 điểm yếu phát hiện khi rà bản zip "updated"

1. **Thứ tự môn khi lập kế hoạch** (`planSemesters` → `warnings[]`):
   CTĐT của trường **không** có cột học phần tiên quyết (`prereq` rỗng với cả 102 HP), nên app kiểm tra gián tiếp:
   - nhóm môn đánh số ở cuối tên: `familyOf("Phục hình 3") = {base:"phục hình", n:3}` → số nhỏ phải ở kỳ ≤ số lớn;
   - kỳ trong CTĐT: môn kỳ sớm không được xếp sau môn kỳ muộn (bỏ qua GDTC/GDQP vì cố ý xếp sớm, bỏ qua môn `status="failed"` vì đã học);
   - `input.autoFill` giờ **sửa thứ tự nhóm môn** sau khi chia đều: giữ nguyên tập kỳ của nhóm nhưng gán lại theo số tăng dần.
2. **Cảnh báo tải tín chỉ** (`kind: "load"`, ngưỡng `TERM_MAX_TC = 25`), kỳ trống, và môn chưa xếp kỳ.
   Khi chưa phân kỳ gì, chỉ hiện **một** gợi ý thay vì N cảnh báo "kỳ trống".
   Số kỳ gợi ý = `ceil(creditsToGo / 22)` (mặc định `planNumTerms: 0` = tự gợi ý; nhập tay thì ghi đè).
3. **Hiện TC học lại**: `audit()` trả thêm `retakeBreakdown[] {code,name,credits,passedNow}`;
   tab Xét tốt nghiệp và báo cáo PDF in "Tín chỉ học lại đang tính: 7 / 13,85 TC (ngưỡng 5% của 277 TC) — …",
   nêu rõ môn nào đang tính và môn nào **đã qua sau khi học lại** vẫn bị tính.

Test: **25/25 pass** (thêm 4 test: TC học lại khi đã qua, cảnh báo quá tải, cảnh báo đảo thứ tự, số kỳ gợi ý không quá tải).
Đo lại mobile 320/360/390/430 px cho tab Kế hoạch / Xét tốt nghiệp / báo cáo: không tràn ngang.

## 8g. Đóng gói & GitHub

- Repo: `https://github.com/anonyloveme/hubt_gpa` (public, nhánh `main`, commit đầu `5434ca6`), 23 file.
  Không chứa dữ liệu cá nhân: `Diem.html`, trang CTĐT gốc, `logs/`, `*.zip` đều bị `.gitignore`;
  `meta` trong `data/curriculum.json` + `assets/data.js` đã bỏ họ tên/MSV (build-data.py cắt khi xuất bản).
- Test trên repo công khai: thiếu fixtures → tự skip (3 pass / 16 skip), có fixtures → 19/19 pass.
- 2 gói zip (đều 31–33 file):
  `HUBT-GPA-K28-RHM.zip` (158 KB, **có** 2 file HTML gốc — dùng cá nhân, test đủ 19),
  `HUBT-GPA-K28-RHM-public.zip` (125 KB, **không** dữ liệu cá nhân — để chia sẻ/Release).
- Khi push dùng token trong URL một lần, `.git/config` giữ URL sạch (không có token). Token đã gửi trong chat
  phải được thu hồi.

## 9. Bảo mật / riêng tư

- Không lưu mật khẩu; không log username/password (log chỉ ghi mã SV + số học phần khi thành công).
- Không gửi dữ liệu tới dịch vụ thứ ba; điểm nằm trong `localStorage` máy người dùng.
- Server chỉ bind `127.0.0.1` (mặc định) — không mở ra mạng ngoài.
