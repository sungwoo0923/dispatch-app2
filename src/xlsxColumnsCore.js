// ======================= src/xlsxColumnsCore.js =======================
// 📑 2026-12-02 엑셀 '칸 고르기' 계산(순수 함수 · node 테스트 scripts/xlsxColumns.test.mjs)
//  · 제목줄 찾기: 위 8줄 중 글자 칸이 가장 많은 줄(2칸 이상)
//  · 고른 칸만 · 고른 순서대로 새 시트를 만든다 — 칸 모양(숫자 서식 · 글자 · 날짜)은 그대로 옮기고, 너비도 같이 옮긴다
//  · 제목줄 위의 제목 · 기간 같은 줄은 왼쪽부터 다시 채우고, 표 너비만큼 다시 합친다
//  · 수식이 든 시트 · 업로드 양식은 고르지 않는다(수식 칸 주소가 틀어지면 값이 바뀌기 때문)

const SKIP_NAME_RE = /양식|템플릿|template|sample|샘플|이체/i; // 은행 대량이체 파일은 칸을 빼면 은행 업로드가 깨진다
export const skipByName = (name) => SKIP_NAME_RE.test(String(name || ""));

const isText = (c) => c && c.v != null && String(c.v).trim() !== "" && (c.t === "s" || c.t === "str" || typeof c.v === "string");

// 시트 → { h, cols: [{ ci, label }] } | null
export function headerOf(X, ws) {
  if (!ws || !ws["!ref"]) return null;
  const R = X.utils.decode_range(ws["!ref"]);
  let best = null;
  for (let r = R.s.r; r <= Math.min(R.e.r, R.s.r + 7); r++) {
    let n = 0;
    for (let c = R.s.c; c <= R.e.c; c++) if (isText(ws[X.utils.encode_cell({ r, c })])) n++;
    if (n >= 2 && (!best || n > best.n)) best = { r, n };
  }
  if (!best) return null;
  const cols = [];
  for (let c = R.s.c; c <= R.e.c; c++) {
    const cell = ws[X.utils.encode_cell({ r: best.r, c })];
    const label = cell && cell.v != null ? String(cell.v).trim() : "";
    // 제목이 빈 칸이라도 아래에 값이 있으면 고를 수 있게
    let has = !!label;
    for (let r = best.r + 1; !has && r <= Math.min(R.e.r, best.r + 200); r++) { const d = ws[X.utils.encode_cell({ r, c })]; if (d && d.v != null && String(d.v) !== "") has = true; }
    if (has) cols.push({ ci: c, label: label || `(${X.utils.encode_col(c)}열)` });
  }
  return cols.length >= 2 ? { h: best.r, cols } : null;
}

export const hasFormula = (ws) => Object.keys(ws || {}).some((k) => k[0] !== "!" && ws[k] && ws[k].f);

// 고른 칸(원래 열 번호 · 고른 순서)만 남긴 새 시트
export function rebuildSheet(X, ws, h, keep) {
  const R = X.utils.decode_range(ws["!ref"]);
  const out = {};
  const W = keep.length;
  // 제목줄 위: 값이 있는 칸을 왼쪽부터 다시 채움
  const titleRows = new Set();
  for (let r = R.s.r; r < h; r++) {
    let k = 0;
    for (let c = R.s.c; c <= R.e.c && k < Math.max(1, W); c++) {
      const cell = ws[X.utils.encode_cell({ r, c })];
      if (cell && cell.v != null && String(cell.v) !== "") { out[X.utils.encode_cell({ r, c: k })] = { ...cell }; k++; titleRows.add(r); }
    }
  }
  for (let r = h; r <= R.e.r; r++) {
    keep.forEach((ci, k) => { const cell = ws[X.utils.encode_cell({ r, c: ci })]; if (cell) out[X.utils.encode_cell({ r, c: k })] = { ...cell }; });
  }
  out["!ref"] = X.utils.encode_range({ s: { r: R.s.r, c: 0 }, e: { r: R.e.r, c: Math.max(0, W - 1) } });
  // 합치기: 제목줄 위에서 여러 칸을 합쳐 둔 줄은 새 표 너비만큼 다시 합친다(값이 한 칸인 줄만)
  const merges = [];
  (ws["!merges"] || []).forEach((m) => {
    if (m.s.r < h && m.e.r < h && m.e.c > m.s.c && W > 1) {
      let cnt = 0; for (let c = R.s.c; c <= R.e.c; c++) { const cell = ws[X.utils.encode_cell({ r: m.s.r, c })]; if (cell && cell.v != null && String(cell.v) !== "") cnt++; }
      if (cnt === 1 && !merges.some((x) => x.s.r === m.s.r)) merges.push({ s: { r: m.s.r, c: 0 }, e: { r: m.e.r, c: W - 1 } });
    } else if (m.s.r >= h) {
      // 표 안의 합치기: 합친 칸들이 모두 남고 순서가 이어지면 옮긴다
      const idx = []; for (let c = m.s.c; c <= m.e.c; c++) idx.push(keep.indexOf(c));
      if (idx.every((i) => i >= 0) && idx.every((i, j) => j === 0 || i === idx[j - 1] + 1)) merges.push({ s: { r: m.s.r, c: idx[0] }, e: { r: m.e.r, c: idx[idx.length - 1] } });
    }
  });
  if (merges.length) out["!merges"] = merges;
  // 🛠 2026-12-03 너비가 없던 칸을 {} 로 넣으면 엑셀이 너비 0(숨김)으로 연다(태진: 순번 · 상차일 · 하차일 다음 칸이 안 보임) → 빈 자리로 둔다
  if (Array.isArray(ws["!cols"])) { const cols = []; keep.forEach((ci, k) => { const c = ws["!cols"][ci]; if (c && (c.wch || c.wpx || c.width)) cols[k] = c; }); if (cols.length) out["!cols"] = cols; }
  if (ws["!rows"]) out["!rows"] = ws["!rows"];
  return out;
}

// 통합문서 → 고를 수 있는 시트 목록 [{ name, h, cols }]
export function pickableSheets(X, wb) {
  return (wb?.SheetNames || []).map((name) => {
    const ws = wb.Sheets[name];
    if (!ws || hasFormula(ws)) return null;
    const hd = headerOf(X, ws);
    return hd ? { name, ...hd } : null;
  }).filter(Boolean);
}

// 고른 결과 { [시트이름]: [원래 열 번호 …] } → 새 통합문서(고르지 않은 시트는 그대로)
export function applyPick(X, wb, picks) {
  const out = { ...wb, Sheets: { ...wb.Sheets } };
  pickableSheets(X, wb).forEach((s) => {
    const keep = picks[s.name];
    if (!Array.isArray(keep) || !keep.length) return;
    const same = keep.length === s.cols.length && keep.every((ci, i) => ci === s.cols[i].ci);
    if (same) return;
    out.Sheets[s.name] = rebuildSheet(X, wb.Sheets[s.name], s.h, keep);
  });
  return out;
}

// 선택 기억 열쇠 — 파일 이름에서 날짜 · 숫자를 뺀 것 + 시트 이름 + 칸 이름들
export const memoryKey = (fileName, sheet) => `${String(fileName || "").replace(/\.xlsx?$/i, "").replace(/[\d_\-~.() ]+/g, "")}|${String(sheet.name).replace(/[\d_\-.]+/g, "")}|${sheet.cols.map((c) => c.label).join(",")}`.slice(0, 400);
