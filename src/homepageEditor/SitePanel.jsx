// ======================= src/homepageEditor/SitePanel.jsx =======================
// 🧱 2026-12-05 왼쪽 "사이트" — 검색 · 공유 · 색 · 글꼴 / 신청서 / 사진 / 새 페이지 / 오른쪽 버튼 · 하단 링크 / 게시 이력 · 백업
import React from "react";
import { Settings2, FileText, Images, FilePlus2, Link2, History, ArrowUp, ArrowDown, X, Eye, EyeOff } from "lucide-react";
import { kpConfirm } from "../kpDialog";
import { Sec, Row, Hint, LazyInput, ColorInput, COLORS, FONTS, cls, inp, btn, btnDark, fmtTime, DEFAULT_URL } from "./ui";

const SUBS = [["site", "기본 설정", Settings2], ["form", "신청서", FileText], ["images", "사진", Images], ["pages", "새 페이지", FilePlus2], ["links", "버튼 · 하단", Link2], ["history", "이력 · 백업", History]];

function FindReplace({ onRun }) {
  const [a, setA] = React.useState(""); const [b, setB] = React.useState("");
  return (
    <div className="space-y-1.5">
      <input className={inp} value={a} onChange={(e) => setA(e.target.value)} placeholder="찾을 글자 (예: LogisWeb)" />
      <input className={inp} value={b} onChange={(e) => setB(e.target.value)} placeholder="바꿀 글자" />
      <button type="button" className={cls(btnDark, "w-full")} disabled={!a} onClick={() => onRun(a, b)}>모두 바꾸기</button>
    </div>
  );
}

function PagesBox({ meta, send, siteBase, toast }) {
  const pages = meta?.pages || [];
  const view = meta?.viewPage || "";
  const [title, setTitle] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const autoSlug = () => { let i = pages.length + 1; while (pages.some((p) => p.slug === `page${i}`)) i++; return `page${i}`; };
  const make = () => {
    const sl = (slug || autoSlug()).toLowerCase().replace(/[^a-z0-9-]/g, "");
    if (!sl) { toast("주소는 영문 · 숫자 · - 만 쓸 수 있어요"); return; }
    if (pages.some((p) => p.slug === sl)) { toast("이미 있는 주소예요"); return; }
    send({ cmd: "addPage", slug: sl, title: title || "새 페이지" }); setTitle(""); setSlug("");
  };
  const copy = (text) => { navigator.clipboard?.writeText(text).then(() => toast("주소를 복사했어요"), () => toast(text)); };
  return (
    <div>
      <div className="mx-3 mt-3 rounded-xl bg-[#F3F6FB] p-3 text-[11.5px] text-[#5B6B85] leading-relaxed">
        보통은 <b>[메뉴] 탭 › 속메뉴 만들기</b>로 충분해요. 주소가 따로 있는 페이지(예: ?p=recruit)가 필요할 때만 여기에서 만들어요.
      </div>
      <Sec title="새 페이지 만들기">
        <Row label="페이지 이름"><input className={inp} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 채용, 이벤트" /></Row>
        <Row label="주소(영문)"><input className={inp} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} placeholder={`비우면 ${autoSlug()}`} /></Row>
        <Hint>만들면 주소가 {siteBase}?p={slug || autoSlug()} 이 돼요.</Hint>
        <button type="button" className={cls(btnDark, "w-full")} onClick={make}>+ 페이지 만들기</button>
      </Sec>
      <Sec title="페이지 목록" right={<span className="text-[11px] text-[#9AA9C3]">{pages.length + 1}개</span>}>
        <div className={cls("rounded-xl border p-2.5 flex items-center gap-1.5", view === "" ? "border-[#2D5BD8] bg-[#F5F8FF]" : "border-[#E3E8F0] bg-white")}>
          <div className="flex-1 min-w-0 text-[12.5px] font-black text-[#0F1A30]">첫 페이지(홈)</div>
          {view === "" ? <span className="text-[11px] font-black text-[#2D5BD8]">보는 중</span> : <button className={btn} onClick={() => send({ cmd: "viewPage", page: "" })}>열기</button>}
        </div>
        {pages.map((p) => (
          <div key={p.slug} className={cls("rounded-xl border p-2.5 space-y-1.5", view === p.slug ? "border-[#2D5BD8] bg-[#F5F8FF]" : "border-[#E3E8F0] bg-white")}>
            <div className="flex items-center gap-1.5">
              <div className="flex-1 min-w-0 text-[11px] text-[#9AA9C3] truncate">?p={p.slug}</div>
              {view === p.slug ? <span className="text-[11px] font-black text-[#2D5BD8]">보는 중</span> : <button className={btn} onClick={() => send({ cmd: "viewPage", page: p.slug })}>열기</button>}
            </div>
            <Row label="이름"><LazyInput value={p.title} onCommit={(v) => send({ cmd: "setPageInfo", slug: p.slug, info: { title: String(v || "").slice(0, 40) } })} /></Row>
            <Row label="검색 설명"><LazyInput value={p.description} placeholder="80자 이내" onCommit={(v) => send({ cmd: "setPageInfo", slug: p.slug, info: { description: String(v || "").slice(0, 80) } })} /></Row>
            <div className="grid grid-cols-3 gap-1">
              <button className={cls(btn, "px-1")} onClick={() => copy(`${siteBase}?p=${p.slug}`)}>주소 복사</button>
              <button className={cls(btn, "px-1")} onClick={() => { send({ cmd: "add", kind: "nav-link", href: `?p=${p.slug}`, text: p.title || p.slug }); toast("상단 메뉴 맨 끝에 넣었어요"); }}>메뉴에 넣기</button>
              <button className={cls(btn, "px-1 text-[#B42318]")} onClick={async () => { if (await kpConfirm(`'${p.title || p.slug}' 페이지를 지울까요?`, { danger: true })) send({ cmd: "delPage", slug: p.slug }); }}>삭제</button>
            </div>
          </div>
        ))}
      </Sec>
    </div>
  );
}

