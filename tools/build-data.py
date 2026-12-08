#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Doc 2 file HTML xuat tu cong tinchi.hubt.edu.vn -> data/*.json + assets/data.js
  - "Phần mềm quản lý đào tạo tín chỉ UniSoft - Thiên An.html" : CTDT (GridViewCTDT)
  - "Diem.html"                                                : Bang diem ca nhan
Chay:  python tools/build-data.py
"""
import json
import os
import re
import sys
from bs4 import BeautifulSoup

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
ASSETS = os.path.join(ROOT, "assets")
CODE_RE = re.compile(r"^(\d{9}|\d{5}[A-Z]\d{3})$")


def clean(x):
    return re.sub(r"\s+", " ", x.replace("\xa0", " ")).strip()


def soup(name):
    with open(os.path.join(ROOT, name), encoding="utf-8", errors="replace") as f:
        return BeautifulSoup(f.read(), "lxml")


def code_index(cells):
    for i, c in enumerate(cells):
        if CODE_RE.match(c):
            return i
    return None


def parse_curriculum():
    s = soup("Phần mềm quản lý đào tạo tín chỉ UniSoft - Thiên An.html")
    table = s.find("table", id="GridViewCTDT")
    meta = {
        "studentCode": clean(s.find(id="nav1_lblMa_sv").get_text()) if s.find(id="nav1_lblMa_sv") else "",
        "studentName": clean(s.find(id="nav1_lblHo_ten").get_text()) if s.find(id="nav1_lblHo_ten") else "",
        "programTitle": clean(s.find(id="lblTenCTDT").get_text()) if s.find(id="lblTenCTDT") else "",
    }
    courses, group = [], None
    for tr in table.find_all("tr")[1:]:
        cells = [clean(c.get_text(" ", strip=True)) for c in tr.find_all(["td", "th"])]
        if not cells:
            continue
        if len(cells) == 9:          # dong ke tiep: o "Khoi kien thuc" bi gop (rowspan)
            cells = [group] + cells
        if len(cells) != 10:
            continue
        g, code, name, term, cr, hours, prereq, req, opt, note = cells
        if not CODE_RE.match(code):
            continue
        if g:
            group = g
        courses.append({
            "code": code,
            "name": name,
            "group": group,
            "term": int(term or 0),
            "credits": int(cr or 0),
            "periods": int(hours or 0),
            "prereq": prereq,
            "required": req.upper() == "X",
            "elective": opt.upper() == "X",
            "note": note,
        })
    return meta, courses


def mark_superseded(courses):
    """Hoc phan bi huy trong CTDT (ghi chu 'huy, chuyen ...') -> danh dau superseded."""
    for c in courses:
        c["superseded"] = False
    for c in courses:
        if "hủy" in c["note"].lower() and "chuyển" in c["note"].lower():
            c["superseded"] = True
    # GDTC / GDQP: khong tinh vao TBC va khong tinh vao tong 247 TC
    for c in courses:
        c["noGpa"] = c["name"].startswith("Giáo dục thể chất") or c["name"].startswith("Giáo dục quốc phòng")
    # nhom tot nghiep (lua chon)
    for c in courses:
        c["isGraduationOption"] = c["group"] == "Tốt nghiệp (KL/ĐA/Thi)"
    return courses


def parse_grades():
    s = soup("Diem.html")
    out = []
    table = s.find("table", id="grdDiemDaTichLuy")
    for tr in table.find_all("tr"):
        v = [clean(c.get_text(" ", strip=True)) for c in tr.find_all(["td", "th"])]
        i = code_index(v)
        if i is None:
            continue
        if i >= 2:
            term, year = v[0], v[1]
        elif i == 1:
            term, year = v[0], ""
        else:
            term, year = "", ""
        code, name = v[i], v[i + 1]
        cr, g10, g4, letter = v[i + 2], v[i + 3], v[i + 4], v[i + 5]
        try:
            out.append({
                "term": term, "year": year, "code": code, "name": name,
                "credits": int(cr), "g10": float(g10), "g4": float(g4), "letter": letter,
            })
        except (ValueError, IndexError):
            continue
    summary = clean(s.get_text(" "))
    return out, summary


def parse_notyet():
    s = soup("Diem.html")
    out = []
    for tr in s.find("table", id="grdDiemChuaTichLuy").find_all("tr"):
        v = [clean(c.get_text(" ", strip=True)) for c in tr.find_all(["td", "th"])]
        i = code_index(v)
        if i is None:
            continue
        group = v[0] if i > 0 else ""
        code, name = v[i], v[i + 1]
        term, cr = v[i + 2], v[i + 3]
        out.append({"code": code, "name": name, "group": group, "term": int(term),
                    "credits": int(cr), "required": v[i + 6] == "X", "elective": v[i + 7] == "X"})
    return out


def main():
    meta, courses = parse_curriculum()
    mark_superseded(courses)
    taken, summary = parse_grades()

    notyet = parse_notyet()

    active = [c for c in courses if not c["superseded"]]
    counted = [c for c in active if not c["noGpa"]]
    req = [c for c in counted if c["required"] and not c["isGraduationOption"]]
    elec = [c for c in counted if c["elective"]]
    grad = [c for c in counted if c["isGraduationOption"]]
    noGpa = [c for c in active if c["noGpa"]]

    def tc(xs):
        return sum(c["credits"] for c in xs)

    print("== CTDT ==")
    print("Tong hoc phan (goc/sau khi bo hoc phan bi huy):", len(courses), "/", len(active))
    print("Bat buoc (khong ke GDTC/GDQP, khong ke nhom tot nghiep):", len(req), "hp,", tc(req), "TC")
    print("Tu chon:", len(elec), "hp,", tc(elec), "TC")
    print("Nhom tot nghiep (lua chon):", [(c["code"], c["name"], c["credits"]) for c in grad])
    print("GDTC/GDQP:", [(c["code"], c["name"], c["credits"]) for c in noGpa], "=", tc(noGpa), "TC")
    print("Tong 247 (BB + tu chon + 12 TC tot nghiep):", tc(req) + 12)

    # GDTC/GDQP trong CTDT? kiem tra ten
    print("\n== BANG DIEM ==")
    print("So hoc phan da hoc:", len(taken), "tin chi:", tc([{"credits": t["credits"]} for t in taken]))
    print("So hoc phan chua tich luy:", len(notyet), "tin chi:", tc(notyet))
    codes_taken = {t["code"] for t in taken}
    codes_not = {n["code"] for n in notyet}
    codes_all = {c["code"] for c in active}
    print("Co trong ca 2 bang:", sorted(codes_taken & codes_not))
    print("CTDT nhung khong co trong bang nao:", sorted(codes_all - codes_taken - codes_not))
    print("Bang nhung khong co trong CTDT:", sorted((codes_taken | codes_not) - codes_all))

    os.makedirs(DATA, exist_ok=True)
    os.makedirs(ASSETS, exist_ok=True)
    # Không đưa thông tin cá nhân (họ tên, mã SV) vào dữ liệu xuất bản
    pub_meta = {"programTitle": meta.get("programTitle", "")}
    with open(os.path.join(DATA, "curriculum.json"), "w", encoding="utf-8") as f:
        json.dump({"meta": pub_meta, "courses": active}, f, ensure_ascii=False, indent=1)
    bundle = {
        "meta": pub_meta,
        "courses": active,
        "builtAt": "2025-01-01",
        "source": "tinchi.hubt.edu.vn (ChuongTrinhDaoTaoSinhVien.aspx + Diem.aspx)",
    }
    with open(os.path.join(ASSETS, "data.js"), "w", encoding="utf-8") as f:
        f.write("/* Sinh tu tools/build-data.py - KHONG sua tay */\n")
        f.write("window.HUBT_DATA = ")
        json.dump(bundle, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print("\nDa ghi data/curriculum.json + assets/data.js")


if __name__ == "__main__":
    sys.exit(main())
