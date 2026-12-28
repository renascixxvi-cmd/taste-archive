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

  /* ---------- 4) Pointer / Touch Proximity Light ---------- */
  function initProximityLight() {
    const room = $("#room");
    const stage = $("#roomStage");
    if (!room || !stage) return;
    const objs = $$("#roomSvg .obj");
    if (!objs.length) return;

    let targetX = 50, targetY = 50, curX = 50, curY = 50;
    let active = false, raf = null;

    function updateProx(clientX, clientY) {
      const r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      targetX = ((clientX - r.left) / r.width) * 100;
      targetY = ((clientY - r.top) / r.height) * 100;
      active = true;
      stage.style.setProperty("--cur-on", "1");

      // Measure distance to each object's rendered bounding box center
      const radius = Math.max(220, Math.min(r.width, r.height) * 0.42);
      objs.forEach((el) => {
        const br = el.getBoundingClientRect();
        if (!br.width && !br.height) return;
        const cx = br.left + br.width * 0.5;
        const cy = br.top + br.height * 0.48;
        const dist = Math.hypot(clientX - cx, clientY - cy);
        const p = Math.max(0, Math.min(1, 1 - dist / radius));
        // Smooth quadratic falloff so only the nearby object warms up
        el.style.setProperty("--prox", (p * p).toFixed(3));
      });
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
      objs.forEach((el) => el.style.setProperty("--prox", "0"));
    }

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

  window.TasteV9 = {
    vinylStyleFor,
    vinylCssVars,
    applyAnniversaryGlow,
    cancelRoomIntro,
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
