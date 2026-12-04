// ======================= src/carrierSettleMode.js =======================
// 🤝 2026-12-04 운송사정산 화면 고르기 — "route"(고정노선 맞춤형 · 태진형 src/CarrierSettlement.jsx) | "desk"(일반형 src/CarrierPayDesk.jsx)
//  · 관리자센터 › 고객사 상세 › 회사별 맞춤 기능 [운송사정산 · 고정노선 맞춤형]을 켠 회사 → 맞춤형
//  · 켜지 않았어도 고정노선 운송업체 설정에 맞춤형 전용 값(정액 예외 · 업체 일괄 지급 · 정산월 기준)을 저장한 회사 → 맞춤형(태진 · 지금 쓰던 그대로)
//  · 나머지 → 일반형(일반 배차 + 고정노선 오더를 운송사별로)
import { useCompanyFeatures } from "./companyFeatures";
import { useRouteCarrierSetting } from "./routeCarriers";

export const usesRouteSettle = (setting) => (Array.isArray(setting?.carriers) ? setting.carriers : [])
  .some((c) => (Array.isArray(c?.fixed) && c.fixed.length > 0) || c?.payMode === "업체" || c?.ymBasis === "입고일");

export function useCarrierSettleMode(company) {
  const feat = useCompanyFeatures(company);
  const { setting } = useRouteCarrierSetting(company);
  return feat.carrierSettleRoute === true || usesRouteSettle(setting) ? "route" : "desk";
}
