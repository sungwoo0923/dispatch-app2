// ======================= functions/autoHold.js =======================
// ⏸ 2026-11-30 자동 생성 멈춤(사용자 요청) — "테스트운송사는 내가 지시하기 전까지 아무것도 저절로 생기면 안 된다"
//  이 목록의 회사는 서버가 스스로(예약 실행) 만들던 것을 모두 건너뛴다:
//   · 정기오더(hourlyJobs → recurringOrders) · 배차표 시트 연동(syncRouteBoards) · 구글시트 실시간 반영(syncSheetOrders)
//   · 테스트 데이터 매주 날짜 맞추기(seedTestCompanyWeekly) · 월 차량 비용 리포트(vehicleCostMonthly)
//  사람이 버튼을 눌러 하는 일(테스트 데이터 채우기 · 정기오더 지금 만들기 · 배차 미리 만들기)은 그대로 된다.
//  화면 쪽(고정노선 자동 배차)은 src/autoHold.js 의 같은 목록을 본다 — 둘을 같이 고친다(scripts/autoHold.test.mjs 가 검사)
const AUTO_HOLD_COMPANIES = ["테스트운송사"];
const isAutoHeld = (company) => AUTO_HOLD_COMPANIES.includes(String(company || "").trim());
module.exports = { AUTO_HOLD_COMPANIES, isAutoHeld };
