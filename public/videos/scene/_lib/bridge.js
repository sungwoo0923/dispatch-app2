// ======================= marketing/video/bridge.js =======================
// 🎬 2026-12-05 장면 영상 고치기 다리 — 관리자센터(src/SceneVideoFixer.jsx)가 영상 속 글 · 시간 · 자막을 실시간으로 바꾼다
//  장면 HTML 맨 끝에 붙는다(publish-scenes.mjs). 엔진(engine.js)이 처음 그리기 전에 원래 모습을 기억해 둔다.
//  window.__scan()          → { texts: [{ key, text, timeKey }], nodes: [{ key, t0, t1 }], caps: [{ key, text, t0, t1 }], duration, w, h }
//  window.__applyEdits(ed)  → ed.items = { t3: { text, off }, n12: { t0, t1, off }, c4: { text, t0, t1, off } } 를 입힌다(빈 값 = 원래대로)
//  글 표기: 줄바꿈 = 줄바꿈, **굵게** = 원래 강조(노란 밑줄 · 굵은 글씨 등 — 원래 쓰던 강조 모양을 순서대로 다시 쓴다)
(function () {
  const INLINE = new Set(["B", "STRONG", "SPAN", "EM", "I", "U", "MARK", "SMALL"]);
  const SKIP = "svg,script,style,#cap,[data-count],[data-noedit]";
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const r2 = (v) => Math.round(v * 100) / 100;
  let S = null;

  // 요소 안 글 → 고칠 수 있는 글(못 고치는 모양이면 null)
  function toText(el) {
    const tags = []; let ok = true;
    const walk = (node, top) => {
      let s = "";
      for (const n of node.childNodes) {
        if (n.nodeType === 3) s += n.textContent;
        else if (n.nodeType === 1) {
          if (n.tagName === "BR") s += "\n";
          else if (top && INLINE.has(n.tagName) && ![...n.attributes].some((a) => a.name.startsWith("data-") || a.name === "id") && [...n.children].every((c) => c.tagName === "BR")) {
            tags.push(n.outerHTML.slice(0, n.outerHTML.indexOf(">") + 1)); s += "**" + walk(n, false) + "**";
          } else ok = false;
        }
      }
      return s;
    };
    const raw = walk(el, true);
    if (!ok) return null;
    const text = raw.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).join("\n").trim();
    return text ? { text, tags } : null;
  }
  // 고친 글 → HTML(**…** 는 원래 강조 태그를 차례로)
  function toHtml(text, tags) {
    let k = 0;
    return String(text).split("**").map((part, i) => {
      const h = esc(part).replace(/\n/g, "<br>");
      if (i % 2 === 0) return h;
      const open = tags[Math.min(k++, tags.length - 1)] || "<b>";
      const name = open.match(/^<(\w+)/)[1];
      return `${open}${h}</${name}>`;
    }).join("");
  }

  function scan() {
    if (S) return S;
    const nodes = [...document.querySelectorAll("[data-in]")].map((el, j) => ({ key: "n" + j, el, in: el.dataset.in, out: el.dataset.out }));
    const nodeKey = new Map(nodes.map((n) => [n.el, n.key]));
    const texts = []; let i = 0;
    for (const el of document.body.querySelectorAll("*")) {
      if (el.closest(SKIP)) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      if (texts.some((x) => x.el.contains(el))) continue;
      const tx = toText(el);
      if (!tx) continue;
      const tn = el.closest("[data-in]");
      texts.push({ key: "t" + i++, el, html: el.innerHTML, text: tx.text, tags: tx.tags, timeKey: tn ? nodeKey.get(tn) : null, display: el.style.display });
    }
    const caps = (window.__CAPS || []).map((c, j) => ({ key: "c" + j, ...c }));
    S = { nodes, texts, caps };
    return S;
  }
  scan(); // 엔진이 그리기 전에 원래 모습을 기억

  window.__scan = function () {
    const s = scan(); const sc = window.SCENE || {};
    return {
      texts: s.texts.map(({ key, text, timeKey }) => ({ key, text, timeKey })),
      nodes: s.nodes.map(({ key, el }) => ({ key, t0: r2(parseFloat(el.dataset.in) || 0), t1: el.dataset.out != null ? r2(parseFloat(el.dataset.out)) : null })),
      caps: s.caps.map(({ key, text, t0, t1 }) => ({ key, text, t0: r2(t0), t1: r2(t1) })),
      duration: sc.duration || 0, w: sc.w || document.body.offsetWidth, h: sc.h || document.body.offsetHeight,
    };
  };

  // 지금 화면의 글(내보내기 때 '스스로 바뀌는 글'을 찾는 데 쓴다) — [key, 글, 타자 효과인지]
  window.__scanNow = function () {
    return scan().texts.map((x) => [x.key, x.el.textContent.replace(/\s+/g, " ").trim(), !!(x.el.matches("[data-type]") || x.el.querySelector("[data-type]") || x.el.closest("[data-type]"))]);
  };

  window.__applyEdits = function (ed) {
    const s = scan(); const it = (ed && ed.items) || {};
    for (const x of s.texts) {
      const e = it[x.key] || {};
      x.el.innerHTML = e.text != null && e.text !== "" ? toHtml(e.text, x.tags) : x.html;
      x.el.style.display = e.off ? "none" : x.display;
    }
    for (const n of s.nodes) {
      const e = it[n.key] || {};
      if (e.t0 != null) n.el.dataset.in = String(e.t0); else n.el.dataset.in = n.in;
      if (e.t1 != null) n.el.dataset.out = String(e.t1); else if (n.out != null) n.el.dataset.out = n.out; else delete n.el.dataset.out;
      if (e.off) n.el.dataset.noshow = "1"; else delete n.el.dataset.noshow;
    }
    if (s.caps.length) {
      window.__CAPS = s.caps.map((c) => {
        const e = it[c.key] || {};
        return e.off ? null : { t0: e.t0 != null ? e.t0 : c.t0, t1: e.t1 != null ? e.t1 : c.t1, text: e.text != null && e.text !== "" ? e.text : c.text };
      }).filter(Boolean);
    }
    if (window.__reinit) window.__reinit();
  };
  // 끈 장면 조각(data-noshow)은 엔진이 그린 뒤 숨긴다
  const css = document.createElement("style"); css.textContent = "[data-noshow]{display:none!important}"; document.head.appendChild(css);
})();