export default function SitePanel(p) {
  const { state, meta, send, busy, uploadPageImg, uploadTo, siteBase, abs, toast, linkOpts, history, restore, exportJson, importJson, resetAll, siteUrl, setSiteUrl } = p;
  const [sub, setSub] = React.useState("site");
  const pg = state?.page || {};
  const vars = pg.vars || {};
  const setPage = (patch) => send({ cmd: "setPage", page: patch });
  const linkRow = (n, i, a) => (
    <div key={n.key} className="rounded-xl border border-[#E3E8F0] bg-white p-2 space-y-1.5">
      <div className="flex items-center gap-1">
        <LazyInput value={n.text} onCommit={(v) => send({ cmd: "setText", key: n.key, text: v })} />
        <button className={cls(btn, "px-1.5")} disabled={i === 0} onClick={() => send({ cmd: "move", key: n.key, dir: "up" })}><ArrowUp size={13} /></button>
        <button className={cls(btn, "px-1.5")} disabled={i === a.length - 1} onClick={() => send({ cmd: "move", key: n.key, dir: "down" })}><ArrowDown size={13} /></button>
        <button className={cls(btn, "px-1.5 text-[#B42318]")} onClick={() => send({ cmd: "remove", key: n.key })}><X size={13} /></button>
      </div>
      <select className={inp} value={linkOpts.some(([h]) => h === n.href) ? n.href : ""} onChange={(e) => e.target.value && send({ cmd: "setAttr", key: n.key, name: "href", value: e.target.value, label: "링크" })}>
        <option value="">{n.href || "누르면 갈 곳 고르기…"}</option>{linkOpts.map(([h, l]) => <option key={h} value={h}>{l}</option>)}
      </select>
    </div>
  );
  return (
    <div>
      <div className="grid grid-cols-3 gap-1 p-2 border-b border-[#E8EDF4] bg-[#F7F9FC] sticky top-0 z-10">
        {SUBS.map(([k, l, I]) => <button key={k} type="button" onClick={() => setSub(k)} className={cls("h-8 rounded-lg text-[11.5px] font-black inline-flex items-center justify-center gap-1", sub === k ? "bg-[#0F1A30] text-white" : "text-[#5B6B85] hover:bg-white")}><I size={13} />{l}</button>)}
      </div>

      {sub === "site" && <>
        <Sec title="검색 · 브라우저 탭">
          <Row label="페이지 제목"><LazyInput value={pg.title || ""} placeholder={meta?.title} onCommit={(v) => setPage({ title: String(v || "").slice(0, 40) })} /></Row>
          <div><div className="text-[12px] font-bold text-[#5B6B85] mb-1">검색 설명</div><LazyInput textarea rows={3} value={pg.description || ""} placeholder={meta?.description} onCommit={(v) => setPage({ description: String(v || "").slice(0, 80) })} /><Hint>네이버 기준: 제목 40자 · 설명 80자 이내 · [AI] 탭에서 자동으로 만들 수 있어요</Hint></div>
          <div><div className="text-[12px] font-bold text-[#5B6B85] mb-1">검색 단어(쉼표로 나눠요)</div><LazyInput textarea rows={2} value={pg.keywords || ""} placeholder="배차관리 프로그램, 화물 정산, …" onCommit={(v) => setPage({ keywords: v })} /></div>
        </Sec>
        <Sec title="링크 미리보기(카톡 · 문자 공유)">
          <Row label="공유 제목"><LazyInput value={pg.ogTitle || ""} onCommit={(v) => setPage({ ogTitle: v })} /></Row>
          <Row label="공유 설명"><LazyInput value={pg.ogDesc || ""} onCommit={(v) => setPage({ ogDesc: v })} /></Row>
          <Row label="공유 사진">
            {pg.ogImage && <img src={pg.ogImage} alt="" className="h-8 rounded border border-[#E3E8F0]" />}
            <label className={cls(btn, "cursor-pointer")}>{busy ? "올리는 중…" : "올리기(1200×630)"}<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadPageImg(f, "ogImage"); }} /></label>
            {pg.ogImage && <button type="button" className="text-[#9AA9C3] hover:text-[#B42318]" onClick={() => setPage({ ogImage: "" })}><X size={13} /></button>}
          </Row>
          <Hint>카카오톡 · 문자 미리보기는 홈페이지를 실행하지 않고 읽어 가서 여기서 바꾼 값이 안 보일 수 있어요(그때는 og-image.png 파일을 바꿔 배포해야 해요).</Hint>
        </Sec>
        <Sec title="탭 아이콘 · 주소창 색">
          <Row label="파비콘">
            <img src={pg.favicon || `${siteBase}icons/sflow-icon.png`} alt="" className="w-7 h-7 rounded border border-[#E3E8F0] bg-[#0B1428]" />
            <label className={cls(btn, "cursor-pointer")}>{busy ? "올리는 중…" : "올리기(정사각형 PNG)"}<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadPageImg(f, "favicon"); }} /></label>
            {pg.favicon && <button type="button" className="text-[#9AA9C3] hover:text-[#B42318]" onClick={() => setPage({ favicon: "" })}><X size={13} /></button>}
          </Row>
          <Row label="주소창 색"><ColorInput swatches={false} value={pg.themeColor || ""} fallback="#0B1428" onCommit={(v) => setPage({ themeColor: v })} /></Row>
        </Sec>
        <Sec title="색상(홈페이지 전체)" right={Object.keys(vars).length > 0 && <button className="text-[11.5px] font-bold text-[#B42318]" onClick={() => setPage({ vars: {} })}>색 원래대로</button>}>
          <Hint>[AI] 탭 › 색 조합 추천으로 한 번에 바꿀 수도 있어요.</Hint>
          {COLORS.map(([v, l, d]) => <Row key={v} label={l}><ColorInput swatches={false} value={vars[v] || ""} fallback={d} onCommit={(val) => setPage({ vars: { ...vars, [v]: val } })} /></Row>)}
        </Sec>
        <Sec title="글꼴(홈페이지 전체)">
          <select className={inp} value={pg.font || ""} onChange={(e) => setPage({ font: e.target.value })} style={{ fontFamily: pg.font || undefined }}>{FONTS.map(([v, l]) => <option key={l} value={v}>{l}</option>)}</select>
          <Hint>한 곳만 바꾸려면 그 글을 고른 뒤 오른쪽 [글자 › 글씨체]에서 골라요.</Hint>
        </Sec>
        <Sec title="전체 글자 찾아 바꾸기"><FindReplace onRun={(find, replace) => send({ cmd: "replaceText", find, replace })} /></Sec>
        <Sec title="직접 CSS (고급)">
          <LazyInput textarea rows={6} value={pg.css || ""} placeholder={".hero h1 { font-size: 60px; }"} onCommit={(v) => setPage({ css: v })} className={cls(inp, "tabular-nums text-[11.5px]")} />
        </Sec>
      </>}

      {sub === "form" && (() => {
        const f = meta?.form || [];
        return <>
          <Sec title="무료 체험 신청서 질문" right={<span className="text-[11px] text-[#9AA9C3]">{f.length}개</span>}>
            {f.map((q, i) => (
              <div key={q.key} className="rounded-xl border border-[#E3E8F0] bg-white p-2.5 space-y-1.5">
                <div className="flex items-center gap-1">
                  {q.labelKey ? <LazyInput value={q.label} onCommit={(v) => send({ cmd: "setText", key: q.labelKey, text: v })} /> : <span className="flex-1 text-[12px]">{q.label}</span>}
                  <button className={cls(btn, "px-1.5")} disabled={i === 0} onClick={() => send({ cmd: "move", key: q.key, dir: "up" })}><ArrowUp size={13} /></button>
                  <button className={cls(btn, "px-1.5")} disabled={i === f.length - 1} onClick={() => send({ cmd: "move", key: q.key, dir: "down" })}><ArrowDown size={13} /></button>
                  <button className={cls(btn, "px-1.5 text-[#B42318]")} title={q.extra ? "삭제" : "숨기기"} onClick={() => send({ cmd: "remove", key: q.key })}><X size={13} /></button>
                </div>
                {q.type !== "select" ? (
                  <Row label="안내 글자"><LazyInput value={q.placeholder} onCommit={(v) => send({ cmd: "setAttr", key: q.inputKey, name: "placeholder", value: v, label: "안내 글자" })} /></Row>
                ) : (
                  <div><span className="text-[11px] font-black text-[#9AA9C3]">선택 항목(한 줄에 하나)</span><LazyInput textarea rows={4} value={(q.options || []).join("\n")} onCommit={(v) => send({ cmd: "setOptions", key: q.inputKey, options: v.split("\n") })} /></div>
                )}
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 text-[12px] font-bold text-[#3A4A66]"><input type="checkbox" checked={q.required} onChange={(e) => send({ cmd: "setAttr", key: q.inputKey, name: "required", value: e.target.checked, label: "필수" })} />꼭 적기</label>
                  <button type="button" className="text-[11.5px] font-bold text-[#4B6CB7]" onClick={() => send({ cmd: "select", key: q.key, scroll: true })}>위치 보기</button>
                  {q.extra && <span className="text-[10.5px] font-black text-[#12A150]">추가한 질문</span>}
                </div>
              </div>
            ))}
          </Sec>
          <Sec title="질문 추가">
            <div className="grid grid-cols-3 gap-1.5">
              <button className={btn} onClick={() => send({ cmd: "add", kind: "field-text" })}>+ 한 줄</button>
              <button className={btn} onClick={() => send({ cmd: "add", kind: "field-textarea" })}>+ 여러 줄</button>
              <button className={btn} onClick={() => send({ cmd: "add", kind: "field-select" })}>+ 선택</button>
            </div>
          </Sec>
          {meta?.submit && <Sec title="신청 버튼 글자"><LazyInput value={meta.submit.text} onCommit={(v) => send({ cmd: "setText", key: meta.submit.key, text: v })} /></Sec>}
        </>;
      })()}

      {sub === "images" && (
        <Sec title="홈페이지 사진" right={<span className="text-[11px] text-[#9AA9C3]">{meta?.images?.length || 0}장</span>}>
          <Hint>사진을 누르면 홈페이지에서 그 사진으로 가요. 가운데 화면의 사진 위에 파일을 끌어 놓아도 바뀌어요.</Hint>
          <div className="grid grid-cols-2 gap-2">
            {(meta?.images || []).map((im) => (
              <div key={im.key} className={cls("rounded-xl border overflow-hidden bg-white", im.hidden ? "opacity-50 border-dashed" : "border-[#E3E8F0]")}>
                <button type="button" onClick={() => send({ cmd: "select", key: im.key, scroll: true })} className="block w-full"><img src={abs(im.src)} alt="" className="w-full h-20 object-cover bg-[#F3F6FB]" /></button>
                <div className="p-1.5 flex gap-1">
                  <label className={cls(btn, "flex-1 cursor-pointer px-1 text-[11px]")}>바꾸기<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadTo(im.key, f); }} /></label>
                  <button className={cls(btn, "px-1.5")} title={im.hidden ? "보이기" : "숨기기"} onClick={() => send({ cmd: "hide", key: im.key, hidden: !im.hidden })}>{im.hidden ? <Eye size={13} /> : <EyeOff size={13} />}</button>
                </div>
              </div>
            ))}
          </div>
        </Sec>
      )}

      {sub === "pages" && <PagesBox meta={meta} send={send} siteBase={siteBase} toast={toast} />}

      {sub === "links" && <>
        <Sec title="상단 오른쪽 버튼">{(meta?.nav || []).filter((n) => n.group === "오른쪽 버튼").map(linkRow)}</Sec>
        <Sec title="하단 링크">{(meta?.footer || []).map(linkRow)}</Sec>
        <div className="px-4 pb-4"><Hint>상단 메뉴 · 속메뉴는 [메뉴] 탭에서 바꿔요.</Hint></div>
      </>}

      {sub === "history" && <>
        <Sec title="게시 이력" right={<span className="text-[11px] text-[#9AA9C3]">최근 15개</span>}>
          {history.length === 0 && <div className="text-[12px] text-[#9AA9C3]">아직 게시한 적이 없어요</div>}
          {history.map((h, i) => (
            <div key={h.at + "-" + i} className="flex items-center gap-2 rounded-xl border border-[#E3E8F0] bg-white px-2.5 py-2">
              <div className="flex-1 min-w-0"><div className="text-[12.5px] font-black text-[#0F1A30]">{fmtTime(h.at)}{i === 0 && <span className="ml-1.5 text-[10.5px] text-[#12A150]">지금 게시본</span>}</div><div className="text-[11px] text-[#7A879C] truncate">{h.note} · {h.by}</div></div>
              <button className={btn} onClick={() => restore(h)}>되돌리기</button>
            </div>
          ))}
        </Sec>
        <Sec title="백업 · 초기화">
          <div className="grid grid-cols-2 gap-1.5">
            <button className={btn} onClick={exportJson}>백업 파일 받기</button>
            <label className={cls(btn, "cursor-pointer")}>백업 불러오기<input type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importJson(f); }} /></label>
            <button className={cls(btn, "col-span-2 text-[#B42318]")} onClick={resetAll}>처음 홈페이지로 초기화</button>
          </div>
        </Sec>
        <Sec title="홈페이지 주소">
          <LazyInput value={siteUrl} onCommit={(v) => setSiteUrl(v || DEFAULT_URL)} />
          <Hint>도메인을 새로 연결하면 여기 주소만 바꾸세요.</Hint>
        </Sec>
      </>}
    </div>
  );
}
