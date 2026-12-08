# HUBT GPA — Tính điểm & Xét tốt nghiệp (Khóa 28 · Răng Hàm Mặt)

Ứng dụng web tính điểm theo **quy chế đào tạo tín chỉ HUBT** (Sổ tay sinh viên), dùng đúng
chương trình đào tạo của **Khóa 28 – Khoa Răng Hàm Mặt** lấy từ cổng `tinchi.hubt.edu.vn`.

- Quy đổi **thang 10 → điểm chữ → thang 4** theo đúng bảng quy đổi của trường.
- Tính **TBC tích lũy / TBC học tập** (tự loại GDTC và GDQP-AN đúng như trang điểm của trường).
- **Minh bạch phép tính**: khối “Cách ra con số này” in Σ(TC × hệ 4), ΣTC, học phần bị loại và từng dòng cộng.
- **In / Lưu PDF**: nút “In / Lưu PDF” mở **báo cáo A4 riêng** (đầu trang, kết luận, 7 điều kiện, danh sách môn còn thiếu,
  môn thi lại, tự chọn còn thiếu, dự báo hạng, bảng điểm 48 học phần, footer) — bảng không bị cắt, header lặp lại
  mỗi trang. Xem trước tại `?report=1`.
- **Xét tốt nghiệp**: môn bắt buộc còn thiếu, môn điểm F phải thi lại/học lại, tín chỉ tự chọn còn thiếu,
  điều kiện TBC ≥ 2,00, tổng 247 TC.
- **Học cải thiện**: lọc đúng học phần được quyền cải thiện (C 5,5–6,2 · D 4,0–5,4), mô phỏng nâng điểm
  và tính TBC/hạng sau cải thiện, gợi ý tổ hợp môn tối thiểu để lên hạng; nhắc quy định hoãn xét tốt nghiệp 7 ngày.
- **Kế hoạch học tập**: chia các học phần còn lại vào N kỳ dự kiến (gợi ý ~22 TC/kỳ), mục tiêu điểm hệ 10,
  ưu tiên môn nợ F vào kỳ đầu, thực tập/tốt nghiệp xếp cuối, kèm TC và TBC dự kiến từng kỳ.
  App cảnh báo khi **đảo thứ tự môn** (nhóm môn đánh số như *Phục hình 1 → 2*, hoặc lệch so với kỳ trong CTĐT)
  và khi **một kỳ quá tải** (> 25 TC).
- **Dự báo hạng**: cần trung bình bao nhiêu ở các môn còn lại để đạt Trung bình / Khá / Giỏi / Xuất sắc,
  và báo **“Không khả thi”** khi mức cần vượt 4,00.
- Tự động **hạ hạng tốt nghiệp** khi thi lại quá 5% tín chỉ hoặc bị kỷ luật từ cảnh cáo.
- Nhập điểm bằng tay, bằng **file HTML đã lưu** từ cổng trường, hoặc **đăng nhập tự động**.

---

## 1. Chạy ứng dụng

### Cách A — mở trực tiếp (không cần cài gì)
Mở `index.html` bằng trình duyệt. Mọi tính năng tính toán, xét tốt nghiệp, dự báo đều chạy offline.
Chỉ riêng nút **“Đăng nhập tinchi.hubt.edu.vn”** cần máy chủ (xem cách B).

### Cách B — có đăng nhập tự động (khuyến nghị)
```bash
node server.mjs          # http://127.0.0.1:5173
```
hoặc trên Windows: nháy đúp **`run.bat`**.

Trình duyệt không được phép gọi trực tiếp `tinchi.hubt.edu.vn` (CORS), nên `server.mjs` làm trung gian:
nhận mã sinh viên + mật khẩu, đăng nhập bằng form ASP.NET của trường, tải `KetQuaHocTap.aspx`
rồi trả HTML bảng điểm về cho giao diện tự bóc tách. **Mật khẩu không được lưu, không ghi log.**

### Cách C — nhập từ file HTML (không cần mật khẩu)
1. Mở `tinchi.hubt.edu.vn` → trang **Kết quả học tập** (đã đăng nhập).
2. `Ctrl+S` lưu trang (hoặc `Ctrl+U` → `Ctrl+A` → `Ctrl+C`).
3. Trong app: **Nhập từ file HTML đã lưu** hoặc **Dán HTML trang điểm**.

---

## 2. Quy chế đang áp dụng

