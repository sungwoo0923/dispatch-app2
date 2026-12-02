// ======================= src/xlsxSave.js =======================
// 🛠 2026-11-27 엑셀 내려받기 — 받은 파일 이름이 'download'(확장자 없음)로 저장되던 문제.
//  XLSX.writeFile 은 링크를 만들자마자 지우고 파일 종류를 application/octet-stream 으로 줘서 브라우저 · 환경에 따라 이름을 잃었다.
//  → 엑셀 파일 종류(xlsx)로 만들고, 링크를 잠깐 붙여 둔 채 누른 뒤 지운다. 이름 끝에 .xlsx 가 없으면 붙인다.
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// 📑 2026-12-02 내려받기 전에 '칸 고르기' 창(src/xlsxColumnPicker.jsx) — 취소하면 저장 안 함
export function saveWorkbook(XLSX, wb, fileName) {
  const name = /\.xlsx$/i.test(fileName) ? fileName : `${fileName}.xlsx`;
  return import("./xlsxColumnPicker.jsx").then((m) => m.pickWorkbookColumns(XLSX, wb, name)).then((w) => { if (w) saveNow(XLSX, w, name); }, () => saveNow(XLSX, wb, name));
}
function saveNow(XLSX, wb, name) {
  try {
    const data = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    const url = URL.createObjectURL(new Blob([data], { type: XLSX_MIME }));
    const a = document.createElement("a");
    a.href = url; a.download = name; a.rel = "noopener"; a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { try { a.remove(); } catch { /* 무시 */ } }, 1500);
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch { /* 무시 */ } }, 60000);
  } catch {
    (XLSX.writeFileRaw || XLSX.writeFile)(wb, name); // 예전 방식으로라도(칸 고르기 창을 다시 띄우지 않게)
  }
}

// 📑 2026-12-02 예전 CSV 내려받기 → 엑셀(칸 고르기 창) — 표 [[제목줄], [값…], …] 를 그대로 엑셀로
//  빈 줄([])은 그대로 두고, 칸 너비는 글자 수로 맞춘다
export async function downloadAoaXlsx(fileName, aoa, sheetName = "Sheet1") {
  const XLSX = await import("xlsx");
  const rows = (aoa || []).map((r) => (Array.isArray(r) ? r.map((v) => (v == null ? "" : v)) : []));
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const w = []; rows.forEach((r) => r.forEach((v, i) => { const n = String(v).length; w[i] = Math.min(40, Math.max(w[i] || 6, n + 2)); }));
  ws["!cols"] = w.map((x) => ({ wch: x || 8 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, String(sheetName || "Sheet1").replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
  return saveWorkbook(XLSX, wb, String(fileName || "목록").replace(/\.csv$/i, ""));
}

// 오늘 날짜(한국 시간) YYYY-MM-DD — 파일 이름용
export const kstFileDate = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
