"use strict";
/* ============================================================
   Taste v9 — Living Room, Proximity Lighting, Circadian Ambience,
   Random Pick, Anniversary Halo & Colored Vinyl Palette
   ============================================================ */
(function () {
  const REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------- 1) Circadian Room Lighting (real local clock) ---------- */
  function applyTimeOfDay() {
    const room = $("#room");
    if (!room) return;
    const h = new Date().getHours();
    let tod = "day";
    if (h >= 6 && h < 11) tod = "morning";
    else if (h >= 17 && h < 20) tod = "sunset";
    else if (h >= 20 || h < 6) tod = "night";
    room.dataset.tod = tod;
  }

  /* ---------- 2) Inject Room Light Layers (#roomNightWash, #roomCursorLight) ---------- */
  function ensureRoomLightLayers() {
    const stage = $("#roomStage");
    if (!stage) return;
    if (!$("#roomNightWash")) {
      const nw = document.createElement("div");
      nw.id = "roomNightWash";
      nw.setAttribute("aria-hidden", "true");
      stage.appendChild(nw);
    }
    if (!$("#roomCursorLight")) {
      const cl = document.createElement("div");
      cl.id = "roomCursorLight";
      cl.setAttribute("aria-hidden", "true");
      stage.appendChild(cl);
    }
  }

  /* ---------- 3) Sequential First-Entry Intro Light Wave ---------- */
  let introCancelled = false;
  const introTimers = [];
  function cancelRoomIntro() {
    if (introCancelled) return;
    introCancelled = true;
    while (introTimers.length) clearTimeout(introTimers.pop());
    $$("#roomSvg .obj.intro-glow").forEach((el) => el.classList.remove("intro-glow"));
  }
  function runRoomIntro() {
    if (REDUCED) return;
    try {
      if (sessionStorage.getItem("taste_room_intro_seen_v9") === "1") return;
      sessionStorage.setItem("taste_room_intro_seen_v9", "1");
    } catch (e) {}
    const order = ["book", "film", "music", "fashion", "furniture"];
    const objs = order.map((c) => $(`#roomSvg .obj[data-cat="${c}"]`)).filter(Boolean);
    if (!objs.length) return;
    const startDelay = 520;
    const stepMs = 260;
    const holdMs = 760;
    objs.forEach((el, idx) => {
      const t1 = setTimeout(() => {
        if (introCancelled || $("#room").hidden) return;
        el.classList.add("intro-glow");
      }, startDelay + idx * stepMs);
      const t2 = setTimeout(() => {
        el.classList.remove("intro-glow");
      }, startDelay + idx * stepMs + holdMs);
      introTimers.push(t1, t2);
    });
  }

  /* ---------- 4) Pointer / Touch Proximity Light + Room Focus Dimming ---------- */
  function initProximityLight() {
    const room = $("#room");
    const stage = $("#roomStage");
    if (!room || !stage) return;
    const objs = $$("#roomSvg .obj");
    if (!objs.length) return;

    let targetX = 50, targetY = 50, curX = 50, curY = 50;
    let active = false, raf = null;

    function setFocusPoint(el) {
      if (!el) { room.classList.remove("has-prox-focus"); return; }
      const br = el.getBoundingClientRect();
      const rr = room.getBoundingClientRect();
      if (!rr.width || !rr.height) return;
      const fx = ((br.left + br.width * 0.5 - rr.left) / rr.width) * 100;
      const fy = ((br.top + br.height * 0.48 - rr.top) / rr.height) * 100;
      room.style.setProperty("--px-fx", Math.max(4, Math.min(96, fx)).toFixed(1) + "%");
      room.style.setProperty("--px-fy", Math.max(8, Math.min(92, fy)).toFixed(1) + "%");
      room.classList.add("has-prox-focus");
    }

    function updateProx(clientX, clientY) {
      const r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      targetX = ((clientX - r.left) / r.width) * 100;
      targetY = ((clientY - r.top) / r.height) * 100;
      active = true;
      stage.style.setProperty("--cur-on", "1");

      const radius = Math.max(220, Math.min(r.width, r.height) * 0.42);
      let bestEl = null, bestP = 0;
      objs.forEach((el) => {
        const br = el.getBoundingClientRect();
        if (!br.width && !br.height) return;
        const cx = br.left + br.width * 0.5;
        const cy = br.top + br.height * 0.48;
        const dist = Math.hypot(clientX - cx, clientY - cy);
        const p = Math.max(0, Math.min(1, 1 - dist / radius));
        const p2 = p * p;
        el.style.setProperty("--prox", p2.toFixed(3));
        if (p2 > bestP) { bestP = p2; bestEl = el; }
      });
      if (bestP > 0.24 && bestEl) setFocusPoint(bestEl);
      else room.classList.remove("has-prox-focus");
      if (!raf) raf = requestAnimationFrame(tick);
    }

    function tick() {
      raf = null;
      curX += (targetX - curX) * 0.14;
      curY += (targetY - curY) * 0.14;
      stage.style.setProperty("--cur-x", curX.toFixed(2) + "%");
      stage.style.setProperty("--cur-y", curY.toFixed(2) + "%");
      if (active && (Math.abs(targetX - curX) > 0.08 || Math.abs(targetY - curY) > 0.08)) {
        raf = requestAnimationFrame(tick);
      }
    }

    function clearProx() {
      active = false;
      stage.style.setProperty("--cur-on", "0");
      room.classList.remove("has-prox-focus");
      objs.forEach((el) => el.style.setProperty("--prox", "0"));
    }

    objs.forEach((el) => {
      el.addEventListener("pointerenter", () => setFocusPoint(el), { passive: true });
      el.addEventListener("focus", () => setFocusPoint(el), { passive: true });
      el.addEventListener("blur", () => room.classList.remove("has-prox-focus"), { passive: true });
    });

    room.addEventListener("pointermove", (e) => {
      if (room.hidden || room.classList.contains("zooming")) return;
      if (e.pointerType === "mouse") cancelRoomIntro();
      updateProx(e.clientX, e.clientY);
    }, { passive: true });
    room.addEventListener("pointerdown", () => cancelRoomIntro(), { passive: true });
    room.addEventListener("pointerleave", clearProx, { passive: true });
  }

  /* ---------- 5) Random Pick ("다시 꺼내보기") & Anniversary Glow ---------- */
  function initRandomPick() {
    const chrome = $("#roomChrome");
    if (!chrome || $("#randomPickBtn")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "randomPickBtn";
    btn.className = "glass-icon";
    btn.setAttribute("aria-label", "랜덤으로 하나 꺼내보기");
    btn.title = "랜덤 꺼내보기";
    btn.innerHTML = `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M10 2.6 L11.7 8.3 L17.4 10 L11.7 11.7 L10 17.4 L8.3 11.7 L2.6 10 L8.3 8.3 Z"/>
    </svg>`;
    chrome.insertBefore(btn, chrome.firstChild);
    btn.addEventListener("click", () => {
      if (typeof window.__tasteRandomPick === "function") {
        window.__tasteRandomPick();
      }
    });
  }

  function applyAnniversaryGlow(items) {
    if (!Array.isArray(items) || !items.length) return;
    const now = new Date();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    const yr = now.getFullYear();
    const cats = new Set();
    items.forEach((it) => {
      const md = (it && it.metadata) || {};
      const dateStr = md.read_at || md.finished_at || md.watched_at || it.created_at || "";
      if (!dateStr) return;
      const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!match) return;
      const iy = Number(match[1]), im = Number(match[2]), id = Number(match[3]);
      if (iy < yr && im === m && id === d && it.category) cats.add(it.category);
    });
    $$("#roomSvg .obj").forEach((el) => {
      if (cats.has(el.dataset.cat)) el.setAttribute("data-anniversary", "1");
      else el.removeAttribute("data-anniversary");
    });
  }

  /* ---------- 6) Audiophile Colored Vinyl Palette (Plastic-inspired) ---------- */
  const VINYL_PALETTES = [
    // Deep Smoked Burgundy
    { base: "#231015", mid: "#361821", hi: "#4a222e", rim: "rgba(232,146,168,.24)", sheen: "rgba(255,212,222,.10)" },
    // Translucent Cognac Amber
    { base: "#261a0e", mid: "#3d2a16", hi: "#543a1e", rim: "rgba(246,198,132,.26)", sheen: "rgba(255,232,188,.11)" },
    // Midnight Cobalt
    { base: "#101828", mid: "#1a2842", hi: "#24395c", rim: "rgba(156,196,255,.24)", sheen: "rgba(208,228,255,.10)" },
    // Deep Forest Olive
    { base: "#131e18", mid: "#1e3026", hi: "#2a4435", rim: "rgba(164,218,184,.22)", sheen: "rgba(214,244,224,.09)" },
    // Warm Slate Plum
    { base: "#1d1524", mid: "#2e2139", hi: "#402e4f", rim: "rgba(208,176,244,.22)", sheen: "rgba(232,212,255,.10)" },
    // Classic Audiophile Jet Black (with subtle warm luster)
    { base: "#0d0c0b", mid: "#181614", hi: "#22201d", rim: "rgba(240,232,218,.16)", sheen: "rgba(255,248,236,.08)" },
    // Smoked Terracotta
    { base: "#281510", mid: "#3f2219", hi: "#572f23", rim: "rgba(244,174,146,.24)", sheen: "rgba(255,220,204,.10)" },
  ];

  function hashVinyl(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function vinylStyleFor(item) {
    const md = (item && item.metadata) || {};
    if (md.vinyl_color && /^#[0-9a-f]{6}$/i.test(md.vinyl_color)) {
      return {
        base: md.vinyl_color,
        mid: md.vinyl_color,
        hi: md.vinyl_color,
        rim: "rgba(255,248,236,.22)",
        sheen: "rgba(255,248,236,.10)"
      };
    }
    const key = (item && (item.id || item.title)) || "lp";
    return VINYL_PALETTES[hashVinyl(key) % VINYL_PALETTES.length];
  }

  function vinylCssVars(item) {
    const p = vinylStyleFor(item);
    return `--vinyl-base:${p.base};--vinyl-mid:${p.mid};--vinyl-hi:${p.hi};--vinyl-rim:${p.rim};--vinyl-sheen:${p.sheen}`;
  }

  /* ---------- 7) Materiality: Cover Color Aura & Surface Textures ---------- */
  const auraCache = new Map();
  const FILM_MOOD_PALETTES = [
    ["rgba(74,116,162,.28)", "rgba(38,62,92,.14)", "rgba(182,196,214,.10)"],   // Cool Noir / Slate
    ["rgba(196,128,68,.28)", "rgba(122,68,32,.14)", "rgba(232,188,128,.10)"],   // Warm Amber Drama
    ["rgba(92,138,118,.26)", "rgba(42,74,62,.14)", "rgba(174,212,196,.09)"],    // Forest / Indie
    ["rgba(156,78,92,.28)", "rgba(84,36,48,.14)", "rgba(222,148,162,.09)"],     // Crimson / Romance
    ["rgba(86,92,158,.28)", "rgba(44,48,96,.14)", "rgba(172,178,236,.10)"],     // Deep Indigo Sci-Fi
  ];

  function fallbackAura(item) {
    const md = (item && item.metadata) || {};
    const g = [
      Array.isArray(md.genres) ? md.genres.join(" ") : (md.genre || ""),
      item && item.title,
      item && item.creator
    ].filter(Boolean).join(" ").toLowerCase();
    if (item && item.category === "film") {
      if (/범죄|스릴러|미스터리|누아르|thriller|crime|noir/.test(g)) return FILM_MOOD_PALETTES[0];
      if (/로맨스|멜로|드라마|romance|drama/.test(g)) return FILM_MOOD_PALETTES[1];
      if (/sf|판타지|애니|sci-fi|fantasy/.test(g)) return FILM_MOOD_PALETTES[4];
      if (/다큐|자연|documentary/.test(g)) return FILM_MOOD_PALETTES[2];
    }
    const idx = hashVinyl((item && (item.id || item.title)) || "aura") % FILM_MOOD_PALETTES.length;
    return FILM_MOOD_PALETTES[idx];
  }

  function extractCoverAura(url, item) {
    const key = url || (item && (item.id || item.title)) || "";
    if (auraCache.has(key)) return auraCache.get(key);
    const fb = fallbackAura(item);
    if (!url) return Promise.resolve(fb);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const cv = document.createElement("canvas");
          cv.width = 16; cv.height = 16;
          const ctx = cv.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, 16, 16);
          const d = ctx.getImageData(0, 0, 16, 16).data;
          let r1 = 0, g1 = 0, b1 = 0, c1 = 0;
          let bestSat = -1, br = 180, bg = 160, bb = 140;
          for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 128) continue;
            const r = d[i], g = d[i + 1], b = d[i + 2];
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            const lum = (max + min) / 2;
            const sat = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255) || 1);
            if (lum > 24 && lum < 232) { r1 += r; g1 += g; b1 += b; c1++; }
            if (sat > bestSat && lum > 30 && lum < 225) { bestSat = sat; br = r; bg = g; bb = b; }
          }
          if (!c1) { resolve(fb); return; }
          const ar = Math.round(r1 / c1), ag = Math.round(g1 / c1), ab = Math.round(b1 / c1);
          resolve([
            `rgba(${br},${bg},${bb},.30)`,
            `rgba(${ar},${ag},${ab},.16)`,
            `rgba(${Math.min(255, br + 35)},${Math.min(255, bg + 35)},${Math.min(255, bb + 35)},.10)`
          ]);
        } catch (e) { resolve(fb); }
      };
      img.onerror = () => resolve(fb);
      img.src = url;
    });
    auraCache.set(key, p);
    return p;
  }

  function applyAuraToEl(el, item) {
    if (!el || !item) return;
    const fb = fallbackAura(item);
    el.style.setProperty("--aura-a", fb[0]);
    el.style.setProperty("--aura-b", fb[1]);
    el.style.setProperty("--aura-c", fb[2]);
    if (item.category === "music" || item.category === "film") {
      extractCoverAura(item.imageUrl || "", item).then((cols) => {
        el.style.setProperty("--aura-a", cols[0]);
        el.style.setProperty("--aura-b", cols[1]);
        el.style.setProperty("--aura-c", cols[2]);
      });
    }
  }

  function detectFashionMaterial(item) {
    const md = (item && item.metadata) || {};
    const txt = [
      md.material, item && item.title, md.item_type,
      Array.isArray(item && item.tags) ? item.tags.join(" ") : ""
    ].filter(Boolean).join(" ").toLowerCase();
    if (/레더|가죽|leather/.test(txt)) return "leather";
    if (/데님|청바지|진|denim|jeans/.test(txt)) return "denim";
    if (/니트|가디건|케이블|knit|cardigan|sweater/.test(txt)) return "knit";
    return "wool";
  }

  function detectFurnitureMaterial(item) {
    const md = (item && item.metadata) || {};
    const txt = [
      md.material, item && item.title, item && item.form,
      Array.isArray(item && item.tags) ? item.tags.join(" ") : ""
    ].filter(Boolean).join(" ").toLowerCase();
    if (/월넛|우드|오크|나무|테이블|table|wood|oak|walnut|plywood|chair no/.test(txt)) return "wood";
    return "fabric";
  }

  window.TasteV9 = {
    vinylStyleFor,
    vinylCssVars,
    applyAnniversaryGlow,
    cancelRoomIntro,
    applyAuraToEl,
    detectFashionMaterial,
    detectFurnitureMaterial,
  };

  /* ---------- Boot ---------- */
  function boot() {
    ensureRoomLightLayers();
    applyTimeOfDay();
    initProximityLight();
    initRandomPick();
    runRoomIntro();
    // Refresh circadian lighting every 10 minutes
    setInterval(applyTimeOfDay, 600000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