| Điểm chữ | Hệ 10 | Hệ 4 | Kết quả |
|---|---|---|---|
| A | 8,5 – 10 | 4,0 | Đạt |
| B+ | 7,8 – 8,4 | 3,5 | Đạt |
| B | 7,0 – 7,7 | 3,0 | Đạt |
| C+ | 6,3 – 6,9 | 2,5 | Đạt |
| C | 5,5 – 6,2 | 2,0 | Đạt |
| D+ | 4,8 – 5,4 | 1,5 | Đạt |
| D | 4,0 – 4,7 | 1,0 | Đạt |
| F | < 4,0 | 0,0 | Không đạt |

Hạng tốt nghiệp theo TBC tích lũy hệ 4: **Xuất sắc ≥ 3,60 · Giỏi ≥ 3,20 · Khá ≥ 2,50 · Trung bình ≥ 2,00**.
Hạ một mức nếu khối lượng thi lại/học lại > 5% tổng tín chỉ chương trình hoặc bị kỷ luật từ cảnh cáo.

**Chuẩn tín chỉ lấy 100% từ file CTĐT bạn gửi** — và **mọi học phần trong file đều phải học**:

| Khối | Số liệu đọc từ file CTĐT |
|---|---|
| Học phần bắt buộc | 77 HP = **224 TC** (không kể GDTC, GDQP-AN) |
| Học phần tự chọn | 19 HP = **42 TC** — **phải hoàn thành tất cả** (không phải chọn một phần) |
| Phương án tốt nghiệp | Thực tập + Thi TN **11 TC** (hoặc KLTN 6 + Thi TN 6 = 12 TC) |
| **Tổng** | **224 + 42 + 11 = 277 TC** — app tự cộng, không nhập tay |
| GDTC + GDQP-AN | 8 TC — không tính vào TBC, không nằm trong tổng |

Nếu nhà trường cho phép chỉ cần đủ một số TC tự chọn, đổi ở tab **Cài đặt** → “Cách tính học phần tự chọn:
chỉ cần tích lũy đủ số tín chỉ” rồi nhập con số (khi đó tổng tự tính lại, ví dụ 12 TC → 247).

Điểm của một học phần khi thi lại/học lại: lấy **điểm cao nhất** (mọi lần học vẫn lưu hồ sơ).

**Học cải thiện / học lại:** được học cải thiện học phần đạt **C (5,5–6,2)** hoặc **D (4,0–5,4)**;
điểm **F** bắt buộc học lại (bắt buộc) hoặc học lại/đổi học phần tương đương (tự chọn).
Đã đủ điều kiện tốt nghiệp mà muốn cải thiện điểm D: nộp đơn xin hoãn công nhận tốt nghiệp cho
Trưởng phòng Quản lý Đào tạo **chậm nhất 7 ngày** trước khi Hội đồng họp.

---

## 3. Cấu trúc

```
index.html                 giao diện (5 tab)
assets/app.css             style
assets/app.js              UI + nhập liệu + báo cáo
assets/engine.js           lõi tính điểm (thuần JS, test được bằng Node)
assets/hubt-parser.js      bóc tách HTML của cổng trường
assets/data.js             CTĐT + bảng điểm mẫu (sinh tự động, đừng sửa tay)
server.mjs                 máy chủ tĩnh + /api/login (proxy đăng nhập)
data/curriculum.json       CTĐT 102 học phần đang áp dụng
tools/build-data.py        sinh lại data + assets/data.js từ 2 file HTML gốc
tools/ui-smoke-test.mjs    test giao diện bằng jsdom
tests/engine.test.mjs      18 test quy chế & tính toán
handoff.md                 ghi chú bàn giao / quyết định kỹ thuật
```

## 4. Kiểm thử

```bash
node --test tests/engine.test.mjs     # 18/18 pass
node server.mjs &                     # rồi:
node tools/ui-smoke-test.mjs          # smoke test giao diện (cần npm i jsdom)
```

Test đối chiếu trực tiếp với trang điểm của trường: TBC tích lũy **2,42**, TBC học tập **2,28**,
TBC hệ 10 **6,1**, **109 TC** đã tích lũy. Có test cộng tay độc lập
(Σ(TC × hệ 4) = 264,00 trên 116 TC → 2,28; trên 109 TC đạt → 2,42) để chứng minh app **tính** chứ không **chép**
số của trường.

## 5. Giới hạn cần biết

- Luồng đăng nhập đã nhận diện đúng form `LoginControl1$txtusername` / `LoginControl1$txtpassword`
  và báo đúng lỗi khi sai mật khẩu, nhưng **chưa được thử với tài khoản thật**.
- Mặc định app tính theo hướng **phải hoàn thành tất cả 19 học phần tự chọn (42 TC)** như bạn xác nhận,
  nên tổng là **277 TC**. Nếu có quy định khác (chỉ cần đủ một số TC), chuyển ở tab **Cài đặt** —
  tổng tín chỉ và toàn bộ báo cáo tự tính lại.
