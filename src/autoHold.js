// ======================= src/autoHold.js =======================
// ⏸ 2026-11-30 자동 생성 멈춤(사용자 요청) — 이 회사는 화면이 저절로 오더를 만들지 않는다(고정노선 자동 배차 등)
//  사람이 [배차 미리 만들기] 같은 버튼을 누르면 그대로 만든다. 서버 쪽 목록은 functions/autoHold.js(같이 고친다)
export const AUTO_HOLD_COMPANIES = ["테스트운송사"];
export const isAutoHeld = (company) => AUTO_HOLD_COMPANIES.includes(String(company || "").trim());
