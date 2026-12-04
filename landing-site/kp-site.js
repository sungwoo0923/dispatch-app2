/* ======================= landing-site/kp-site.js =======================
   홈페이지 편집 엔진 (2026-11-03)
   ① 방문자 화면: 관리자센터 › 운영 › 홈페이지에서 "게시"한 편집 내용을 서버에서 읽어 이 페이지에 적용한다.
   ② 편집 화면(?kpedit=1, 관리자센터 안의 미리보기 틀): 요소를 눌러 고르고, 두 번 눌러 글을 고치고,
      끌어서 옮기고, 모서리를 끌어 크기를 바꾼다. 바뀐 내용은 관리자센터(부모 창)로 보내 저장한다.
   편집 내용 구조(state)
   { v:1,
     page: { title, description, font, vars:{ "--accent":"#.." }, css },
     ops:  [ {op:"clone", src, key} | {op:"add", kind, key, ref, pos} | {op:"move", key, ref, pos} ],
     els:  { [data-k]: { html, attrs:{href,src,alt,placeholder,target,required}, options:[..], icon, hidden, style:{..}, styleM:{..} } } }
   🧩 2026-12-04 세부 편집 확장(관리자센터에서 홈페이지 전부를 만들고 고치기)
     page  += favicon, ogImage, ogTitle, ogDesc, keywords, themeColor
     pages: [ {slug, title, description} ]  — 새 페이지(주소 ?p=slug). 섹션마다 els[k].pg 로 어느 페이지에 보일지 정한다
                                             (없음 = 첫 페이지, "*" = 모든 페이지)
     els[k] += styleT(태블릿 721~1100px만) · styleH(마우스 올렸을 때) · hideOn:{pc,tablet,mobile} ·
               css(이 요소에만 쓰는 CSS 한 줄씩) · anchor(이름표 id → 메뉴에서 #이름표 로 이동) · cls(추가 class) · pg
   ※ 모든 요소에는 index.html에 data-k="eN" 번호가 붙어 있다(tools/add-keys.py). */