- Công cụ chỉ để tham khảo; kết quả chính thức do Phòng Đào tạo công bố.

## 6. Triển khai

| Cách | Việc cần làm | Đăng nhập tự động |
|---|---|---|
| **Cloudflare Pages** (khuyến nghị) | `npm run cf:build` → `npm run cf:deploy` (hoặc kéo Git, output `cf-dist`) | ✅ qua `functions/api/login.js` |
| **VPS + Node** | `node server.mjs` sau Caddy/Nginx có HTTPS | ✅ (chính là `server.mjs`) |
| **VPS + Cloudflare Tunnel** | vẫn chạy `node server.mjs`, tunnel `cloudflared` ra domain | ✅, không cần mở cổng |
| Chỉ hosting tĩnh (GitHub Pages, S3…) | copy `index.html` + `assets/` | ❌ (vẫn nhập tay / nhập file HTML) |

Đã chuẩn bị sẵn cho Cloudflare:
- `functions/api/login.js` — Pages Function làm proxy đăng nhập (đã test với site thật: sai mật khẩu → trả
  đúng thông báo; không lưu mật khẩu, không log).
- `tools/make-cf-dist.mjs` → tạo `cf-dist/` chỉ gồm `index.html`, `assets/`, `functions/`, `_headers`
  (154 KB, 8 file) — không kèm `node_modules`, log, test.
- `wrangler.toml` (`pages_build_output_dir = "cf-dist"`), `npm run cf:dev` để chạy thử bằng workerd.

**Đã kiểm chứng trên runtime Cloudflare thật** (`npx wrangler pages dev cf-dist`):
- Outbound `fetch` tới `tinchi.hubt.edu.vn` hoạt động; cookie phiên (`ASP.NET_SessionId`, `language`) được
  giữ và gửi lại qua các request (log trace chỉ ghi **tên** cookie).
- `POST /api/login` với tài khoản sai → trả đúng 401 “Sai mã sinh viên hoặc mật khẩu…”.
- Trang tĩnh + `_headers` (cache 1 giờ cho `/assets/*`) áp dụng đúng.

Lưu ý khi dùng Cloudflare: gói Free giới hạn ~10 ms CPU/request (function của ta chỉ `fetch` + kiểm tra
chuỗi nên rất nhẹ), 100k request/ngày; client tự parse HTML nên CPU gần như bằng 0. Nếu WAF của trường
chặn IP Cloudflare (hiếm), chuyển sang VPS hoặc Cloudflare Tunnel.

## 7. Giao diện

- 6 tab có deep link: `#grades`, `#graduation`, `#forecast`, `#improve`, `#convert`, `#settings`.
- `?login=1` mở thẳng hộp đăng nhập; `?measure=1` bật thanh đo bề rộng (dùng khi kiểm thử).
- **Điện thoại (đã đo 320 / 360 / 390 / 414 / 430 / 768px):** không tràn ngang ở mọi tab
  (`documentElement.scrollWidth == clientWidth`), không ô nhập nào < 16px (tránh iOS tự zoom),
  danh sách học phần chuyển sang **dạng card** (tên + mã/kỳ/TC + ô điểm + nhãn trạng thái) để không phải
  vuốt bảng 9 cột, tab tự xuống dòng, bảng dự báo/quy đổi cuộn trong khung, có `env(safe-area-inset)` cho máy tai thỏ.
- Công cụ dev: `tools/seed-demo.html` (nạp nhanh bảng điểm mẫu), `tools/mobile-check.html?w=390&tab=grades`
  (đo tràn ngang, cỡ chữ ô nhập, vùng chạm trong iframe đúng bề rộng điện thoại).

## 8. Dữ liệu cá nhân & repo công khai

Repo **không** chứa bảng điểm hay thông tin cá nhân:
- `Diem.html`, trang CTĐT gốc (`Phần mềm …html`), thư mục `logs/` đều bị `.gitignore`.
- `data/curriculum.json` và `assets/data.js` chỉ còn **chương trình đào tạo** (bước build đã bỏ họ tên, mã SV).
- Bộ test cần 2 fixture ⇒ đặt vào `fixtures/diem.html` + `fixtures/ctdt.html` (xem `fixtures/README.md`);
  thiếu file thì các test phụ thuộc fixture **tự skip**, test thuần quy chế vẫn chạy.

```bash
node --test tests/engine.test.mjs
```

## 9. Quyền riêng tư

Điểm và thông tin sinh viên chỉ nằm trong `localStorage` của máy bạn. Không có máy chủ nào khác ngoài
máy của bạn và cổng trường. Không lưu mật khẩu, không gửi dữ liệu tới bên thứ ba.
