// ======================= src/routeLegs.jsx =======================
// 🧭 2026-12-02 경유지 구간별 거리 · 시간(사용자 요청: 상차 → 경유 → 하차 사이마다)
//  /api/route 응답의 legs: [{ km, min }] — 출발 → 경유1 → … → 도착 순서(경유지 수 + 1개)
//  화면에는 정류장 사이에 작은 한 줄 "↓ 45.2km · 1시간 10분"만 넣는다(복잡하지 않게)
import React from "react";

export const legMinText = (m) => {
  const n = Math.max(0, Math.round(Number(m) || 0));
  if (n < 60) return `${n}분`;
  return `${Math.floor(n / 60)}시간${n % 60 ? ` ${n % 60}분` : ""}`;
};
export const legText = (leg) => (leg ? `${(Number(leg.km) || 0).toFixed(1)}km · ${legMinText(leg.min)}` : "");

// legs 가 정류장 수와 맞을 때만 쓴다(주소 없는 경유지가 있으면 구간이 어긋나므로 안 보여 줌)
export const legsFor = (legs, stopCount) => (Array.isArray(legs) && stopCount >= 3 && legs.length === stopCount - 1 ? legs : null);

// from 을 주면 "○○에서 12.3km · 25분"(화면 순서와 운행 순서가 다른 곳 — 배차요청장)
export function LegLine({ leg, from, className = "" }) {
  if (!leg) return null;
  return (
    <div className={`flex items-center gap-1.5 text-[12px] font-bold text-[#4B6CB7] tabular-nums ${className}`} data-kp="route-leg">
      <span className="text-[11px] leading-none">{from ? "↳" : "↓"}</span>
      <span>{from ? <><span className="text-[#7A89A3]">{from}에서</span> {legText(leg)}</> : legText(leg)}</span>
    </div>
  );
}
