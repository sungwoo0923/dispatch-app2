// ======================= src/homepageEditor/LayerPanel.jsx =======================
// 🧱 2026-12-05 왼쪽 "레이어" — 홈페이지의 모든 요소를 나무 모양으로. 끌어서 순서 · 가운데에 놓으면 자리 바꾸기 ·
//   Ctrl/Shift 로 여러 개 고르기 → 묶기 · 숨기기 · 찾기 · 한 화면(속메뉴)만 보기
import React from "react";
import { ChevronDown, ChevronRight, Eye, EyeOff, GripVertical, Search, X, Group, Ungroup, Layers, Globe } from "lucide-react";
import { Hint, useListDnd, cls, inp, btn, btnBlue } from "./ui";

export default function LayerPanel({ tree, info, send, scope, setScope, viewLabel }) {
  const [open, setOpen] = React.useState(() => new Set());
  const [q, setQ] = React.useState("");
  const selKey = info?.key;
  const multi = new Set((info?.multi || []).map((m) => m.key));
  const dnd = useListDnd((from, to, zone) => (zone === "swap" ? send({ cmd: "swap", a: from, b: to }) : send({ cmd: "moveTo", key: from, ref: to, pos: zone })));
  React.useEffect(() => {
    if (!info?.path?.length) return;
    setOpen((o) => { const n = new Set(o); info.path.slice(0, -1).forEach((p) => n.add(p.key)); return n; });
  }, [selKey]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (scope) setOpen((o) => new Set([...o, scope])); }, [scope]);
  const selRef = React.useRef(null);
  React.useEffect(() => { selRef.current?.scrollIntoView({ block: "nearest" }); }, [selKey]);
  if (!tree) return <div className="p-5 text-[12.5px] text-[#7A879C]">목록을 불러오는 중…</div>;

  // 한 화면만 보기
  let list = tree;
  let scopeLabel = "";
  if (scope) {
    const i = tree.findIndex((n) => n.k === scope);
    if (i >= 0) {
      const d0 = tree[i].d; let j = i + 1;
      while (j < tree.length && tree[j].d > d0) j++;
      list = tree.slice(i, j).map((n) => ({ ...n, d: n.d - d0 }));
      scopeLabel = tree[i].l;
    }
  }
  const query = q.trim().toLowerCase();
  const rows = [];
  if (query) list.forEach((n) => { if (n.l.toLowerCase().includes(query)) rows.push({ ...n, d: Math.min(n.d, 3), kids: false }); });
  else {
    let hideBelow = Infinity;
    list.forEach((n, i) => {
      if (n.d > hideBelow) return;
      hideBelow = Infinity;
      const kids = list[i + 1] && list[i + 1].d > n.d;
      rows.push({ ...n, kids });
      if (kids && !open.has(n.k)) hideBelow = n.d;
    });
  }
  const toggle = (k) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const pick = (e, k) => send({ cmd: "select", key: k, scroll: true, add: e.ctrlKey || e.metaKey || e.shiftKey });
  return (
    <div>
      <div className="sticky top-0 z-10 bg-white px-3 pt-3 pb-2 border-b border-[#E8EDF4] space-y-1.5">
        {scope ? (
          <div className="flex items-center gap-1.5 rounded-lg bg-[#EEF3FF] px-2 h-8">
            <Layers size={13} className="text-[#2D5BD8] shrink-0" />
            <span className="flex-1 min-w-0 truncate text-[12px] font-black text-[#2D5BD8]">{scopeLabel || "고른 화면"}만 보는 중</span>
            <button type="button" className="text-[11px] font-black text-[#5B6B85] inline-flex items-center gap-0.5" onClick={() => setScope("")}><Globe size={12} />전체</button>
          </div>
        ) : null}
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9AA9C3]" />
          <input className={cls(inp, "pl-7")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="글자로 찾기 (예: 요금제, 무료 체험)" />
          {q && <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9AA9C3]" onClick={() => setQ("")}><X size={13} /></button>}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-[#9AA9C3]">
          <span className="flex-1 truncate">{viewLabel} · {list.length}개</span>
          <button type="button" className="font-bold text-[#4B6CB7]" onClick={() => setOpen(new Set(list.filter((n) => n.d === 0).map((n) => n.k)))}>한 단계 펼치기</button>
          <button type="button" className="font-bold text-[#4B6CB7]" onClick={() => setOpen(new Set())}>접기</button>
        </div>
        {multi.size > 1 ? (
          <div className="flex items-center gap-1">
            <span className="text-[11.5px] font-black text-[#2D5BD8] flex-1">{multi.size}개 고름</span>
            <button type="button" className={cls(btnBlue, "h-7 px-2")} onClick={() => send({ cmd: "group" })}><Group size={13} />묶기</button>
            <button type="button" className={cls(btn, "h-7 px-2")} onClick={() => send({ cmd: "multiClear" })}>풀기</button>
          </div>
        ) : <Hint>Ctrl · Shift 를 누른 채 누르면 여러 개를 같이 골라요. 끌어서 다른 줄 <b>가운데</b>에 놓으면 자리를 바꿔요.</Hint>}
      </div>
      <div className="py-1" data-testid="layer-list">
        {rows.slice(0, 1500).map((n) => {
          const isSel = n.k === selKey, isMulti = multi.has(n.k);
          const [kind, ...rest] = n.l.split(" · ");
          return (
            <div key={n.k} ref={isSel ? selRef : null} {...dnd.rowProps(n.k)} data-layer={n.k}
              className={cls("group flex items-center gap-1 pr-2 h-8 text-[12px] border-y border-transparent", isMulti ? "bg-[#E3ECFF]" : isSel ? "bg-[#EEF3FF]" : "hover:bg-[#F7F9FC]", n.h && "opacity-50", dnd.dropCls(n.k))}
              style={{ paddingLeft: 4 + n.d * 14 }}>
              <GripVertical size={12} className="text-[#D5DDEA] group-hover:text-[#9AA9C3] cursor-grab shrink-0" />
              <button type="button" onClick={() => n.kids && toggle(n.k)} className={cls("w-4 shrink-0 text-[#9AA9C3]", !n.kids && "invisible")}>{open.has(n.k) ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button>
              {n.g && <Group size={12} className="text-[#2D5BD8] shrink-0" />}
              <button type="button" onClick={(e) => pick(e, n.k)} className={cls("flex-1 min-w-0 text-left truncate", n.d === 0 ? "font-black text-[#0F1A30]" : "font-semibold text-[#3A4A66]", isSel && "text-[#2D5BD8]")} title={n.l}>
                <span className="text-[#9AA9C3] font-bold mr-1">{kind}</span>{rest.join(" · ")}
              </button>
              {n.ed && <span title="바꾼 요소" className="w-1.5 h-1.5 rounded-full bg-[#2D5BD8] shrink-0" />}
              {n.g && <button type="button" title="묶음 풀기" onClick={() => send({ cmd: "ungroup", key: n.k })} className="p-0.5 text-[#9AA9C3] hover:text-[#2D5BD8] opacity-0 group-hover:opacity-100"><Ungroup size={13} /></button>}
              {n.d === 0 && !n.gl && !scope && <button type="button" title="이 화면만 보기" onClick={() => setScope(n.k)} className="p-0.5 text-[#9AA9C3] hover:text-[#2D5BD8] opacity-0 group-hover:opacity-100"><Layers size={13} /></button>}
              <button type="button" title={n.h ? "다시 보이기" : "숨기기"} onClick={() => send({ cmd: "hide", key: n.k, hidden: !n.h })} className={cls("p-0.5 shrink-0", n.h ? "text-[#B42318]" : "text-[#C3CEE0] opacity-0 group-hover:opacity-100 hover:text-[#2D5BD8]")}>{n.h ? <EyeOff size={13} /> : <Eye size={13} />}</button>
            </div>
          );
        })}
        {query && rows.length === 0 && <div className="p-4 text-[12px] text-[#9AA9C3]">찾는 글자가 없어요</div>}
      </div>
    </div>
  );
}
