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
   🧱 2026-12-05 쉽게 고치기 확장
     ops  += {op:"swap", a, b}(두 요소 자리 바꾸기) · {op:"group", key, items:[..]}(묶기) · {op:"ungroup", key}(묶음 풀기) ·
             {op:"add", ..., p:{..}}(틀에 넘기는 값 — 새 상단 메뉴의 주소 등)
     els[k] += anim:{in, dur, delay, loop, ldur}(나타나기 · 반복 효과) · emoji(아이콘 자리에 이모지)
     섹션에는 render 때 data-page(어느 상단 메뉴 화면인지)를 원래 순서대로 박아 둔다 → 옮겨도 화면이 바뀌지 않는다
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
  function tpl(kind, k, p) {
    p = p || {};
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
      // 🧱 2026-12-05 새 상단 메뉴(속메뉴 칸은 비어 있다 — 속메뉴를 만들면 그 안에 들어간다)
      case "nav-menu": { var sl = String(p.slug || "menu").replace(/[^a-z0-9-]/gi, "").slice(0, 30) || "menu"; return "<div" + K() + ' class="gnb-item" data-menu="' + sl + '"><a' + K("t") + ' class="gnb-top" href="#' + sl + '">새 메뉴</a><div' + K("s") + ' class="gnb-sub"></div></div>'; }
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
          var n = fromHtml(tpl(o.kind, o.key, o.p)); place(n, byKey(o.ref), o.pos);
        } else if (o.op === "move") {
          var el = byKey(o.key), ref = byKey(o.ref); if (el && ref && !el.contains(ref)) place(el, ref, o.pos);
        } else if (o.op === "swap") { // 🧱 두 요소 자리 바꾸기
          var A = byKey(o.a), B = byKey(o.b);
          if (A && B && A !== B && !A.contains(B) && !B.contains(A)) {
            var mk = document.createComment("");
            A.parentNode.insertBefore(mk, A); B.parentNode.insertBefore(A, B); mk.parentNode.insertBefore(B, mk); mk.remove();
          }
        } else if (o.op === "group") { // 🧱 여러 요소를 한 묶음(상자)으로
          var its = (o.items || []).map(byKey).filter(Boolean);
          its = its.filter(function (x) { return !its.some(function (y) { return y !== x && y.contains(x); }); });
          if (its.length < 2) return;
          its.sort(function (a, b) { return a.compareDocumentPosition(b) & 4 ? -1 : 1; });
          var g = document.createElement("div"); g.setAttribute("data-k", o.key); g.className = "kp-group";
          its[0].parentNode.insertBefore(g, its[0]); its.forEach(function (x) { g.appendChild(x); });
        } else if (o.op === "ungroup") {
          var gg = byKey(o.key); if (!gg || !gg.parentNode) return;
          while (gg.firstChild) gg.parentNode.insertBefore(gg.firstChild, gg);
          gg.remove();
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
        if (/^on/i.test(a) || !/^[a-z][\w-]*$/i.test(a)) return; // 이벤트 속성(onclick 등)은 넣지 않는다
        if (v === null || v === "") el.removeAttribute(a); else el.setAttribute(a, v);
      });
      if (e.options && el.tagName === "SELECT") {
        el.innerHTML = "";
        e.options.forEach(function (t, i) { var o = document.createElement("option"); o.textContent = t; if (i === 0 && /선택/.test(t)) o.value = ""; el.appendChild(o); });
      }
      if (e.icon) { var u = el.tagName.toLowerCase() === "svg" ? $("use", el) : null; if (u) u.setAttribute("href", "#" + e.icon); }
      // 🧱 아이콘 자리에 이모지(크기 · 위치는 아이콘 그대로)
      if (e.emoji && el.tagName.toLowerCase() === "svg") {
        while (el.firstChild) el.removeChild(el.firstChild);
        el.setAttribute("viewBox", "0 0 24 24");
        var tx = document.createElementNS("http://www.w3.org/2000/svg", "text");
        tx.setAttribute("x", "12"); tx.setAttribute("y", "12.5"); tx.setAttribute("text-anchor", "middle"); tx.setAttribute("dominant-baseline", "central");
        tx.setAttribute("font-size", "19"); tx.setAttribute("style", "stroke:none;fill:currentColor");
        tx.textContent = String(e.emoji).slice(0, 12); el.appendChild(tx);
      }
      if (e.anim && e.anim.in) el.setAttribute("data-kpa", e.anim.in); else el.removeAttribute("data-kpa");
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
    "@media (max-width:720px){.kp-cols,.kp-g3{grid-template-columns:1fr}.kp-pagehero{padding-top:110px!important}}" +
    // 🧱 2026-12-05 묶음 · 효과(나타나기 · 반복)
    ".kp-group{position:relative}" +
    "@keyframes kpa-fade{from{opacity:0}to{opacity:1}}@keyframes kpa-up{from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:none}}" +
    "@keyframes kpa-down{from{opacity:0;transform:translateY(-40px)}to{opacity:1;transform:none}}@keyframes kpa-left{from{opacity:0;transform:translateX(-60px)}to{opacity:1;transform:none}}" +
    "@keyframes kpa-right{from{opacity:0;transform:translateX(60px)}to{opacity:1;transform:none}}@keyframes kpa-zoom{from{opacity:0;transform:scale(.82)}to{opacity:1;transform:none}}" +
    "@keyframes kpa-zoomout{from{opacity:0;transform:scale(1.18)}to{opacity:1;transform:none}}@keyframes kpa-flip{from{opacity:0;transform:perspective(900px) rotateX(70deg)}to{opacity:1;transform:none}}" +
    "@keyframes kpa-blur{from{opacity:0;filter:blur(14px)}to{opacity:1;filter:none}}@keyframes kpa-pop{0%{opacity:0;transform:scale(.6)}70%{opacity:1;transform:scale(1.06)}100%{transform:none}}" +
    "@keyframes kpl-float{0%,100%{transform:none}50%{transform:translateY(-10px)}}@keyframes kpl-pulse{0%,100%{transform:none}50%{transform:scale(1.05)}}" +
    "@keyframes kpl-shake{0%,100%{transform:none}20%{transform:rotate(-4deg)}40%{transform:rotate(4deg)}60%{transform:rotate(-2deg)}80%{transform:rotate(2deg)}}" +
    "@keyframes kpl-spin{to{transform:rotate(360deg)}}@keyframes kpl-glow{0%,100%{filter:none}50%{filter:drop-shadow(0 0 14px rgba(79,139,255,.9))}}" +
    "@keyframes kpl-blink{0%,100%{opacity:1}50%{opacity:.45}}@keyframes kpl-bounce{0%,100%{transform:none}30%{transform:translateY(-14px)}50%{transform:none}65%{transform:translateY(-6px)}}";
  var ANIM_IN = { fade: 1, up: 1, down: 1, left: 1, right: 1, zoom: 1, zoomout: 1, flip: 1, blur: 1, pop: 1 };
  var ANIM_LOOP = { float: 1, pulse: 1, shake: 1, spin: 1, glow: 1, blink: 1, bounce: 1 };
  function secs(v, d, max) { var n = parseFloat(v); return (isFinite(n) && n >= 0 ? Math.min(n, max) : d); }
  // 효과 → CSS(움직임 줄이기를 켠 사람에게는 효과 없이 바로 보인다)
  function animRule(sel, a) {
    if (!a) return "";
    var list = [], inn = ANIM_IN[a.in] ? a.in : "", lp = ANIM_LOOP[a.loop] ? a.loop : "";
    var d = secs(a.dur, 0.8, 6), w = secs(a.delay, 0, 10), ld = secs(a.ldur, lp === "spin" ? 6 : 2.4, 30);
    if (inn) list.push("kpa-" + inn + " " + d + "s cubic-bezier(.2,.7,.2,1) " + w + "s both");
    if (lp) list.push("kpl-" + lp + " " + ld + "s " + (lp === "spin" ? "linear" : "ease-in-out") + " " + (inn ? d + w : 0) + "s infinite");
    if (!list.length) return "";
    return inn ? sel + ":not(.kpa-in){opacity:0}" + sel + ".kpa-in{animation:" + list.join(",") + "!important}" : sel + "{animation:" + list.join(",") + "!important}";
  }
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
  // 지금 편집 화면에 안 보이는 섹션(다른 페이지 · 다른 상단 메뉴 화면)
  function offView(el) { return offPage(el) || el.classList.contains("pg-off"); }
  // 🛠 2026-12-05 편집기가 정한 모양이 홈페이지 CSS 에 지던 문제 — 예: "#main .main-badge{display:inline-flex!important}" 때문에
  //  배지를 지우거나(숨기기) 색을 바꿔도 화면에 그대로 남았다 → 아무것도 거르지 않는 :not(#id) 셋으로 우선순위만 올린다(아이디 3개 무게)
  function kSel(k) { return '[data-k="' + k + '"]:not(#kp_x1):not(#kp_x2):not(#kp_x3)'; }
  function styleText(st) {
    var out = [], mob = [], tab = [], tabOnly = [], pcOnly = [], hov = [], anims = [];
    var els = st.els || {};
    Object.keys(els).forEach(function (k) {
      var e = els[k], sel = kSel(k);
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
      var ar = animRule(sel, e.anim); if (ar) anims.push(ar);
    });
    // 지금 페이지가 아닌 섹션은 감춘다
    var pageHide = [];
    if (document.body) Array.prototype.forEach.call(document.body.children, function (c) { if (c.hasAttribute("data-k") && offPage(c, st)) pageHide.push(kSel(c.getAttribute("data-k"))); });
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
      (anims.length ? "\n@media (prefers-reduced-motion:no-preference){" + anims.join("\n") + "}" : "") +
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
  // 🧱 상단 메뉴 화면 — 원래 순서대로 섹션마다 data-page 를 박아 둔다(섹션을 옮겨도 다른 메뉴 화면으로 넘어가지 않게).
  //  새로 넣은 섹션은 비워 두면 바로 앞 섹션의 화면을 따른다(index.html 동작)
  function pinPages() {
    var items = $$("#nav .gnb-item[data-menu]"); if (!items.length || !document.body) return;
    var cur = items[0].getAttribute("data-menu");
    Array.prototype.forEach.call(document.body.children, function (c) {
      if (!c.hasAttribute("data-page") && !(c.tagName === "SECTION" || c.classList.contains("stats"))) return;
      if (c.hasAttribute("data-page")) cur = c.getAttribute("data-page"); else c.setAttribute("data-page", cur);
    });
  }
  // 🧱 나타나기 효과 — 화면에 보일 때 한 번(편집 화면에서는 늘 보인다)
  var animIo = null;
  function runAnims() {
    var list = $$("[data-kpa]");
    if (animIo) { animIo.disconnect(); animIo = null; }
    if (!list.length) return;
    if (ED || !("IntersectionObserver" in window)) { list.forEach(function (x) { x.classList.add("kpa-in"); }); return; }
    animIo = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("kpa-in"); animIo.unobserve(en.target); } });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    list.forEach(function (x) { animIo.observe(x); });
  }
  function render(st) {
    state = st || emptyState();
    if (pristine != null) document.body.innerHTML = pristine;
    pinPages();
    applyOps(state.ops);
    applyEls(state.els);
    applyPage(state);
    if (!ED) fixBrand();
    if (window.kpPageInit) window.kpPageInit();
    runAnims();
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
  var multi = [];   // 🧱 여러 개 고르기(Shift · Ctrl 누르고 누르기)
  var rdrag = null; // 🧱 끌어서 다른 곳에 놓기(순서 · 자리 바꾸기)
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
    var mk = multi.map(function (m) { return m.getAttribute("data-k"); });
    render(state);
    if (keepSel !== false && k) {
      multi = mk.map(byKey).filter(Boolean); if (multi.length < 2) multi = [];
      select(byKey(k), true, true);
    } else multi = [];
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
    return Array.prototype.filter.call(el.parentElement ? el.parentElement.children : [], function (c) { return c.hasAttribute("data-k") && (!top || c === el || (!offView(c) && !isGlobalTop(c))); });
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
      anim: e.anim || {}, emoji: e.emoji || "", group: el.classList.contains("kp-group"), inGroup: !!(el.parentElement && el.parentElement.closest && el.parentElement.closest(".kp-group")),
      emojis: (function () { var m = (el.textContent || "").match(EMOJI_RE); return m ? m.filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 12) : []; })(),
      menu: el.parentElement === document.body && window.kpMenuOf ? (window.kpMenuOf(el) || "") : "",
      multi: multi.length > 1 ? multi.map(function (x) { return { key: x.getAttribute("data-k"), label: labelOf(x) }; }) : null,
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
        if (node === document.body && c.hasAttribute("data-k") && offView(c)) return;
        if (c.tagName.toUpperCase() === "SVG" && !c.hasAttribute("data-k")) return;
        if (c.hasAttribute("data-k")) {
          var k = c.getAttribute("data-k"), e = state.els[k] || {};
          out.push({ k: k, l: node === document.body ? secLabel(c) : labelOf(c), d: d, h: !!e.hidden, ed: !!state.els[k], g: c.classList.contains("kp-group") || undefined, gl: node === document.body && isGlobalTop(c) || undefined });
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
    var top = Array.prototype.filter.call(document.body.children, function (c) { return c.hasAttribute("data-k") && !/^(SCRIPT|SVG)$/i.test(c.tagName) && !offView(c); });
    var allEls = state.els || {};
    return {
      sections: top.map(function (c) { var k = c.getAttribute("data-k"); return { key: k, label: secLabel(c), hidden: !!(allEls[k] && allEls[k].hidden), pg: topPg(c), global: isGlobalTop(c) }; }),
      pages: pageList().map(function (p) { return { slug: p.slug, title: p.title || "", description: p.description || "" }; }),
      viewPage: curPage(),
      // 링크 고를 때 쓰는 "페이지 안 위치" — 지금 페이지에 보이는 섹션의 id · 이름표
      anchors: top.filter(function (c) { return c.id && !isGlobalTop(c); }).map(function (c) { return { id: c.id, label: secLabel(c) }; }),
      tree: treeOn ? treeOf() : null,
      menus: menusOf(), viewMenu: document.documentElement.getAttribute("data-kp-menu") || "",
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

  // 🧱 상단 메뉴 · 속메뉴 목록(속메뉴가 가리키는 섹션까지)
  function hiddenK(k) { return !!(state.els[k] && state.els[k].hidden); }
  function menusOf() {
    return $$("#nav .gnb-item[data-menu]").map(function (it) {
      var top = $(".gnb-top", it), sub = $(".gnb-sub", it), id = it.getAttribute("data-menu");
      return {
        id: id, key: it.getAttribute("data-k"), topKey: top && top.getAttribute("data-k"), subKey: sub && sub.getAttribute("data-k"),
        label: top ? top.textContent.trim() : id, hidden: hiddenK(it.getAttribute("data-k")),
        isNew: state.ops.some(function (o) { return o.key === it.getAttribute("data-k"); }),
        sections: Array.prototype.filter.call(document.body.children, function (c) { return c.hasAttribute("data-k") && !isGlobalTop(c) && !offPage(c) && window.kpMenuOf && window.kpMenuOf(c) === id; })
          .map(function (c) { return { key: c.getAttribute("data-k"), label: secLabel(c), hidden: hiddenK(c.getAttribute("data-k")) }; }),
        subs: (sub ? $$("a[data-k]", sub) : []).map(function (a) {
          var h = a.getAttribute("href") || "", id2 = h.charAt(0) === "#" ? decodeURIComponent(h.slice(1)) : "";
          var tg = id2 ? document.getElementById(id2) : null, sec = tg ? (tg.parentElement === document.body ? tg : sectionOf(tg)) : null;
          return { key: a.getAttribute("data-k"), text: a.textContent.trim(), href: h, target: tg ? (keyed(tg) || {}).getAttribute && keyed(tg).getAttribute("data-k") : "", section: sec && sec.getAttribute("data-k"), sectionLabel: sec ? secLabel(sec) : "", hidden: hiddenK(a.getAttribute("data-k")), isNew: state.ops.some(function (o) { return o.key === a.getAttribute("data-k"); }) };
        }),
      };
    });
  }
  var EMOJI_RE = /(?:\p{Extended_Pictographic}(?:\uFE0F)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F)?)*)/gu;
  var EMOJIS = "🚚 🚛 📦 🚀 ✅ ☑️ ✔️ ⭐ 🌟 ✨ 🔥 ⚡ 💡 📱 💻 🖥️ 📊 📈 🗺️ 📍 🧭 ⏱️ ⏰ 🔔 💬 📞 ✉️ 📝 📄 🧾 💰 💳 🏢 🏭 🤝 👍 👏 🎉 🛡️ 🔒 ⚙️ 🔧 🌐 📢 ❤️ 💙 🏆 🎯 📌 🔍 🗂️ 👨‍💼 👩‍💼 🙋 😊 😀 👉 ➡️ ⬆️ ❗ ❓ 🆕 🆓 💯".split(" ");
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
        '<div data-h="move" title="살짝 옮기기(자유 위치)" style="pointer-events:auto;position:absolute;left:-9px;top:-9px;width:18px;height:18px;border-radius:50%;background:#0F1A30;border:2px solid #fff;cursor:move"></div>' +
        '<div data-h="order" title="끌어서 다른 요소 앞 · 뒤에 놓거나, 가운데에 놓아 자리 바꾸기" style="pointer-events:auto;position:absolute;right:-2px;top:-26px;background:#FF3D7F;color:#fff;font-size:11.5px;font-weight:800;padding:3px 9px;border-radius:6px 6px 0 6px;white-space:nowrap;cursor:grab;box-shadow:0 4px 12px rgba(255,61,127,.35)">⇅ 끌어서 자리 옮기기</div>' +
      '</div>' +
      '<div data-r="multi" style="position:fixed;inset:0;pointer-events:none"></div>' +
      '<div data-r="drop" style="position:fixed;inset:0;pointer-events:none"></div>' +
      '<div data-r="ask" style="position:fixed;display:none;pointer-events:auto;background:#fff;color:#0F1A30;border-radius:14px;padding:14px 16px;box-shadow:0 18px 50px rgba(15,26,48,.35);font-size:13px;font-weight:700;max-width:320px"></div>' +
      '<div data-r="emo" style="position:fixed;display:none;pointer-events:auto;background:#fff;border-radius:12px;padding:8px;box-shadow:0 14px 40px rgba(15,26,48,.3);width:262px;flex-wrap:wrap;gap:2px"></div>' +
      '<div data-r="bar" style="position:fixed;display:none;pointer-events:auto;background:#0F1A30;border-radius:12px;padding:5px;gap:3px;box-shadow:0 10px 30px rgba(0,0,0,.3);align-items:center"></div>' +
      '<div data-r="fmt" style="position:fixed;display:none;pointer-events:auto;background:#0F1A30;border-radius:12px;padding:5px;gap:3px;box-shadow:0 10px 30px rgba(0,0,0,.3);align-items:center"></div>' +
      '<div data-r="ctx" role="menu" style="position:fixed;display:none;pointer-events:auto;background:#fff;color:#0F1A30;border:1px solid #E3E8F0;border-radius:12px;padding:5px;min-width:216px;box-shadow:0 16px 44px rgba(15,26,48,.28);font-size:12.5px;font-weight:700;user-select:none"></div>' +
      '<div data-r="guides" style="position:fixed;inset:0;pointer-events:none"></div>' +
      '<div data-r="tip" style="position:fixed;left:50%;bottom:16px;transform:translateX(-50%);background:rgba(15,26,48,.92);color:#fff;font-size:12.5px;font-weight:700;padding:8px 14px;border-radius:10px;display:none;white-space:nowrap"></div>';
    document.documentElement.appendChild(host);
    ui = { host: host, guides: $('[data-r="guides"]', host), hover: $('[data-r="hover"]', host), sel: $('[data-r="sel"]', host), tag: $('[data-r="tag"]', host), bar: $('[data-r="bar"]', host), fmt: $('[data-r="fmt"]', host), tip: $('[data-r="tip"]', host),
      multi: $('[data-r="multi"]', host), drop: $('[data-r="drop"]', host), ask: $('[data-r="ask"]', host), emo: $('[data-r="emo"]', host), order: $('[data-h="order"]', host), ctx: $('[data-r="ctx"]', host) };
    ui.ctx.addEventListener("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); });
    ui.ctx.addEventListener("contextmenu", function (e) { e.preventDefault(); e.stopPropagation(); });
    ui.ctx.addEventListener("click", function (e) { var b = e.target.closest("[data-x]"); if (!b || b.disabled) return; e.stopPropagation(); closeCtx(); ctxDo(b.getAttribute("data-x")); });
    ui.ctx.addEventListener("mouseover", function (e) { var b = e.target.closest("[data-x]"); $$("[data-x]", ui.ctx).forEach(function (x) { x.style.background = x === b ? (x.getAttribute("data-danger") ? "#FDECEC" : "#F1F5FD") : "transparent"; }); });
    var B = function (cmd, label, title) { return '<button data-c="' + cmd + '" title="' + (title || label) + '" style="all:unset;cursor:pointer;color:#fff;font-size:12px;font-weight:800;padding:6px 9px;border-radius:8px;white-space:nowrap">' + label + "</button>"; };
    ui.barOne = B("parent", "↖ 상위", "감싸는 요소 고르기 (Esc)") + B("child", "↘ 안쪽", "안에 든 첫 요소 고르기") + B("edit", "글 수정", "두 번 눌러도 됩니다") + B("smaller", "가−", "글자 작게") + B("bigger", "가+", "글자 크게") + B("up", "▲", "앞으로(위로) 옮기기") + B("down", "▼", "뒤로(아래로) 옮기기") + B("dup", "복제", "복제 (Ctrl+D)") + B("ungroup", "묶음 풀기", "묶음 풀기 (Ctrl+Shift+G)") + B("hide", "숨기기") + B("del", "삭제");
    ui.barMulti = '<span data-n style="color:#FFD48A;font-size:12px;font-weight:900;padding:0 8px"></span>' + B("group", "묶기", "한 묶음으로 만들기 (Ctrl+G)") + B("al-left", "⇤", "왼쪽 맞춤") + B("al-center", "↔", "가운데 맞춤") + B("al-right", "⇥", "오른쪽 맞춤") + B("al-top", "⤒", "위 맞춤") + B("al-middle", "↕", "높이 가운데 맞춤") + B("al-bottom", "⤓", "아래 맞춤") + B("sp-h", "가로 같은 간격", "가로 간격을 똑같이(3개 이상)") + B("sp-v", "세로 같은 간격", "세로 간격을 똑같이(3개 이상)") + B("mhide", "함께 숨기기") + B("mclear", "선택 풀기");
    ui.bar.innerHTML = ui.barOne; ui.barMode = "one";
    ui.bar.addEventListener("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); });
    ui.bar.addEventListener("click", function (e) { var b = e.target.closest("[data-c]"); if (!b || !sel) return; e.stopPropagation(); quick(b.getAttribute("data-c")); });
    $$("[data-h]", host).forEach(function (h) { h.addEventListener("mousedown", startHandle); });
    // 🧩 2026-12-04 글 서식 도구 — 글을 고치는 동안 보인다(고른 글자만 굵게 · 색 · 링크)
    var F = function (c, label, title, st) { return '<button data-f="' + c + '" title="' + title + '" style="all:unset;cursor:pointer;color:#fff;font-size:12.5px;font-weight:800;padding:6px 8px;border-radius:8px;white-space:nowrap;' + (st || "") + '">' + label + "</button>"; };
    var SW = function (col, name) { return '<button data-f="color" data-v="' + col + '" title="글자색 · ' + name + '" style="all:unset;cursor:pointer;width:16px;height:16px;border-radius:50%;margin:0 2px;background:' + col + ';box-shadow:0 0 0 2px rgba(255,255,255,.35)"></button>'; };
    ui.fmt.innerHTML = F("emoji", "😀", "이모지 넣기") + F("small", "가-", "고른 글자 작게") + F("big", "가+", "고른 글자 크게") + F("hilite", "형광펜", "고른 글자에 형광펜", "background:#FFE066;color:#0F1A30") + F("bold", "B", "굵게 (Ctrl+B)") + F("italic", "I", "기울임 (Ctrl+I)", "font-style:italic") + F("underline", "U", "밑줄 (Ctrl+U)", "text-decoration:underline") + F("strikeThrough", "S", "취소선", "text-decoration:line-through") +
      '<span style="width:1px;height:18px;background:rgba(255,255,255,.2);margin:0 3px"></span>' +
      SW("#FFFFFF", "흰색") + SW("#8FB0F0", "하늘") + SW("#4F8BFF", "파랑") + SW("#FFD48A", "노랑") + SW("#2BD17E", "초록") + SW("#FF6B6B", "빨강") + SW("#0B1428", "검정") +
      '<span style="width:1px;height:18px;background:rgba(255,255,255,.2);margin:0 3px"></span>' +
      F("link", "링크", "고른 글자에 링크 걸기") + F("unlink", "링크 빼기", "링크 없애기") + F("clear", "서식 지우기", "고른 글자의 굵게 · 색 등을 없애기") + F("done", "완료", "저장하고 끝내기 (Esc)", "background:#2D5BD8");
    ui.fmt.addEventListener("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); });
    ui.fmt.addEventListener("click", function (e) { var b = e.target.closest("[data-f]"); if (!b || !editingText) return; e.stopPropagation(); fmt(b.getAttribute("data-f"), b.getAttribute("data-v")); });
    // 🧱 이모지 고르기 창
    ui.emo.innerHTML = EMOJIS.map(function (x) { return '<button data-e="' + x + '" style="all:unset;cursor:pointer;width:28px;height:28px;display:inline-grid;place-items:center;font-size:19px;border-radius:7px">' + x + "</button>"; }).join("");
    ui.emo.addEventListener("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); });
    ui.emo.addEventListener("click", function (e) { var b = e.target.closest("[data-e]"); if (!b) return; e.stopPropagation(); ui.emo.style.display = "none"; if (editingText) { editingText.focus(); try { var es = getSelection(); if (es && es.rangeCount && !es.isCollapsed) es.collapseToEnd(); /* 고른 글자를 지우지 않고 그 뒤에 넣는다 */ document.execCommand("insertText", false, b.getAttribute("data-e")); } catch (er) { /* 무시 */ } } });
    ui.ask.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    ui.ask.addEventListener("click", function (e) { var b = e.target.closest("[data-a]"); if (!b) return; e.stopPropagation(); var a = b.getAttribute("data-a"); var keys = ui.ask._keys || []; ui.ask.style.display = "none"; if (a === "group") doGroup(keys); });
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
      var r = boxTo(ui.sel, rdrag ? null : sel);
      // 🧱 여러 개 고른 것 — 상자마다 테두리
      var mh = "";
      if (multi.length > 1) multi.forEach(function (m) { if (m === sel || !document.contains(m)) return; var q = m.getBoundingClientRect(); mh += '<div style="position:fixed;left:' + q.left + "px;top:" + q.top + "px;width:" + q.width + "px;height:" + q.height + 'px;border:2px solid #2D5BD8;border-radius:4px;box-shadow:0 0 0 4px rgba(45,91,216,.12)"></div>'; });
      if (ui.multi._h !== mh) { ui.multi.innerHTML = mh; ui.multi._h = mh; }
      var wantMode = multi.length > 1 ? "multi" : "one";
      if (ui.barMode !== wantMode) { ui.bar.innerHTML = wantMode === "multi" ? ui.barMulti : ui.barOne; ui.barMode = wantMode; }
      if (wantMode === "multi") { var nn = $("[data-n]", ui.bar); if (nn) nn.textContent = multi.length + "개 고름"; }
      else if (sel) { var ug = $('[data-c="ungroup"]', ui.bar); if (ug) ug.style.display = sel.classList.contains("kp-group") ? "" : "none"; }
      if (ui.order) ui.order.style.display = multi.length > 1 ? "none" : "";
      if (rdrag && rdrag.moved) { var py = rdrag.py; if (py < 50) window.scrollBy(0, -14); else if (py > innerHeight - 50) window.scrollBy(0, 14); }
      if (r && sel && !editingText && !rdrag) {
        ui.bar.style.display = "flex";
        var bw = ui.bar.offsetWidth, bh = ui.bar.offsetHeight;
        var rr = r;
        // 여러 개 고르면 고른 것 전체를 감싼 상자 바깥에 둔다(도구줄이 고른 요소를 가려 끌 수 없게 되지 않도록)
        if (multi.length > 1) multi.forEach(function (m) { if (!document.contains(m)) return; var q = m.getBoundingClientRect(); rr = { top: Math.min(rr.top, q.top), bottom: Math.max(rr.bottom, q.bottom), left: Math.min(rr.left, q.left) }; });
        var top = rr.top - bh - (multi.length > 1 ? 10 : 30); if (top < 6) top = rr.bottom + 12; if (top > innerHeight - bh - 6) top = multi.length > 1 ? 6 : Math.max(6, rr.top + 6);
        var left = Math.min(Math.max(6, rr.left), innerWidth - bw - 6);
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
    } else if (ui) { ui.hover.style.display = ui.sel.style.display = ui.bar.style.display = ui.fmt.style.display = "none"; if (ui.multi._h) { ui.multi.innerHTML = ""; ui.multi._h = ""; } }
    requestAnimationFrame(loop);
  }
  function keyed(t) { while (t && t !== document.body && t.nodeType === 1) { if (t.hasAttribute("data-k")) return t; t = t.parentElement; } return null; }
  function select(el, quiet, keepMulti) {
    if (editingText && editingText !== el) finishText(true);
    if (!keepMulti) multi = [];
    if (ui && ui.ask) ui.ask.style.display = "none";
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
    if (c === "emoji") { var er = ui.fmt.getBoundingClientRect(); ui.emo.style.display = ui.emo.style.display === "flex" ? "none" : "flex"; ui.emo.style.left = Math.min(er.left, innerWidth - 272) + "px"; ui.emo.style.top = (er.bottom + 6 + 230 > innerHeight ? Math.max(6, er.top - 236) : er.bottom + 6) + "px"; return; }
    if (c === "small" || c === "big") { wrapSel("font-size:" + (c === "big" ? "1.25em" : "0.85em")); return; }
    if (c === "hilite") { ex("hiliteColor", "#FFE066", true); return; }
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
  // 고른 글자만 감싸서 모양 주기(크게 · 작게)
  function wrapSel(css) {
    var s1 = getSelection(); if (!s1.rangeCount || s1.isCollapsed) { tip("먼저 글자를 끌어서 고르세요"); return; }
    var rg = s1.getRangeAt(0); if (!editingText || !editingText.contains(rg.commonAncestorContainer)) return;
    var sp = document.createElement("span"); sp.setAttribute("style", css);
    try { sp.appendChild(rg.extractContents()); rg.insertNode(sp); s1.removeAllRanges(); var nr = document.createRange(); nr.selectNodeContents(sp); s1.addRange(nr); } catch (e) { /* 무시 */ }
  }
  function finishText(save) {
    if (ui && ui.emo) ui.emo.style.display = "none";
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
    if (h === "order") { startReorder(sel, ev); return; }
    var r = sel.getBoundingClientRect();
    drag = { mode: h, x: ev.clientX, y: ev.clientY, w: r.width, h: r.height, t: parseTranslate(sel), el: sel, moved: false, r0: r };
  }
  // ───── 🧱 2026-12-05 끌어서 다른 곳에 놓기(앞 · 뒤에 넣기 / 가운데에 놓으면 자리 바꾸기) ─────
  var mdrag = null, suppressClick = false;
  function startReorder(el, ev) { rdrag = { el: el, x: ev.clientX, y: ev.clientY, py: ev.clientY, moved: false, hit: null }; ev.preventDefault(); ev.stopPropagation(); }
  function blockOf(t) { // 글 속 작은 조각이면 감싼 문장 · 제목까지 올린다
    var tx = t.closest && t.closest("p,h1,h2,h3,h4,h5,h6,li,a,button,label,summary,td,th");
    var kk = tx && keyed(tx); if (kk && kk !== t && kk.contains(t)) t = kk;
    return t;
  }
  function dropHit(src, x, y) {
    var pt = document.elementFromPoint(x, y); if (!pt || (ui && ui.host.contains(pt))) return null;
    var t = keyed(pt); if (!t) return null;
    if (src.parentElement === document.body) { // 섹션은 섹션끼리
      while (t && t.parentElement !== document.body) t = t.parentElement;
      if (!t || t === src || !t.hasAttribute("data-k") || isGlobalTop(t) || offView(t)) return null;
    } else {
      if (src.contains(t)) return null;
      var par = src.parentElement, u = t; // 같은 상자 안이면 형제 높이까지
      while (u && u.parentElement && u.parentElement !== par && u.parentElement !== document.body) u = u.parentElement;
      t = (u && u.parentElement === par) ? u : blockOf(t);
      if (!t.hasAttribute("data-k") || t.contains(src)) return null;
      if (t.parentElement === document.body) {
        if (isGlobalTop(t) || offView(t)) return null;
        var w = $(":scope > .wrap", t) || t; if (!w.hasAttribute("data-k")) w = t;
        return { el: w, mode: "inside", box: t.getBoundingClientRect(), label: "이 섹션 맨 끝에 넣기" };
      }
    }
    var r = t.getBoundingClientRect(), pcs = getComputedStyle(t.parentElement);
    var horiz = (/flex/.test(pcs.display) && !/column/.test(pcs.flexDirection)) || (/grid/.test(pcs.display) && pcs.gridTemplateColumns.split(" ").length > 1);
    var f = horiz ? (x - r.left) / Math.max(1, r.width) : (y - r.top) / Math.max(1, r.height);
    var mode = f < 0.28 ? "before" : f > 0.72 ? "after" : "swap";
    return { el: t, mode: mode, horiz: horiz, box: r, label: mode === "swap" ? "↔ 자리 바꾸기 · " + labelOf(t).split(" · ")[0] : mode === "before" ? (horiz ? "← 왼쪽에 넣기" : "↑ 위에 넣기") : (horiz ? "오른쪽에 넣기 →" : "↓ 아래에 넣기") };
  }
  function drawDrop(h, x, y) {
    if (!ui) return;
    var html = "";
    if (rdrag) html += '<div style="position:fixed;left:' + (x + 14) + "px;top:" + (y + 14) + 'px;background:#0F1A30;color:#fff;font-size:11.5px;font-weight:800;padding:4px 9px;border-radius:7px;white-space:nowrap;opacity:.92">옮기는 중 · ' + labelOf(rdrag.el).split(" · ").slice(0, 2).join(" · ").slice(0, 30) + "</div>";
    if (h) {
      var r = h.box, C = "#FF3D7F";
      if (h.mode === "swap" || h.mode === "inside") html += '<div style="position:fixed;left:' + r.left + "px;top:" + r.top + "px;width:" + r.width + "px;height:" + r.height + "px;border:2.5px dashed " + C + ';border-radius:8px;background:rgba(255,61,127,.08)"></div>';
      else if (h.horiz) html += '<div style="position:fixed;left:' + ((h.mode === "before" ? r.left : r.right) - 2) + "px;top:" + r.top + "px;width:4px;height:" + r.height + "px;background:" + C + ';border-radius:2px;box-shadow:0 0 8px rgba(255,61,127,.8)"></div>';
      else html += '<div style="position:fixed;left:' + r.left + "px;top:" + ((h.mode === "before" ? r.top : r.bottom) - 2) + "px;width:" + r.width + "px;height:4px;background:" + C + ';border-radius:2px;box-shadow:0 0 8px rgba(255,61,127,.8)"></div>';
      var ly = Math.min(Math.max(6, (h.mode === "after" && !h.horiz ? r.bottom : r.top) + 6), innerHeight - 30);
      html += '<div style="position:fixed;left:' + Math.max(6, r.left + 8) + "px;top:" + ly + "px;background:" + C + ';color:#fff;font-size:12px;font-weight:900;padding:4px 10px;border-radius:7px;white-space:nowrap">' + h.label + "</div>";
    }
    ui.drop.innerHTML = html;
  }
  function setPageAttr(k, pg) { var e = E(k); e.attrs = e.attrs || {}; e.attrs["data-page"] = pg; }
  function doDrop(src, h) {
    var k = src.getAttribute("data-k"), tk = h.el.getAttribute("data-k"); if (!k || !tk || k === tk) return;
    var top = src.parentElement === document.body;
    if (h.mode === "swap") state.ops.push({ op: "swap", a: k, b: tk });
    else state.ops.push({ op: "move", key: k, ref: tk, pos: h.mode });
    if (top && window.kpMenuOf) { // 다른 메뉴 화면의 섹션 옆에 놓으면 그 화면으로
      var mp = window.kpMenuOf(h.el), sp = window.kpMenuOf(src);
      if (mp && sp && mp !== sp) { setPageAttr(k, mp); if (h.mode === "swap") setPageAttr(tk, sp); }
    }
    commit(h.mode === "swap" ? "자리 바꾸기" : "순서 옮기기");
    var mv = byKey(k); if (mv) mv.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  // 묶음 · 맞춤
  function keysOf(list) { return list.map(function (x) { return x.getAttribute("data-k"); }).filter(Boolean); }
  function showAsk(keys) {
    if (!ui) return;
    ui.ask._keys = keys;
    var B2 = function (a, t, bg, fg) { return '<button data-a="' + a + '" style="all:unset;cursor:pointer;background:' + bg + ";color:" + fg + ';padding:8px 15px;border-radius:9px;font-weight:900;font-size:13px">' + t + "</button>"; };
    ui.ask.innerHTML = '<div style="line-height:1.55;margin-bottom:10px">' + keys.length + '개를 같이 옮겼어요.<br><b style="font-size:14px">한 묶음(그룹)으로 만들까요?</b><div style="font-weight:600;color:#5B6B85;font-size:12px;margin-top:4px">묶으면 다음부터 한 번에 고르고 옮길 수 있어요.<br>안쪽 하나만 고치려면 묶음을 한 번 더 누르면 돼요.</div></div><div style="display:flex;gap:6px">' + B2("group", "묶기", "#2D5BD8", "#fff") + B2("no", "따로 두기", "#EEF1F6", "#0F1A30") + "</div>";
    var u = null; keys.map(byKey).filter(Boolean).forEach(function (x) { var q = x.getBoundingClientRect(); u = u ? { l: Math.min(u.l, q.left), t: Math.min(u.t, q.top), r: Math.max(u.r, q.right), b: Math.max(u.b, q.bottom) } : { l: q.left, t: q.top, r: q.right, b: q.bottom }; });
    ui.ask.style.display = "block";
    var aw = ui.ask.offsetWidth, ah = ui.ask.offsetHeight;
    var top = u ? (u.b + 12 + ah < innerHeight ? u.b + 12 : Math.max(8, u.t - ah - 12)) : 20;
    ui.ask.style.top = top + "px"; ui.ask.style.left = Math.min(Math.max(8, u ? u.l : 20), innerWidth - aw - 8) + "px";
  }
  function doGroup(keys) {
    var els = (keys || []).map(byKey).filter(Boolean);
    els = els.filter(function (x) { return !els.some(function (y) { return y !== x && y.contains(x); }); });
    if (els.length < 2) { tip("두 개 이상 골라야 묶을 수 있어요"); return; }
    els.sort(function (a, b) { return a.compareDocumentPosition(b) & 4 ? -1 : 1; });
    if (els.some(function (x) { return x.parentElement === document.body; })) { tip("섹션은 묶을 수 없어요 · 섹션 안의 요소를 골라 주세요"); return; }
    var gk = newKey("g"), pcs = getComputedStyle(els[0].parentElement), st = {};
    // 감싼 상자가 가로 배치면 묶음도 가로로(묶었더니 세로로 쌓이는 일이 없게)
    if (/flex/.test(pcs.display)) { st.display = "flex"; st.flexDirection = pcs.flexDirection; st.flexWrap = pcs.flexWrap; st.alignItems = pcs.alignItems; if (pcs.columnGap && pcs.columnGap !== "normal") st.gap = pcs.columnGap; }
    else if (/grid/.test(pcs.display) && pcs.gridTemplateColumns.split(" ").length > 1) { st.display = "flex"; st.flexWrap = "wrap"; if (pcs.columnGap && pcs.columnGap !== "normal") st.gap = pcs.columnGap; }
    state.ops.push({ op: "group", key: gk, items: keysOf(els) });
    if (Object.keys(st).length) E(gk).style = st;
    multi = []; render(state); var g = byKey(gk); select(g);
    post("kp:change", { state: clone(state), label: "묶기" }); tip("묶었어요 · 안쪽 하나만 고치려면 한 번 더 누르세요");
  }
  function doUngroup(k, any) {
    var g = byKey(k); if (!g || (!any && !g.classList.contains("kp-group"))) { tip("묶음을 골라 주세요"); return; }
    // 🧱 2026-12-05 상자만 없애기 — 아무 상자나(섹션 제외) 겉 상자를 빼고 안의 내용은 그 자리에 남긴다(ungroup 동작 그대로)
    if (any) {
      if (g.parentElement === document.body) { tip("섹션 전체는 상자만 없앨 수 없어요 · [배경 없애기]를 써 주세요"); return; }
      if (!Array.prototype.some.call(g.children, function (c) { return c.hasAttribute("data-k"); })) { tip("안에 꺼낼 내용이 없어요"); return; }
    }
    var kids = Array.prototype.filter.call(g.children, function (c) { return c.hasAttribute("data-k"); });
    var own = state.ops.filter(function (o) { return o.op === "group" && o.key === k; })[0];
    if (own) { state.ops = state.ops.filter(function (o) { return o !== own && o.key !== k && o.ref !== k; }); delete state.els[k]; }
    else state.ops.push({ op: "ungroup", key: k });
    multi = []; render(state);
    multi = keysOf(kids).map(byKey).filter(Boolean); if (multi.length < 2) multi = [];
    select(multi[multi.length - 1] || null, false, true);
    post("kp:change", { state: clone(state), label: any ? "상자만 없애기" : "묶음 풀기" });
    if (any) tip("겉 상자를 없앴어요 · 안의 내용은 그대로예요");
  }
  function rectsOf(list) { return list.map(function (x) { return { el: x, r: x.getBoundingClientRect() }; }); }
  function nudge(el, dx, dy) { var k = el.getAttribute("data-k"), t = parseTranslate(el); styleBag(k).translate = Math.round(t[0] + dx) + "px " + Math.round(t[1] + dy) + "px"; tidy(k); }
  function alignMulti(how) {
    if (multi.length < 2) return;
    var rs = rectsOf(multi);
    var L = Math.min.apply(null, rs.map(function (x) { return x.r.left; })), R = Math.max.apply(null, rs.map(function (x) { return x.r.right; }));
    var T = Math.min.apply(null, rs.map(function (x) { return x.r.top; })), Bm = Math.max.apply(null, rs.map(function (x) { return x.r.bottom; }));
    rs.forEach(function (x) {
      var r = x.r, dx = 0, dy = 0;
      if (how === "left") dx = L - r.left; if (how === "right") dx = R - r.right; if (how === "center") dx = (L + R) / 2 - (r.left + r.width / 2);
      if (how === "top") dy = T - r.top; if (how === "bottom") dy = Bm - r.bottom; if (how === "middle") dy = (T + Bm) / 2 - (r.top + r.height / 2);
      if (dx || dy) nudge(x.el, dx, dy);
    });
    commit("맞춤");
  }
  function spreadMulti(dir) {
    if (multi.length < 3) { tip("같은 간격은 3개 이상 골라야 해요"); return; }
    var h = dir === "h", rs = rectsOf(multi).sort(function (a, b) { return h ? a.r.left - b.r.left : a.r.top - b.r.top; });
    var first = rs[0].r, last = rs[rs.length - 1].r;
    var total = rs.reduce(function (s0, x) { return s0 + (h ? x.r.width : x.r.height); }, 0);
    var gap = ((h ? last.right - first.left : last.bottom - first.top) - total) / (rs.length - 1), pos = h ? first.left : first.top;
    rs.forEach(function (x) { var cur = h ? x.r.left : x.r.top; if (Math.abs(pos - cur) > 0.5) nudge(x.el, h ? pos - cur : 0, h ? 0 : pos - cur); pos += (h ? x.r.width : x.r.height) + gap; });
    commit("같은 간격");
  }
  function toggleMulti(t) {
    if (!multi.length && sel && sel !== t) multi = [sel];
    var i = multi.indexOf(t);
    if (i >= 0) multi.splice(i, 1);
    else { multi = multi.filter(function (m) { return !m.contains(t) && !t.contains(m); }); multi.push(t); }
    if (multi.length <= 1) { var only = multi[0] || null; multi = []; select(only); return; }
    if (editingText) finishText(true);
    sel = multi[multi.length - 1]; if (ui) ui.tag.textContent = labelOf(sel);
    post("kp:select", { info: infoOf(sel) });
  }
  document.addEventListener("mousemove", function (ev) {
    if (!ED || previewOnly) return;
    if (rdrag) {
      if (!rdrag.moved && Math.abs(ev.clientX - rdrag.x) + Math.abs(ev.clientY - rdrag.y) < 5) return;
      rdrag.moved = true; rdrag.py = ev.clientY;
      rdrag.hit = dropHit(rdrag.el, ev.clientX, ev.clientY); drawDrop(rdrag.hit, ev.clientX, ev.clientY);
      ev.preventDefault(); return;
    }
    if (mdrag) {
      var mx = ev.clientX - mdrag.x, my = ev.clientY - mdrag.y;
      if (!mdrag.moved && Math.abs(mx) + Math.abs(my) < 4) return;
      mdrag.moved = true; if (ev.shiftKey) { mx = Math.round(mx / 10) * 10; my = Math.round(my / 10) * 10; }
      mdrag.items.forEach(function (it) { it.el.style.setProperty("translate", (it.t[0] + mx) + "px " + (it.t[1] + my) + "px", "important"); });
      mdrag.last = [mx, my]; ev.preventDefault(); return;
    }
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
    if (rdrag) {
      var rd = rdrag; rdrag = null; if (ui) ui.drop.innerHTML = "";
      if (rd.moved) { suppressClick = true; setTimeout(function () { suppressClick = false; }, 0); if (rd.hit) doDrop(rd.el, rd.hit); else tip("놓을 곳이 없어요 · 다른 요소 위에 놓아 주세요"); }
      return;
    }
    if (mdrag) {
      var md = mdrag; mdrag = null;
      if (!md.moved || !md.last) return;
      suppressClick = true; setTimeout(function () { suppressClick = false; }, 0);
      md.items.forEach(function (it) { var k = it.el.getAttribute("data-k"); styleBag(k).translate = Math.round(it.t[0] + md.last[0]) + "px " + Math.round(it.t[1] + md.last[1]) + "px"; tidy(k); });
      var ks = keysOf(md.items.map(function (it) { return it.el; }));
      commit("함께 옮기기"); showAsk(ks);
      return;
    }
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
    if (ev.shiftKey || ev.ctrlKey || ev.metaKey) { if (keyed(ev.target)) ev.preventDefault(); return; } // 여러 개 고르기(글자가 끌려 선택되지 않게)
    var t = keyed(ev.target);
    if (ui && ui.ask) ui.ask.style.display = "none";
    // 여러 개 고른 상태에서 그중 하나를 끌면 → 함께 옮기기
    if (t && multi.length > 1 && multi.some(function (m) { return m === t || m.contains(t); })) {
      mdrag = { x: ev.clientX, y: ev.clientY, moved: false, items: multi.map(function (m) { return { el: m, t: parseTranslate(m) }; }) };
      ev.preventDefault(); return;
    }
    // 섹션을 고른 채 끌면 → 섹션 순서 옮기기 · 자리 바꾸기
    if (t && sel && t === sel && sel.parentElement === document.body) { if (!isGlobalTop(sel)) startReorder(sel, ev); return; }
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
    if (suppressClick) { suppressClick = false; ev.preventDefault(); ev.stopPropagation(); return; }
    if (editingText && editingText.contains(ev.target)) return;
    if (editingText) finishText(true);
    if (a || sub) ev.preventDefault();
    var t = keyed(ev.target);
    if (t && (ev.shiftKey || ev.ctrlKey || ev.metaKey)) { toggleMulti(t); return; }
    // 묶음 안을 누르면 먼저 묶음 전체를 고른다(묶음을 고른 뒤 한 번 더 누르면 안쪽)
    if (t) { var g = t.parentElement && t.parentElement.closest && t.parentElement.closest(".kp-group"); if (g && !(sel && (sel === g || g.contains(sel)))) t = g; }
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
    if (mod && (ev.key === "g" || ev.key === "G")) { ev.preventDefault(); if (ev.shiftKey) doUngroup(sel.getAttribute("data-k")); else doGroup(keysOf(multi)); return; }
    if (multi.length > 1) {
      if (ev.key === "Escape") { ev.preventDefault(); select(sel); return; }
      if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); quick("mhide"); return; }
    }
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
    if (c === "group") { doGroup(keysOf(multi)); return; }
    if (c === "ungroup") { doUngroup(k); return; }
    if (c.indexOf("al-") === 0) { alignMulti(c.slice(3)); return; }
    if (c === "sp-h" || c === "sp-v") { spreadMulti(c.slice(3)); return; }
    if (c === "mhide") { multi.forEach(function (m) { E(m.getAttribute("data-k")).hidden = true; }); multi = []; sel = null; commit("함께 숨기기", false); post("kp:select", { info: null }); return; }
    if (c === "mclear") { select(sel); return; }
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

  // 넣은 직후 위쪽 사진이 늦게 불러와져 커지면 새 요소가 화면 밖으로 밀린다 → 잠시 뒤 다시 보이게
  //  (사람이 직접 스크롤한 것은 그대로 둔다 — 문서 안 위치가 바뀐 경우에만)
  function revealLater(el) {
    var docTop = function () { return el.getBoundingClientRect().top + (window.scrollY || 0); }, d0 = docTop();
    [450, 1000, 1800].forEach(function (ms) { setTimeout(function () {
      if (sel !== el || !document.contains(el)) return;
      var d = docTop(); if (Math.abs(d - d0) < 30) return; d0 = d;
      var r = el.getBoundingClientRect(); if (r.bottom < 40 || r.top > innerHeight - 40) el.scrollIntoView({ block: "center" });
    }, ms); });
  }
  function topOf(el) { while (el && el.parentElement && el.parentElement !== document.body) el = el.parentElement; return el; }
  function centerSection() {
    var cy = innerHeight / 2, best = null, bd = Infinity;
    Array.prototype.forEach.call(document.body.children, function (c) {
      if (!c.hasAttribute("data-k") || isGlobalTop(c) || offView(c) || !c.getClientRects().length || getComputedStyle(c).display === "none") return;
      var q = c.getBoundingClientRect(), d = cy < q.top ? q.top - cy : cy > q.bottom ? cy - q.bottom : 0;
      if (d < bd) { bd = d; best = c; }
    });
    return best;
  }
  // 🛟 2026-12-05 상자를 지우거나 숨길 때 — 그 안에서 끌어서 바깥으로 꺼내 둔 내용은 살린다
  //  (끌어 옮긴 내용은 화면에서만 옮겨졌을 뿐 실제로는 상자 안에 있어서, 빈 상자를 지우면 같이 사라졌다)
  //  → 보이는 자리의 섹션 안으로 진짜로 옮기고, 화면 위치 · 너비는 그대로 맞춘 뒤 상자를 지운다
  function rescueOut(k) {
    var box = byKey(k); if (!box) return 0;
    var br = box.getBoundingClientRect(); if (!br.width && !br.height) return 0;
    var outside = function (r) { var cx = r.left + r.width / 2, cy = r.top + r.height / 2; return cx < br.left - 2 || cx > br.right + 2 || cy < br.top - 2 || cy > br.bottom + 2; };
    var moved = $$("[data-k]", box).filter(function (d) {
      var t = parseTranslate(d); if (!t[0] && !t[1]) return false;
      var r = d.getBoundingClientRect(); return (r.width || r.height) && getComputedStyle(d).display !== "none" && outside(r);
    });
    moved = moved.filter(function (d) { return !moved.some(function (o) { return o !== d && o.contains(d); }); });
    if (!moved.length) return 0;
    var secs = Array.prototype.filter.call(document.body.children, function (c) { return c.hasAttribute("data-k") && c !== box && !isGlobalTop(c) && !offView(c) && getComputedStyle(c).display !== "none"; });
    var plan = [];
    moved.forEach(function (d) {
      var r = d.getBoundingClientRect(), cy = r.top + r.height / 2, best = null, bd = Infinity;
      secs.forEach(function (c) { var q = c.getBoundingClientRect(); var dist = cy < q.top ? q.top - cy : cy > q.bottom ? cy - q.bottom : 0; if (dist < bd) { bd = dist; best = c; } });
      if (!best) return;
      var q0 = best.getBoundingClientRect();
      plan.push({ k: d.getAttribute("data-k"), sec: best.getAttribute("data-k"), dx: r.left - q0.left, dy: r.top - q0.top, w: r.width, t: parseTranslate(d) });
      state.ops.push({ op: "move", key: d.getAttribute("data-k"), ref: best.getAttribute("data-k"), pos: "inside" });
    });
    if (!plan.length) return 0;
    var hid = E(k).hidden; E(k).hidden = true; render(state); // 상자가 빠진 뒤의 자리에서 잰다
    plan.forEach(function (p) {
      var el = byKey(p.k), sec = byKey(p.sec); if (!el || !sec) return;
      var q = sec.getBoundingClientRect(), r1 = el.getBoundingClientRect(), bag = styleBag(p.k);
      bag.translate = Math.round(p.t[0] + q.left + p.dx - r1.left) + "px " + Math.round(p.t[1] + q.top + p.dy - r1.top) + "px";
      if (Math.abs(r1.width - p.w) > 2) bag.width = Math.round(p.w) + "px";
      tidy(p.k);
    });
    if (hid) E(k).hidden = hid; else delete E(k).hidden;
    tip("상자 밖으로 꺼내 둔 내용 " + plan.length + "개는 그대로 남겼어요");
    return plan.length;
  }

  // 🔢 편집기(관리자센터)와 홈페이지 엔진 짝 맞추기 — 엔진에 명령을 새로 넣으면 이 숫자를 올리고 src/homepageEditor/ui.jsx ENGINE_NEED 도 같이 올린다
  //  (홈페이지가 배포되지 않아 예전 엔진이면 편집기 위쪽에 빨간 안내가 뜬다)
  var ENGINE_VER = 20261205;
  // 🖱 2026-12-05 오른쪽 마우스 메뉴 — 누른 것(글 · 사진 · 상자 · 섹션 · 여러 개 · 빈 곳)에 맞는 일만 보여 준다
  var NO_BG = { background: "none", backgroundColor: "transparent", backgroundImage: "none", borderColor: "transparent", boxShadow: "none", backdropFilter: "none" };
  var styleClip = null;
  function closeCtx() { if (ui && ui.ctx) ui.ctx.style.display = "none"; }
  // 글만 든 요소(굵게 · 링크 같은 글 속 꾸밈만 허용) — 카드 · 상자 · 영상 칸처럼 여러 덩어리가 든 것은 아님
  var INLINE_TAGS = /^(B|I|EM|STRONG|SMALL|BR|SPAN|A|U|S|MARK|SUP|SUB|CODE|FONT)$/;
  function isTextEl(el) {
    if (!el || /^(IMG|SVG|svg|VIDEO|INPUT|SELECT|TEXTAREA|HR|IFRAME|UL|OL|TABLE)$/.test(el.tagName) || !el.textContent.trim()) return false;
    if (/^(DIV|LI|ARTICLE|SECTION|ASIDE|FIGURE|HEADER|FOOTER|NAV|FORM|DETAILS)$/.test(el.tagName) && Array.prototype.filter.call(el.children, function (c) { return c.hasAttribute("data-k"); }).length >= 2) return false;
    var all = el.getElementsByTagName("*");
    for (var i = 0; i < all.length; i++) if (!INLINE_TAGS.test(all[i].tagName) || all[i].getElementsByTagName("*").length > 2) return false;
    return true;
  }
  function hasKeyedKids(el) { return !!el && Array.prototype.some.call(el.children, function (c) { return c.hasAttribute("data-k"); }); }
  function ctxItems() {
    var L = [];
    var it = function (x, label, key, opt) { L.push({ x: x, l: label, k: key || "", danger: opt === "danger" }); };
    var sep = function () { if (L.length && L[L.length - 1] !== "-") L.push("-"); };
    if (multi.length > 1) {
      L.push({ head: multi.length + "개 골랐어요" });
      it("group", "한 묶음으로 묶기", "Ctrl+G");
      sep(); it("al-left", "왼쪽 줄 맞추기"); it("al-center", "가운데 줄 맞추기"); it("al-top", "위쪽 줄 맞추기");
      if (multi.length > 2) { it("sp-h", "가로 간격 똑같이"); it("sp-v", "세로 간격 똑같이"); }
      sep(); it("mhide", "함께 숨기기", "Delete"); it("mclear", "선택 풀기", "Esc");
      return L;
    }
    if (!sel) {
      L.push({ head: "편집" });
      it("undo", "되돌리기", "Ctrl+Z"); it("redo", "다시 하기", "Ctrl+Y");
      sep(); it("tab:add", "요소 · 섹션 넣기"); it("tab:layer", "레이어(전체 구조) 보기"); it("save", "지금 저장", "Ctrl+S");
      return L;
    }
    var k = sel.getAttribute("data-k"), top = sel.parentElement === document.body, img = sel.tagName === "IMG",
      icon = /^svg$/i.test(sel.tagName), input = /^(INPUT|SELECT|TEXTAREA)$/.test(sel.tagName), group = sel.classList.contains("kp-group"), kids = hasKeyedKids(sel);
    L.push({ head: (top ? "섹션 · " : "") + labelOf(sel) });
    if (isTextEl(sel)) { it("edit", "글 고치기", "Enter"); it("bigger", "글자 크게"); it("smaller", "글자 작게"); it("ai", "AI로 글 다듬기"); sep(); }
    if (img) { it("img", "사진 바꾸기…"); sep(); }
    it("dup", top ? "섹션 복제" : "복제", "Ctrl+D");
    if (!(top && isGlobalTop(sel))) { it("up", top ? "섹션 위로" : "앞(위)으로"); it("down", top ? "섹션 아래로" : "뒤(아래)로"); }
    sep(); it("copyStyle", "모양 복사"); if (styleClip) it("pasteStyle", "모양 붙여넣기");
    if (!img && !icon && !input) it("nobg", "배경 없애기(내용은 남김)");
    if (kids && !top && !group) it("unwrap", "상자만 없애기(내용은 남김)");
    if (group) it("ungroup", "묶음 풀기", "Ctrl+Shift+G");
    if (state.els[k]) it("reset", "원래대로(편집 지우기)");
    sep();
    if (!top) it("parent", "감싸는 요소 고르기", "Esc");
    if (kids) it("child", "안쪽 요소 고르기");
    it("tab:layer", "레이어에서 보기");
    if (top) it("tab:add", "새 섹션 · 요소 넣기");
    sep(); it("hide", "숨기기"); it("del", top ? "섹션 삭제" : "삭제", "", "danger");
    sep(); it("undo", "되돌리기", "Ctrl+Z");
    return L;
  }
  function openCtx(x, y) {
    var L = ctxItems(); while (L.length && L[L.length - 1] === "-") L.pop();
    ui.ctx.innerHTML = L.map(function (o) {
      if (o === "-") return '<div style="height:1px;background:#EDF1F7;margin:4px 6px"></div>';
      if (o.head) return '<div style="padding:6px 10px 5px;color:#7A8AA6;font-size:11px;font-weight:800;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + String(o.head).replace(/[<>&]/g, "") + "</div>";
      return '<button type="button" role="menuitem" data-x="' + o.x + '"' + (o.danger ? ' data-danger="1"' : "") + ' style="all:unset;box-sizing:border-box;display:flex;width:100%;align-items:center;justify-content:space-between;gap:18px;padding:7px 10px;border-radius:8px;cursor:pointer;color:' + (o.danger ? "#B42318" : "#0F1A30") + '"><span>' + o.l + '</span><span style="color:#9AA9C3;font-size:11px;font-weight:700">' + o.k + "</span></button>";
    }).join("");
    ui.ctx.style.display = "block";
    var w = ui.ctx.offsetWidth, h = ui.ctx.offsetHeight;
    ui.ctx.style.left = Math.max(6, Math.min(x, innerWidth - w - 6)) + "px";
    ui.ctx.style.top = Math.max(6, y + h > innerHeight - 6 ? y - h : y) + "px";
  }
  function ctxDo(a) {
    if (a === "undo" || a === "redo") { post("kp:" + a); return; }
    if (a === "save") { post("kp:save"); return; }
    if (a.indexOf("tab:") === 0) { post("kp:ctx", { act: "tab", tab: a.slice(4), key: sel ? sel.getAttribute("data-k") : "" }); return; }
    if (multi.length > 1) { quick(a); return; }
    if (!sel) return;
    var k = sel.getAttribute("data-k");
    if (a === "ai") { post("kp:ctx", { act: "ai", key: k }); return; }
    if (a === "img") { pickImage(k); return; }
    if (a === "nobg") { cmd({ cmd: "setStyles", key: k, values: NO_BG, label: "배경 없애기" }); return; }
    if (a === "unwrap") { cmd({ cmd: "unwrap", key: k }); return; }
    if (a === "reset") { cmd({ cmd: "resetEl", key: k }); return; }
    if (a === "copyStyle") { var e0 = state.els[k] || {}; styleClip = { style: e0.style, styleT: e0.styleT, styleM: e0.styleM, styleH: e0.styleH, css: e0.css }; post("kp:styleClip", { styles: clone(styleClip) }); tip("모양을 복사했어요 · 다른 요소에서 오른쪽 마우스 › 모양 붙여넣기"); return; }
    if (a === "pasteStyle") { if (styleClip) cmd({ cmd: "pasteStyle", key: k, styles: clone(styleClip) }); return; }
    if (a === "del") { quick("del"); tip("지웠어요 · Ctrl+Z 로 되돌릴 수 있어요"); return; }
    quick(a);
  }
  var filePick = null;
  function pickImage(k) {
    if (!filePick) { filePick = document.createElement("input"); filePick.type = "file"; filePick.accept = "image/*"; filePick.style.display = "none"; ui.host.appendChild(filePick); }
    filePick.value = "";
    filePick.onchange = function () { var f = filePick.files && filePick.files[0]; if (f) { post("kp:upload", { key: k, file: f }); tip("사진을 올리는 중…"); } };
    filePick.click();
  }
  document.addEventListener("contextmenu", function (ev) {
    if (!ED || previewOnly || !ui) return;
    if (ui.host.contains(ev.target)) { ev.preventDefault(); return; }
    if (editingText && editingText.contains(ev.target)) return; // 글 고치는 중에는 브라우저 메뉴(복사 · 붙여넣기 · 맞춤법)
    ev.preventDefault();
    if (editingText) finishText(true);
    var t = keyed(ev.target);
    if (t && multi.length > 1 && multi.some(function (m) { return m === t || m.contains(t); })) { /* 여러 개 그대로 */ }
    else if (t) { var g = t.parentElement && t.parentElement.closest && t.parentElement.closest(".kp-group"); if (g && !(sel && (sel === g || g.contains(sel)))) t = g; if (t !== sel) select(t); }
    else if (sel) select(null);
    openCtx(ev.clientX, ev.clientY);
  }, true);
  document.addEventListener("mousedown", function (ev) { if (ui && ui.ctx && !ui.ctx.contains(ev.target)) closeCtx(); }, true);
  window.addEventListener("scroll", closeCtx, true);
  window.addEventListener("blur", closeCtx);
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && ui && ui.ctx && ui.ctx.style.display === "block") { ev.preventDefault(); ev.stopImmediatePropagation(); closeCtx(); } }, true);

  // 부모 창 명령
  function cmd(m) {
    var k = m.key, el = k ? byKey(k) : sel;
    switch (m.cmd) {
      case "select": {
        var t = byKey(k); if (!t) return;
        // 다른 메뉴 화면에 있는 요소면 그 화면으로 바꿔서 보여 준다
        var tt = t; while (tt.parentElement && tt.parentElement !== document.body) tt = tt.parentElement;
        if (tt.classList.contains("pg-off") && window.kpMenuOf && document.documentElement.getAttribute("data-kp-menu")) { var mm = window.kpMenuOf(tt); if (mm) setViewMenu(mm); }
        if (/^(SECTION|HEADER|FOOTER)$/.test(t.tagName) || m.scroll) t.scrollIntoView({ behavior: "smooth", block: "center" });
        if (m.add) toggleMulti(t); else select(t, m.quiet);
        return;
      }
      // 🧱 2026-12-05 쉽게 고치기 — 자리 바꾸기 · 묶기 · 효과 · 이모지 · 메뉴/속메뉴
      case "swap": { var A1 = byKey(m.a), B1 = byKey(m.b); if (!A1 || !B1 || A1.contains(B1) || B1.contains(A1)) { tip("이 둘은 자리를 바꿀 수 없어요"); return; }
        if ((A1.parentElement === document.body) !== (B1.parentElement === document.body)) { tip("섹션은 섹션끼리만 바꿀 수 있어요"); return; }
        state.ops.push({ op: "swap", a: m.a, b: m.b });
        if (A1.parentElement === document.body && window.kpMenuOf) { var ma = window.kpMenuOf(A1), mb = window.kpMenuOf(B1); if (ma && mb && ma !== mb) { setPageAttr(m.a, mb); setPageAttr(m.b, ma); } }
        commit("자리 바꾸기"); return; }
      case "group": doGroup(m.keys || keysOf(multi)); return;
      case "ungroup": doUngroup(k || (sel && sel.getAttribute("data-k"))); return;
      case "unwrap": doUngroup(k || (sel && sel.getAttribute("data-k")), true); return;
      case "align": alignMulti(m.how); return;
      case "spread": spreadMulti(m.dir); return;
      case "multiClear": if (sel) select(sel); return;
      case "setAnim": { var an = {}; var src0 = m.anim || {}; ["in", "loop"].forEach(function (f) { if (src0[f]) an[f] = String(src0[f]); }); ["dur", "delay", "ldur"].forEach(function (f) { if (src0[f] !== "" && src0[f] != null && isFinite(parseFloat(src0[f]))) an[f] = parseFloat(src0[f]); });
        if (an.in || an.loop) E(k).anim = an; else delete E(k).anim; tidy(k); commit("효과"); if (an.in) setTimeout(function () { playAnim(k); }, 30); return; }
      case "playAnim": playAnim(k); return;
      case "setEmoji": if (m.emoji) E(k).emoji = String(m.emoji).slice(0, 12); else delete E(k).emoji; tidy(k); commit(m.emoji ? "이모지" : "아이콘으로 되돌리기"); return;
      case "replaceInEl": {
        if (!el || !m.find) return; var tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), tn, hit = 0;
        while ((tn = tw.nextNode())) { if (tn.nodeValue.indexOf(m.find) >= 0) { tn.nodeValue = tn.nodeValue.split(m.find).join(m.replace || ""); hit++; } }
        if (hit) { E(k).html = sanitize(el.innerHTML); tidy(k); commit("이모지 바꾸기"); } return; }
      case "prependEmoji": if (!el) return; E(k).html = sanitize(String(m.emoji || "").replace(/</g, "") + " " + el.innerHTML.replace(/^\s+/, "")); tidy(k); commit("이모지 넣기"); return;
      case "viewMenu": setViewMenu(m.menu || ""); select(null); window.scrollTo(0, 0); return;
      case "setSectionMenu": { if (!el || el.parentElement !== document.body) return; setPageAttr(k, m.menu); commit("보일 메뉴 화면", false); post("kp:select", { info: null }); tip("'" + menuLabel(m.menu) + "' 화면으로 옮겼어요"); return; }
      case "addMenu": {
        var items = $$("#nav .gnb-item[data-menu]"), lastI = items[items.length - 1]; if (!lastI) { tip("상단 메뉴를 찾지 못했어요"); return; }
        var base = String(m.slug || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24) || "menu", sl = base, n2 = 2;
        while ($('.gnb-item[data-menu="' + sl + '"]') || document.getElementById(sl)) sl = base + n2++;
        var mk2 = newKey("n");
        state.ops.push({ op: "add", kind: "nav-menu", key: mk2, ref: lastI.getAttribute("data-k"), pos: "after", p: { slug: sl } });
        E(mk2 + ".t").html = esc(m.label || "새 메뉴");
        commit("상단 메뉴 만들기", false); setViewMenu(sl); post("kp:menuMade", { menu: sl }); return;
      }
      case "addSubmenu": {
        var item = $('#nav .gnb-item[data-menu="' + m.menu + '"]'), subBox = item && $(".gnb-sub", item);
        if (!subBox) { tip("상단 메뉴를 먼저 골라 주세요"); return; }
        var links = $$("a[data-k]", subBox), lk = newKey("n"), anchor = "sub-" + lk.slice(1);
        state.ops.push(links.length ? { op: "add", kind: "nav-link", key: lk, ref: links[links.length - 1].getAttribute("data-k"), pos: "after" } : { op: "add", kind: "nav-link", key: lk, ref: subBox.getAttribute("data-k"), pos: "inside" });
        E(lk).attrs = { href: "#" + anchor }; E(lk).html = esc(m.label || "새 속메뉴");
        // 속메뉴 화면(섹션) — 그 메뉴 화면 맨 끝에(메뉴 화면이 비어 있으면 하단 바로 앞)
        var blocks = Array.prototype.filter.call(document.body.children, function (c) { return c.hasAttribute("data-k") && !isGlobalTop(c) && !offPage(c) && window.kpMenuOf && window.kpMenuOf(c) === m.menu; });
        var refEl = blocks[blocks.length - 1], posS = "after";
        if (!refEl) { refEl = $("body > footer[data-k]"); posS = "before"; }
        if (!refEl) { tip("넣을 자리를 찾지 못했어요"); return; }
        var sk2 = newKey("n"), kind2 = /^section/.test(m.kind || "") ? m.kind : "section-blank";
        state.ops.push({ op: "add", kind: kind2, key: sk2, ref: refEl.getAttribute("data-k"), pos: posS });
        E(sk2).anchor = anchor; E(sk2).attrs = { "data-page": m.menu };
        if (kind2 !== "section-stats") E(sk2 + ".t").html = esc(m.title || m.label || "새 속메뉴");
        setViewMenu(m.menu, true);
        render(state);
        if (m.slots) { fillSlots(sk2, m.slots); render(state); } // 칸 글은 화면에 그려진 뒤에 채운다(그 전엔 칸을 못 찾음)
        var made = byKey(sk2); if (made) { made.scrollIntoView({ behavior: "smooth", block: "start" }); select(made); }
        post("kp:change", { state: clone(state), label: "속메뉴 만들기" }); return;
      }
      case "delSubmenu": {
        var lnk = byKey(k); if (!lnk) return;
        var hh = lnk.getAttribute("href") || "", tg2 = hh.charAt(0) === "#" ? document.getElementById(decodeURIComponent(hh.slice(1))) : null;
        var sec2 = tg2 ? (tg2.parentElement === document.body ? tg2 : sectionOf(tg2)) : null;
        removeKey(k);
        if (m.content && sec2 && !isGlobalTop(sec2)) removeKey(sec2.getAttribute("data-k"));
        sel = null; commit("속메뉴 삭제", false); post("kp:select", { info: null }); return;
      }
      case "delMenu": {
        var it2 = $('#nav .gnb-item[data-menu="' + m.menu + '"]'); if (!it2) return;
        if (m.content) Array.prototype.filter.call(document.body.children, function (c) { return c.hasAttribute("data-k") && !isGlobalTop(c) && window.kpMenuOf && window.kpMenuOf(c) === m.menu; }).forEach(function (c) { removeKey(c.getAttribute("data-k")); });
        removeKey(it2.getAttribute("data-k"));
        setViewMenu("", true); sel = null; commit("상단 메뉴 삭제", false); post("kp:select", { info: null }); return;
      }
      case "moveSubmenu": {
        var ln2 = byKey(k), it3 = $('#nav .gnb-item[data-menu="' + m.menu + '"]'), sb3 = it3 && $(".gnb-sub", it3); if (!ln2 || !sb3) return;
        var l3 = $$("a[data-k]", sb3).filter(function (x) { return x !== ln2; });
        state.ops.push(l3.length ? { op: "move", key: k, ref: l3[l3.length - 1].getAttribute("data-k"), pos: "after" } : { op: "move", key: k, ref: sb3.getAttribute("data-k"), pos: "inside" });
        var h3 = ln2.getAttribute("href") || "", tg3 = h3.charAt(0) === "#" ? document.getElementById(decodeURIComponent(h3.slice(1))) : null;
        var sc3 = tg3 ? (tg3.parentElement === document.body ? tg3 : sectionOf(tg3)) : null;
        if (sc3 && !isGlobalTop(sc3)) setPageAttr(sc3.getAttribute("data-k"), m.menu);
        commit("속메뉴 옮기기"); tip("'" + menuLabel(m.menu) + "' 메뉴로 옮겼어요"); return;
      }
      case "fillSlots": if (!el) return; fillSlots(k, m.slots || {}); commit(m.label || "AI 글 넣기"); return;
      case "addFilled": { // AI로 만든 섹션 — 틀을 넣고 칸마다 글을 채운다
        cmd({ cmd: "add", kind: m.kind, ref: m.ref, pos: m.pos, quietPost: true });
        var nk4 = lastAdded; if (nk4 && m.slots) { fillSlots(nk4, m.slots); commit("AI 섹션 만들기"); }
        return;
      }
      case "deselect": select(null); return;
      case "pageText": { // AI(검색 설명 · 점검)에 넘길 지금 화면 글
        var txt = Array.prototype.filter.call(document.body.children, function (c) { return c.hasAttribute("data-k") && !offView(c) && !hiddenK(c.getAttribute("data-k")); }).map(function (c) { return "## " + secLabel(c) + "\n" + (c.innerText || "").replace(/\n{2,}/g, "\n").trim(); }).join("\n\n");
        post("kp:pageText", { id: m.id, text: txt.slice(0, 12000) }); return; }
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
      case "hide": if (m.hidden) rescueOut(k); E(k).hidden = !!m.hidden; tidy(k); if (m.hidden && sel && sel.getAttribute("data-k") === k) sel = null; commit(m.hidden ? "숨기기" : "다시 보이기", !m.hidden); if (m.hidden) post("kp:select", { info: null }); return;
      case "remove": if (rescueOut(k) && state.ops.some(function (o) { return o.key === k && (o.op === "clone" || o.op === "add"); })) E(k).hidden = true; /* 꺼낸 내용이 복제 · 추가한 상자에 딸려 있으면 상자는 숨겨 둔다 */ else removeKey(k); sel = null; commit("삭제", false); post("kp:select", { info: null }); return;
      case "styleClip": styleClip = m.styles || null; return;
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
      case "moveTo": {
        var me = byKey(k), mr = byKey(m.ref); if (!me || !mr || me === mr || me.contains(mr)) { tip("그곳으로는 옮길 수 없어요"); return; }
        var meTop = me.parentElement === document.body, mrTop = mr.parentElement === document.body && m.pos !== "inside";
        if (meTop !== mrTop) { tip(meTop ? "섹션은 섹션 사이에만 놓을 수 있어요" : "요소는 섹션 안에만 놓을 수 있어요"); return; }
        state.ops.push({ op: "move", key: k, ref: m.ref, pos: m.pos || "after" });
        if (meTop && window.kpMenuOf) { var mp2 = window.kpMenuOf(mr), sp2 = window.kpMenuOf(me); if (mp2 && sp2 && mp2 !== sp2) setPageAttr(k, mp2); }
        commit("순서 이동"); return;
      }
      case "add": {
        var target = m.ref ? byKey(m.ref) : sel;
        // 고른 것이 없으면(또는 숨긴 · 다른 화면 요소면) → 지금 화면 가운데에 보이는 섹션
        if (!/^(section|field)/.test(m.kind) && m.kind !== "nav-link" && (!target || !target.getClientRects().length || offView(topOf(target)))) target = centerSection();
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
        if (!ref2) { tip("먼저 넣을 위치의 요소를 고르세요"); lastAdded = null; return; }
        state.ops.push({ op: "add", kind: kind, key: nk2, ref: ref2.getAttribute("data-k"), pos: pos });
        if (/^section/.test(kind) && curPage()) E(nk2).pg = curPage(); // 새 페이지를 보며 넣은 섹션은 그 페이지에
        if (kind === "nav-link" && m.href) { E(nk2).attrs = { href: m.href }; if (m.text) E(nk2).html = sanitize(String(m.text).replace(/</g, "&lt;")); }
        lastAdded = nk2;
        render(state); var added = byKey(nk2); if (added) { added.scrollIntoView({ behavior: "smooth", block: "center" }); select(added); revealLater(added); }
        if (!m.quietPost) post("kp:change", { state: clone(state), label: "추가" }); return;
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
  var lastAdded = null;
  function esc(t) { return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function menuLabel(id) { var it = $('#nav .gnb-item[data-menu="' + id + '"] .gnb-top'); return it ? it.textContent.trim() : id; }
  function setViewMenu(menu, quiet) {
    if (menu) document.documentElement.setAttribute("data-kp-menu", menu); else document.documentElement.removeAttribute("data-kp-menu");
    if (quiet) return;
    if (window.kpPageInit) window.kpPageInit();
    clearTimeout(afterRenderEdit.t); afterRenderEdit.t = setTimeout(function () { post("kp:meta", { meta: metaOf() }); }, 40);
  }
  // 칸(틀 안의 data-k 끝 이름)마다 글 넣기 — 예) { t: "제목", d: "설명", c1t: "카드 1" }
  function fillSlots(k, slots) {
    Object.keys(slots || {}).forEach(function (sl) {
      if (!/^[a-z0-9]{1,6}$/i.test(sl)) return;
      var key = sl === "_" ? k : k + "." + sl; if (!byKey(key)) return;
      E(key).html = esc(String(slots[sl]).slice(0, 2000)).replace(/\n/g, "<br>");
    });
  }
  // 지우기 — 새로 넣은 것은 정말 지우고(뒤에 붙인 것은 그 자리 그대로), 원래 있던 것은 숨긴다
  function removeKey(k) {
    if (!k) return;
    var own = state.ops.filter(function (o) { return o.key === k && (o.op === "clone" || o.op === "add" || o.op === "group"); })[0];
    if (!own) { E(k).hidden = true; return; }
    if (own.op === "group") (own.items || []).slice().forEach(removeKey);
    // 안에 넣은 것부터 지운다
    state.ops.filter(function (o) { return o.ref === k && o.pos === "inside" && o.key && o.key !== k; }).map(function (o) { return o.key; }).forEach(removeKey);
    state.ops = state.ops.filter(function (o) { return o !== own && !(o.ref === k && o.pos === "inside"); });
    state.ops.forEach(function (o) {
      if (o.ref === k) { if (own.op === "add") { o.ref = own.ref; o.pos = own.pos; } else if (own.op === "clone") { o.ref = own.src; o.pos = "after"; } }
      if (o.op === "group" && o.items) o.items = o.items.filter(function (x) { return x !== k; });
      if (o.op === "move" && o.key === k) o.dead = 1;
      if (o.op === "swap" && (o.a === k || o.b === k)) o.dead = 1;
    });
    state.ops = state.ops.filter(function (o) { return !o.dead; });
    Object.keys(state.els).forEach(function (x) { if (x === k || x.indexOf(k + ".") === 0) delete state.els[x]; });
  }
  function playAnim(k) { var t = byKey(k); if (!t) return; t.classList.remove("kpa-in"); void t.offsetWidth; t.classList.add("kpa-in"); var a = (state.els[k] || {}).anim; if (a && !a.in && a.loop) { t.style.animation = "none"; void t.offsetWidth; t.style.animation = ""; } }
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
    post("kp:ready", { engine: ENGINE_VER, meta: metaOf(), icons: $$("svg symbol[id]").map(function (sy) { return { id: sy.id, vb: sy.getAttribute("viewBox") || "0 0 24 24", body: sy.innerHTML.slice(0, 4000) }; }) });
  }

  function boot() { if (ED) bootEdit(); else bootLive(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
