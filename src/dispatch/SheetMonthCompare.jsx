// 🧾 2026-12-04 정산 › 거래명세서 › [시트와 대조]
//  한 달 · 한 거래처를 연동된 구글시트와 한 줄씩 맞춰 본다(서버 functions/sheetLiveOrders.js monthCompare)
//  · 금액 다름(같은 오더인데 청구 · 매입이 다름) · 시트에만 · 프로그램에만 · 시트 손실(청구 없이 매입만)
//  · [시트 금액으로 맞추기](관리자) — 고른 오더의 운임 칸만 시트 값으로(monthFix). 시트로 다시 보내지 않는다
import React, { useEffect, useState } from "react";
import { auth, FUNCTIONS_BASE } from "../firebase";
import { KpModal, sdBtn, sdBtnPri } from "../SettleDesk";

async function callSettle(body) {
  const token = await auth.currentUser?.getIdToken();
  let res;
  try { res = await fetch(`${FUNCTIONS_BASE}/sheetImport`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token || ""}` }, body: JSON.stringify(body) }); }
  catch { throw new Error("서버 응답을 받지 못했어요. 잠시 후 다시 해 주세요."); }
  let data = {}; try { data = await res.json(); } catch { /* 무시 */ }
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
  return data;
}
const won = (n) => Number(n || 0).toLocaleString("ko-KR");
const md = (d) => String(d || "").slice(5).replace("-", "/");
const where = (r) => [r.상차지명, r.하차지명].filter(Boolean).join(" → ");
const TABS = [["diffs", "금액 다름"], ["sheetOnly", "시트에만"], ["programOnly", "프로그램에만"], ["loss", "시트 손실"]];

export default function SheetMonthCompare({ open, onClose, ym, client, company, onFixed, screen }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [c, setC] = useState(null);
  const [tab, setTab] = useState("diffs");
  const [pick, setPick] = useState(() => new Set());
  const [done, setDone] = useState("");
  const run = async (action = "monthCompare", ids) => {
    setBusy(true); setErr(""); if (action === "monthCompare") setDone("");
    try {
      const d = await callSettle({ action, ym, client, company, ...(Array.isArray(screen) ? { screen } : {}), ...(ids ? { ids } : {}) });
      setC(d.compare || null); setPick(new Set());
      if (action === "monthFix") { setDone(`${d.fixed || 0}건을 시트 금액으로 맞췄어요${d.locked ? ` · 지급 · 확정 · 입금된 ${d.locked}건은 금액을 바꾸지 않았어요(정산 화면에서 먼저 풀어 주세요)` : ""}`); onFixed?.(); }
    } catch (e) { setErr(e.message || String(e)); }
    setBusy(false);
  };
  useEffect(() => { if (open && ym) { setC(null); setTab("diffs"); run(); } }, [open, ym, client]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const list = c ? c[tab] || [] : [];
  const gap = c ? c.program.sale - c.sheet.sale : 0;
  const gapBuy = c ? c.program.buy - c.sheet.buy : 0;
  // 🛠 2026-12-04 노선 고정 특수운임 — 실시간 반영이 시트 값에 더해 오더에 적은 몫(시트엔 없는 금액). 이것만 다른 오더는 '같은 오더'로 본다
  const route = c?.route || { count: 0, sale: 0, buy: 0 };
  const realGap = gap - route.sale, realGapBuy = gapBuy - route.buy;
  const toggle = (id) => setPick((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOn = tab === "diffs" && list.length > 0 && list.every((r) => pick.has(r.id));
  const Card = ({ t, v, sub, tone }) => (
    <div className={`rounded-xl px-3.5 py-2.5 ring-1 ${tone || "ring-[#E3E8F0] bg-white"}`}>
      <div className="text-[12px] font-bold text-[#5B6B85]">{t}</div>
      <div className="text-[17px] font-black tabular-nums text-[#0F1A30]">{v}</div>
      {sub && <div className="text-[12px] text-[#9AA9C3] tabular-nums">{sub}</div>}
    </div>
  );
  return (
    <KpModal open onClose={onClose} busy={busy} portal width={980} title="시트와 대조" sub={`${ym} · ${client || "전체 거래처"} — 구글시트와 프로그램 금액을 한 줄씩 맞춰 봐요`}
      footer={
        <div className="flex items-center gap-2 w-full">
          <button type="button" className={sdBtn} disabled={busy} onClick={() => run()}>다시 대조</button>
          <span className="text-[12.5px] text-[#9AA9C3] truncate">{done || "시트 금액으로 맞추면 운임 칸만 바뀌어요. 시트는 그대로예요"}</span>
          <button type="button" className={`${sdBtnPri} ml-auto`} data-kp="sheet-cmp-fix" disabled={busy || tab !== "diffs" || !pick.size}
            onClick={() => run("monthFix", [...pick])}>{busy ? "처리 중…" : `시트 금액으로 맞추기${pick.size ? ` (${pick.size})` : ""}`}</button>
        </div>
      }>
      {err && <div className="mb-3 rounded-xl bg-[#FFF1F1] text-[#C62828] text-[13.5px] font-bold px-4 py-3">{err}</div>}
      {!c ? (
        <div className="py-12 text-center text-[14px] text-[#5B6B85]">{busy ? "시트를 읽고 맞춰 보는 중이에요…" : "대조 결과가 없어요"}</div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" data-kp="sheet-cmp-sum">
            <Card t="시트 청구 합계" v={`${won(c.sheet.sale)}원`} sub={`${c.sheet.count}건 · 매입 ${won(c.sheet.buy)}`} />
            <Card t={c.byScreen ? "명세서(프로그램) 청구 합계" : "프로그램 청구 합계"} v={`${won(c.program.sale)}원`} sub={`${c.program.count}건 · 매입 ${won(c.program.buy)}`} />
            <Card t="차이(프로그램 − 시트)" v={`${gap > 0 ? "+" : ""}${won(gap)}원`} sub={route.count ? `노선 특수운임 ${route.sale > 0 ? "+" : ""}${won(route.sale)} 빼면 ${realGap > 0 ? "+" : ""}${won(realGap)}` : `매입 ${gapBuy > 0 ? "+" : ""}${won(gapBuy)}`} tone={realGap || realGapBuy ? "ring-[#F5C2C2] bg-[#FFF7F7]" : "ring-[#BFE3CC] bg-[#F3FBF6]"} />
            <Card t="같은 오더" v={`${won(c.same)}건`} sub={realGap || realGapBuy || c.diffs.length ? "나머지는 아래 탭에서 확인" : "시트와 딱 맞아요"} />
          </div>
          {route.count > 0 && <div className="mt-2 rounded-xl bg-[#F0F5FF] ring-1 ring-[#C7D9FF] text-[#1B2B4B] text-[13px] font-bold px-3.5 py-2.5" data-kp="sheet-cmp-route">
            노선 고정 특수운임 {won(route.count)}건 · 청구 {route.sale > 0 ? "+" : ""}{won(route.sale)}원{route.buy ? ` · 매입 ${route.buy > 0 ? "+" : ""}${won(route.buy)}원` : ""}은 시트에 없는 금액이에요. 프로그램이 시트 값에 자동으로 더한 것이라 '같은 오더'로 봤어요. 빼려면 회사관리 › 노선 특수운임에서 그 노선을 꺼 주세요
          </div>}
          <div className="mt-2 text-[12.5px] text-[#9AA9C3]">달은 정산 마감월 기준이에요. 선불 · 착불 구분 없이 청구운임 전체를 비교해요. 프로그램 금액은 지금 명세서 화면 값이에요</div>
          {c.stale > 0 && <div className="mt-2 rounded-xl bg-[#FFF8E6] ring-1 ring-[#F3D98B] text-[#7A5A00] text-[13px] font-bold px-3.5 py-2.5" data-kp="sheet-cmp-stale">이 PC 화면 금액이 서버에 저장된 금액과 다른 오더가 {c.stale}건 있어요. [금액 다름]에서 골라 [시트 금액으로 맞추기]를 누르면 서버 · 화면이 같이 시트 값으로 맞춰져요</div>}
          <div className="mt-3 flex items-center gap-1.5 flex-wrap">
            {TABS.map(([k, t]) => (
              <button key={k} type="button" onClick={() => { setTab(k); setPick(new Set()); }} aria-pressed={tab === k}
                className={`h-9 px-3 rounded-lg border text-[13px] font-black inline-flex items-center gap-1.5 ${tab === k ? "bg-[#0F1A30] border-[#0F1A30] text-white" : "bg-white border-[#D5DDEA] text-[#1B2B4B]"}`}>
                {t}<span className={`tabular-nums ${tab === k ? "text-white/70" : "text-[#9AA9C3]"}`}>{(c[k] || []).length}</span>
              </button>
            ))}
          </div>
          <div className="mt-1.5 text-[12.5px] text-[#5B6B85]">
            {tab === "diffs" && "같은 오더인데 금액이 달라요. 시트가 맞으면 체크하고 [시트 금액으로 맞추기]를 누르면 돼요(노선 고정 특수운임이 있는 노선은 그 금액을 더해서 맞춰요)"}
            {tab === "sheetOnly" && "시트에는 있는데 프로그램에 없어요. 시트 상차일 · 거래처가 비었는지 먼저 봐 주세요"}
            {tab === "programOnly" && "프로그램에만 있어요. 시트에서 지운 줄이거나, 시트에 아직 안 들어간 오더예요"}
            {tab === "loss" && "시트에 청구 없이 매입만 적힌 줄이에요. 손실로 봐야 하는지 확인해 주세요"}
          </div>
          <div className="mt-2 border border-[#E3E8F0] rounded-xl overflow-auto max-h-[46vh]">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-[#F4F6FA] text-[#5B6B85]">
                <tr>
                  {tab === "diffs" && <th className="w-9 px-2 py-2"><input type="checkbox" checked={allOn} onChange={() => setPick(allOn ? new Set() : new Set(list.map((r) => r.id)))} aria-label="모두 고르기" /></th>}
                  <th className="px-2 py-2 text-left">상차일</th><th className="px-2 py-2 text-left">구간</th><th className="px-2 py-2 text-left">기사</th>
                  <th className="px-2 py-2 text-right">청구</th><th className="px-2 py-2 text-right">매입</th><th className="px-2 py-2 text-left">메모</th>
                </tr>
              </thead>
              <tbody>
                {list.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-[#9AA9C3]">없어요</td></tr>}
                {list.map((r, i) => {
                  const two = (a, add) => (Array.isArray(a) && add ? <span>{a[0] === a[1] + add ? <span>{won(a[0])}</span> : <span className="text-[#C62828] font-black">{won(a[0])}</span>}<span className="text-[#9AA9C3]"> → 시트 </span><b>{won(a[1])}</b><span className="text-[#2D4C82]"> +노선 {won(add)}</span></span> : Array.isArray(a) ? (a[0] === a[1] ? <span>{won(a[0])}</span> : <span><span className="text-[#C62828] font-black">{won(a[0])}</span><span className="text-[#9AA9C3]"> → 시트 </span><b>{won(a[1])}</b></span>) : won(a));
                  return (
                    <tr key={r.id || r.at || i} className="border-t border-[#EEF1F6]">
                      {tab === "diffs" && <td className="px-2 py-1.5 text-center"><input type="checkbox" checked={pick.has(r.id)} onChange={() => toggle(r.id)} aria-label="고르기" /></td>}
                      <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{md(r.상차일)}</td>
                      <td className="px-2 py-1.5">{where(r)}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{r.이름 || r.차량번호}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{two(r.sale, r.routeAdd?.sale)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{two(r.buy, r.routeAdd?.buy)}</td>
                      <td className="px-2 py-1.5 text-[12px] text-[#5B6B85] max-w-[240px] truncate" title={[r.메모, r.sheetSpecial && `시트 특수운임 ${r.sheetSpecial}`, r.programSpecial && `프로그램 특수운임 ${r.programSpecial}`, r.at].filter(Boolean).join(" · ")}>
                        {[r.sheetSpecial !== r.programSpecial && (r.sheetSpecial || r.programSpecial) ? `특수운임 시트[${r.sheetSpecial || "없음"}] 프로그램[${r.programSpecial || "없음"}]` : "", r.메모].filter(Boolean).join(" · ")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </KpModal>
  );
}
