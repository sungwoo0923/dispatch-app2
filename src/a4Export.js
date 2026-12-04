// ======================= src/a4Export.js =======================
// 🖨 문서(정산서·결재 문서·계약서 등)를 이미지·PDF·인쇄로 — A4 기준으로 나누고, 글줄 중간에서 자르지 않는다.
//  · capture(el): 글꼴이 다 불러와진 뒤 2배 해상도로 그린다(글씨가 흐리거나 잘리지 않게)
//  · 긴 문서는 A4 높이마다 "빈 줄"을 찾아서 나눈다(글자 한가운데가 잘리는 일 없음)
//  · 여러 장(.kp-a4page)으로 이미 나뉜 문서는 장마다 그대로 한 쪽씩
import { sliceCanvas } from "./pdfPaging"; // 🧾 2026-12-04 쪽 나누기
import { withStickyOff } from "./stickyTableHead"; // 📌 2026-11-17 찍는 동안 표 머리줄 고정(높이 제한)을 끈다

export async function capture(el, scale = 2) {
  try { await document.fonts?.ready; } catch { /* 무시 */ }
  const { default: h2c } = await import("html2canvas");
  // 🖨 2026-11-07 화면용 종이 그림자(box-shadow)는 인쇄·PDF 가장자리에 회색 띠로 찍혀서 복제본에서만 뺀다
  return withStickyOff(() => h2c(el, { scale, backgroundColor: "#ffffff", useCORS: true, logging: false, windowWidth: Math.max(el.scrollWidth, 900), onclone: (_d, c) => { if (c?.style) c.style.boxShadow = "none"; } }));
}

// 캔버스를 A4 비율 조각으로 — 경계 근처(위로 최대 22%)에서 하얀 줄을 찾아 자른다
// 🧾 2026-12-04 표처럼 흰 줄이 없는 문서도 글줄 사이에서 자르도록 src/pdfPaging.js(위아래가 같은 "조용한 줄")로 바꿈
export function sliceA4(canvas, marginRatio = 0, aspect = 297 / 210) {
  const pageH = Math.floor(canvas.width * aspect * (1 - marginRatio));
  if (canvas.height <= pageH) return [canvas];
  return sliceCanvas(canvas, pageH, { search: 0.3 });
}

async function pagesOf(el) {
  const pages = el.querySelectorAll?.(".kp-a4page");
  if (pages && pages.length) { const list = []; for (const p of pages) list.push(await capture(p)); return list; }
  // 🖨 2026-11-07 조각 높이를 실제 인쇄 영역(A4 − 사방 8mm = 194×281mm, 여유 4mm)에 맞춤 — 예전 0.06 감산은 너무 보수적이라
  //    한 장에 들어갈 결재 문서도 서명 줄 한 줄만 다음 장으로 넘어갔다
  return sliceA4(await capture(el), 0, 277 / 194);
}

export async function savePng(el, name) {
  const pages = el.querySelectorAll?.(".kp-a4page");
  if (pages && pages.length > 1) {
    // 여러 장 → 장마다 한 파일
    let i = 1;
    for (const p of pages) { const c = await capture(p); const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = `${name}_${i}쪽.png`; a.click(); i += 1; await new Promise((r) => setTimeout(r, 250)); }
    return;
  }
  const c = await capture(el);
  const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = `${name}.png`; a.click();
}

// ⭐ 2026-11-10 기사앱 서류 저장 — PDF를 파일(Blob)로 만들어 돌려준다(공유 시트·앱 저장용)
export async function pdfBlobOf(el) {
  const pages = await pagesOf(el);
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const M = 8; const W = 210 - M * 2;
  pages.forEach((c, i) => {
    if (i) pdf.addPage();
    const h = (c.height * W) / c.width;
    pdf.addImage(c.toDataURL("image/jpeg", 0.92), "JPEG", M, M, W, Math.min(h, 297 - M * 2));
  });
  return pdf.output("blob");
}

export async function savePdf(el, name) {
  const pages = await pagesOf(el);
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const M = 8; const W = 210 - M * 2;
  pages.forEach((c, i) => {
    if (i) pdf.addPage();
    const h = (c.height * W) / c.width;
    pdf.addImage(c.toDataURL("image/png"), "PNG", M, M, W, Math.min(h, 297 - M * 2));
  });
  pdf.save(`${name}.pdf`);
}

// ⭐ 2026-11-02 점검 — 팝업 차단 방지: 창을 await 전에 먼저 연다. 호출부가 클릭 직후 미리 연 창(pre)을 넘길 수 있고, 차단되면 조용히 끝내지 않고 안내한다
export async function printA4(el, title = "인쇄", pre = null) {
  const w = pre || window.open("", "_blank");
  if (!w) { alert("팝업이 차단되어 인쇄 창을 열 수 없습니다. 팝업을 허용한 뒤 다시 시도해 주세요."); return; }
  let pages;
  try { pages = await pagesOf(el); } catch (e) { try { w.close(); } catch { /* 무시 */ } throw e; } // ⭐ 2026-11-02 점검 — 캡처 실패 시 빈 창을 닫고 오류는 호출부로

  const imgs = pages.map((c) => `<div class="pg"><img src="${c.toDataURL("image/png")}"></div>`).join("");
  w.document.write(`<html><head><title>${title}</title><style>@page{size:A4;margin:8mm}body{margin:0}.pg{page-break-after:always;break-after:page}.pg:last-child{page-break-after:auto;break-after:auto}img{width:100%;display:block}</style></head><body>${imgs}<script>window.onload=function(){setTimeout(function(){window.print()},350)}<\/script></body></html>`);
  w.document.close();
}

// 🖨 2026-12-04 이미 찍어 둔 그림(캔버스)을 인쇄 — A4 쪽마다 글줄 사이에서 나눠 한 쪽씩(예전엔 긴 그림 한 장을 브라우저가 아무 데서나 잘라 오더 한 줄이 반씩 찍혔다)
//  · landscape: A4 가로 · w: 클릭 직후 미리 연 창(팝업 차단 방지)
export function printCanvas(canvas, { title = "인쇄", landscape = false, w = null, margin = 8 } = {}) {
  const win = w || window.open("", "_blank");
  if (!win) { alert("팝업이 차단되어 인쇄 창을 열 수 없습니다. 팝업을 허용한 뒤 다시 시도해 주세요."); return null; }
  const PW = (landscape ? 297 : 210) - margin * 2; const PH = (landscape ? 210 : 297) - margin * 2 - 4;
  const pages = sliceCanvas(canvas, Math.floor((canvas.width * PH) / PW), { search: 0.3 });
  const imgs = pages.map((c) => `<div class="pg"><img src="${c.toDataURL("image/png")}"></div>`).join("");
  win.document.write(`<html><head><title>${title}</title><style>@page{size:A4 ${landscape ? "landscape" : "portrait"};margin:${margin}mm}body{margin:0}.pg{page-break-after:always;break-after:page}.pg:last-child{page-break-after:auto;break-after:auto}img{width:100%;display:block}</style></head><body>${imgs}<script>window.onload=function(){setTimeout(function(){window.print();},300);};<\/script></body></html>`);
  win.document.close();
  return win;
}
