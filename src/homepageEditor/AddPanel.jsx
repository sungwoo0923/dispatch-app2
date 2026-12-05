// ======================= src/homepageEditor/AddPanel.jsx =======================
// 🧱 2026-12-05 왼쪽 "추가" — 요소(제목 · 사진 · 버튼 …) · 섹션 틀(그림으로 고르기) · 숨긴 요소 다시 보이기
import React from "react";
import { Heading, AlignLeft, Image as ImageIcon, MousePointer2, CreditCard, Square, Columns2, List, Quote, Table, Images, Video, Star, Minus, MoveVertical, HelpCircle, Code2, Eye } from "lucide-react";
import { Sec, Hint, TplThumb, SECTION_TPLS, ADDS, cls, btn } from "./ui";

const ADD_ICON = { heading: Heading, text: AlignLeft, image: ImageIcon, button: MousePointer2, card: CreditCard, box: Square, columns: Columns2, list: List, quote: Quote, table: Table, gallery: Images, video: Video, icon: Star, divider: Minus, spacer: MoveVertical, "faq-item": HelpCircle, html: Code2 };

export default function AddPanel({ meta, info, send }) {
  const where = info ? (info.top ? `'${info.label.split(" · ")[0]}' 섹션 안 맨 끝에` : `'${info.label.split(" · ")[0]}' 바로 뒤에`) : "";
  const menuName = (meta?.menus || []).find((m) => m.id === meta?.viewMenu)?.label;
  return (
    <div>
      <Sec title="요소 넣기" right={<span className="text-[11px] text-[#9AA9C3] truncate max-w-[160px]">{info ? where : ""}</span>}>
        {!info && <div className="rounded-lg bg-[#F1F5FD] text-[#2D4C82] text-[11.5px] font-bold px-2.5 py-2">지금 화면 가운데 보이는 섹션 맨 끝에 들어가요 · 넣을 자리를 먼저 누르면 그 바로 뒤에 들어가요</div>}
        <div className="grid grid-cols-3 gap-1.5">
          {ADDS.map(([k, l]) => {
            const I = ADD_ICON[k] || Square;
            return <button key={k} type="button" onClick={() => send({ cmd: "add", kind: k, ref: info?.key })} data-add={k} className="h-[58px] rounded-xl border border-[#E3E8F0] bg-white hover:border-[#4B6CB7] hover:bg-[#F7F9FC] disabled:opacity-40 flex flex-col items-center justify-center gap-1 text-[11.5px] font-bold text-[#1B2B4B]"><I size={17} strokeWidth={1.9} className="text-[#4B6CB7]" />{l}</button>;
          })}
        </div>
        <Hint>섹션을 고르면 그 섹션 안 맨 끝에, 글 · 사진을 고르면 바로 뒤에 들어가요. 넣은 뒤 끌어서 옮기면 돼요.</Hint>
      </Sec>
      <Sec title="섹션(칸) 넣기" right={<span className="text-[11px] text-[#9AA9C3]">{menuName ? `'${menuName}' 화면에` : info ? "고른 섹션 다음에" : "맨 끝에"}</span>}>
        <div className="grid grid-cols-2 gap-1.5">
          {SECTION_TPLS.map(([k, name, desc, w, dark]) => (
            <button key={k} type="button" onClick={() => send({ cmd: "add", kind: k, ref: info?.key })} data-add={k} className="text-left rounded-xl border border-[#E3E8F0] bg-white p-1.5 hover:border-[#4B6CB7]">
              <TplThumb w={w} dark={dark} />
              <div className="mt-1 text-[11.5px] font-black text-[#0F1A30] truncate">{name}</div>
              <div className="text-[10.5px] text-[#8494AE] leading-tight truncate">{desc}</div>
            </button>
          ))}
        </div>
      </Sec>
      <Sec title="숨긴 요소" right={<span className="text-[11px] text-[#9AA9C3]">{meta?.hidden?.length || 0}개</span>}>
        {(meta?.hidden || []).length === 0 && <div className="text-[12px] text-[#9AA9C3]">숨긴 요소가 없어요</div>}
        {(meta?.hidden || []).map((h) => (
          <div key={h.key} className="flex items-center gap-1.5 text-[12px]"><span className="flex-1 truncate text-[#3A4A66]">{h.label}</span><button className={cls(btn, "h-7")} onClick={() => send({ cmd: "hide", key: h.key, hidden: false })}><Eye size={13} />다시 보이기</button></div>
        ))}
      </Sec>
    </div>
  );
}