(function () {
  "use strict";
  var ED = /[?&]kpedit=1(&|$)/.test(location.search);
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var REST = LOCAL
    ? "http://127.0.0.1:8080/v1/projects/demo-kpflow/databases/(default)/documents/siteConfig/landing"
    : "https://firestore.googleapis.com/v1/projects/dispatch-app-9b92f/databases/(default)/documents/siteConfig/landing?mask.fieldPaths=homepage";
  var CACHE = "kpHomepageLive";
  var pristine = null;      // 편집 전 원래 body
  var state = null;         // 지금 적용된 편집 내용
  var MOBILE_MAX = 720;

  // ───────────── 공통 도구 ─────────────
  function $(q, r) { return (r || document).querySelector(q); }
  function $$(q, r) { return Array.prototype.slice.call((r || document).querySelectorAll(q)); }
  function byKey(k) { return document.querySelector('[data-k="' + String(k).replace(/"/g, "") + '"]'); }
  function clone(o) { return JSON.parse(JSON.stringify(o || {})); }
  function emptyState() { return { v: 1, page: {}, pages: [], ops: [], els: {} }; }
  function cssProp(p) { return p.replace(/[A-Z]/g, function (m) { return "-" + m.toLowerCase(); }); }

  // 글 편집 내용 정리 — 허용한 태그·속성만 남긴다(스크립트·이벤트 속성 제거)
  var OK_TAGS = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, BR: 1, SPAN: 1, SMALL: 1, A: 1, MARK: 1, SUP: 1, SUB: 1, EM: 1, P: 1, DIV: 1, SVG: 1, USE: 1, LI: 1, UL: 1, OL: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, IMG: 1, BUTTON: 1, LABEL: 1, I: 1, VIDEO: 1, SOURCE: 1,
    TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TD: 1, TH: 1, HR: 1, BLOCKQUOTE: 1, FIGURE: 1, FIGCAPTION: 1, DETAILS: 1, SUMMARY: 1, CODE: 1, PRE: 1, S: 1, DL: 1, DT: 1, DD: 1, H6: 1 };
  var OK_ATTR = { "class": 1, "data-k": 1, href: 1, target: 1, rel: 1, style: 1, src: 1, alt: 1, width: 1, height: 1, "data-t": 1, "data-modal": 1, "data-clip": 1, autoplay: 1, muted: 1, loop: 1, playsinline: 1, preload: 1, poster: 1, "aria-label": 1, type: 1, role: 1, colspan: 1, rowspan: 1, open: 1, controls: 1 };
  function cleanStyle(v) {
    return String(v || "").split(";").map(function (s) { return s.trim(); }).filter(function (s) {
      return /^(color|background-color|background|font-weight|font-size|font-style|font-family|text-decoration|letter-spacing|text-align|line-height)\s*:/i.test(s) && !/url\(|expression|javascript/i.test(s);
    }).join("; ");
  }
  function sanitize(html) {
    var doc = new DOMParser().parseFromString("<div>" + String(html || "") + "</div>", "text/html");
    var root = doc.body.firstChild;
    (function walk(n) {
      Array.prototype.slice.call(n.childNodes).forEach(function (c) {
        if (c.nodeType === 8) { c.remove(); return; }
        if (c.nodeType !== 1) return;
        var tag = c.tagName.toUpperCase();
        if (!OK_TAGS[tag]) { if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED)$/.test(tag)) { c.remove(); return; } walk(c); while (c.firstChild) c.parentNode.insertBefore(c.firstChild, c); c.remove(); return; }
        Array.prototype.slice.call(c.attributes).forEach(function (a) {
          var name = a.name.toLowerCase(), val = a.value;
          if (!OK_ATTR[name]) { c.removeAttribute(a.name); return; }
          if ((name === "href" || name === "src") && /^\s*(javascript|data:text)/i.test(val)) c.removeAttribute(a.name);
          if (name === "style") { var cs = cleanStyle(val); if (cs) c.setAttribute("style", cs); else c.removeAttribute("style"); }
        });
        if (tag === "USE") { var h = c.getAttribute("href") || ""; if (h.charAt(0) !== "#") c.removeAttribute("href"); }
        walk(c);
      });
    })(root);
    return root.innerHTML;
  }

  // ───────────── 새로 넣는 요소 틀 ─────────────
  function tpl(kind, k) {
    var K = function (s) { return ' data-k="' + k + (s ? "." + s : "") + '"'; };
    switch (kind) {
      case "heading": return "<h3" + K() + ' class="kp-add-h">새 제목을 입력하세요</h3>';
      case "text": return "<p" + K() + ' class="kp-add-p">새 문장을 입력하세요. 두 번 눌러 고칠 수 있습니다.</p>';
      case "image": return "<img" + K() + ' class="kp-add-img" src="img/real-home.jpg" alt="새 사진" />';
      case "button": return "<a" + K() + ' class="btn btn-primary" href="#inquiry-form">새 버튼</a>';
      case "spacer": return "<div" + K() + ' class="kp-add-spacer" aria-hidden="true"></div>';
      case "card": return "<div" + K() + ' class="mod"><div' + K("i") + ' class="mi"><svg' + K("s") + ' class="i"><use href="#i-check"/></svg></div><h4' + K("t") + ">새 카드 제목</h4><p" + K("d") + ">카드 설명을 입력하세요.</p></div>";
      case "section":
      case "section-dark":
        return "<section" + K() + ' class="block' + (kind === "section-dark" ? " dark-sec dark" : "") + '"><div' + K("w") + ' class="wrap"><div' + K("h") + ' class="head"><span' + K("e") + ' class="eyebrow">NEW SECTION</span><h2' + K("t") + ">새 섹션 제목</h2><p" + K("d") + '>섹션 설명 문장을 입력하세요.</p></div><div' + K("s") + ' class="shot"><img' + K("i") + ' src="img/real-home.jpg" alt="" /></div></div></section>';
      case "section-split":
        return "<section" + K() + ' class="block"><div' + K("w") + ' class="wrap"><div' + K("g") + ' class="panel on"><div' + K("s") + ' class="shot"><img' + K("i") + ' src="img/real-board.jpg" alt="" /></div><div' + K("c") + '><span' + K("e") + ' class="tag">NEW</span><h3' + K("t") + ">새 기능 제목</h3><p" + K("d") + ">기능 설명 문장을 입력하세요.</p></div></div></div></section>";
      // 🧩 2026-12-04 더 많은 요소 · 섹션 틀
      case "divider": return "<hr" + K() + ' class="kp-hr" />';
      case "list": return "<ul" + K() + ' class="kp-list"><li' + K("1") + ">첫 번째 항목</li><li" + K("2") + ">두 번째 항목</li><li" + K("3") + ">세 번째 항목</li></ul>";
      case "quote": return "<blockquote" + K() + ' class="kp-quote"><p' + K("t") + ">“고객 후기나 강조할 말을 입력하세요.”</p><small" + K("s") + ">— 이름 · 회사</small></blockquote>";
      case "icon": return "<svg" + K() + ' class="i kp-icon"><use href="#i-check"/></svg>';
      case "box": return "<div" + K() + ' class="kp-box"><h4' + K("t") + ">상자 제목</h4><p" + K("d") + ">상자 안 설명을 입력하세요.</p></div>";
      case "columns": return "<div" + K() + ' class="kp-cols"><div' + K("a") + ' class="kp-box"><h4' + K("at") + ">왼쪽 제목</h4><p" + K("ad") + ">왼쪽 설명</p></div><div" + K("b") + ' class="kp-box"><h4' + K("bt") + ">오른쪽 제목</h4><p" + K("bd") + ">오른쪽 설명</p></div></div>";
      case "gallery": return "<div" + K() + ' class="kp-g3"><img' + K("1") + ' src="img/real-home.jpg" alt="" /><img' + K("2") + ' src="img/real-board.jpg" alt="" /><img' + K("3") + ' src="img/real-home.jpg" alt="" /></div>';
      case "table": {
        var row = function (r, a, b, c, tag) { tag = tag || "td"; return "<tr" + K("r" + r) + "><" + tag + K("r" + r + "a") + ">" + a + "</" + tag + "><" + tag + K("r" + r + "b") + ">" + b + "</" + tag + "><" + tag + K("r" + r + "c") + ">" + c + "</" + tag + "></tr>"; };
        return "<table" + K() + ' class="kp-table"><tbody' + K("b") + ">" + row(0, "항목", "내용", "비고", "th") + row(1, "항목 1", "내용 1", "-") + row(2, "항목 2", "내용 2", "-") + "</tbody></table>";
      }
      case "video": return "<video" + K() + ' class="kp-video" src="video/brand-film.mp4" poster="video/brand-film.jpg" controls playsinline preload="metadata"></video>';
      case "html": return "<div" + K() + ' class="kp-html"><p>HTML 블록입니다. 왼쪽 속성 창의 [HTML]에서 내용을 직접 넣으세요.</p></div>';
      case "faq-item": return "<details" + K() + "><summary" + K("q") + ">새 질문을 입력하세요</summary><p" + K("a") + ">답변을 입력하세요.</p></details>";
      case "section-blank":
        return "<section" + K() + ' class="block"><div' + K("w") + ' class="wrap"><h2' + K("t") + ' class="kp-add-h">빈 섹션</h2><p' + K("d") + ' class="kp-add-p">이 섹션을 고른 뒤 [추가] 탭에서 원하는 요소를 넣으세요.</p></div></section>';
      case "section-pagehero":
        return "<section" + K() + ' class="block dark-sec dark kp-pagehero"><div' + K("w") + ' class="wrap"><div' + K("h") + ' class="head center"><span' + K("e") + ' class="eyebrow">NEW PAGE</span><h2' + K("t") + ">새 페이지 제목</h2><p" + K("d") + '>이 페이지를 소개하는 한두 문장을 입력하세요.</p></div><div' + K("a") + ' class="kp-actions"><a' + K("b1") + ' class="btn btn-primary btn-lg" href="#inquiry-form">무료 체험 신청</a><a' + K("b2") + ' class="btn btn-line btn-lg" href="./">홈으로</a></div></div></section>';
      case "section-cards": {
        var card = function (n) { return "<div" + K("c" + n) + ' class="step"><span' + K("c" + n + "n") + ' class="n">0' + n + "</span><h4" + K("c" + n + "t") + ">카드 제목 " + n + "</h4><p" + K("c" + n + "d") + ">카드 설명을 입력하세요.</p></div>"; };
        return "<section" + K() + ' class="block"><div' + K("w") + ' class="wrap"><div' + K("h") + ' class="head center"><span' + K("e") + ' class="eyebrow">FEATURES</span><h2' + K("t") + ">카드 섹션 제목</h2><p" + K("d") + '>섹션 설명을 입력하세요.</p></div><div' + K("g") + ' class="steps">' + card(1) + card(2) + card(3) + card(4) + "</div></div></section>";
      }
      case "section-faq": {
        var qa = function (n) { return "<details" + K("q" + n) + "><summary" + K("q" + n + "q") + ">질문 " + n + "을 입력하세요</summary><p" + K("q" + n + "a") + ">답변을 입력하세요.</p></details>"; };
        return "<section" + K() + ' class="block"><div' + K("w") + ' class="wrap"><div' + K("h") + ' class="head center"><span' + K("e") + ' class="eyebrow">FAQ</span><h2' + K("t") + ">자주 묻는 질문</h2></div><div" + K("f") + ' class="faq">' + qa(1) + qa(2) + qa(3) + "</div></div></section>";
      }
      case "section-stats": {
        var st = function (n, a, b) { return "<div" + K("s" + n) + ' class="stat"><b' + K("s" + n + "v") + ">" + a + "</b><span" + K("s" + n + "t") + ">" + b + "</span></div>"; };
        return "<div" + K() + ' class="stats"><div' + K("w") + ' class="wrap stats-inner">' + st(1, "100+", "숫자 설명 1") + st(2, "24시간", "숫자 설명 2") + st(3, "99%", "숫자 설명 3") + st(4, "1회", "숫자 설명 4") + "</div></div>";
      }
      case "section-cta":
        return "<section" + K() + ' class="cta-band"><div' + K("w") + ' class="wrap"><h2' + K("t") + ">지금 바로 시작하세요</h2><a" + K("b1") + ' class="btn btn-primary btn-lg" href="#inquiry-form">무료 체험 신청</a><a' + K("b2") + ' class="btn btn-line btn-lg" href="#inquiry-form">도입 상담 · 문의</a></div></section>';
      case "section-text":
        return "<section" + K() + ' class="block"><div' + K("w") + ' class="wrap"><div' + K("h") + ' class="head center"><span' + K("e") + ' class="eyebrow">NOTICE</span><h2' + K("t") + '>글 섹션 제목</h2></div><div' + K("x") + ' class="kp-text"><p' + K("p1") + ">회사 소개 · 공지 · 약관처럼 긴 글을 넣는 섹션입니다. 두 번 눌러 고치세요.</p><p" + K("p2") + ">문단을 더 넣으려면 이 문장을 고른 뒤 [복제]를 누르세요.</p></div></div></section>";
      case "section-gallery":
        return "<section" + K() + ' class="block"><div' + K("w") + ' class="wrap"><div' + K("h") + ' class="head center"><span' + K("e") + ' class="eyebrow">GALLERY</span><h2' + K("t") + ">사진 모음</h2></div><div" + K("g") + ' class="kp-g3"><img' + K("i1") + ' src="img/real-home.jpg" alt="" /><img' + K("i2") + ' src="img/real-board.jpg" alt="" /><img' + K("i3") + ' src="img/real-home.jpg" alt="" /></div></div></section>';
      case "section-columns":
        return "<section" + K() + ' class="block"><div' + K("w") + ' class="wrap"><div' + K("c") + ' class="kp-cols"><div' + K("a") + '><span' + K("ae") + ' class="eyebrow">LEFT</span><h3' + K("at") + ' class="kp-add-h">왼쪽 제목</h3><p' + K("ad") + ' class="kp-add-p">왼쪽 설명을 입력하세요.</p><a' + K("ab") + ' class="btn btn-primary" href="#inquiry-form">버튼</a></div><div' + K("b") + ' class="shot"><img' + K("bi") + ' src="img/real-board.jpg" alt="" /></div></div></div></section>';
      case "section-video":
        return "<section" + K() + ' class="block dark-sec dark"><div' + K("w") + ' class="wrap"><div' + K("h") + ' class="head center"><span' + K("e") + ' class="eyebrow">VIDEO</span><h2' + K("t") + ">영상 섹션 제목</h2><p" + K("d") + '>영상 설명을 입력하세요.</p></div><video' + K("v") + ' class="kp-video" src="video/brand-film.mp4" poster="video/brand-film.jpg" controls playsinline preload="metadata"></video></div></section>';
      case "field-text": return "<div" + K() + "><label" + K("l") + ">새 질문</label><input" + K("i") + ' data-extra="새 질문" placeholder="입력해 주세요" /></div>';
      case "field-textarea": return "<div" + K() + ' class="full"><label' + K("l") + ">새 질문</label><textarea" + K("i") + ' data-extra="새 질문" rows="3" placeholder="입력해 주세요"></textarea></div>';
      case "field-select": return "<div" + K() + "><label" + K("l") + ">새 선택 항목</label><select" + K("i") + ' data-extra="새 선택 항목"><option value="">선택해 주세요</option><option>항목 1</option><option>항목 2</option></select></div>';
      case "nav-link": return "<a" + K() + ' href="#inquiry-form">새 메뉴</a>';
    }
    return "<div" + K() + ">새 요소</div>";
  }
  function fromHtml(h) { var t = document.createElement("template"); t.innerHTML = h.trim(); return t.content.firstChild; }
  function place(node, ref, pos) {
    if (!ref) { document.body.appendChild(node); return; }
    if (pos === "before") ref.parentNode.insertBefore(node, ref);
    else if (pos === "inside") ref.appendChild(node);
    else ref.parentNode.insertBefore(node, ref.nextSibling);
  }

  // ───────────── 적용 ─────────────
  function applyOps(ops) {
    (ops || []).forEach(function (o) {
      try {
        if (o.op === "clone") {
          var src = byKey(o.src); if (!src) return;
          var c = src.cloneNode(true);
          c.setAttribute("data-k", o.key);
          $$("[data-k]", c).forEach(function (d) { d.setAttribute("data-k", o.key + "." + d.getAttribute("data-k")); });
          [c].concat($$("[id]", c)).forEach(function (d) { if (d.id) d.removeAttribute("id"); });
          src.parentNode.insertBefore(c, src.nextSibling);
        } else if (o.op === "add") {
          var n = fromHtml(tpl(o.kind, o.key)); place(n, byKey(o.ref), o.pos);
        } else if (o.op === "move") {
          var el = byKey(o.key), ref = byKey(o.ref); if (el && ref && !el.contains(ref)) place(el, ref, o.pos);
        }
      } catch (e) { /* 원본이 바뀌어 대상이 없으면 건너뜀 */ }
    });
  }
  function depth(el) { var d = 0; while (el && el !== document.body) { d++; el = el.parentElement; } return d; }
  function applyEls(els) {
    var keys = Object.keys(els || {});
    // html은 바깥 요소부터(안쪽 요소의 편집이 덮이지 않게)
    keys.map(function (k) { return [k, byKey(k)]; }).filter(function (x) { return x[1] && els[x[0]].html != null; })
      .sort(function (a, b) { return depth(a[1]) - depth(b[1]); })
      .forEach(function (x) {
        var el = byKey(x[0]); if (!el) return;
        var h = els[x[0]].html;
        // 원본에 영상이 있는데 저장된 내용에는 없으면(영상으로 바뀌기 전에 저장한 편집) 원본을 그대로 둔다
        if (el.querySelector("video") && !/<video/i.test(h)) return;
        el.innerHTML = sanitize(h);
      });
    keys.forEach(function (k) {
      var e = els[k], el = byKey(k); if (!el || !e) return;
      if (e.attrs) Object.keys(e.attrs).forEach(function (a) {
        var v = e.attrs[a];
        if (a === "required") { if (v) el.setAttribute("required", ""); else el.removeAttribute("required"); return; }
        if ((a === "href" || a === "src") && /^\s*javascript/i.test(v)) return;
        if (v === null || v === "") el.removeAttribute(a); else el.setAttribute(a, v);
      });
      if (e.options && el.tagName === "SELECT") {
        el.innerHTML = "";
        e.options.forEach(function (t, i) { var o = document.createElement("option"); o.textContent = t; if (i === 0 && /선택/.test(t)) o.value = ""; el.appendChild(o); });
      }
      if (e.icon) { var u = el.tagName.toLowerCase() === "svg" ? $("use", el) : null; if (u) u.setAttribute("href", "#" + e.icon); }
      // 🧩 이름표(메뉴에서 #이름표로 이동) — 원래 id가 있는 요소는 프로그램이 쓰는 id라 건드리지 않는다
      if (e.anchor && !el.id) { var an = String(e.anchor).replace(/[^\w\-가-힣]/g, ""); if (an && !document.getElementById(an)) el.id = an; }
      if (e.cls) String(e.cls).split(/\s+/).forEach(function (c) { if (/^[\w-]+$/.test(c)) el.classList.add(c); });
    });
    // 추가한 질문 칸 — 저장 이름을 질문 글자로
    $$("[data-extra]").forEach(function (f) { var l = f.parentElement && $("label", f.parentElement); if (l) f.setAttribute("data-extra", l.textContent.trim()); });
  }
  // 🧩 2026-12-04 추가한 요소 · 섹션의 기본 모양 — 방문자 화면에도 늘 들어간다(예전엔 편집 화면에만 있어서 게시 후 모양이 달랐음)
  var BASE_CSS = ".kp-add-spacer{height:48px}.kp-add-img{max-width:100%;border-radius:16px;display:block}" +
    ".kp-add-h{font-size:26px;font-weight:900;margin:12px 0;color:var(--t1,#fff)}.kp-add-p{font-size:16px;line-height:1.7;margin:8px 0}" +
    ".kp-hr{border:0;border-top:1px solid var(--edge2,rgba(143,176,240,.3));margin:28px 0}" +
    ".kp-list{margin:10px 0;padding-left:22px;line-height:1.85;font-size:16px}" +
    ".kp-quote{margin:18px 0;padding:10px 0 10px 20px;border-left:4px solid var(--glow,#4F8BFF)}.kp-quote p{font-size:19px;font-weight:700;color:var(--t1,#fff);margin:0 0 6px}.kp-quote small{color:var(--t3,#A9C0EC)}" +
    ".kp-icon{width:40px;height:40px;color:var(--sky,#8FB0F0)}" +
    ".kp-box{background:var(--card);box-shadow:inset 0 0 0 1px var(--edge);border-radius:20px;padding:26px}.kp-box h4{margin:0 0 8px;font-size:19px;color:var(--t1,#fff)}.kp-box p{margin:0;line-height:1.7}" +
    ".kp-cols{display:grid;grid-template-columns:1fr 1fr;gap:28px;align-items:center}" +
    ".kp-g3{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.kp-g3 img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:16px;display:block}" +
    ".kp-table{width:100%;border-collapse:collapse;margin:14px 0;font-size:15px}.kp-table th,.kp-table td{padding:12px 14px;text-align:left;border-bottom:1px solid var(--edge2,rgba(143,176,240,.3))}.kp-table th{color:var(--t1,#fff);font-weight:800}" +
    ".kp-video{width:100%;border-radius:18px;display:block;background:#000;margin-top:24px}" +
    ".kp-text{max-width:860px;margin:0 auto;font-size:16.5px;line-height:1.85}" +
    ".kp-pagehero{padding-top:150px!important}.kp-actions{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:24px}" +
    "@media (max-width:720px){.kp-cols,.kp-g3{grid-template-columns:1fr}.kp-pagehero{padding-top:110px!important}}";
  // 글꼴(구글 폰트) — 편집 내용에 이름이 나오면 그 글꼴 파일을 불러온다
  var WEB_FONTS = { "Noto Sans KR": "Noto+Sans+KR:wght@400;500;700;900", "Nanum Gothic": "Nanum+Gothic:wght@400;700;800", "Nanum Myeongjo": "Nanum+Myeongjo:wght@400;700;800",
    "Gothic A1": "Gothic+A1:wght@400;500;700;900", "IBM Plex Sans KR": "IBM+Plex+Sans+KR:wght@400;500;700", "Gowun Dodum": "Gowun+Dodum", "Gowun Batang": "Gowun+Batang:wght@400;700",
    "Black Han Sans": "Black+Han+Sans", "Do Hyeon": "Do+Hyeon", "Jua": "Jua", "Nanum Pen Script": "Nanum+Pen+Script", "Song Myung": "Song+Myung" };
  function loadFonts(st) {
    var txt = JSON.stringify(st || {}), fams = Object.keys(WEB_FONTS).filter(function (f) { return txt.indexOf(f) >= 0; });
    var link = document.getElementById("kp-site-fonts");
    if (!fams.length) { if (link) link.remove(); return; }
    var href = "https://fonts.googleapis.com/css2?" + fams.map(function (f) { return "family=" + WEB_FONTS[f]; }).join("&") + "&display=swap";
    if (!link) { link = document.createElement("link"); link.id = "kp-site-fonts"; link.rel = "stylesheet"; document.head.appendChild(link); }
    if (link.getAttribute("href") !== href) link.setAttribute("href", href);
  }
  function decls(bag) {
    var d = [];
    Object.keys(bag || {}).forEach(function (p) { var v = bag[p]; if (v !== "" && v != null) d.push(cssProp(p) + ":" + String(v).replace(/[{}<]/g, "") + "!important"); });
    return d;
  }
  // 이 요소에만 쓰는 CSS(한 줄에 "속성: 값") → 선언 목록
  function freeDecls(css) {
    return String(css || "").split(/[;\n]/).map(function (x) { return x.trim(); }).filter(function (x) { return /^[a-z-]+\s*:/i.test(x) && !/[{}<]|expression|javascript:|@import/i.test(x); })
      .map(function (x) { return /!important\s*$/i.test(x) ? x : x + "!important"; });
  }
  // 🧩 여러 페이지 — 지금 보는 페이지(방문자: 주소 ?p=slug · 편집: 관리자센터에서 고른 페이지)
  var viewPage = "";
  function pageFromUrl() { var m = location.search.match(/[?&]p=([^&#]+)/); return m ? decodeURIComponent(m[1]) : ""; }
  function pageList(st) { return Array.isArray((st || state || {}).pages) ? (st || state).pages : []; }
  function curPage(st) { var p = viewPage; return p && pageList(st).some(function (x) { return x.slug === p; }) ? p : ""; }
  // 모든 페이지에 늘 나오는 것(상단바 · 하단 · 떠있는 버튼 · 안내 창)
  function isGlobalTop(el) {
    if (/^(HEADER|FOOTER|SCRIPT|STYLE|SVG|NOSCRIPT|A)$/i.test(el.tagName)) return true;
    return el.classList.contains("dock") || el.classList.contains("subnav") || el.classList.contains("modal") || el.classList.contains("lightbox") || el.classList.contains("skip-link") || /^kp-/.test(el.id || "");
  }
  function topPg(el, st) { var e = ((st || state).els || {})[el.getAttribute("data-k")] || {}; return isGlobalTop(el) ? "*" : (e.pg || ""); }
  function offPage(el, st) { var pg = topPg(el, st); return pg !== "*" && pg !== curPage(st); }
  function styleText(st) {
    var out = [], mob = [], tab = [], tabOnly = [], pcOnly = [], hov = [];
    var els = st.els || {};
    Object.keys(els).forEach(function (k) {
      var e = els[k], sel = '[data-k="' + k + '"]';
      var decl = [];
      if (e.hidden) decl.push("display:none!important");
      decl = decl.concat(decls(e.style), freeDecls(e.css));
      if (e.styleH && !(e.style || {}).transition) decl.push("transition:all .2s ease");
      if (decl.length) out.push(sel + "{" + decl.join(";") + "}");
      var sm = e.styleM || {}, stt = e.styleT || {};
      // 📱 2026-11-24 "모든 화면"에서 PC 기준으로 정한 너비(예: 1138px)·이동(translate)이 휴대폰에서 글을 화면 밖으로 밀어내던 문제
      //  → 모바일 값을 따로 정하지 않았으면 태블릿 · 휴대폰(1100px 이하)에서는 화면 너비를 넘지 않게 하고, 옆으로 옮긴 것은 되돌린다
      var sd = e.style || {};
      var dt = [];
      if ((sd.width || sd.maxWidth || sd.minWidth) && !sm.maxWidth) dt.push("max-width:100%!important");
      if (sd.minWidth && !sm.minWidth) dt.push("min-width:0!important");
      if (sd.translate && !/^0(px)? 0(px)?$/.test(String(sd.translate).trim()) && !sm.translate) dt.push("translate:none!important");
      if (dt.length) tab.push(sel + "{" + dt.join(";") + "}");
      var dtt = decls(stt), dm = decls(sm), dh = decls(e.styleH);
      var ho = e.hideOn || {};
      if (ho.tablet) dtt.push("display:none!important");
      if (ho.mobile) dm.push("display:none!important");
      if (ho.pc) pcOnly.push(sel + "{display:none!important}");
      if (dtt.length) tabOnly.push(sel + "{" + dtt.join(";") + "}");
      if (dm.length) mob.push(sel + "{" + dm.join(";") + "}");
      if (dh.length) hov.push(sel + ":hover{" + dh.join(";") + "}");
    });
    // 지금 페이지가 아닌 섹션은 감춘다
    var pageHide = [];
    if (document.body) Array.prototype.forEach.call(document.body.children, function (c) { if (c.hasAttribute("data-k") && offPage(c, st)) pageHide.push('[data-k="' + c.getAttribute("data-k") + '"]'); });
    var p = st.page || {};
    var vars = p.vars || {};
    var vk = Object.keys(vars).filter(function (k) { return /^--[a-z0-9-]+$/i.test(k) && vars[k]; });
    var head = BASE_CSS + "\n" + (vk.length ? ":root{" + vk.map(function (k) { return k + ":" + vars[k]; }).join(";") + "}" : "");
    if (p.font) head += "body{font-family:" + p.font + ",\"Pretendard\",\"Noto Sans KR\",system-ui,sans-serif!important}";
    return head + out.join("\n") + (hov.length ? "\n" + hov.join("\n") : "") +
      (pcOnly.length ? "\n@media (min-width:1101px){" + pcOnly.join("\n") + "}" : "") +
      (tab.length ? "\n@media (max-width:1100px){" + tab.join("\n") + "}" : "") +
      (tabOnly.length ? "\n@media (min-width:" + (MOBILE_MAX + 1) + "px) and (max-width:1100px){" + tabOnly.join("\n") + "}" : "") +
      (mob.length ? "\n@media (max-width:" + MOBILE_MAX + "px){" + mob.join("\n") + "}" : "") +
      (pageHide.length ? "\n" + pageHide.join(",") + "{display:none!important}" : "") +
      "\n" + String(p.css || "").replace(/<\/?style/gi, "");
  }
  function setMeta(sel, attr, val) { var m = $(sel); if (m && val) m.setAttribute(attr, val); }
  var original = null; // 처음 문서 제목 · 설명(페이지를 오갈 때 되돌리려고)
  function applyPage(st) {
    var p = st.page || {};
    if (!original) original = { title: document.title, desc: (($('meta[name="description"]') || {}).content || "") };
    var cp = curPage(st), pg = cp ? pageList(st).filter(function (x) { return x.slug === cp; })[0] : null;
    var title = pg ? (pg.title || p.title || original.title) : (p.title || original.title);
    var desc = pg ? (pg.description || p.description || original.desc) : (p.description || original.desc);
    document.title = String(title).slice(0, 40); // 네이버: 제목 40자 · 설명 80자 이내
    setMeta('meta[name="description"]', "content", String(desc).slice(0, 80));
    setMeta('meta[name="keywords"]', "content", p.keywords);
    setMeta('meta[name="theme-color"]', "content", p.themeColor);
    setMeta('meta[property="og:title"]', "content", pg ? title : p.ogTitle); setMeta('meta[name="twitter:title"]', "content", pg ? title : p.ogTitle);
    setMeta('meta[property="og:description"]', "content", pg ? desc : p.ogDesc); setMeta('meta[name="twitter:description"]', "content", pg ? desc : p.ogDesc);
    setMeta('meta[property="og:image"]', "content", p.ogImage); setMeta('meta[name="twitter:image"]', "content", p.ogImage);
    setMeta('link[rel="icon"]', "href", p.favicon); setMeta('link[rel="apple-touch-icon"]', "href", p.favicon);
    loadFonts(st);
    var tag = document.getElementById("kp-site-style");
    if (!tag) { tag = document.createElement("style"); tag.id = "kp-site-style"; document.head.appendChild(tag); }
    tag.textContent = styleText(st);
    document.documentElement.setAttribute("data-kp-page", cp || "home");
  }
  // 🔷 2026-11-04 이름·로고 교체(KP-Flow → LogisWeb) — 예전에 게시해 둔 편집 내용에 옛 이름·옛 로고가 남아 있어도
  //  화면에는 항상 새 이름과 새 로고(마크 + 흰색·하늘색 글자 로고)가 보이게 한다.
  var OLD_NAME = /KP[- ]?Flow/gi;
  function fixBrand() {
    try {
      if (OLD_NAME.test(document.title)) document.title = document.title.replace(OLD_NAME, "LogisWeb");
      $$("a.brand").forEach(function (a) {
        if ($(".lw-word", a)) return;
        var k = a.getAttribute("data-k") || "b";
        a.innerHTML = '<img data-k="' + k + '.m" class="lw-mark" src="brand/logisweb-mark.svg" width="52" height="24" alt="" />'
          + '<span data-k="' + k + '.t" class="lw-txt"><img data-k="' + k + '.w" class="lw-word" src="brand/logisweb-wordmark.svg" width="125" height="14" alt="LogisWeb" /><small data-k="' + k + '.s">DISPATCH</small></span>';
      });
      var tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null), n, list = [];
      while ((n = tw.nextNode())) { OLD_NAME.lastIndex = 0; if (OLD_NAME.test(n.nodeValue)) list.push(n); }
      list.forEach(function (t) { t.nodeValue = t.nodeValue.replace(OLD_NAME, "LogisWeb"); });
      $$("[alt],[aria-label]").forEach(function (e) {
        ["alt", "aria-label"].forEach(function (a) { var v = e.getAttribute(a); if (v && /KP[- ]?Flow/i.test(v)) e.setAttribute(a, v.replace(OLD_NAME, "LogisWeb")); });
      });
    } catch (e) { /* 실패해도 화면은 그대로 */ }
  }
  function render(st) {
    state = st || emptyState();
    if (pristine != null) document.body.innerHTML = pristine;
    applyOps(state.ops);
    applyEls(state.els);
    applyPage(state);
    if (!ED) fixBrand();
    if (window.kpPageInit) window.kpPageInit();
    if (ED) afterRenderEdit();
  }
  function reveal() { var h = document.getElementById("kp-pre"); if (h) h.remove(); document.documentElement.classList.remove("kp-pre"); }

  // ───────────── 방문자 화면 ─────────────
  function readLive() {
    // 🛡 2026-11-08 App Check — 사이트 키가 설정돼 있으면 토큰을 붙인다(최대 2.5초 기다림, 없으면 그냥 보낸다) · index.html KP_APPCHECK_SITE_KEY
    var acp = window.kpAppCheckReady
      ? Promise.race([window.kpAppCheckReady.then(function (f) { return f(); }), new Promise(function (ok) { setTimeout(function () { ok(""); }, 2500); })]).catch(function () { return ""; })
      : Promise.resolve("");
    return acp.then(function (tok) {
      var opt = { cache: "no-store" };
      if (tok && !LOCAL) opt.headers = { "X-Firebase-AppCheck": tok };
      return fetch(REST, opt);
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      var raw = j && j.fields && j.fields.homepage && j.fields.homepage.stringValue;
      return raw ? JSON.parse(raw) : null;
    }).catch(function () { return null; });
  }
  // 🧩 새 페이지에서 "#위치" 링크를 눌렀는데 그 위치가 이 페이지에 없으면 첫 페이지의 그 위치로 간다
  function crossPageLinks() {
    document.addEventListener("click", function (ev) {
      if (ev.defaultPrevented || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
      var a = ev.target.closest && ev.target.closest('a[href^="#"]'); if (!a || !curPage()) return;
      var id = (a.getAttribute("href") || "").slice(1), t = id && document.getElementById(id);
      if (t && t.offsetParent !== null) return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      location.href = location.pathname + (id ? "#" + id : "");
    }, true);
  }
  function bootLive() {
    viewPage = pageFromUrl();
    crossPageLinks();
    pristine = document.body.innerHTML;
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem(CACHE) || "null"); } catch (e) { cached = null; }
    if (cached) { render(cached); reveal(); } else if (window.kpPageInit) window.kpPageInit();
    var shown = !!cached;
    var late = setTimeout(function () { shown = true; reveal(); }, viewPage && !cached ? 2500 : 900); // 새 페이지는 첫 페이지 내용이 잠깐 보이지 않게 조금 더 기다린다
    readLive().then(function (live) {
      clearTimeout(late);
      var a = JSON.stringify(live || null), b = JSON.stringify(cached || null);
      try { if (live) localStorage.setItem(CACHE, a); else localStorage.removeItem(CACHE); } catch (e) { /* 저장 못 해도 화면은 정상 */ }
      if (a !== b) { var y = window.scrollY; render(live || emptyState()); window.scrollTo(0, y); }
      if (!shown) reveal();
    });
  }

  // ───────────── 편집 화면 ─────────────
  var parentWin = window.parent !== window ? window.parent : null;
  var parentOrigin = "*";
  var sel = null, hoverEl = null, editingText = null, ui = null, previewOnly = false;
  function post(type, data) { if (parentWin) parentWin.postMessage(Object.assign({ t: type }, data || {}), parentOrigin); }
  function E(k) { state.els[k] = state.els[k] || {}; return state.els[k]; }
  function tidy(k) {
    var e = state.els[k]; if (!e) return;
    if (e.hideOn) { Object.keys(e.hideOn).forEach(function (d) { if (!e.hideOn[d]) delete e.hideOn[d]; }); }
    ["css", "anchor", "cls", "pg"].forEach(function (f) { if (e[f] === "" || e[f] == null) delete e[f]; });
    ["style", "styleM", "styleT", "styleH", "attrs", "hideOn"].forEach(function (f) { if (e[f]) { Object.keys(e[f]).forEach(function (p) { if (e[f][p] === "" || e[f][p] == null) delete e[f][p]; }); if (!Object.keys(e[f]).length) delete e[f]; } });
    if (!e.hidden) delete e.hidden;
    if (!Object.keys(e).length) delete state.els[k];
  }
  function commit(label, keepSel) {
    var k = sel && sel.getAttribute("data-k");
    render(state);
    if (keepSel !== false && k) select(byKey(k), true);
    post("kp:change", { state: clone(state), label: label || "편집" });
  }
  var uid = 0;
  function newKey(prefix) { uid = Date.now().toString(36).slice(-5) + Math.floor(Math.random() * 1296).toString(36); return prefix + uid; }

  function labelOf(el) {
    if (!el) return "";
    var t = (el.textContent || "").replace(/\s+/g, " ").trim();
    var names = { IMG: "사진", SVG: "아이콘", A: "링크", BUTTON: "버튼", INPUT: "입력칸", SELECT: "선택칸", TEXTAREA: "입력칸", SECTION: "섹션", HEADER: "상단바", FOOTER: "하단", NAV: "메뉴", UL: "목록", LI: "목록 줄", H1: "큰 제목", H2: "제목", H3: "제목", H4: "소제목", H5: "소제목", P: "문장", LABEL: "질문 글자", FORM: "신청서" };
    var tag = el.tagName.toUpperCase();
    var n = names[tag] || (el.classList.contains("btn") ? "버튼" : t ? "글자" : "상자");
    if (tag === "IMG") return n + (el.alt ? " · " + el.alt.slice(0, 24) : "");
    return n + (t ? " · " + t.slice(0, 28) : "");
  }
  function kindOf(el) {
    var tag = el.tagName.toUpperCase();
    if (tag === "IMG") return "image";
    if (tag === "SVG") return "icon";
    if (tag === "INPUT" || tag === "TEXTAREA") return "input";
    if (tag === "SELECT") return "select";
    if (tag === "A" || el.classList.contains("btn")) return "link";
    if (tag === "BUTTON") return "button";
    var hasText = Array.prototype.some.call(el.childNodes, function (c) { return c.nodeType === 3 && c.textContent.trim(); });
    return hasText ? "text" : "box";
  }
  // 같은 자리의 형제 요소(섹션이면 지금 페이지에 보이는 것만 — 다른 페이지 섹션과 자리를 바꾸지 않게)
  function siblingsWithKey(el) {
    var top = el.parentElement === document.body;
    return Array.prototype.filter.call(el.parentElement ? el.parentElement.children : [], function (c) { return c.hasAttribute("data-k") && (!top || c === el || !offPage(c)); });
  }
  function infoOf(el) {
    var k = el.getAttribute("data-k"), cs = getComputedStyle(el), e = state.els[k] || {};
    var path = [], p = el;
    while (p && p !== document.body) { if (p.hasAttribute && p.hasAttribute("data-k")) path.unshift({ key: p.getAttribute("data-k"), label: labelOf(p) }); p = p.parentElement; }
    var sib = siblingsWithKey(el), i = sib.indexOf(el);
    var u = el.tagName.toUpperCase() === "SVG" ? $("use", el) : null;
    return {
      key: k, tag: el.tagName.toLowerCase(), kind: kindOf(el), label: labelOf(el), path: path,
      html: el.innerHTML.length < 6000 ? el.innerHTML : null, text: (el.textContent || "").trim().slice(0, 400),
      attrs: { href: el.getAttribute("href"), src: el.getAttribute("src"), alt: el.getAttribute("alt"), placeholder: el.getAttribute("placeholder"), target: el.getAttribute("target"), required: el.hasAttribute("required") },
      options: el.tagName === "SELECT" ? Array.prototype.map.call(el.options, function (o) { return o.textContent; }) : null,
      icon: u ? (u.getAttribute("href") || "").replace("#", "") : null,
      computed: { fontSize: cs.fontSize, fontWeight: cs.fontWeight, color: cs.color, backgroundColor: cs.backgroundColor, textAlign: cs.textAlign, lineHeight: cs.lineHeight, letterSpacing: cs.letterSpacing, width: Math.round(el.getBoundingClientRect().width) + "px", height: Math.round(el.getBoundingClientRect().height) + "px", opacity: cs.opacity, borderRadius: cs.borderTopLeftRadius, marginTop: cs.marginTop, marginBottom: cs.marginBottom, padding: cs.padding, translate: cs.translate,
        marginLeft: cs.marginLeft, marginRight: cs.marginRight, paddingTop: cs.paddingTop, paddingRight: cs.paddingRight, paddingBottom: cs.paddingBottom, paddingLeft: cs.paddingLeft,
        fontFamily: cs.fontFamily, fontStyle: cs.fontStyle, textDecorationLine: cs.textDecorationLine, display: cs.display, flexDirection: cs.flexDirection, gap: cs.columnGap, justifyContent: cs.justifyContent, alignItems: cs.alignItems,
        gridTemplateColumns: cs.gridTemplateColumns, position: cs.position, zIndex: cs.zIndex, borderTopWidth: cs.borderTopWidth, borderTopStyle: cs.borderTopStyle, borderTopColor: cs.borderTopColor, objectFit: cs.objectFit, overflow: cs.overflow },
      style: e.style || {}, styleM: e.styleM || {}, styleT: e.styleT || {}, styleH: e.styleH || {}, hideOn: e.hideOn || {}, css: e.css || "", anchor: e.anchor || "", cls: e.cls || "",
      id: el.id || "", ownId: !!el.id && el.id !== e.anchor, top: el.parentElement === document.body, global: el.parentElement === document.body && isGlobalTop(el), pg: el.parentElement === document.body ? topPg(el) : null,
      kids: !!$("[data-k]", el),
      hidden: !!e.hidden, edited: !!state.els[k],
      canUp: i > 0, canDown: i >= 0 && i < sib.length - 1, cloned: k.indexOf("c") === 0 || k.indexOf("n") === 0,
    };
  }
  // 🧩 구조 트리 — 번호가 붙은 모든 요소를 안쪽 깊이와 함께(지금 페이지에 안 보이는 섹션은 빼고)
  var treeOn = false;
  function treeOf() {
    var out = [];
    (function walk(node, d) {
      Array.prototype.forEach.call(node.children, function (c) {
        if (c.id === "kp-edit-ui" || /^(SCRIPT|STYLE|TEMPLATE)$/i.test(c.tagName)) return;
        if (node === document.body && c.hasAttribute("data-k") && offPage(c)) return;
        if (c.tagName.toUpperCase() === "SVG" && !c.hasAttribute("data-k")) return;
        if (c.hasAttribute("data-k")) {
          var k = c.getAttribute("data-k"), e = state.els[k] || {};
          out.push({ k: k, l: node === document.body ? secLabel(c) : labelOf(c), d: d, h: !!e.hidden, ed: !!state.els[k] });
          if (c.tagName.toUpperCase() !== "SVG") walk(c, d + 1);
        } else walk(c, d);
      });
    })(document.body, 0);
    return out;
  }
  function secLabel(c) {
      if (c.id === "hdr") return "상단바(메뉴)";
      if (c.tagName === "FOOTER") return "하단(푸터)";
      if (c.classList.contains("dock")) return "오른쪽 떠있는 버튼";
      if (c.classList.contains("modal")) return "안내 창 · " + (($("h3", c) || {}).textContent || "");
      if (c.classList.contains("lightbox")) return "사진 크게 보기 창";
      if (c.classList.contains("skip-link")) return "본문 바로가기";
      if (c.classList.contains("hero")) return "맨 위(첫 화면)";
      if (c.classList.contains("stats")) return "숫자 띠";
      if (c.classList.contains("cta-band")) return "아래 신청 띠";
      var h = $("h1, h2, h3, .eyebrow", c); return (h ? h.textContent : "영역").replace(/\s+/g, " ").trim().slice(0, 34);
  }
  function metaOf() {
    var top = Array.prototype.filter.call(document.body.children, function (c) { return c.hasAttribute("data-k") && !/^(SCRIPT|SVG)$/i.test(c.tagName) && !offPage(c); });
    var allEls = state.els || {};
    return {
      sections: top.map(function (c) { var k = c.getAttribute("data-k"); return { key: k, label: secLabel(c), hidden: !!(allEls[k] && allEls[k].hidden), pg: topPg(c), global: isGlobalTop(c) }; }),
      pages: pageList().map(function (p) { return { slug: p.slug, title: p.title || "", description: p.description || "" }; }),
      viewPage: curPage(),
      // 링크 고를 때 쓰는 "페이지 안 위치" — 지금 페이지에 보이는 섹션의 id · 이름표
      anchors: top.filter(function (c) { return c.id && !isGlobalTop(c); }).map(function (c) { return { id: c.id, label: secLabel(c) }; }),
      tree: treeOn ? treeOf() : null,
      nav: $$("#nav a, .header-cta > a").map(function (a) { var it = a.closest(".gnb-item"), top = it && $(".gnb-top", it); return { key: a.getAttribute("data-k"), text: a.textContent.trim(), href: a.getAttribute("href"), group: !a.closest("#nav") ? "오른쪽 버튼" : (top && top !== a ? top.textContent.trim() + " 속메뉴" : "메뉴") }; }),
      footer: $$(".footer-links > a").map(function (a) { return { key: a.getAttribute("data-k"), text: a.textContent.trim(), href: a.getAttribute("href") }; }),
      form: $$("#inquiryForm > div").filter(function (d) { return !d.classList.contains("inq-sys") && $("input, select, textarea", d); }).map(function (d) {
        var f = $("input, select, textarea", d), l = $("label", d);
        return { key: d.getAttribute("data-k"), labelKey: l && l.getAttribute("data-k"), inputKey: f.getAttribute("data-k"), label: l ? l.textContent.trim() : "", type: f.tagName.toLowerCase(), placeholder: f.getAttribute("placeholder") || "", required: f.hasAttribute("required") || /\*/.test(l ? l.textContent : ""), options: f.tagName === "SELECT" ? Array.prototype.map.call(f.options, function (o) { return o.textContent; }) : null, extra: f.hasAttribute("data-extra") };
      }),
      submit: (function () { var b = $("#inquiryForm .submit-btn"); return b ? { key: b.getAttribute("data-k"), text: b.textContent.trim() } : null; })(),
      images: $$("img[data-k]").map(function (im) { return { key: im.getAttribute("data-k"), src: im.getAttribute("src"), alt: im.getAttribute("alt") || "", hidden: !!(allEls[im.getAttribute("data-k")] && allEls[im.getAttribute("data-k")].hidden) }; }),
      hidden: Object.keys(allEls).filter(function (k) { return allEls[k].hidden; }).map(function (k) { var el = byKey(k); return { key: k, label: el ? labelOf(el) : k }; }),
      icons: $$("svg symbol[id]").map(function (s) { return s.id.replace(/^i-/, ""); }).map(function (n) { return "i-" + n; }),
      title: state.page && state.page.title || (original && original.title) || document.title,
      description: (state.page && state.page.description) || (original && original.desc) || (($('meta[name="description"]') || {}).content || ""),
    };
  }

  // 편집 화면 겉옷(선택 상자·도구줄) — body를 다시 그려도 지워지지 않게 <html> 바로 아래에 둔다
  var EDIT_CSS = '.kp-editing body{cursor:default}.kp-editing a,.kp-editing button{cursor:pointer}' +
    '.kp-editing [contenteditable="true"]{outline:2px dashed #2D5BD8!important;outline-offset:3px;cursor:text!important;background:rgba(45,91,216,.04)}' +
    '.kp-editing .rv{opacity:1!important;transform:none!important}.kp-editing .float-chip{animation:none!important}' +
    '.kp-add-spacer{height:48px}.kp-add-img{max-width:100%;border-radius:16px;display:block}.kp-add-h{font-size:26px;font-weight:900;margin:12px 0}.kp-add-p{font-size:16px;line-height:1.7;margin:8px 0}';
  function buildUi() {
    var st = document.createElement("style"); st.textContent = EDIT_CSS; document.head.appendChild(st);
    var host = document.createElement("div");
    host.id = "kp-edit-ui";
    host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483000;font-family:Pretendard,'Noto Sans KR',system-ui,sans-serif";
    host.innerHTML =
      '<div data-r="hover" style="position:fixed;border:1.5px dashed rgba(45,91,216,.7);border-radius:4px;display:none"></div>' +
      '<div data-r="sel" style="position:fixed;border:2px solid #2D5BD8;border-radius:4px;box-shadow:0 0 0 4px rgba(45,91,216,.15);display:none">' +
        '<div data-r="tag" style="position:absolute;left:-2px;top:-24px;background:#2D5BD8;color:#fff;font-size:11.5px;font-weight:800;padding:3px 8px;border-radius:6px 6px 6px 0;white-space:nowrap;max-width:320px;overflow:hidden;text-overflow:ellipsis"></div>' +
        '<div data-h="e" title="너비 조절" style="pointer-events:auto;position:absolute;right:-7px;top:50%;margin-top:-9px;width:12px;height:18px;border-radius:4px;background:#fff;border:2px solid #2D5BD8;cursor:ew-resize"></div>' +
        '<div data-h="s" title="높이 조절" style="pointer-events:auto;position:absolute;bottom:-7px;left:50%;margin-left:-9px;width:18px;height:12px;border-radius:4px;background:#fff;border:2px solid #2D5BD8;cursor:ns-resize"></div>' +
        '<div data-h="se" title="크기 조절" style="pointer-events:auto;position:absolute;right:-8px;bottom:-8px;width:14px;height:14px;border-radius:50%;background:#2D5BD8;border:2px solid #fff;cursor:nwse-resize"></div>' +
        '<div data-h="move" title="끌어서 옮기기" style="pointer-events:auto;position:absolute;left:-9px;top:-9px;width:18px;height:18px;border-radius:50%;background:#0F1A30;border:2px solid #fff;cursor:move"></div>' +
      '</div>' +
      '<div data-r="bar" style="position:fixed;display:none;pointer-events:auto;background:#0F1A30;border-radius:12px;padding:5px;gap:3px;box-shadow:0 10px 30px rgba(0,0,0,.3);align-items:center"></div>' +
      '<div data-r="fmt" style="position:fixed;display:none;pointer-events:auto;background:#0F1A30;border-radius:12px;padding:5px;gap:3px;box-shadow:0 10px 30px rgba(0,0,0,.3);align-items:center"></div>' +
      '<div data-r="guides" style="position:fixed;inset:0;pointer-events:none"></div>' +
      '<div data-r="tip" style="position:fixed;left:50%;bottom:16px;transform:translateX(-50%);background:rgba(15,26,48,.92);color:#fff;font-size:12.5px;font-weight:700;padding:8px 14px;border-radius:10px;display:none;white-space:nowrap"></div>';
    document.documentElement.appendChild(host);
    ui = { host: host, guides: $('[data-r="guides"]', host), hover: $('[data-r="hover"]', host), sel: $('[data-r="sel"]', host), tag: $('[data-r="tag"]', host), bar: $('[data-r="bar"]', host), fmt: $('[data-r="fmt"]', host), tip: $('[data-r="tip"]', host) };
    var B = function (cmd, label, title) { return '<button data-c="' + cmd + '" title="' + (title || label) + '" style="all:unset;cursor:pointer;color:#fff;font-size:12px;font-weight:800;padding:6px 9px;border-radius:8px;white-space:nowrap">' + label + "</button>"; };
    ui.bar.innerHTML = B("parent", "↖ 상위", "감싸는 요소 고르기 (Esc)") + B("child", "↘ 안쪽", "안에 든 첫 요소 고르기") + B("prev", "◀", "앞 요소 고르기") + B("next", "▶", "다음 요소 고르기") + B("edit", "글 수정", "두 번 눌러도 됩니다") + B("smaller", "가−", "글자 작게") + B("bigger", "가+", "글자 크게") + B("up", "▲", "앞으로(위로) 옮기기") + B("down", "▼", "뒤로(아래로) 옮기기") + B("dup", "복제") + B("hide", "숨기기") + B("del", "삭제");
    ui.bar.addEventListener("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); });
    ui.bar.addEventListener("click", function (e) { var b = e.target.closest("[data-c]"); if (!b || !sel) return; e.stopPropagation(); quick(b.getAttribute("data-c")); });
    $$("[data-h]", host).forEach(function (h) { h.addEventListener("mousedown", startHandle); });
    // 🧩 2026-12-04 글 서식 도구 — 글을 고치는 동안 보인다(고른 글자만 굵게 · 색 · 링크)
    var F = function (c, label, title, st) { return '<button data-f="' + c + '" title="' + title + '" style="all:unset;cursor:pointer;color:#fff;font-size:12.5px;font-weight:800;padding:6px 8px;border-radius:8px;white-space:nowrap;' + (st || "") + '">' + label + "</button>"; };
    var SW = function (col, name) { return '<button data-f="color" data-v="' + col + '" title="글자색 · ' + name + '" style="all:unset;cursor:pointer;width:16px;height:16px;border-radius:50%;margin:0 2px;background:' + col + ';box-shadow:0 0 0 2px rgba(255,255,255,.35)"></button>'; };
    ui.fmt.innerHTML = F("bold", "B", "굵게 (Ctrl+B)") + F("italic", "I", "기울임 (Ctrl+I)", "font-style:italic") + F("underline", "U", "밑줄 (Ctrl+U)", "text-decoration:underline") + F("strikeThrough", "S", "취소선", "text-decoration:line-through") +
      '<span style="width:1px;height:18px;background:rgba(255,255,255,.2);margin:0 3px"></span>' +
      SW("#FFFFFF", "흰색") + SW("#8FB0F0", "하늘") + SW("#4F8BFF", "파랑") + SW("#FFD48A", "노랑") + SW("#2BD17E", "초록") + SW("#FF6B6B", "빨강") + SW("#0B1428", "검정") +
      '<span style="width:1px;height:18px;background:rgba(255,255,255,.2);margin:0 3px"></span>' +
      F("link", "링크", "고른 글자에 링크 걸기") + F("unlink", "링크 빼기", "링크 없애기") + F("clear", "서식 지우기", "고른 글자의 굵게 · 색 등을 없애기") + F("done", "완료", "저장하고 끝내기 (Esc)", "background:#2D5BD8");
    ui.fmt.addEventListener("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); });
    ui.fmt.addEventListener("click", function (e) { var b = e.target.closest("[data-f]"); if (!b || !editingText) return; e.stopPropagation(); fmt(b.getAttribute("data-f"), b.getAttribute("data-v")); });
    ui.bar.addEventListener("mouseover", function (e) { var b = e.target.closest("[data-c]"); $$("[data-c]", ui.bar).forEach(function (x) { x.style.background = x === b ? "rgba(255,255,255,.14)" : "transparent"; }); });
    requestAnimationFrame(loop);
  }
  function tip(msg) { if (!ui) return; ui.tip.textContent = msg; ui.tip.style.display = "block"; clearTimeout(tip.t); tip.t = setTimeout(function () { ui.tip.style.display = "none"; }, 2200); }
  function boxTo(box, el) {
    if (!el || !document.contains(el)) { box.style.display = "none"; return null; }
    var r = el.getBoundingClientRect();
    if (!r.width && !r.height) { box.style.display = "none"; return r; }
    box.style.display = "block"; box.style.left = r.left + "px"; box.style.top = r.top + "px"; box.style.width = r.width + "px"; box.style.height = r.height + "px";
    return r;
  }
  function loop() {
    if (ui && !previewOnly) {
      boxTo(ui.hover, hoverEl && hoverEl !== sel ? hoverEl : null);
      var r = boxTo(ui.sel, sel);
      if (r && sel && !editingText) {
        ui.bar.style.display = "flex";
        var bw = ui.bar.offsetWidth, bh = ui.bar.offsetHeight;
        var top = r.top - bh - 30; if (top < 6) top = r.bottom + 12; if (top > innerHeight - bh - 6) top = Math.max(6, r.top + 6);
        var left = Math.min(Math.max(6, r.left), innerWidth - bw - 6);
        ui.bar.style.top = top + "px"; ui.bar.style.left = left + "px";
      } else ui.bar.style.display = "none";
      if (editingText && document.contains(editingText)) {
        var er = editingText.getBoundingClientRect();
        ui.fmt.style.display = "flex";
        var fw = ui.fmt.offsetWidth, fh = ui.fmt.offsetHeight;
        var ft = er.top - fh - 10; if (ft < 6) ft = Math.min(innerHeight - fh - 6, er.bottom + 10);
        ui.fmt.style.top = ft + "px"; ui.fmt.style.left = Math.min(Math.max(6, er.left), innerWidth - fw - 6) + "px";
      } else ui.fmt.style.display = "none";
      ui.tag.style.top = (r && r.top < 26) ? (r.height + 4) + "px" : "-24px";
    } else if (ui) { ui.hover.style.display = ui.sel.style.display = ui.bar.style.display = ui.fmt.style.display = "none"; }
    requestAnimationFrame(loop);
  }
  function keyed(t) { while (t && t !== document.body && t.nodeType === 1) { if (t.hasAttribute("data-k")) return t; t = t.parentElement; } return null; }
  function select(el, quiet) {
    if (editingText && editingText !== el) finishText(true);
    sel = el || null;
    if (ui) ui.tag.textContent = sel ? labelOf(sel) : "";
    if (sel && !quiet) post("kp:select", { info: infoOf(sel) });
    else if (sel) post("kp:select", { info: infoOf(sel), quiet: true });
    else post("kp:select", { info: null });
  }

  // 글 고치기
  function startText(el) {
    if (!el || el.tagName === "IMG" || el.tagName === "SVG" || /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) { tip("사진·입력칸은 왼쪽 속성 창에서 바꿉니다"); return; }
    editingText = el; el.setAttribute("contenteditable", "true"); el.focus();
    try { var rg = document.createRange(); rg.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(rg); } catch (e) { /* 무시 */ }
    tip("글을 고친 뒤 바깥을 누르거나 Esc를 누르면 저장됩니다 · Shift+Enter 줄바꿈");
  }
  var fmtBusy = false;
  function fmt(c, v) {
    var ex = function (name, val, css) { try { document.execCommand("styleWithCSS", false, !!css); document.execCommand(name, false, val); } catch (e) { /* 지원 안 하면 무시 */ } };
    if (c === "done") { finishText(true); return; }
    if (c === "color") { ex("foreColor", v, true); return; }
    if (c === "clear") { ex("removeFormat"); ex("unlink"); return; }
    if (c === "unlink") { ex("unlink"); return; }
    if (c === "link") {
      var s0 = getSelection(), rg = s0.rangeCount ? s0.getRangeAt(0).cloneRange() : null;
      if (!rg || rg.collapsed) { tip("먼저 링크를 걸 글자를 끌어서 고르세요"); return; }
      fmtBusy = true;
      var url = window.prompt("이동할 주소 (예: #inquiry-form · https://… · ?p=페이지주소)", "#inquiry-form");
      fmtBusy = false;
      if (editingText) editingText.focus();
      s0.removeAllRanges(); s0.addRange(rg);
      if (url && !/^\s*javascript/i.test(url)) ex("createLink", url.trim());
      return;
    }
    ex(c);
  }
  function finishText(save) {
    var el = editingText; if (!el) return;
    editingText = null; el.removeAttribute("contenteditable");
    if (!save) { render(state); return; }
    var k = el.getAttribute("data-k");
    var html = sanitize(el.innerHTML);
    var before = (state.els[k] && state.els[k].html);
    E(k).html = html; tidy(k);
    if (before !== html) commit("글 수정");
  }

  // 📐 2026-11-15 맞춤 안내선(스마트 가이드) — 옮기거나 크기를 바꿀 때 화면 가운데 · 섹션 가운데 · 내용 양쪽 끝 ·
  //  같은 섹션 안 다른 글/사진의 왼쪽 · 가운데 · 오른쪽 · 위 · 가운데 · 아래에 6px 안으로 오면 착 붙고 분홍 선이 보인다.
  //  Alt를 누르고 끌면 붙지 않는다(자유 이동) · Shift는 예전처럼 10px 단위
  var SNAP = 6, GUIDE = "#FF3D7F";
  function sectionOf(el) { var t = el; while (t && t.parentElement && t.parentElement !== document.body) t = t.parentElement; return t && t !== document.body ? t : null; }
  function snapTargets(el) {
    var sec = sectionOf(el), xs = [], ys = [];
    // p: 우선순위 — 가운데 선은 3px 더 가까운 것처럼 본다(가까이 있으면 다른 요소 모서리보다 가운데에 먼저 붙게)
    var add = function (arr, v, r, label, p) { arr.push({ v: v, r: r, label: label || "", p: p || 0 }); };
    var vw = document.documentElement.clientWidth;
    add(xs, vw / 2, { top: 0, bottom: innerHeight, left: vw / 2, right: vw / 2 }, "화면 가운데", 3);
    if (sec) {
      var sr = sec.getBoundingClientRect();
      add(xs, sr.left + sr.width / 2, sr, "섹션 가운데", 3);
      var wrap = $(".wrap", sec);
      if (wrap) {
        var wr = wrap.getBoundingClientRect(), cs = getComputedStyle(wrap);
        add(xs, wr.left + (parseFloat(cs.paddingLeft) || 0), wr, "내용 왼쪽 끝");
        add(xs, wr.right - (parseFloat(cs.paddingRight) || 0), wr, "내용 오른쪽 끝");
      }
      $$("[data-k]", sec).forEach(function (o) {
        if (o === el || o.contains(el) || el.contains(o)) return;
        var r = o.getBoundingClientRect();
        if (r.width < 8 || r.height < 8 || r.bottom < -200 || r.top > innerHeight + 200) return;
        add(xs, r.left, r, "왼쪽 맞춤"); add(xs, r.left + r.width / 2, r, "가운데 맞춤"); add(xs, r.right, r, "오른쪽 맞춤");
        add(ys, r.top, r, "위 맞춤"); add(ys, r.top + r.height / 2, r, "높이 가운데"); add(ys, r.bottom, r, "아래 맞춤");
      });
    }
    return { xs: xs, ys: ys };
  }
  // 움직이는 상자의 기준선들과 가장 가까운 목표 — 6px 안이면 { d: 더 옮길 양, hits: [...] }
  function bestSnap(lines, targets) {
    var best = null;
    lines.forEach(function (l) {
      targets.forEach(function (t) {
        var d = t.v - l, ad = Math.abs(d), sc = ad - t.p;
        if (ad > SNAP) return;
        if (!best || sc < best.sc - 0.5) best = { d: d, sc: sc, hits: [t] };
        else if (Math.abs(sc - best.sc) <= 0.5 && Math.abs(d - best.d) <= 0.5) best.hits.push(t);
      });
    });
    return best;
  }
  function drawGuides(list) {
    if (!ui || !ui.guides) return;
    var html = "";
    list.forEach(function (g) {
      var line = g.dir === "v"
        ? "left:" + (Math.round(g.at) - 1) + "px;top:" + g.a + "px;height:" + Math.max(2, g.b - g.a) + "px;width:2px"
        : "top:" + (Math.round(g.at) - 1) + "px;left:" + g.a + "px;width:" + Math.max(2, g.b - g.a) + "px;height:2px";
      html += '<div style="position:fixed;' + line + ";background:" + GUIDE + ';box-shadow:0 0 6px rgba(255,61,127,.75)"></div>';
      if (g.label) {
        var pos = g.dir === "v" ? "left:" + (g.at + 6) + "px;top:" + Math.max(4, g.a + 4) + "px" : "left:" + g.a + "px;top:" + (g.at + 6) + "px";
        html += '<div style="position:fixed;' + pos + ";background:" + GUIDE + ';color:#fff;font-size:11px;font-weight:800;padding:2px 6px;border-radius:5px;white-space:nowrap">' + g.label + "</div>";
      }
    });
    ui.guides.innerHTML = html;
  }
  function guidesFor(hitsX, hitsY, box) {
    var out = [], seen = {};
    (hitsX || []).forEach(function (t) {
      var key = "v" + Math.round(t.v); if (seen[key]) return; seen[key] = 1;
      out.push({ dir: "v", at: t.v, a: Math.min(box.top, t.r.top), b: Math.max(box.bottom, t.r.bottom), label: t.label });
    });
    (hitsY || []).forEach(function (t) {
      var key = "h" + Math.round(t.v); if (seen[key]) return; seen[key] = 1;
      out.push({ dir: "h", at: t.v, a: Math.min(box.left, t.r.left), b: Math.max(box.right, t.r.right), label: t.label });
    });
    return out;
  }
  // 끈 만큼(dx, dy) → 안내선에 맞춘 dx, dy (+ 안내선 그리기)
  function snapDrag(d, dx, dy, ev) {
    if (ev.altKey || ev.shiftKey || !d.r0) { drawGuides([]); return [dx, dy]; }
    if (!d.targets) d.targets = snapTargets(d.el);
    var r = d.r0, box, hx = null, hy = null;
    if (d.mode === "move") {
      var L = r.left + dx, T = r.top + dy;
      hx = bestSnap([L, L + r.width / 2, L + r.width], d.targets.xs);
      hy = bestSnap([T, T + r.height / 2, T + r.height], d.targets.ys);
      if (hx) dx += hx.d;
      if (hy) dy += hy.d;
      box = { left: r.left + dx, right: r.right + dx, top: r.top + dy, bottom: r.bottom + dy };
    } else {
      if (d.mode === "e" || d.mode === "se") { hx = bestSnap([r.right + dx], d.targets.xs.filter(function (t) { return t.v > r.left + 20; })); if (hx) dx += hx.d; }
      if (d.mode === "s" || d.mode === "se") { hy = bestSnap([r.bottom + dy], d.targets.ys.filter(function (t) { return t.v > r.top + 10; })); if (hy) dy += hy.d; }
      box = { left: r.left, right: r.right + dx, top: r.top, bottom: r.bottom + dy };
    }
    drawGuides(guidesFor(hx && hx.hits, hy && hy.hits, box));
    return [dx, dy];
  }

  // 끌어서 옮기기 · 크기 조절
  var drag = null;
  function parseTranslate(el) {
    var e = state.els[el.getAttribute("data-k")] || {}, s = e[autoBag()] || {}; // 태블릿 · 모바일에서는 "모든 화면"에서 옮긴 값이 풀리므로 0에서 시작
    var t = (s.translate || "0px 0px").split(/\s+/);
    return [parseFloat(t[0]) || 0, parseFloat(t[1] || 0) || 0];
  }
  var mobileView = function () { return innerWidth <= MOBILE_MAX; };
  // 🧩 끌기 · 방향키로 옮긴 값을 어디에 저장할지 — 관리자센터에서 고른 "모든 화면 / 태블릿만 / 모바일만"을 따른다
  var bagMode = "";
  function autoBag() { return bagMode || (mobileView() ? "styleM" : "style"); }
  function styleBag(k) { var e = E(k); var f = autoBag(); e[f] = e[f] || {}; return e[f]; }
  function bagName(m) { return /^style[MTH]?$/.test(m.bag || "") ? m.bag : m.mobile ? "styleM" : "style"; }
  function startHandle(ev) {
    if (!sel) return; ev.preventDefault(); ev.stopPropagation();
    var h = ev.currentTarget.getAttribute("data-h");
    var r = sel.getBoundingClientRect();
    drag = { mode: h, x: ev.clientX, y: ev.clientY, w: r.width, h: r.height, t: parseTranslate(sel), el: sel, moved: false, r0: r };
  }
  document.addEventListener("mousemove", function (ev) {
    if (!ED || previewOnly) return;
    if (drag) {
      var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      drag.moved = true;
      if (ev.shiftKey) { dx = Math.round(dx / 10) * 10; dy = Math.round(dy / 10) * 10; }
      var sn = snapDrag(drag, dx, dy, ev); dx = sn[0]; dy = sn[1]; drag.last = sn; // 📐 맞춤 안내선
      var el = drag.el;
      if (drag.mode === "move") el.style.setProperty("translate", (drag.t[0] + dx) + "px " + (drag.t[1] + dy) + "px", "important");
      if (drag.mode === "e" || drag.mode === "se") { el.style.setProperty("width", Math.max(20, drag.w + dx) + "px", "important"); el.style.setProperty("max-width", "none", "important"); }
      if (drag.mode === "s" || (drag.mode === "se" && el.tagName !== "IMG")) el.style.setProperty("height", Math.max(10, drag.h + dy) + "px", "important");
      if (drag.mode === "se" && el.tagName === "IMG") el.style.setProperty("height", "auto", "important");
      ev.preventDefault();
      return;
    }
    var t = keyed(ev.target); hoverEl = t;
  }, true);
  document.addEventListener("mouseup", function (ev) {
    if (!drag) return;
    var d = drag; drag = null; drawGuides([]);
    if (!d.moved) { if (d.mode === "pending") return; return; }
    var k = d.el.getAttribute("data-k"), bag = styleBag(k);
    var dx = ev.clientX - d.x, dy = ev.clientY - d.y;
    if (ev.shiftKey) { dx = Math.round(dx / 10) * 10; dy = Math.round(dy / 10) * 10; }
    if (d.last) { dx = d.last[0]; dy = d.last[1]; } // 📐 안내선에 붙은 자리 그대로
    if (d.mode === "move") bag.translate = Math.round(d.t[0] + dx) + "px " + Math.round(d.t[1] + dy) + "px";
    if (d.mode === "e" || d.mode === "se") { bag.width = Math.round(Math.max(20, d.w + dx)) + "px"; bag.maxWidth = "none"; }
    if (d.mode === "s" || (d.mode === "se" && d.el.tagName !== "IMG")) bag.height = Math.round(Math.max(10, d.h + dy)) + "px";
    if (d.mode === "se" && d.el.tagName === "IMG") bag.height = "auto";
    tidy(k);
    commit(d.mode === "move" ? "위치 이동" : "크기 조절");
  }, true);

  // 고른 요소를 그대로 끌어도 옮겨지게(4px 이상 움직이면 이동으로 본다)
  document.addEventListener("mousedown", function (ev) {
    if (!ED || previewOnly || editingText || ev.button !== 0) return;
    if (ui && ui.host.contains(ev.target)) return;
    var t = keyed(ev.target);
    if (t && sel && t === sel && !/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) {
      var r = sel.getBoundingClientRect();
      drag = { mode: "move", x: ev.clientX, y: ev.clientY, w: r.width, h: r.height, t: parseTranslate(sel), el: sel, moved: false, r0: r };
      ev.preventDefault();
    }
  }, true);

  document.addEventListener("click", function (ev) {
    if (!ED) return;
    if (ui && ui.host.contains(ev.target)) return;
    var a = ev.target.closest("a"), sub = ev.target.closest('button[type="submit"], .submit-btn');
    if (previewOnly) {
      // 미리보기: 페이지 안 이동(#)만 허용 — 다른 주소로 나가지 않게
      if (a) {
        var h = a.getAttribute("href") || "";
        // 🧩 페이지 사이 이동(?p=주소 · ./)은 미리보기 안에서 그 페이지로 바꿔 보여 준다
        var pm = h.match(/^(?:\.\/|\/)?(?:index\.html)?\?p=([a-z0-9-]+)/i);
        if (pm || /^(\.\/|\/|\.\/index\.html|index\.html)(#.*)?$/.test(h)) { ev.preventDefault(); cmd({ cmd: "viewPage", page: pm ? pm[1] : "" }); var hs = h.split("#")[1]; if (hs) setTimeout(function () { var t = document.getElementById(hs); if (t) t.scrollIntoView(); }, 50); return; }
        if (h.charAt(0) === "#") { var tg = document.getElementById(h.slice(1)); if (!tg || tg.offsetParent === null) { if (curPage()) { ev.preventDefault(); cmd({ cmd: "viewPage", page: "" }); setTimeout(function () { var t2 = document.getElementById(h.slice(1)); if (t2) t2.scrollIntoView(); }, 50); } } return; }
        ev.preventDefault(); tip("미리보기에서는 바깥 링크로 이동하지 않습니다 · " + h); }
      if (sub) ev.preventDefault();
      return;
    }
    if (editingText && editingText.contains(ev.target)) return;
    if (editingText) finishText(true);
    if (a || sub) ev.preventDefault();
    var t = keyed(ev.target);
    if (t) select(t);
  }, true);
  document.addEventListener("dblclick", function (ev) {
    if (!ED || previewOnly) return;
    var t = keyed(ev.target); if (!t) return;
    ev.preventDefault(); select(t, true); startText(t);
  }, true);
  document.addEventListener("keydown", function (ev) {
    if (!ED || previewOnly) return;
    var mod = ev.ctrlKey || ev.metaKey;
    if (editingText) {
      if (ev.key === "Escape") { ev.preventDefault(); finishText(true); }
      else if (ev.key === "Enter" && !ev.shiftKey && /^(H\d|A|BUTTON|LABEL|SPAN|B|SMALL|SUMMARY)$/.test(editingText.tagName)) { ev.preventDefault(); finishText(true); }
      return;
    }
    if (mod && (ev.key === "z" || ev.key === "Z")) { ev.preventDefault(); post(ev.shiftKey ? "kp:redo" : "kp:undo"); return; }
    if (mod && (ev.key === "y" || ev.key === "Y")) { ev.preventDefault(); post("kp:redo"); return; }
    if (mod && (ev.key === "s" || ev.key === "S")) { ev.preventDefault(); post("kp:save"); return; }
    if (!sel) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName || "") && document.activeElement !== sel) return;
    if (mod && (ev.key === "d" || ev.key === "D")) { ev.preventDefault(); quick("dup"); return; }
    if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); quick("hide"); return; }
    if (ev.key === "Escape") { ev.preventDefault(); quick("parent"); return; }
    if (ev.key === "Enter" || ev.key === "F2") { ev.preventDefault(); startText(sel); return; }
    var arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[ev.key]) {
      ev.preventDefault();
      var step = ev.shiftKey ? 10 : 1, k = sel.getAttribute("data-k"), t = parseTranslate(sel);
      styleBag(k).translate = (t[0] + arrows[ev.key][0] * step) + "px " + (t[1] + arrows[ev.key][1] * step) + "px";
      clearTimeout(keydownT); render(state); select(byKey(k), true);
      keydownT = setTimeout(function () { post("kp:change", { state: clone(state), label: "위치 이동" }); }, 350);
    }
  }, true);
  var keydownT = null;
  // 사진 위에 파일을 끌어다 놓으면 바로 교체(부모 창이 올려서 주소를 돌려준다)
  document.addEventListener("dragover", function (ev) { if (ED && !previewOnly && ev.target.closest && ev.target.closest("img[data-k]")) ev.preventDefault(); });
  document.addEventListener("drop", function (ev) {
    if (!ED || previewOnly) return;
    var im = ev.target.closest && ev.target.closest("img[data-k]");
    var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (!im || !f || !/^image\//.test(f.type)) return;
    ev.preventDefault(); select(im); post("kp:upload", { key: im.getAttribute("data-k"), file: f }); tip("사진을 올리는 중…");
  });

  function quick(c) {
    if (!sel) return;
    var k = sel.getAttribute("data-k");
    if (c === "parent") { var p = keyed(sel.parentElement); if (p) select(p); return; }
    if (c === "child" || c === "prev" || c === "next") { cmd({ cmd: "nav", dir: c }); return; }
    if (c === "edit") { startText(sel); return; }
    if (c === "bigger" || c === "smaller") {
      var bag = styleBag(k), cur = parseFloat(bag.fontSize || getComputedStyle(sel).fontSize) || 16;
      bag.fontSize = Math.max(8, Math.round(cur + (c === "bigger" ? 2 : -2))) + "px"; tidy(k); commit("글자 크기"); return;
    }
    if (c === "up" || c === "down") cmd({ cmd: "move", key: k, dir: c });
    if (c === "dup") cmd({ cmd: "duplicate", key: k });
    if (c === "hide") cmd({ cmd: "hide", key: k, hidden: true });
    if (c === "del") cmd({ cmd: "remove", key: k });
  }

  // 부모 창 명령
  function cmd(m) {
    var k = m.key, el = k ? byKey(k) : sel;
    switch (m.cmd) {
      case "select": var t = byKey(k); if (t) { if (/^(SECTION|HEADER|FOOTER)$/.test(t.tagName) || m.scroll) t.scrollIntoView({ behavior: "smooth", block: "center" }); select(t); } return;
      case "deselect": select(null); return;
      case "setStyle": { var bn = bagName(m), bag = E(k)[bn] = E(k)[bn] || {}; bag[m.prop] = m.value; tidy(k); commit("스타일"); return; }
      case "setStyles": { var bn2 = bagName(m); E(k)[bn2] = Object.assign(E(k)[bn2] || {}, m.values || {}); tidy(k); commit(m.label || "스타일"); return; }
      case "clearStyle": { var e0 = E(k); if (m.bag) delete e0[m.bag]; else { delete e0.style; delete e0.styleM; delete e0.styleT; delete e0.styleH; } tidy(k); commit("스타일 초기화"); return; }
      // 🧩 2026-12-04 세부 편집
      case "pasteStyle": { var e1 = E(k); ["style", "styleT", "styleM", "styleH"].forEach(function (b) { if (m.styles && m.styles[b]) e1[b] = clone(m.styles[b]); else delete e1[b]; }); if (m.styles && m.styles.css) e1.css = m.styles.css; tidy(k); commit("스타일 붙여넣기"); return; }
      case "setField": { if (!/^(css|anchor|cls|pg)$/.test(m.name)) return; E(k)[m.name] = m.value; tidy(k); commit(m.label || "설정"); return; }
      case "setHideOn": { var ho = E(k).hideOn = E(k).hideOn || {}; ho[m.device] = !!m.on; tidy(k); commit("기기별 숨기기"); return; }
      case "bag": bagMode = /^style[MT]?$/.test(m.bag || "") ? m.bag : ""; return;
      case "tree": treeOn = !!m.on; post("kp:meta", { meta: metaOf() }); return;
      case "nav": {
        if (!sel) return;
        var to = null;
        if (m.dir === "parent") to = keyed(sel.parentElement);
        else if (m.dir === "child") to = $("[data-k]", sel);
        else { var sb = siblingsWithKey(sel), si = sb.indexOf(sel); to = sb[si + (m.dir === "prev" ? -1 : 1)]; }
        if (to) { to.scrollIntoView({ behavior: "smooth", block: "nearest" }); select(to); } else tip("더 갈 곳이 없습니다");
        return;
      }
      case "viewPage": viewPage = m.page || ""; select(null); render(state); window.scrollTo(0, 0); post("kp:meta", { meta: metaOf() }); return;
      case "addPage": {
        var slug = String(m.slug || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
        if (!slug || pageList().some(function (x) { return x.slug === slug; })) { tip("이미 있는 주소이거나 주소가 비어 있습니다"); return; }
        state.pages = pageList().concat([{ slug: slug, title: m.title || "새 페이지", description: m.description || "" }]);
        // 첫 섹션: 페이지 제목 섹션 — 하단(푸터) 바로 앞에 넣는다
        var foot = $("body > footer[data-k]") || $("body > .cta-band[data-k]");
        var nk3 = newKey("n");
        if (foot) state.ops.push({ op: "add", kind: "section-pagehero", key: nk3, ref: foot.getAttribute("data-k"), pos: "before" });
        E(nk3).pg = slug;
        E(nk3 + ".t").html = sanitize(String(m.title || "새 페이지").replace(/</g, "&lt;"));
        viewPage = slug; select(null); render(state); window.scrollTo(0, 0);
        post("kp:change", { state: clone(state), label: "페이지 만들기" }); post("kp:meta", { meta: metaOf() }); return;
      }
      case "setPageInfo": state.pages = pageList().map(function (x) { return x.slug === m.slug ? Object.assign({}, x, m.info || {}) : x; }); commit("페이지 정보"); return;
      case "delPage": {
        var ds = m.slug;
        state.pages = pageList().filter(function (x) { return x.slug !== ds; });
        // 그 페이지에만 있던 섹션: 새로 넣은 것은 지우고, 원래 섹션은 첫 페이지로 돌려놓는다
        Object.keys(state.els).forEach(function (x) {
          if (!state.els[x] || state.els[x].pg !== ds) return;
          var isNew = state.ops.some(function (o) { return o.key === x && (o.op === "clone" || o.op === "add"); });
          if (isNew) { state.ops = state.ops.filter(function (o) { return o.key !== x && o.ref !== x; }); Object.keys(state.els).forEach(function (y) { if (y === x || y.indexOf(x + ".") === 0) delete state.els[y]; }); }
          else { delete state.els[x].pg; tidy(x); }
        });
        if (viewPage === ds) viewPage = "";
        sel = null; commit("페이지 삭제", false); post("kp:select", { info: null }); return;
      }
      case "setAttr": { var at = E(k).attrs = E(k).attrs || {}; at[m.name] = m.value; tidy(k); commit(m.label || "속성"); return; }
      case "setHtml": E(k).html = sanitize(m.html); tidy(k); commit("글 수정"); return;
      case "setText": { var tmp = document.createElement("div"); tmp.textContent = m.text; E(k).html = tmp.innerHTML.replace(/\n/g, "<br>"); tidy(k); commit("글 수정"); return; }
      case "setOptions": E(k).options = (m.options || []).filter(function (s) { return String(s).trim(); }); tidy(k); commit("선택 항목"); return;
      case "setIcon": E(k).icon = m.icon; tidy(k); commit("아이콘"); return;
      case "hide": E(k).hidden = !!m.hidden; tidy(k); if (m.hidden && sel && sel.getAttribute("data-k") === k) sel = null; commit(m.hidden ? "숨기기" : "다시 보이기", !m.hidden); if (m.hidden) post("kp:select", { info: null }); return;
      case "remove": {
        var isNew = /^[cn]/.test(k) && state.ops.some(function (o) { return o.key === k && (o.op === "clone" || o.op === "add"); });
        if (isNew) { state.ops = state.ops.filter(function (o) { return o.key !== k && o.ref !== k; }); Object.keys(state.els).forEach(function (x) { if (x === k || x.indexOf(k + ".") === 0) delete state.els[x]; }); }
        else E(k).hidden = true;
        sel = null; commit("삭제", false); post("kp:select", { info: null }); return;
      }
      case "resetEl": Object.keys(state.els).forEach(function (x) { if (x === k) delete state.els[x]; }); commit("원래대로"); return;
      case "duplicate": { if (!el) return; var nk = newKey("c"); state.ops.push({ op: "clone", src: k, key: nk }); copyEdits(k, nk); render(state); var c = byKey(nk); select(c); post("kp:change", { state: clone(state), label: "복제" }); return; }
      case "move": {
        if (!el) return;
        var sib = siblingsWithKey(el), i = sib.indexOf(el), ref = m.dir === "up" ? sib[i - 1] : sib[i + 1];
        if (!ref) { tip("더 옮길 수 없습니다"); return; }
        state.ops.push({ op: "move", key: k, ref: ref.getAttribute("data-k"), pos: m.dir === "up" ? "before" : "after" });
        commit("순서 이동"); var mv = byKey(k); if (mv) mv.scrollIntoView({ behavior: "smooth", block: "nearest" }); return;
      }
      case "copyToPage": { // 섹션을 복사해서 다른 페이지에 넣기
        if (!el) return; var ck = newKey("c"); state.ops.push({ op: "clone", src: k, key: ck }); copyEdits(k, ck);
        E(ck).pg = m.page || ""; delete E(ck).hidden; tidy(ck); commit("다른 페이지로 복사", false); tip("복사했습니다 · 그 페이지를 열어 확인하세요"); return;
      }
      case "moveTo": state.ops.push({ op: "move", key: k, ref: m.ref, pos: m.pos || "after" }); commit("순서 이동"); return;
      case "add": {
        var target = m.ref ? byKey(m.ref) : sel;
        var nk2 = newKey("n"), kind = m.kind, pos = m.pos || "after", ref2 = target;
        if (/^section/.test(kind)) {
          ref2 = target; while (ref2 && ref2.parentElement !== document.body) ref2 = ref2.parentElement;
          // 다른 페이지 섹션이나 상단바 · 하단 · 안내 창을 골랐으면 → 지금 페이지 맨 끝에
          if (ref2 && (offPage(ref2) || isGlobalTop(ref2))) ref2 = null;
          if (!ref2) { // 고른 곳이 없으면 지금 페이지의 마지막 섹션 뒤
            var vis = Array.prototype.filter.call(document.body.children, function (c) { return c.hasAttribute("data-k") && !isGlobalTop(c) && !offPage(c); });
            ref2 = vis[vis.length - 1] || $("body > footer[data-k]"); pos = vis.length ? "after" : "before";
          }
        } else if (!/^field/.test(kind) && kind !== "nav-link" && target && target.parentElement === document.body && !isGlobalTop(target) && pos === "after") {
          // 섹션을 고르고 요소를 넣으면 그 섹션 안(내용 칸 맨 끝)에 넣는다
          ref2 = $(":scope > .wrap", target) || target; pos = "inside";
        }
        if (/^field/.test(kind)) { var fs = $$("#inquiryForm > div").filter(function (d) { return !d.classList.contains("inq-sys") && $("input, select, textarea", d); }); ref2 = fs[fs.length - 1]; pos = "after"; }
        if (kind === "nav-link") { var nl = $$("#nav .gnb-sub a"); ref2 = nl[nl.length - 1]; pos = "after"; }
        if (!ref2) { tip("먼저 넣을 위치의 요소를 고르세요"); return; }
        state.ops.push({ op: "add", kind: kind, key: nk2, ref: ref2.getAttribute("data-k"), pos: pos });
        if (/^section/.test(kind) && curPage()) E(nk2).pg = curPage(); // 새 페이지를 보며 넣은 섹션은 그 페이지에
        if (kind === "nav-link" && m.href) { E(nk2).attrs = { href: m.href }; if (m.text) E(nk2).html = sanitize(String(m.text).replace(/</g, "&lt;")); }
        render(state); var added = byKey(nk2); if (added) { added.scrollIntoView({ behavior: "smooth", block: "center" }); select(added); }
        post("kp:change", { state: clone(state), label: "추가" }); return;
      }
      case "replaceText": {
        var n = 0, find = m.find; if (!find) return;
        $$("[data-k]").forEach(function (x) {
          if (x.closest("#kp-edit-ui") || /^(SCRIPT|STYLE)$/.test(x.tagName)) return;
          var own = Array.prototype.some.call(x.childNodes, function (c) { return c.nodeType === 3 && c.textContent.indexOf(find) >= 0; });
          if (!own) return;
          var kk = x.getAttribute("data-k");
          Array.prototype.forEach.call(x.childNodes, function (c) { if (c.nodeType === 3) c.textContent = c.textContent.split(find).join(m.replace); });
          E(kk).html = sanitize(x.innerHTML); n++;
        });
        if (n) commit("찾아 바꾸기 " + n + "곳"); post("kp:replaced", { count: n }); return;
      }
      case "setPage": state.page = Object.assign({}, state.page || {}, m.page || {}); Object.keys(state.page).forEach(function (p) { if (state.page[p] === "" || state.page[p] == null) delete state.page[p]; }); commit("페이지 설정"); return;
      case "load": render(m.state || emptyState()); if (m.keepKey && byKey(m.keepKey)) select(byKey(m.keepKey), true); else post("kp:select", { info: null }); post("kp:meta", { meta: metaOf() }); return;
      case "preview": previewOnly = !!m.on; document.documentElement.classList.toggle("kp-editing", !previewOnly); if (previewOnly) { select(null); finishText(true); } if (window.kpPageInit) window.kpPageInit(); return;
      case "flush": if (editingText) finishText(true); post("kp:flushed", { state: clone(state) }); return;
      case "scrollTop": window.scrollTo({ top: 0, behavior: "smooth" }); return;
    }
  }
  function copyEdits(from, to) {
    Object.keys(state.els).forEach(function (x) {
      if (x === from) state.els[to] = clone(state.els[x]);
      else if (x.indexOf(from + ".") === 0 || /^e\d+$/.test(x)) {
        var el = byKey(x), src = byKey(from);
        if (el && src && src.contains(el) && el !== src) state.els[to + "." + x] = clone(state.els[x]);
      }
    });
  }
  function afterRenderEdit() {
    if (sel && !document.contains(sel)) sel = null;
    clearTimeout(afterRenderEdit.t);
    afterRenderEdit.t = setTimeout(function () { post("kp:meta", { meta: metaOf() }); }, 60);
  }

  function bootEdit() {
    document.documentElement.classList.add("kp-editing");
    pristine = document.body.innerHTML;
    state = emptyState();
    buildUi();
    reveal();
    window.addEventListener("message", function (ev) {
      var m = ev.data; if (!m || typeof m !== "object" || m.t !== "kp:cmd") return;
      parentOrigin = ev.origin && ev.origin !== "null" ? ev.origin : "*";
      cmd(m);
    });
    // 글을 고치던 중에 바깥(관리자센터 쪽 버튼 등)을 누르면 그때까지 쓴 글을 바로 저장
    window.addEventListener("blur", function () { if (editingText && !fmtBusy) finishText(true); });
    document.addEventListener("focusout", function (ev) { if (editingText && ev.target === editingText) setTimeout(function () { if (editingText && document.activeElement !== editingText) if (!fmtBusy) finishText(true); }, 0); });
    if (window.kpPageInit) window.kpPageInit();
    post("kp:ready", { meta: metaOf() });
  }

  function boot() { if (ED) bootEdit(); else bootLive(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
