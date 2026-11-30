// LogisWeb 대표 영상 타임라인 엔진 — 시간(t초)을 넣으면 화면을 그 순간 모습으로 맞춰요.
// marketing/video/engine.js 를 바탕으로 대표 영상에 필요한 것을 더했어요.
//  · 시간은 숫자 또는 장면 큐로 적어요: data-in="s5+0.4" (window.CUES.s5 + 0.4초)
//  · data-a: fade | up | down | left | right | zoom | pop | blur | wipe | rise | none
//  · data-draw   — SVG 선이 그려져요(pathLength="1" 필요)
//  · data-ry="-12,-4" · data-rx · data-rz — 장면 동안 천천히 기울기가 바뀌어요(3D)
//  · data-kb="1,1.1"(서서히 확대) · data-pan="x0,y0,x1,y1"(이동, data-pd 시작 지연 · data-pt 걸리는 시간)
//  · data-count="0,73930000"(숫자 올라감, data-cd 걸리는 시간) · data-type(글자 타자)
//  · <video data-v="s5" data-vfrom="4" data-rate="1.6">  영상은 프레임 단위로 맞춰요
(function () {
  const ease = (x) => 1 - Math.pow(1 - x, 3);
  const easeQ = (x) => 1 - Math.pow(1 - x, 5); // 더 부드러운 감속(고급스러운 움직임)
  const easeIO = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const cl = (x) => Math.max(0, Math.min(1, x));
  const CUE = /^([a-zA-Z_]\w*)\s*([+-]\s*[\d.]+)?$/;
  function resolve(v) {
    if (v === undefined || v === null) return v;
    const parts = String(v).trim().match(/^([a-zA-Z_]\w*)\s*([+-]\s*[\d.]+)\s*\+\s*([\d.]+)$/);
    if (parts) { const base = (window.CUES || {})[parts[1]]; if (base !== undefined) return String(base + parseFloat(parts[2].replace(/\s/g, "")) + parseFloat(parts[3])); }
    const m = String(v).trim().match(CUE);
    if (!m) return v;
    const base = (window.CUES || {})[m[1]];
    if (base === undefined) { console.warn("큐 없음", v); return v; }
    return String(base + (m[2] ? parseFloat(m[2].replace(/\s/g, "")) : 0));
  }
  function resolveAll() {
    const keys = ["in", "out", "v"];
    document.querySelectorAll("[data-in],[data-out],[data-v]").forEach((el) => {
      keys.forEach((k) => { if (el.dataset[k] !== undefined) el.dataset[k] = resolve(el.dataset[k]); });
    });
  }
  const num = (el, k, d) => (el.dataset[k] !== undefined ? parseFloat(el.dataset[k]) : d);
  let els = [], vids = [], typed = [], cap = null, inited = false;
  // 단어 단위 등장(data-kin): 글자 노드를 단어마다 감싸서 차례로 솟아오르게 — 감싼 태그(강조 · 그라데이션)는 그대로
  function splitKin() {
    document.querySelectorAll("[data-kin]").forEach((el) => {
      const t0 = el.dataset.kin, step = parseFloat(el.dataset.ks || "0.07"), d = el.dataset.kd || "0.9";
      let k = 0;
      const walk = (node) => {
        [...node.childNodes].forEach((c) => {
          if (c.nodeType === 3) {
            const parts = c.textContent.split(/(\s+)/); const frag = document.createDocumentFragment();
            parts.forEach((w) => {
              if (!w) return;
              if (/^\s+$/.test(w)) { frag.appendChild(document.createTextNode(w)); return; }
              const o = document.createElement("span"); o.className = "kw";
              const i = document.createElement("span"); i.className = "ki"; i.textContent = w;
              i.dataset.in = `${t0}+${(k * step).toFixed(3)}`.replace("++", "+"); i.dataset.a = "rise"; i.dataset.d = d; i.dataset.dist = el.dataset.kdist || "60";
              if (el.dataset.out) i.dataset.out = el.dataset.out;
              k++; o.appendChild(i); frag.appendChild(o);
            });
            c.replaceWith(frag);
          } else if (c.nodeType === 1 && c.tagName !== "BR") walk(c);
        });
      };
      walk(el);
    });
  }
  function init() {
    if (inited) return; inited = true;
    splitKin();
    resolveAll();
    els = [...document.querySelectorAll("[data-in]")];
    vids = [...document.querySelectorAll("video[data-v]")];
    typed = [...document.querySelectorAll("[data-type]")].map((el) => ({ el, txt: el.textContent }));
    vids.forEach((v) => { v.muted = true; v.preload = "auto"; v.pause(); });
    cap = document.getElementById("cap");
  }
  function range(el, k, k2, t, tin, tout) {
    if (!el.dataset[k]) return null;
    const [a, b] = el.dataset[k].split(",").map(Number);
    const span = num(el, k2, Math.max(0.1, Math.min(tout, tin + 30) - tin));
    return a + (b - a) * easeIO(cl((t - tin) / span));
  }
  function anim(el, t) {
    const tin = num(el, "in", 0), tout = num(el, "out", 1e9), d = num(el, "d", 0.8);
    const a = el.dataset.a || "fade";
    const p = easeQ(cl((t - tin) / d)), q = ease(cl((tout - t) / Math.min(num(el, "od", 0.5), 0.8)));
    if (t < tin || t > tout) { el.style.opacity = 0; el.style.visibility = "hidden"; return; }
    el.style.visibility = "visible";
    const v = Math.min(p, q); let tr = "";
    const dist = num(el, "dist", 60);
    if (a === "up") tr = `translateY(${(1 - p) * dist}px)`;
    if (a === "rise") tr = `translateY(${(1 - p) * dist * 2}px)`;
    if (a === "down") tr = `translateY(${-(1 - p) * dist}px)`;
    if (a === "left") tr = `translateX(${(1 - p) * dist * 1.5}px)`;
    if (a === "right") tr = `translateX(${-(1 - p) * dist * 1.5}px)`;
    if (a === "zoom") tr = `scale(${1.12 - 0.12 * p})`;
    if (a === "pop") { const s = 0.85 + 0.15 * p + Math.sin(p * Math.PI) * 0.04; tr = `scale(${s})`; }
    const ry = range(el, "ry", "rt", t, tin, tout), rx = range(el, "rx", "rt", t, tin, tout), rz = range(el, "rz", "rt", t, tin, tout);
    if (ry !== null) tr += ` rotateY(${ry}deg)`;
    if (rx !== null) tr += ` rotateX(${rx}deg)`;
    if (rz !== null) tr += ` rotateZ(${rz}deg)`;
    if (el.dataset.kb) { const [s0, s1] = el.dataset.kb.split(",").map(Number); const k = easeIO(cl((t - tin - num(el, "kd", 0)) / num(el, "kt", Math.max(0.1, Math.min(tout, tin + 30) - tin)))); tr += ` scale(${s0 + (s1 - s0) * k})`; }
    if (el.dataset.pan) { const [x0, y0, x1, y1] = el.dataset.pan.split(",").map(Number); const k = easeIO(cl((t - tin - num(el, "pd", 0)) / Math.max(0.1, num(el, "pt", Math.min(tout, tin + 30) - tin)))); tr += ` translate(${x0 + (x1 - x0) * k}px,${y0 + (y1 - y0) * k}px)`; }
    el.style.opacity = (a === "none" || a === "wipe") ? Math.min(1, q) * (el.dataset.op ? parseFloat(el.dataset.op) : 1) : v * (el.dataset.op ? parseFloat(el.dataset.op) : 1);
    if (a === "blur") el.style.filter = `blur(${(1 - p) * 18}px)`;
    if (a === "wipe") el.style.clipPath = `inset(0 ${(1 - p) * 100}% 0 0)`;
    if (el.dataset.draw !== undefined) { el.style.strokeDasharray = "1"; el.style.strokeDashoffset = String(1 - p); if (a === "none") el.style.opacity = q; }
    el.style.transform = (el.dataset.base || "") + " " + tr;
    if (el.dataset.count) {
      const [f, to] = el.dataset.count.split(",").map(Number); const k = easeQ(cl((t - tin) / num(el, "cd", 1.4)));
      const val = f + (to - f) * k; const dec = num(el, "dec", 0);
      el.textContent = (el.dataset.pre || "") + val.toLocaleString("ko-KR", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + (el.dataset.suf || "");
    }
  }
  const pad2 = (n) => String(n).padStart(2, "0");
  window.__seek = async function (t) {
    init();
    document.documentElement.style.setProperty("--t", t.toFixed(3));
    document.querySelectorAll("[data-clock]").forEach((el) => { const [h, m, s0] = el.dataset.clock.split(":").map(Number); const s = Math.floor(h * 3600 + m * 60 + s0 + t); el.textContent = `${pad2(Math.floor(s / 3600) % 24)}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}`; });
    els.forEach((el) => anim(el, t));
    typed.forEach(({ el, txt }) => { const tin = num(el, "in", 0), td = num(el, "td", 1.5); const n = Math.round(txt.length * cl((t - tin) / td)); el.textContent = txt.slice(0, n); });
    if (cap && window.__CAPS) {
      const c = window.__CAPS.find((c) => t >= c.t0 - 0.05 && t <= c.t1 + 0.35);
      if (c) {
        const k = Math.min(cl((t - c.t0 + 0.05) / 0.3), cl((c.t1 + 0.35 - t) / 0.3));
        if (cap.dataset.id !== c.id) { cap.dataset.id = c.id; cap.querySelector(".ko").textContent = c.ko; cap.querySelector(".en").textContent = c.en || ""; }
        cap.style.opacity = k; cap.style.transform = `translateX(-50%) translateY(${(1 - k) * 8}px)`;
      } else cap.style.opacity = 0;
    }
    const jobs = vids.map((v) => {
      const st = num(v, "v", 0), rate = num(v, "rate", 1), from = num(v, "vfrom", 0);
      if (t < st - 0.5) return null;
      let ct = from + Math.max(0, t - st) * rate; const dur = v.duration || 1e9;
      if (v.dataset.loop !== undefined) ct = ct % (dur - 0.05); else ct = Math.min(ct, dur - 0.05);
      if (Math.abs(v.currentTime - ct) < 0.001) return null;
      return new Promise((res) => { const done = () => { v.removeEventListener("seeked", done); res(); }; v.addEventListener("seeked", done); v.currentTime = ct; setTimeout(res, 3000); });
    }).filter(Boolean);
    await Promise.all(jobs);
  };
  window.__ready = async function () {
    init();
    await document.fonts.ready;
    await Promise.all(vids.map((v) => (v.readyState >= 2 ? 0 : new Promise((r) => { v.addEventListener("loadeddata", r, { once: true }); setTimeout(r, 8000); }))));
    await Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
    return true;
  };
  // 그냥 열었을 때: 미리보기 재생 (?t=12 로 특정 순간 보기)
  window.addEventListener("load", async () => {
    if (navigator.webdriver) return;
    await window.__ready();
    const fit = () => { const s = Math.min(innerWidth / 1920, innerHeight / 1080); document.body.style.transform = `scale(${s})`; document.body.style.transformOrigin = "0 0"; };
    fit(); addEventListener("resize", fit);
    const q = new URLSearchParams(location.search); if (q.has("t")) return window.__seek(+q.get("t"));
    const t0 = performance.now(); const D = (window.SCENE && SCENE.duration) || 30; let busy = false;
    const loop = async () => { if (!busy) { busy = true; await window.__seek(((performance.now() - t0) / 1000) % D); busy = false; } requestAnimationFrame(loop); };
    loop();
  });
})();
