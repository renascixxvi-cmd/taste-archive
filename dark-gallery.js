/* Taste — Nocturnal Sanctuary Dark Room Home (dark-gallery.js)
   Shown in landscape & desktop (body:not(.portrait)).
   Mobile portrait continues to use #portraitHome (portrait-home.js).
   Features:
   - Photorealistic 16:9 nocturnal sanctuary room with 5 clickable zones
     (Bookshelf · 35mm Projector & Screen · Turntable & LP Crate · Rack · Arched Lamp & Armchair)
   - Sequential intro light sweep on first entry
   - Radial spotlight dimming + living volumetric lights (projector flicker/beam, amber lamp bloom)
   - Quiet museum index caption showing real archive count & recent item titles on hover
   - Dolly-zoom entry directly into each category's 3D shelf */
(function () {
  "use strict";

  const LABELS = {
    book: "BOOKS",
    film: "FILM",
    music: "MUSIC",
    fashion: "FASHION",
    furniture: "FURNITURE"
  };

  const state = {
    byCat: { book: [], film: [], music: [], fashion: [], furniture: [] },
    activeCat: null,
    introPlayed: false
  };

  let rootEl = null;
  let sceneEl = null;
  let captionEl = null;
  let zones = [];
  let introTimers = [];

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function clearIntro() {
    introTimers.forEach(clearTimeout);
    introTimers = [];
    zones.forEach((z) => z.classList.remove("is-intro"));
  }

  function playIntro() {
    if (!zones.length || document.body.classList.contains("portrait")) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    clearIntro();
    zones.forEach((z, i) => {
      introTimers.push(setTimeout(() => {
        if (state.activeCat) return;
        zones.forEach((el) => el.classList.remove("is-intro"));
        z.classList.add("is-intro");
      }, 360 + i * 400));
    });
    introTimers.push(setTimeout(clearIntro, 360 + zones.length * 400 + 480));
  }

  function renderCaption(cat) {
    if (!captionEl) return;
    if (!cat) {
      captionEl.classList.remove("on");
      return;
    }
    const list = state.byCat[cat] || [];
    const label = LABELS[cat] || cat.toUpperCase();
    const titles = list.slice(0, 3).map((it) => it.title).filter(Boolean).join("  ·  ");
    captionEl.innerHTML =
      `<span class="dg-cap-cat">${label}</span>` +
      `<span class="dg-cap-num">${list.length}</span>` +
      (titles ? `<span class="dg-cap-sep">—</span><span class="dg-cap-titles">${esc(titles)}</span>` : "");
    captionEl.classList.add("on");
  }

  function setFocus(zone) {
    if (!sceneEl) return;
    if (!zone) {
      state.activeCat = null;
      sceneEl.classList.remove("has-focus");
      zones.forEach((z) => z.classList.remove("is-focused"));
      renderCaption(null);
      return;
    }
    clearIntro();
    const cat = zone.dataset.cat;
    state.activeCat = cat;
    sceneEl.style.setProperty("--fx", (zone.dataset.ox || "50") + "%");
    sceneEl.style.setProperty("--fy", (zone.dataset.oy || "50") + "%");
    sceneEl.style.setProperty("--rw", (zone.dataset.rw || "24") + "%");
    sceneEl.style.setProperty("--rh", (zone.dataset.rh || "38") + "%");
    sceneEl.classList.add("has-focus");
    zones.forEach((z) => z.classList.toggle("is-focused", z === zone));
    renderCaption(cat);
  }

  function build(root) {
    if (root._built) return;
    root._built = true;
    rootEl = root;

    root.innerHTML = `
      <div class="dg-brand" aria-hidden="true">Taste</div>
      <div class="dg-scene" id="dgScene">
        <img class="dg-room-img" src="assets/room/nocturnal-room.webp" alt="야간 취향의 방" decoding="async" draggable="false">
        <div class="dg-cursor-glow" aria-hidden="true"></div>
        <div class="dg-dim" aria-hidden="true"></div>
        <svg class="dg-svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" role="group" aria-label="취향의 방 오브젝트">
          <defs>
            <radialGradient id="dgWarmSpot" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#ffe7be" stop-opacity="0.34"/>
              <stop offset="48%" stop-color="#ffd99e" stop-opacity="0.12"/>
              <stop offset="100%" stop-color="#ffd99e" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="dgAmberLamp" cx="50%" cy="42%" r="54%">
              <stop offset="0%" stop-color="#ffdfa0" stop-opacity="0.46"/>
              <stop offset="45%" stop-color="#ffb86c" stop-opacity="0.16"/>
              <stop offset="100%" stop-color="#ffb86c" stop-opacity="0"/>
            </radialGradient>
            <linearGradient id="dgBeamGrad" x1="0%" y1="55%" x2="100%" y2="35%">
              <stop offset="0%" stop-color="#fff0d0" stop-opacity="0.52"/>
              <stop offset="45%" stop-color="#ffe6bc" stop-opacity="0.22"/>
              <stop offset="100%" stop-color="#ffe6bc" stop-opacity="0.06"/>
            </linearGradient>
            <filter id="dgSoftBlur" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="16"/>
            </filter>
          </defs>

          <!-- 1. BOOKS: far-left walnut bookcase -->
          <g class="dg-zone" data-cat="book" data-ox="10" data-oy="49" data-rw="20" data-rh="56" tabindex="0" role="button" aria-label="BOOKS 열기">
            <ellipse class="dg-glow" cx="155" cy="445" rx="185" ry="340" fill="url(#dgWarmSpot)"/>
            <polygon class="dg-hit" points="0,145 305,215 305,725 0,765"/>
          </g>

          <!-- 2. FILM: vintage 35mm projector + monochrome cinema screen -->
          <g class="dg-zone" data-cat="film" data-ox="33" data-oy="47" data-rw="26" data-rh="36" tabindex="0" role="button" aria-label="FILM 열기">
            <polygon class="dg-glow dg-beam-glow" points="402,510 448,286 720,324 720,522 448,530" fill="url(#dgBeamGrad)" filter="url(#dgSoftBlur)"/>
            <ellipse class="dg-glow dg-beam-glow" cx="555" cy="418" rx="220" ry="155" fill="url(#dgWarmSpot)"/>
            <polygon class="dg-hit" points="308,280 735,310 735,575 308,595"/>
          </g>

          <!-- 3. MUSIC: center foreground turntable + LP record crate -->
          <g class="dg-zone" data-cat="music" data-ox="49" data-oy="76" data-rw="30" data-rh="28" tabindex="0" role="button" aria-label="MUSIC 열기">
            <ellipse class="dg-glow" cx="765" cy="675" rx="290" ry="165" fill="url(#dgWarmSpot)"/>
            <polygon class="dg-hit" points="440,595 945,595 1095,705 1095,880 440,880"/>
          </g>

          <!-- 4. FASHION: right-center clothing rack -->
          <g class="dg-zone" data-cat="fashion" data-ox="69" data-oy="56" data-rw="22" data-rh="38" tabindex="0" role="button" aria-label="FASHION 열기">
            <ellipse class="dg-glow" cx="1105" cy="495" rx="195" ry="240" fill="url(#dgWarmSpot)"/>
            <polygon class="dg-hit" points="945,345 1270,345 1270,715 945,715"/>
          </g>

          <!-- 5. FURNITURE: far-right arched floor lamp + bouclé armchair -->
          <g class="dg-zone" data-cat="furniture" data-ox="88" data-oy="62" data-rw="22" data-rh="42" tabindex="0" role="button" aria-label="FURNITURE 열기">
            <ellipse class="dg-glow dg-lamp-glow" cx="1415" cy="510" rx="210" ry="260" fill="url(#dgAmberLamp)"/>
            <polygon class="dg-hit" points="1245,345 1600,345 1600,825 1230,825"/>
          </g>
        </svg>
      </div>
      <div class="dg-caption" id="dgCaption" aria-live="polite"></div>`;

    sceneEl = root.querySelector("#dgScene");
    captionEl = root.querySelector("#dgCaption");
    zones = Array.from(root.querySelectorAll(".dg-zone"));

    root.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const r = root.getBoundingClientRect();
      if (!r.width || !r.height) return;
      sceneEl.style.setProperty("--mx", (((e.clientX - r.left) / r.width) * 100).toFixed(1) + "%");
      sceneEl.style.setProperty("--my", (((e.clientY - r.top) / r.height) * 100).toFixed(1) + "%");
    }, { passive: true });

    root.addEventListener("pointerleave", () => setFocus(null));

    zones.forEach((zone) => {
      zone.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "touch") return;
        setFocus(zone);
      });
      zone.addEventListener("pointerleave", (e) => {
        if (e.pointerType === "touch") return;
        setFocus(null);
      });
      zone.addEventListener("focus", () => setFocus(zone));
      zone.addEventListener("blur", () => {
        if (state.activeCat === zone.dataset.cat) setFocus(null);
      });
      const activate = (e) => {
        e.stopPropagation();
        const cat = zone.dataset.cat;
        setFocus(null);
        if (typeof window.__tasteOpenCategory === "function") {
          window.__tasteOpenCategory(cat, zone);
        }
      };
      zone.addEventListener("click", activate);
      zone.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activate(e);
        }
      });
    });

    if (!state.introPlayed) {
      state.introPlayed = true;
      setTimeout(playIntro, 360);
    }
  }

  function render(items) {
    const root = document.getElementById("darkGallery");
    if (!root) return;
    build(root);
    state.byCat = { book: [], film: [], music: [], fashion: [], furniture: [] };
    for (const it of (Array.isArray(items) ? items : [])) {
      if (it && state.byCat[it.category]) state.byCat[it.category].push(it);
    }
    if (state.activeCat) renderCaption(state.activeCat);
  }

  window.TasteDarkGallery = { render, playIntro, clearFocus: () => setFocus(null) };
})();
