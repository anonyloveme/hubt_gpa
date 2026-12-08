# Fixtures (không commit)

Bộ test `tests/engine.test.mjs` cần **2 trang HTML lưu từ cổng trường** để đối chiếu số liệu thật:

| File cần đặt vào đây | Lấy từ |
|---|---|
| `diem.html` | `https://tinchi.hubt.edu.vn/KetQuaHocTap.aspx` (Ctrl+S khi đang đăng nhập) |
| `ctdt.html` | `https://tinchi.hubt.edu.vn/ChuongTrinhDaoTaoSinhVien.aspx` |

Hai file này chứa **họ tên, mã sinh viên và bảng điểm cá nhân**, nên đã được thêm vào `.gitignore`.
Khi thiếu file, các test phụ thuộc fixture sẽ tự **skip** (các test thuần quy chế vẫn chạy).

Lúc phát triển, nếu 2 file gốc còn ở thư mục gốc dự án thì test tự dùng luôn, không cần copy.
