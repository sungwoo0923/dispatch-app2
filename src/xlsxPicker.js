// ======================= src/xlsxPicker.js =======================
// 📑 2026-12-02 엑셀 내려받기 '칸 고르기'(사용자 요청: 프로그램의 모든 엑셀 다운로드에서 원하는 칸만)
//  vite.config.js 가 앱 전체의 `import "xlsx"` 를 이 파일로 바꿔 끼운다(firebase/firestore → fsTenant.js 와 같은 방식).
//  · 읽기(read · sheet_to_json …)는 원래 그대로
//  · writeFile / writeFileXLSX(내려받기)만 가로채 → 칸 고르기 창 → 고른 칸만 남긴 통합문서로 저장
//  · 업로드용 양식(파일 이름에 양식 · 템플릿 · template · sample)과 제목줄이 없는 표는 창 없이 그대로 저장
//  창 · 표 다시 만들기는 src/xlsxColumnPicker.jsx(누를 때 불러온다)
import * as X from "xlsx/xlsx.mjs";
export * from "xlsx/xlsx.mjs";

const pickThen = (wb, name, save) => {
  const run = (w) => { if (w) save(w); };
  return import("./xlsxColumnPicker.jsx")
    .then((m) => m.pickWorkbookColumns(X, wb, name))
    .then(run, () => save(wb)); // 창을 못 띄우면 예전처럼 전부 저장
};
export function writeFile(wb, name, opts) { return pickThen(wb, name, (w) => X.writeFile(w, name, opts)); }
export function writeFileXLSX(wb, name, opts) { return pickThen(wb, name, (w) => X.writeFileXLSX(w, name, opts)); }
// 칸 고르기 없이 바로 저장(필요한 곳만)
export const writeFileRaw = X.writeFile;
