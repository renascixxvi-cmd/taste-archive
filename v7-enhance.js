"use strict";

/* ============================================================
   취향 아카이브 — Taste v7 업그레이드 (v7-enhance.js)
   1) FASHION · 복종 FILTER 패널 (ALL · OUTER · TOP · BOTTOM · SHOES · ACC)
   2) FASHION · STUDIO 코디 보드 — 177cm · 70kg 마네킹 위 누끼 레이어링 + 코디 저장(localStorage)
   3) MUSIC · ALL · TRACKS · ALBUMS 세그먼트 토글
   4) FURNITURE · <model-viewer> 360° .glb 뷰어 (상세에서 지연 로드, 실패 시 2D 누끼로 조용히 폴백)
   app.js의 훅(applyFashionView / applyMusicView / onShelfBuilt / onDetailOpen / onDetailClose)으로만
   연결된다. 기존 도서·영화 동작은 건드리지 않는다.
   ============================================================ */
(function () {
  /* ---------------- shared helpers ---------------- */
  const esc = (s) => (typeof escapeHtml === "function" ? escapeHtml(String(s == null ? "" : s)) : String(s == null ? "" : s));
  const mdOf = (it) => (it && it.metadata && typeof it.metadata === "object") ? it.metadata : {};
  const itemKeyOf = (it) => {
    if (!it) return "";
    return it.id != null ? "id:" + it.id : "ext:" + (it.externalId || it.title || "");
  };
  const fashionItems = () => (Array.isArray(allItems) ? allItems : []).filter((i) => i && i.category === "fashion");
  const musicItems = () => (Array.isArray(allItems) ? allItems : []).filter((i) => i && i.category === "music");

  /* ============================================================
     1) FASHION — 복종 분류 & FILTER
     ============================================================ */
  const FASHION_TYPES = ["ALL", "OUTER", "TOP", "BOTTOM", "SHOES", "ACC"];
  const fashionState = { type: "ALL" };

  function classifyFashion(item) {
    if (!item) return "";
    const md = mdOf(item);
    const form = String(item.form || "").toLowerCase();
    if (form === "outer") return "OUTER";
    if (form === "top" || form === "knit-cream" || form === "knit-charcoal") return "TOP";
    if (form === "bottom" || form === "jeans") return "BOTTOM";
    if (form === "shoes") return "SHOES";
    if (form === "bag" || form === "cap") return "ACC";
    const text = [
      md.item_type, md.musinsa_category, md.category,
      item.title,
      Array.isArray(item.tags) ? item.tags.join(" ") : ""
    ].filter(Boolean).join(" ").toLowerCase();
    if (/슬립온|더비|로퍼|부츠|스니커즈|구두|운동화|신발|sneaker|loafer|derby|boot|slip-?on|shoes/.test(text)) return "SHOES";
    if (/팬츠|바지|청바지|슬랙스|트라우저|쇼츠|스커트|denim\s*pants|pants|jeans|trouser|shorts|skirt|bottom/.test(text)) return "BOTTOM";
    if (/패딩|자켓|재킷|봄버|코트|점퍼|아우터|블루종|무스탕|바람막이|집업|jacket|coat|bomber|padding|parka|outer|라이더스|플라이트/.test(text)) return "OUTER";
    if (/토트백|백팩|크로스백|숄더백|가방|모자|볼\s*캡|볼캡|비니|버킷햇|야구\s*모자|headwear|\bcap\b|\bhat\b|beanie|belt|벨트|양말|장갑|목걸이|시계|토트|tote|backpack|\bbag\b|accessory/.test(text)) return "ACC";
    if (/니트|가디건|후디|셔츠|티셔츠|맨투맨|스웨터|블라우스|스웻|knit|sweater|hoodie|shirt|\btee\b|cardigan|sweatshirt|top|스웨트/.test(text)) return "TOP";
    return "";
  }

  const TYPE_LABEL = { ALL: "ALL", OUTER: "OUTER", TOP: "TOP", BOTTOM: "BOTTOM", SHOES: "SHOES", ACC: "ACC" };
  function matchFashionFilter(item, type) {
    if (!type || type === "ALL") return true;
    return classifyFashion(item) === type;
  }
  function applyFashionView(list) {
    const arr = Array.isArray(list) ? list.slice() : [];
    if (fashionState.type === "ALL") return arr;
    return arr.filter((it) => matchFashionFilter(it, fashionState.type));
  }

  /* ---------------- shelf count / empty state ---------------- */
  let origEmptySub = null;
  function emptySubEl() {
    const el = document.querySelector("#emptyState .empty-sub");
    if (el && origEmptySub === null) origEmptySub = el.textContent;
    return el;
  }
  function refreshEmptyAndCount(cat, shown, total) {
    const cnt = document.getElementById("shelfCount");
    if (cnt) cnt.textContent = total ? (shown === total ? total + "개" : shown + " / " + total + "개") : "";
    const emptyEl = document.getElementById("emptyState");
    const titleEl = document.getElementById("emptyTitle");
    const subEl = emptySubEl();
    if (!emptyEl) return;
    if (cat === "fashion") {
      const t = fashionState.type;
      emptyEl.hidden = shown > 0;
      if (titleEl) titleEl.textContent = t === "ALL" ? "FASHION" : "FASHION · " + t;
      if (subEl) subEl.textContent = (shown === 0 && t !== "ALL")
        ? TYPE_LABEL[t] + " 아이템이 아직 없어요. 필터를 ALL로 바꾸면 전체 " + total + "벌을 볼 수 있어요."
        : (origEmptySub || subEl.textContent);
      if (titleEl) titleEl.dataset.v7 = "1";
    } else if (cat === "music") {
      const tab = musicState.tab;
      emptyEl.hidden = shown > 0;
      if (titleEl) titleEl.textContent = tab === "ALL" ? "MUSIC" : "MUSIC · " + tab;
      if (subEl) subEl.textContent = (shown === 0 && tab === "ALBUMS")
        ? "아직 앨범 단위로 모은 항목이 없어요. 지금 모은 곡은 모두 TRACKS에 있어요."
        : (shown === 0 && tab === "TRACKS")
          ? "아직 트랙으로 모은 곡이 없어요. 필터를 ALL로 바꾸면 전체를 볼 수 있어요."
          : (origEmptySub || subEl.textContent);
    }
  }

  /* ---------------- generic track rebuild (fashion · music) ---------------- */
  function rebuildCategoryTrack(cat) {
    const all = cat === "fashion" ? fashionItems() : musicItems();
    const view = cat === "fashion" ? applyFashionView(all) : applyMusicView(all);
    const buildToken = ++shelfBuildToken;
    if (cat === "fashion") destroyShelfFashionViewers();
    shelfItems = view;
    pos = 0; velocity = 0; animTarget = null; lean = leanVel = press = pressVel = pressTarget = 0;
    lastTickIndex = 0; lastCaption = -1;
    entry = null;
    shelfEl.dataset.cat = cat; trackEl.dataset.cat = cat;
    shelfEl.classList.remove("entering"); trackEl.classList.remove("entering");
    trackEl.innerHTML = shelfItems.map((item, i) => {
      const formCls = cat === "fashion" ? resolveFashionForm(item) : (item.form || "");
      return `<div class="item ${cat}${formCls ? " " + formCls : ""}" data-i="${i}" style="--hvar:1">${shelfItemHTML(item, i, cat)}</div>`;
    }).join("");
    if (cat === "fashion") setupFashionPool(buildToken); // v8: pooled WebGL viewers (max 5 contexts)
    refreshEmptyAndCount(cat, shelfItems.length, all.length);
    layoutShelf();
    startPhysics();
    if (cat === "fashion") renderFashionToolbar();
    else renderMusicSeg();
  }

  /* ---------------- FASHION FILTER UI ---------------- */
  let fashionToolbar = null, fashionScrim = null, fashionFilterBtn = null, fashionPanelOpen = false;

  function fashionChip(value, count, active) {
    return `<button type="button" class="t7-chip${active ? " active" : ""}" data-type="${esc(value)}" aria-pressed="${active ? "true" : "false"}">${esc(TYPE_LABEL[value] || value)}<span class="t7-n">${count}</span></button>`;
  }
  function updateFashionFilterBtn() {
    if (!fashionFilterBtn) return;
    const active = fashionState.type !== "ALL";
    const badge = fashionFilterBtn.querySelector(".t7-badge");
    if (badge) { badge.hidden = !active; badge.textContent = active ? "· " + fashionState.type : ""; }
    fashionFilterBtn.classList.toggle("has-active", active);
    fashionFilterBtn.setAttribute("aria-label", active ? "FASHION 필터 (" + fashionState.type + ")" : "FASHION 필터");
  }
  function setFashionPanelOpen(open, opts) {
    if (!fashionToolbar) return;
    fashionPanelOpen = !!open;
    shelfEl.classList.toggle("fashion-filters-open", fashionPanelOpen);
    if (fashionFilterBtn) fashionFilterBtn.setAttribute("aria-expanded", fashionPanelOpen ? "true" : "false");
    if (fashionScrim) fashionScrim.hidden = !fashionPanelOpen;
    if (!fashionPanelOpen && opts && opts.focusBtn && fashionFilterBtn) fashionFilterBtn.focus({ preventScroll: true });
  }
  function renderFashionToolbar() {
    if (!fashionToolbar) return;
    const all = fashionItems();
    const counts = { ALL: all.length, OUTER: 0, TOP: 0, BOTTOM: 0, SHOES: 0, ACC: 0 };
    all.forEach((it) => { const t = classifyFashion(it); if (t && counts[t] != null) counts[t]++; });
    const chipsEl = fashionToolbar.querySelector("#fsTypes");
    if (chipsEl) {
      chipsEl.innerHTML = FASHION_TYPES.map((t) => fashionChip(t, counts[t], fashionState.type === t)).join("");
    }
    const sumEl = fashionToolbar.querySelector("#fsSummary");
    if (sumEl) {
      const shown = fashionState.type === "ALL" ? all.length : counts[fashionState.type] || 0;
      sumEl.textContent = all.length ? (shown === all.length ? "전체 " + all.length + "벌" : fashionState.type + " " + shown + " / " + all.length + "벌") : "";
    }
    updateFashionFilterBtn();
  }
  function ensureFashionUI() {
    if (fashionFilterBtn) return;
    fashionScrim = document.createElement("div");
    fashionScrim.id = "fashionFilterScrim";
    fashionScrim.className = "t7-scrim";
    fashionScrim.hidden = true;
    fashionScrim.setAttribute("aria-hidden", "true");
    fashionScrim.addEventListener("click", () => setFashionPanelOpen(false, { focusBtn: true }));
    shelfEl.appendChild(fashionScrim);

    fashionToolbar = document.createElement("div");
    fashionToolbar.id = "fashionToolbar";
    fashionToolbar.className = "t7-panel";
    fashionToolbar.setAttribute("role", "dialog");
    fashionToolbar.setAttribute("aria-label", "FASHION 필터 · 복종");
    fashionToolbar.innerHTML = `
      <div class="t7-head">
        <span class="t7-title">FILTER</span>
        <span class="t7-sum" id="fsSummary"></span>
        <button type="button" class="t7-close" id="fsClose">닫기</button>
      </div>
      <div class="t7-sec">
        <span class="t7-sec-label">복종</span>
        <div class="t7-chips" id="fsTypes" role="group" aria-label="복종 필터"></div>
      </div>
      <p class="t7-note">분류되지 않은 아이템도 ALL에서 빠지지 않고 함께 보여요.</p>`;
    shelfEl.appendChild(fashionToolbar);

    fashionFilterBtn = document.createElement("button");
    fashionFilterBtn.type = "button";
    fashionFilterBtn.id = "fashionFilterBtn";
    fashionFilterBtn.className = "t7-filter-btn";
    fashionFilterBtn.setAttribute("aria-controls", "fashionToolbar");
    fashionFilterBtn.setAttribute("aria-expanded", "false");
    fashionFilterBtn.setAttribute("aria-label", "FASHION 필터");
    fashionFilterBtn.innerHTML = `<svg class="t7-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M3.5 5.5h13M6 10h8M8.5 14.5h3"/></svg><span>FILTER</span><span class="t7-badge" hidden></span>`;
    const chrome = shelfEl.querySelector(".shelf-chrome");
    if (chrome) chrome.appendChild(fashionFilterBtn); else shelfEl.appendChild(fashionFilterBtn);
    fashionFilterBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setFashionPanelOpen(!fashionPanelOpen);
      hapticTick(4);
    });

    // STUDIO button sits right beside FILTER in the fashion chrome
    const studioBtn = document.createElement("button");
    studioBtn.type = "button";
    studioBtn.id = "studioBtn";
    studioBtn.className = "t7-filter-btn t7-studio-btn";
    studioBtn.setAttribute("aria-label", "STUDIO 코디 보드");
    studioBtn.innerHTML = `<span>STUDIO</span>`;
    if (chrome) chrome.appendChild(studioBtn);
    studioBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      hapticTick(4);
      openStudio();
    });

    fashionToolbar.addEventListener("click", (e) => {
      if (e.target.closest("#fsClose")) { setFashionPanelOpen(false, { focusBtn: true }); return; }
      const chip = e.target.closest(".t7-chip[data-type]");
      if (!chip) return;
      const t = chip.dataset.type || "ALL";
      fashionState.type = t;
      hapticTick(4);
      rebuildCategoryTrack("fashion");
      const again = fashionToolbar.querySelector(`.t7-chip[data-type="${t}"]`);
      if (again) again.focus({ preventScroll: true });
    });

    const backBtn = document.getElementById("backToRoom");
    if (backBtn) backBtn.addEventListener("click", () => setFashionPanelOpen(false));

    // Esc closes the fashion FILTER panel first (captured before app.js's Esc → backToRoom)
    document.addEventListener("keydown", (e) => {
      if (!fashionPanelOpen || e.key !== "Escape") return;
      if (studio.open) return;
      const inbox = document.getElementById("inboxModal");
      if (inbox && !inbox.hidden) return;
      e.preventDefault();
      e.stopPropagation();
      setFashionPanelOpen(false, { focusBtn: true });
    }, true);
  }
  function closeFashionPanel() { if (fashionPanelOpen) setFashionPanelOpen(false); }

  /* ============================================================
     2) FASHION — STUDIO 코디 보드 + 177cm·70kg 마네킹
     ============================================================ */
  const STUDIO_OUTFITS_KEY = "taste_studio_outfits_v1";
  const SLOTS = ["OUTER", "TOP", "BOTTOM", "SHOES", "ACC"];
  const studio = {
    built: false,
    open: false,
    equipped: { OUTER: null, TOP: null, BOTTOM: null, SHOES: null, ACC: null },
    offsets: {} // slot -> { x: pctOfBoardW, y: pctOfBoardH }
  };
  let studioEls = null;

  function loadOutfits() {
    try {
      const raw = JSON.parse(localStorage.getItem(STUDIO_OUTFITS_KEY) || "[]");
      if (!Array.isArray(raw)) return [];
      return raw.filter((o) => o && typeof o === "object" && o.name).map((o) => ({
        id: String(o.id || ("o_" + Math.random().toString(36).slice(2, 9))),
        name: String(o.name).slice(0, 40),
        items: Object.assign({ OUTER: null, TOP: null, BOTTOM: null, SHOES: null, ACC: null }, o.items || {}),
        offsets: (o.offsets && typeof o.offsets === "object") ? o.offsets : {},
        createdAt: Number(o.createdAt) || Date.now()
      }));
    } catch (e) { return []; }
  }
  function saveOutfits(list) {
    try { localStorage.setItem(STUDIO_OUTFITS_KEY, JSON.stringify(list)); } catch (e) {}
  }
  let outfits = loadOutfits();

  function itemByKey(key) {
    if (!key) return null;
    return fashionItems().find((it) => itemKeyOf(it) === key) || null;
  }
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < String(s).length; i++) { h ^= String(s).charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function microFor(item) {
    const h = hashStr(itemKeyOf(item));
    const rot = ((h % 33) / 10 - 1.6).toFixed(2);      // -1.6 .. +1.6 deg subtle editorial tilt
    const mx = (((h >> 6) % 15) / 10 - 0.7).toFixed(2); // -0.7 .. +0.7 %
    const my = (((h >> 11) % 15) / 10 - 0.7).toFixed(2);
    const ms = (0.985 + ((h >> 16) % 5) / 200).toFixed(3);
    return { rot, mx, my, ms };
  }
  function accKind(item) {
    const md = mdOf(item);
    const t = [item && item.title, item && item.form, md.item_type, md.musinsa_category].filter(Boolean).join(" ").toLowerCase();
    return /캡|모자|cap|hat|비니|버킷햇|headwear/.test(t) ? "cap" : "bag";
  }

  /* Automatic tight-crop + white-halo defringe for flat-lay cutouts (cached per URL) */
  const flatlayCutoutCache = new Map();
  function cleanFlatlayCutout(url) {
    if (!url) return Promise.resolve("");
    if (flatlayCutoutCache.has(url)) return flatlayCutoutCache.get(url);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const maxSide = 640;
          const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const w = Math.max(1, Math.round(img.naturalWidth * scale));
          const h = Math.max(1, Math.round(img.naturalHeight * scale));
          const cv = document.createElement("canvas");
          cv.width = w; cv.height = h;
          const ctx = cv.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, w, h);
          const id = ctx.getImageData(0, 0, w, h);
          const d = id.data;
          let minX = w, minY = h, maxX = -1, maxY = -1;
          let hasTransparent = false;
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const i = (y * w + x) * 4;
              const a = d[i + 3];
              if (a < 245) hasTransparent = true;
              // Softly defringe semi-transparent bright white matting halo around dark cutouts
              if (a > 0 && a < 215 && d[i] > 208 && d[i + 1] > 208 && d[i + 2] > 208) {
                d[i + 3] = Math.max(0, Math.round(a * 0.25));
              }
              if (d[i + 3] > 22) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }
          if (!hasTransparent || maxX <= minX || maxY <= minY) {
            resolve(url);
            return;
          }
          ctx.putImageData(id, 0, 0);
          const pad = 4;
          const sx = Math.max(0, minX - pad), sy = Math.max(0, minY - pad);
          const sw = Math.min(w - sx, maxX - minX + 1 + pad * 2);
          const sh = Math.min(h - sy, maxY - minY + 1 + pad * 2);
          const out = document.createElement("canvas");
          out.width = sw; out.height = sh;
          out.getContext("2d").drawImage(cv, sx, sy, sw, sh, 0, 0, sw, sh);
          resolve(out.toDataURL("image/png"));
        } catch (e) {
          resolve(url);
        }
      };
      img.onerror = () => resolve(url);
      img.src = url;
    });
    flatlayCutoutCache.set(url, p);
    return p;
  }

  function buildStudio() {
    if (studio.built) return;
    studio.built = true;
    const ov = document.createElement("div");
    ov.id = "studioOverlay";
    ov.hidden = true;
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-modal", "true");
    ov.setAttribute("aria-label", "STUDIO 코디 보드");
    ov.innerHTML = `
      <div class="studio-panel">
        <header class="studio-head">
          <div class="studio-head-left">
            <span class="studio-title">STUDIO</span>
            <span class="studio-sub">플랫레이 코디 보드 · 컬러 &amp; 실루엣 조합</span>
          </div>
          <button type="button" class="studio-close" id="studioClose">닫기</button>
        </header>
        <div class="studio-body">
          <div class="studio-stage">
            <div class="studio-figure" id="studioFigure">
              <div class="studio-board-empty" id="studioBoardEmpty">
                <span class="sbe-kicker">FLAT-LAY BOARD</span>
                <span class="sbe-copy">옷장에서 옷과 액세서리를 골라<br>컬러와 실루엣을 맞춰 보세요</span>
              </div>
              <img class="studio-layer" data-slot="BOTTOM" alt="" draggable="false" hidden>
              <img class="studio-layer" data-slot="TOP" alt="" draggable="false" hidden>
              <img class="studio-layer" data-slot="OUTER" alt="" draggable="false" hidden>
              <img class="studio-layer" data-slot="SHOES" alt="" draggable="false" hidden>
              <img class="studio-layer" data-slot="ACC" alt="" draggable="false" hidden>
              <div class="studio-figure-tag" id="studioBoardTag">FLAT-LAY</div>
            </div>
            <div class="studio-slots" id="studioSlots" role="group" aria-label="코디 슬롯"></div>
          </div>
          <aside class="studio-side">
            <div class="studio-sec-head"><span>내 옷장</span><span id="studioPickerCount"></span></div>
            <div class="studio-picker" id="studioPicker"></div>
            <form class="studio-save" id="studioSaveForm" autocomplete="off">
              <input id="studioName" type="text" maxlength="28" placeholder="코디 이름 — 예: 주말 성수, 비 오는 날" aria-label="코디 이름">
              <button type="submit" id="studioSaveBtn">코디 저장</button>
            </form>
            <p class="studio-msg" id="studioMsg" hidden></p>
            <div class="studio-sec-head studio-outfits-head"><span>저장한 코디</span><span id="studioOutfitsCount"></span></div>
            <div class="studio-outfits" id="studioOutfits"></div>
          </aside>
        </div>
      </div>`;
    document.body.appendChild(ov);
    studioEls = {
      overlay: ov,
      figure: ov.querySelector("#studioFigure"),
      boardEmpty: ov.querySelector("#studioBoardEmpty"),
      boardTag: ov.querySelector("#studioBoardTag"),
      slots: ov.querySelector("#studioSlots"),
      picker: ov.querySelector("#studioPicker"),
      pickerCount: ov.querySelector("#studioPickerCount"),
      form: ov.querySelector("#studioSaveForm"),
      name: ov.querySelector("#studioName"),
      msg: ov.querySelector("#studioMsg"),
      outfits: ov.querySelector("#studioOutfits"),
      outfitsCount: ov.querySelector("#studioOutfitsCount")
    };

    ov.querySelector("#studioClose").addEventListener("click", () => closeStudio());
    ov.addEventListener("click", (e) => { if (e.target === ov) closeStudio(); });

    studioEls.slots.addEventListener("click", (e) => {
      if (e.target.closest(".studio-slot-chip.clear-btn")) {
        SLOTS.forEach((s) => { studio.equipped[s] = null; });
        studio.offsets = {};
        hapticTick(4);
        renderStudio();
        return;
      }
      const chip = e.target.closest(".studio-slot-chip[data-slot]");
      if (!chip) return;
      const slot = chip.dataset.slot;
      if (studio.equipped[slot]) {
        studio.equipped[slot] = null;
        delete studio.offsets[slot];
        hapticTick(4);
        renderStudio();
      }
    });

    /* Drag garments freely inside the flat-lay canvas (supports touch, mouse & rotated phone mode) */
    let dragState = null;
    const axisPt = (e) => document.body.classList.contains("rotated")
      ? { x: e.clientY, y: -e.clientX }
      : { x: e.clientX, y: e.clientY };

    studioEls.figure.addEventListener("pointerdown", (e) => {
      const layer = e.target.closest(".studio-layer[data-slot]");
      if (!layer || layer.hidden) return;
      e.preventDefault();
      const slot = layer.dataset.slot;
      const rect = studioEls.figure.getBoundingClientRect();
      const w = document.body.classList.contains("rotated") ? rect.height : rect.width;
      const h = document.body.classList.contains("rotated") ? rect.width : rect.height;
      if (!w || !h) return;
      const cur = studio.offsets[slot] || { x: 0, y: 0 };
      const pt = axisPt(e);
      dragState = {
        slot,
        layer,
        pointerId: e.pointerId,
        startX: pt.x,
        startY: pt.y,
        origX: cur.x,
        origY: cur.y,
        boardW: w,
        boardH: h,
        moved: false
      };
      layer.classList.add("is-dragging");
      try { layer.setPointerCapture(e.pointerId); } catch (err) {}
    });

    studioEls.figure.addEventListener("pointermove", (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const pt = axisPt(e);
      const dxPx = pt.x - dragState.startX;
      const dyPx = pt.y - dragState.startY;
      if (Math.hypot(dxPx, dyPx) > 3) dragState.moved = true;
      const nx = Math.max(-44, Math.min(44, dragState.origX + (dxPx / dragState.boardW) * 100));
      const ny = Math.max(-44, Math.min(44, dragState.origY + (dyPx / dragState.boardH) * 100));
      studio.offsets[dragState.slot] = { x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) };
      dragState.layer.style.setProperty("--dx", `${(nx / 100 * dragState.boardW).toFixed(1)}px`);
      dragState.layer.style.setProperty("--dy", `${(ny / 100 * dragState.boardH).toFixed(1)}px`);
    });

    const endDrag = (e) => {
      if (!dragState || (e.pointerId != null && e.pointerId !== dragState.pointerId)) return;
      dragState.layer.classList.remove("is-dragging");
      try { dragState.layer.releasePointerCapture(dragState.pointerId); } catch (err) {}
      if (dragState.moved) hapticTick(3);
      dragState = null;
    };
    studioEls.figure.addEventListener("pointerup", endDrag);
    studioEls.figure.addEventListener("pointercancel", endDrag);

    // Double-click / double-tap a garment on the board to snap it back to its default slot position
    studioEls.figure.addEventListener("dblclick", (e) => {
      const layer = e.target.closest(".studio-layer[data-slot]");
      if (!layer || layer.hidden) return;
      const slot = layer.dataset.slot;
      if (studio.offsets[slot]) {
        delete studio.offsets[slot];
        hapticTick(4);
        renderStudioFigure();
      }
    });

    studioEls.picker.addEventListener("click", (e) => {
      const card = e.target.closest(".studio-item[data-key]");
      if (!card) return;
      const it = itemByKey(card.dataset.key);
      if (!it) return;
      const slot = classifyFashion(it) || "TOP";
      if (studio.equipped[slot] && studio.equipped[slot] === card.dataset.key) {
        studio.equipped[slot] = null; // tap again → take off
        delete studio.offsets[slot];
      } else {
        studio.equipped[slot] = card.dataset.key; // equip (replaces same slot)
      }
      hapticTick(5);
      renderStudio();
    });

    studioEls.form.addEventListener("submit", (e) => {
      e.preventDefault();
      const picked = SLOTS.filter((s) => studio.equipped[s]);
      if (!picked.length) { showStudioMsg("옷을 먼저 골라 주세요. 옷장에서 아이템을 탭하면 보드에 올라가요."); return; }
      const rawName = (studioEls.name.value || "").trim();
      const name = (rawName || ("코디 " + (outfits.length + 1))).slice(0, 28);
      const entry = {
        id: "o_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name,
        items: Object.assign({}, studio.equipped),
        offsets: JSON.parse(JSON.stringify(studio.offsets || {})),
        createdAt: Date.now()
      };
      // same name → replace (keeps the list tidy)
      outfits = [entry].concat(outfits.filter((o) => o.name !== name));
      saveOutfits(outfits);
      studioEls.name.value = "";
      showStudioMsg("‘" + name + "’ 코디를 저장했어요.");
      renderOutfits();
    });

    studioEls.outfits.addEventListener("click", (e) => {
      const del = e.target.closest(".studio-outfit-del[data-id]");
      if (del) {
        e.stopPropagation();
        outfits = outfits.filter((o) => o.id !== del.dataset.id);
        saveOutfits(outfits);
        renderOutfits();
        showStudioMsg("코디를 삭제했어요.");
        return;
      }
      const row = e.target.closest(".studio-outfit[data-id]");
      if (!row) return;
      const o = outfits.find((x) => x.id === row.dataset.id);
      if (!o) return;
      SLOTS.forEach((s) => {
        const k = o.items && o.items[s];
        studio.equipped[s] = k && itemByKey(k) ? k : null;
      });
      studio.offsets = (o.offsets && typeof o.offsets === "object") ? JSON.parse(JSON.stringify(o.offsets)) : {};
      hapticTick(5);
      renderStudio();
      showStudioMsg("‘" + o.name + "’ 코디를 불러왔어요.");
    });

    document.addEventListener("keydown", (e) => {
      if (!studio.open || e.key !== "Escape") return;
      const inbox = document.getElementById("inboxModal");
      if (inbox && !inbox.hidden) return;
      e.preventDefault();
      e.stopPropagation();
      closeStudio();
    }, true);
  }

  let studioMsgTimer = null;
  function showStudioMsg(text) {
    if (!studioEls) return;
    studioEls.msg.textContent = text;
    studioEls.msg.hidden = !text;
    clearTimeout(studioMsgTimer);
    studioMsgTimer = setTimeout(() => { if (studioEls) studioEls.msg.hidden = true; }, 3200);
  }

  function renderStudioSlots() {
    if (!studioEls) return;
    const filledCount = SLOTS.filter((s) => itemByKey(studio.equipped[s])).length;
    const chips = SLOTS.map((s) => {
      const it = itemByKey(studio.equipped[s]);
      return `<button type="button" class="studio-slot-chip${it ? " filled" : ""}" data-slot="${s}" aria-label="${s}${it ? " · " + esc(it.title) + " (탭해서 빼기)" : " 비어 있음"}">
        <span class="ss-slot">${s}</span><span class="ss-name">${it ? esc(it.title) : "—"}</span>
      </button>`;
    });
    if (filledCount > 0) {
      chips.push(`<button type="button" class="studio-slot-chip clear-btn" aria-label="코디 보드 초기화"><span class="ss-slot">CLEAR</span></button>`);
    }
    studioEls.slots.innerHTML = chips.join("");
  }

  function renderStudioFigure() {
    if (!studioEls) return;
    const hasOuter = !!itemByKey(studio.equipped.OUTER);
    const hasTop = !!itemByKey(studio.equipped.TOP);
    const count = SLOTS.filter((s) => itemByKey(studio.equipped[s])).length;
    studioEls.figure.classList.toggle("has-both-upper", hasOuter && hasTop);
    if (studioEls.boardEmpty) studioEls.boardEmpty.hidden = count > 0;
    if (studioEls.boardTag) {
      studioEls.boardTag.textContent = count > 0 ? `FLAT-LAY · ${count} ${count === 1 ? "PIECE" : "PIECES"}` : "FLAT-LAY";
    }
    const rect = studioEls.figure.getBoundingClientRect();
    const boardW = (document.body.classList.contains("rotated") ? rect.height : rect.width) || 320;
    const boardH = (document.body.classList.contains("rotated") ? rect.width : rect.height) || 400;
    SLOTS.forEach((slot) => {
      const img = studioEls.figure.querySelector(`.studio-layer[data-slot="${slot}"]`);
      if (!img) return;
      const it = itemByKey(studio.equipped[slot]);
      if (!it) {
        img.hidden = true;
        img.removeAttribute("src");
        img.removeAttribute("data-raw-src");
        img.removeAttribute("data-kind");
        img.style.setProperty("--dx", "0px");
        img.style.setProperty("--dy", "0px");
        return;
      }
      const rawSrc = it.frontImageUrl || it.imageUrl || "";
      img.alt = it.title || slot;
      img.hidden = !rawSrc;
      if (slot === "ACC") img.dataset.kind = accKind(it); else img.removeAttribute("data-kind");
      const m = microFor(it);
      const off = studio.offsets[slot] || { x: 0, y: 0 };
      img.style.setProperty("--mrot", m.rot + "deg");
      img.style.setProperty("--mx", m.mx + "%");
      img.style.setProperty("--my", m.my + "%");
      img.style.setProperty("--ms", m.ms);
      img.style.setProperty("--dx", `${((off.x || 0) / 100 * boardW).toFixed(1)}px`);
      img.style.setProperty("--dy", `${((off.y || 0) / 100 * boardH).toFixed(1)}px`);
      if (rawSrc && img.dataset.rawSrc !== rawSrc) {
        img.dataset.rawSrc = rawSrc;
        img.setAttribute("src", rawSrc);
        cleanFlatlayCutout(rawSrc).then((cleanUrl) => {
          if (cleanUrl && img.dataset.rawSrc === rawSrc && !img.hidden) {
            img.setAttribute("src", cleanUrl);
          }
        });
      }
    });
  }

  function renderStudioPicker() {
    if (!studioEls) return;
    const all = fashionItems();
    const eq = new Set(SLOTS.map((s) => studio.equipped[s]).filter(Boolean));
    studioEls.pickerCount.textContent = all.length + "벌";
    if (!all.length) {
      studioEls.picker.innerHTML = `<div class="studio-empty">아직 불러온 패션 아이템이 없어요.</div>`;
      return;
    }
    studioEls.picker.innerHTML = all.map((it) => {
      const key = itemKeyOf(it);
      const slot = classifyFashion(it) || "TOP";
      const src = it.frontImageUrl || it.imageUrl || "";
      const on = eq.has(key);
      return `<button type="button" class="studio-item${on ? " equipped" : ""}" data-key="${esc(key)}" aria-pressed="${on ? "true" : "false"}" aria-label="${esc(it.title)} — ${slot} ${on ? "장착됨" : "장착"}">
        <span class="si-thumb"><img src="${esc(src)}" alt="" loading="lazy" decoding="async" draggable="false"></span>
        <span class="si-meta"><span class="si-slot">${slot}</span><span class="si-name">${esc(it.title)}</span></span>
        <span class="si-state">${on ? "장착" : "＋"}</span>
      </button>`;
    }).join("");
  }

  function renderOutfits() {
    if (!studioEls) return;
    studioEls.outfitsCount.textContent = outfits.length + "개";
    if (!outfits.length) {
      studioEls.outfits.innerHTML = `<div class="studio-empty">아직 저장한 코디가 없어요. 위에서 이름을 붙여 저장해 보세요.</div>`;
      return;
    }
    studioEls.outfits.innerHTML = outfits.map((o) => {
      const count = SLOTS.filter((s) => o.items && o.items[s]).length;
      const slots = SLOTS.filter((s) => o.items && o.items[s]).join(" · ");
      return `<div class="studio-outfit" data-id="${esc(o.id)}" role="button" tabindex="0" aria-label="${esc(o.name)} 코디 불러오기">
        <span class="so-main">
          <span class="so-name">${esc(o.name)}</span>
          <span class="so-slots">${slots || "—"} · ${count}벌</span>
        </span>
        <button type="button" class="studio-outfit-del" data-id="${esc(o.id)}" aria-label="${esc(o.name)} 삭제">×</button>
      </div>`;
    }).join("");
    studioEls.outfits.querySelectorAll(".studio-outfit").forEach((row) => {
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); row.click(); }
      });
    });
  }

  function renderStudio() {
    if (!studioEls) return;
    renderStudioSlots();
    renderStudioFigure();
    renderStudioPicker();
    renderOutfits();
  }

  /* the canvas can change size (rotation, the larger full-screen board): re-place the pieces,
     whose offsets are stored as % of the board, so saved outfits keep their proportions */
  let studioResizeRaf = 0;
  window.addEventListener("resize", () => {
    if (!studio.open || studioResizeRaf) return;
    studioResizeRaf = requestAnimationFrame(() => { studioResizeRaf = 0; if (studio.open) renderStudioFigure(); });
  }, { passive: true });

  function openStudio() {
    buildStudio();
    closeFashionPanel();
    studio.open = true;
    studioEls.overlay.hidden = false;
    renderStudio();
    wakeChrome();
    requestAnimationFrame(() => studioEls.overlay.classList.add("open"));
    const closeBtn = studioEls.overlay.querySelector("#studioClose");
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }
  function closeStudio() {
    if (!studio.open || !studioEls) return;
    studio.open = false;
    studioEls.overlay.classList.remove("open");
    studioEls.overlay.hidden = true;
    showStudioMsg("");
  }

  /* ============================================================
     3) MUSIC — ALL · TRACKS · ALBUMS
     ============================================================ */
  const musicState = { tab: "ALL", tag: "ALL" };
  let musicSegEl = null;
  let musicTagBarEl = null;
  const IGNORED_MUSIC_TAGS = new Set(["유튜브뮤직", "youtube music", "youtube", "ytm"]);

  function isAlbumItem(it) {
    const md = mdOf(it);
    const rt = String(md.release_type || "").toLowerCase();
    const kind = String(md.kind || "").toLowerCase();
    return rt === "album" || kind === "album" || md.is_album === true || md.is_album === "true";
  }
  function getMusicTags(list) {
    const counts = new Map();
    for (const it of (list || [])) {
      const tags = Array.isArray(it.tags) ? it.tags : [];
      for (const raw of tags) {
        const t = String(raw || "").trim();
        if (!t || IGNORED_MUSIC_TAGS.has(t.toLowerCase())) continue;
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"))
      .map(([tag]) => tag);
  }
  function applyMusicView(list) {
    // Jan 1: the type/tag rows are gone from MUSIC, so nothing may stay filtered out of sight.
    musicState.tab = "ALL"; musicState.tag = "ALL";
    let arr = Array.isArray(list) ? list.slice() : [];
    if (musicState.tab === "TRACKS") arr = arr.filter((it) => !isAlbumItem(it));
    else if (musicState.tab === "ALBUMS") arr = arr.filter((it) => isAlbumItem(it));
    if (musicState.tag && musicState.tag !== "ALL") {
      arr = arr.filter((it) => Array.isArray(it.tags) && it.tags.some((t) => String(t || "").trim() === musicState.tag));
    }
    return arr;
  }
  function renderMusicSeg() {
    if (musicSegEl) {
      musicSegEl.querySelectorAll(".ms-btn").forEach((b) => {
        const on = b.dataset.mv === musicState.tab;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    const all = musicItems();
    if (musicTagBarEl) {
      const tags = getMusicTags(all);
      if (musicState.tag !== "ALL" && !tags.includes(musicState.tag)) {
        musicState.tag = "ALL";
      }
      if (tags.length === 0) {
        musicTagBarEl.innerHTML = "";
        musicTagBarEl.hidden = true;
      } else {
        musicTagBarEl.hidden = false;
        const chips = ["ALL", ...tags];
        musicTagBarEl.innerHTML = chips.map((tag) => {
          const on = tag === musicState.tag;
          const esc = tag.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
          return `<button type="button" class="mt-pill${on ? " active" : ""}" data-mtag="${esc}" aria-pressed="${on ? "true" : "false"}">${esc}</button>`;
        }).join("");
      }
    }
    const shown = applyMusicView(all).length;
    refreshEmptyAndCount("music", shown, all.length);
  }
  function ensureMusicUI() {
    if (!musicSegEl) {
      musicSegEl = document.createElement("div");
      musicSegEl.id = "musicSeg";
      musicSegEl.className = "music-seg";
      musicSegEl.setAttribute("role", "group");
      musicSegEl.setAttribute("aria-label", "MUSIC 분류");
      musicSegEl.innerHTML = `<button type="button" class="ms-btn active" data-mv="ALL" aria-pressed="true">ALL</button>
        <button type="button" class="ms-btn" data-mv="TRACKS" aria-pressed="false">TRACKS</button>
        <button type="button" class="ms-btn" data-mv="ALBUMS" aria-pressed="false">ALBUMS</button>`;
      const chrome = shelfEl.querySelector(".shelf-chrome");
      if (chrome) chrome.appendChild(musicSegEl); else shelfEl.appendChild(musicSegEl);
      musicSegEl.addEventListener("click", (e) => {
        const btn = e.target.closest(".ms-btn[data-mv]");
        if (!btn) return;
        e.stopPropagation();
        const tab = btn.dataset.mv;
        if (musicState.tab === tab) return;
        musicState.tab = tab;
        hapticTick(4);
        rebuildCategoryTrack("music");
      });
    }
    if (!musicTagBarEl) {
      musicTagBarEl = document.createElement("div");
      musicTagBarEl.id = "musicTagBar";
      musicTagBarEl.className = "music-tag-bar";
      musicTagBarEl.setAttribute("role", "group");
      musicTagBarEl.setAttribute("aria-label", "음악 카테고리");
      shelfEl.appendChild(musicTagBarEl);
      musicTagBarEl.addEventListener("click", (e) => {
        const btn = e.target.closest(".mt-pill[data-mtag]");
        if (!btn) return;
        e.stopPropagation();
        const tag = btn.dataset.mtag;
        if (musicState.tag === tag) return;
        musicState.tag = tag;
        hapticTick(4);
        rebuildCategoryTrack("music");
      });
    }
  }

  /* ============================================================
     4) FURNITURE — 360° .glb model-viewer (lazy CDN ESM, quiet fallback)
     ============================================================ */
  const MODEL_VIEWER_URL = "https://cdn.jsdelivr.net/npm/@google/model-viewer@4.4.0/dist/model-viewer.min.js";
  let mvImportPromise = null;
  let furnView = null; // { item, modelUrl, mode, mv, failed, ready, timer }
  let furnModeToggle = null, furnAutoBtn = null;

  function modelUrlOf(item) {
    const md = mdOf(item);
    let u = md.model_url || item.modelUrl || "";
    if (!u && typeof md.model_file === "string" && md.model_file) {
      u = /^(\.?\/|https?:)/.test(md.model_file) ? md.model_file : "./" + md.model_file.replace(/^\/+/, "");
    }
    if (typeof normalizeAssetUrl === "function") u = normalizeAssetUrl(u);
    return u || "";
  }
  function ensureModelViewer() {
    if (window.customElements && customElements.get("model-viewer")) return Promise.resolve(true);
    if (mvImportPromise) return mvImportPromise;
    mvImportPromise = import(/* webpackIgnore: true */ MODEL_VIEWER_URL)
      .then(() => customElements.whenDefined("model-viewer"))
      .then(() => true)
      .catch(() => { mvImportPromise = null; return false; });
    return mvImportPromise;
  }
  function ensureFurnControls() {
    if (furnModeToggle) return;
    const actions = document.querySelector("#detailCover .detail-actions");
    if (!actions) return;
    furnModeToggle = document.createElement("div");
    furnModeToggle.id = "furnModeToggle";
    furnModeToggle.className = "furn-mode-toggle";
    furnModeToggle.hidden = true;
    furnModeToggle.setAttribute("role", "group");
    furnModeToggle.setAttribute("aria-label", "가구 보기 전환");
    furnModeToggle.innerHTML = `<button type="button" data-mode="3d" class="active" aria-pressed="true">3D</button><button type="button" data-mode="photo" aria-pressed="false">PHOTO</button>`;
    actions.appendChild(furnModeToggle);

    furnAutoBtn = document.createElement("button");
    furnAutoBtn.type = "button";
    furnAutoBtn.id = "furnAutoBtn";
    furnAutoBtn.className = "ghost furn-auto-btn";
    furnAutoBtn.hidden = true;
    furnAutoBtn.textContent = "AUTO 360°";
    furnAutoBtn.setAttribute("aria-pressed", "true");
    furnAutoBtn.setAttribute("aria-label", "자동 회전 토글");
    actions.appendChild(furnAutoBtn);

    furnModeToggle.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-mode]");
      if (!btn || !furnView) return;
      setFurnMode(btn.dataset.mode);
      hapticTick(4);
    });
    furnAutoBtn.addEventListener("click", () => {
      if (!furnView || !furnView.mv) return;
      const mv = furnView.mv;
      const on = !mv.hasAttribute("auto-rotate");
      if (on) mv.setAttribute("auto-rotate", ""); else mv.removeAttribute("auto-rotate");
      furnAutoBtn.setAttribute("aria-pressed", on ? "true" : "false");
      furnAutoBtn.classList.toggle("on", on);
      hapticTick(4);
    });
  }
  function syncFurnModeUI(mode) {
    if (!furnModeToggle) return;
    furnModeToggle.querySelectorAll("button[data-mode]").forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if (furnAutoBtn) furnAutoBtn.hidden = mode !== "3d" || !furnView || furnView.failed;
  }
  function setFurnMode(mode) {
    if (!furnView) return;
    const detailEl = document.getElementById("detail");
    const modelEl = document.getElementById("detailModel");
    const img = document.getElementById("detailImg");
    const wantPhoto = mode === "photo";
    furnView.mode = wantPhoto ? "photo" : "3d";
    detailEl.classList.toggle("show-photo", wantPhoto);
    if (modelEl) modelEl.hidden = wantPhoto;
    if (img) img.hidden = !wantPhoto;
    if (detailState) detailState.showPhoto = wantPhoto;
    if (furnModeToggle) furnModeToggle.hidden = false;
    syncFurnModeUI(furnView.mode);
  }
  function furnFallbackToPhoto(item, reason) {
    if (!furnView) return;
    furnView.failed = true;
    furnView.reason = reason || "error";
    const modelEl = document.getElementById("detailModel");
    const img = document.getElementById("detailImg");
    const detailEl = document.getElementById("detail");
    const toggle = document.getElementById("detailToggle");
    const thumb = document.getElementById("detailThumb");
    if (furnModeToggle) furnModeToggle.hidden = true;
    if (furnAutoBtn) furnAutoBtn.hidden = true;
    if (item && item.imageUrl && img) {
      // quiet fallback: show the real 2D cutout photo instead of the 3D model
      if (modelEl) { modelEl.innerHTML = ""; modelEl.hidden = true; }
      if (img) { img.hidden = false; img.src = item.imageUrl; }
      detailEl.classList.add("show-photo");
      if (detailState) detailState.showPhoto = true;
      if (toggle) toggle.hidden = true;
      if (thumb) thumb.hidden = true;
    } else if (modelEl) {
      // no photo: fall back to the original procedural CSS model + old photo toggle
      modelEl.hidden = false;
      modelEl.innerHTML = typeof furnitureModelHTML === "function" ? furnitureModelHTML(item.form || "chair") : "";
      if (img) img.hidden = true;
      if (detailEl.classList.contains("show-photo")) {
        detailEl.classList.remove("show-photo");
        if (detailState) detailState.showPhoto = false;
      }
      if (toggle) { toggle.hidden = false; toggle.textContent = "사진 보기"; }
    }
    detailEl.dataset.furnViewer = "fallback:" + furnView.reason;
  }

  function onDetailOpenFurniture(item) {
    ensureFurnControls();
    const detailEl = document.getElementById("detail");
    const modelEl = document.getElementById("detailModel");
    const oldToggle = document.getElementById("detailToggle");
    const thumb = document.getElementById("detailThumb");
    const modelUrl = modelUrlOf(item);
    detailEl.dataset.furnViewer = "";
    if (modelUrl) {
      furnView = { item, modelUrl, mode: "3d", mv: null, failed: false, ready: false, timer: null };
      // real 360° GLB viewer first; if anything fails it quietly falls back to the cutout photo
      modelEl.innerHTML = `
        <div class="mv-loader" aria-hidden="true"><span></span></div>
        <model-viewer class="mv" src="${esc(modelUrl)}" alt="${esc(item.title)}"
          camera-controls disable-pan touch-action="pan-y"
          auto-rotate auto-rotate-delay="2200" rotation-per-second="16deg"
          camera-orbit="32deg 74deg 108%" field-of-view="30deg"
          min-camera-orbit="auto auto 45%" max-camera-orbit="auto auto 220%"
          shadow-intensity="0.9" shadow-softness="0.85" exposure="1.06" environment-image="neutral"
          interaction-prompt="none" reveal="auto" loading="eager" poster=""></model-viewer>`;
      modelEl.hidden = false;
      modelEl.classList.add("has-mv");
      if (detailEl.classList.contains("show-photo")) detailEl.classList.remove("show-photo");
      const img = document.getElementById("detailImg");
      if (img) img.hidden = true;
      if (oldToggle) oldToggle.hidden = true;
      if (thumb) thumb.hidden = true;
      if (furnModeToggle) furnModeToggle.hidden = false;
      const mv = modelEl.querySelector("model-viewer");
      furnView.mv = mv;
      if (furnAutoBtn) { furnAutoBtn.hidden = false; furnAutoBtn.classList.add("on"); furnAutoBtn.setAttribute("aria-pressed", "true"); }
      syncFurnModeUI("3d");
      detailEl.dataset.furnViewer = "loading";
      const token = furnView;
      const markReady = () => {
        if (furnView !== token) return;
        token.ready = true;
        modelEl.classList.add("mv-ready");
        detailEl.dataset.furnViewer = "3d";
        clearTimeout(token.timer);
      };
      const fail = (why) => {
        if (furnView !== token || token.failed) return;
        clearTimeout(token.timer);
        furnFallbackToPhoto(item, why);
      };
      if (mv) {
        mv.addEventListener("load", markReady, { once: true });
        mv.addEventListener("error", () => fail("model-error"));
      }
      ensureModelViewer().then((ok) => {
        if (furnView !== token) return;
        if (!ok) { fail("cdn-error"); return; }
        if (mv && mv.loaded) markReady();
      });
      token.timer = setTimeout(() => { if (furnView === token && !token.ready) fail("timeout"); }, 14000);
    } else if (furnModeToggle) {
      furnModeToggle.hidden = true;
      if (furnAutoBtn) furnAutoBtn.hidden = true;
      modelEl.classList.remove("has-mv", "mv-ready");
    }
  }
  function onDetailCloseV7() {
    if (furnView) {
      if (furnView.timer) clearTimeout(furnView.timer);
      furnView = null;
    }
    const detailEl = document.getElementById("detail");
    const modelEl = document.getElementById("detailModel");
    const toggle = document.getElementById("detailToggle");
    if (detailEl) {
      detailEl.dataset.furnViewer = "";
      if (detailEl.classList.contains("show-photo") && detailEl.dataset.cat === "furniture") detailEl.classList.remove("show-photo");
    }
    if (modelEl) { modelEl.classList.remove("has-mv", "mv-ready"); modelEl.innerHTML = ""; modelEl.hidden = false; }
    if (furnModeToggle) furnModeToggle.hidden = true;
    if (furnAutoBtn) furnAutoBtn.hidden = true;
    if (toggle && detailEl && detailEl.dataset.cat === "furniture") toggle.hidden = true;
  }

  /* ============================================================
     FILM detail — show md.synopsis (줄거리) and md.description (감상 노트) together when both exist & differ
     ============================================================ */
  function ensureFilmDescEl() {
    const info = document.getElementById("detailInfo");
    if (!info) return null;
    let el = info.querySelector("#filmDesc");
    if (el) return el;
    const syn = document.getElementById("dSynopsis");
    const synLabel = document.createElement("div");
    synLabel.id = "filmSynLabel";
    synLabel.className = "fd-label";
    synLabel.textContent = "줄거리";
    synLabel.hidden = true;
    if (syn && syn.parentNode === info) info.insertBefore(synLabel, syn);
    el = document.createElement("div");
    el.id = "filmDesc";
    el.className = "film-desc";
    el.hidden = true;
    el.innerHTML = `<span class="fd-label">감상 노트</span><p class="fd-text" id="filmDescText"></p>`;
    // keep film-enhance's "줄거리 더 보기" button directly under the synopsis; the note block goes below it
    const synMore = info.querySelector("#filmSynMore");
    if (synMore && synMore.parentNode === info) info.insertBefore(el, synMore.nextSibling);
    else if (syn && syn.parentNode === info) info.insertBefore(el, syn.nextSibling);
    else info.appendChild(el);
    return el;
  }
  function onDetailOpenFilmDesc(item) {
    const el = ensureFilmDescEl();
    if (!el) return;
    const synLabel = document.getElementById("filmSynLabel");
    const textEl = el.querySelector("#filmDescText");
    if (!item || item.category !== "film") {
      el.hidden = true;
      if (textEl) textEl.textContent = "";
      if (synLabel) synLabel.hidden = true;
      return;
    }
    const md = mdOf(item);
    const syn = normText(md.synopsis || "");
    const descRaw = String(md.description || item.description || "").trim();
    const desc = normText(descRaw);
    // Both present and different → show 줄거리 (synopsis) and 감상 노트 (description) as two blocks.
    // Only one present (or identical) → existing single synopsis line stays and no duplicate block is shown.
    if (syn && desc && syn !== desc) {
      if (synLabel) synLabel.hidden = false;
      if (textEl) textEl.textContent = descRaw;
      el.hidden = false;
    } else {
      if (synLabel) synLabel.hidden = true;
      if (textEl) textEl.textContent = "";
      el.hidden = true;
    }
  }

  /* ============================================================
     MUSIC detail — description block (playlist / status / source stay hidden in app.js)
     ============================================================ */
  function normText(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
  function ensureMusicDescEl() {
    const info = document.getElementById("detailInfo");
    if (!info) return null;
    let el = info.querySelector("#musicDesc");
    if (el) return el;
    el = document.createElement("div");
    el.id = "musicDesc";
    el.className = "music-desc";
    el.hidden = true;
    el.innerHTML = `<span class="md-label">곡 설명</span><p class="md-text" id="musicDescText"></p>`;
    const meta = document.getElementById("dMeta");
    if (meta && meta.parentNode === info) info.insertBefore(el, meta);
    else info.appendChild(el);
    return el;
  }
  function onDetailOpenMusic(item) {
    const el = ensureMusicDescEl();
    const dTags = document.getElementById("dTags");
    if (dTags && !dTags.textContent.trim()) dTags.hidden = true; // film-enhance unhides empty tags for other rooms
    if (!item || item.category !== "music") { if (el) el.hidden = true; return; }
    const md = mdOf(item);
    const desc = normText(md.description || item.description || md.desc || "");
    const whyEl = document.getElementById("dWhy");
    const why = (whyEl && !whyEl.hidden) ? normText(whyEl.textContent) : "";
    if (!el) return;
    const textEl = el.querySelector("#musicDescText");
    if (desc && desc !== why) {
      if (textEl) textEl.textContent = desc;
      el.hidden = false;
    } else {
      if (textEl) textEl.textContent = "";
      el.hidden = true; // no description, or same as why → never duplicate
    }
  }

  /* ============================================================
     Hooks
     ============================================================ */
  function onShelfBuilt(cat) {
    if (cat === "fashion") {
      ensureFashionUI();
      if (fashionPanelOpen) setFashionPanelOpen(false);
      renderFashionToolbar();
      refreshEmptyAndCount("fashion", shelfItems.length, fashionItems().length);
    } else if (fashionPanelOpen) {
      setFashionPanelOpen(false);
    }
    if (cat !== "fashion" && studio.open) closeStudio();
    if (cat === "music") {
      ensureMusicUI();
      renderMusicSeg();
    } else if (musicTagBarEl) {
      musicTagBarEl.hidden = true;
    }
    if (cat !== "book") {
      // restore empty-state sub text changed by a filtered empty view
      const sub = emptySubEl();
      if (sub && origEmptySub !== null && cat !== "fashion" && cat !== "music") sub.textContent = origEmptySub;
    }
  }

  function onDetailOpen(item) {
    if (fashionPanelOpen) setFashionPanelOpen(false);
    if (studio.open) closeStudio();
    onDetailOpenFilmDesc(item);
    onDetailOpenMusic(item);
    if (!item || item.category !== "furniture") {
      // cleanup a viewer if the user flipped from a furniture detail to another room via FilmEnhance
      if (furnView) onDetailCloseV7();
      return;
    }
    onDetailOpenFurniture(item);
  }

  function onDetailClose() {
    onDetailCloseV7();
    const el = document.getElementById("musicDesc");
    if (el) el.hidden = true;
    const fd = document.getElementById("filmDesc");
    if (fd) fd.hidden = true;
    const fl = document.getElementById("filmSynLabel");
    if (fl) fl.hidden = true;
  }

  window.TasteV7 = {
    applyFashionView,
    applyMusicView,
    onShelfBuilt,
    onDetailOpen,
    onDetailClose,
    _classifyFashion: classifyFashion,
    _classifyMusic: (it) => (isAlbumItem(it) ? "ALBUMS" : "TRACKS"),
    _fashionState: fashionState,
    _musicState: musicState,
    _studio: studio,
    _openStudio: openStudio,
    _closeStudio: closeStudio,
    _FASHION_TYPES: FASHION_TYPES,
    _SLOTS: SLOTS,
    _outfitsKey: STUDIO_OUTFITS_KEY
  };
})();
