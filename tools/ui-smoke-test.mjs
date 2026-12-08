/* Smoke test giao diện bằng jsdom: node tools/ui-smoke-test.mjs (cần chạy server.mjs và npm i jsdom) */
import { JSDOM, VirtualConsole } from "jsdom";
import fs from "node:fs";

const errors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => errors.push("jsdomError: " + e.message));
vc.on("error", (...a) => errors.push("console.error: " + a.join(" ")));

const BASE = process.env.BASE_URL || "http://127.0.0.1:5173/";
const dom = await JSDOM.fromURL(BASE, { runScripts: "dangerously", resources: "usable", pretendToBeVisual: true, virtualConsole: vc });
const { window } = dom;
await new Promise((r) => window.addEventListener("load", r));
await new Promise((r) => setTimeout(r, 250));
const $ = (s) => window.document.querySelector(s);
const text = (s) => ($(s) ? $(s).textContent.replace(/\s+/g, " ").trim() : "(missing)");

// 1) Nhập HTML dán tay từ file Diem.html thật
const html = fs.readFileSync(new URL("../Diem.html", import.meta.url), "utf8");
$("#btnPaste").click();
const ta = $("#modalText");
console.log("modal open:", $("#modal").classList.contains("open"), "| textarea hidden:", ta.classList.contains("hidden"));
ta.value = html;
$("#modalOk").click();
await new Promise((r) => setTimeout(r, 200));
console.log("modal closed:", !$("#modal").classList.contains("open"));
console.log("who:", text("#whoCode"), "|", text("#whoName"));
console.log("cards:", [...window.document.querySelectorAll("#summaryCards .card")].map((c) => c.querySelector(".k").textContent + "=" + c.querySelector(".v").textContent).join(" | "));
console.log("rows:", window.document.querySelectorAll("#courseTable tbody tr").length);

// 2) Nút CTA
$("[data-goto='graduation']").click();
console.log("\nactive pane:", window.document.querySelector(".pane.active").id);
console.log("grad has missing list:", $("#gradReport").textContent.includes("Học phần bắt buộc còn phải học"));
console.log("so mon thieu:", (text("#gradReport").match(/Học phần bắt buộc còn phải học(\d+) học phần/) || [])[1]);

// 3) Chọn tự chọn
const boxes = [...window.document.querySelectorAll("input[data-elec]")];
console.log("so o tu chon:", boxes.length);
for (const b of boxes.slice(0, 6)) { b.checked = true; b.dispatchEvent(new window.Event("change", { bubbles: true })); await new Promise((r) => setTimeout(r, 20)); }
const planned = text("#gradReport").match(/Tổng tự chọn đã chọn: (\d+)/);
console.log("tong tu chon da chon:", planned && planned[1]);
console.log("localStorage keys:", Object.keys(window.localStorage).length);

// 4) Chuyển tab bằng nút
$("[data-goto='forecast']").click();
console.log("\nforecast tab active:", window.document.querySelector(".pane.active").id);
console.log("slider:", $("#scenario") ? $("#scenario").value : "none", "| GPA cuối:", text("#scenarioGpa"));

// 5) Tìm kiếm + lọc
$('.tab[data-tab="grades"]').click();
$("#search").value = "phục hình";
$("#search").dispatchEvent(new window.Event("input", { bubbles: true }));
console.log("\ntim 'phục hình':", window.document.querySelectorAll("#courseTable tbody tr").length, "dòng");
$("#search").value = "";
$("#search").dispatchEvent(new window.Event("input", { bubbles: true }));
$("#filter").value = "todo";
$("#filter").dispatchEvent(new window.Event("change", { bubbles: true }));
console.log("loc 'còn phải học':", window.document.querySelectorAll("#courseTable tbody tr").length, "dòng");

console.log("\nJS errors:", errors.length ? errors : "none");
