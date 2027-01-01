/* Taste — Nocturnal Sanctuary Dark Room Home (dark-gallery.js)
   Shown in landscape & desktop (body:not(.portrait)).
   Mobile portrait continues to use #portraitHome (portrait-home.js).
   Features:
   - Photorealistic 16:9 nocturnal sanctuary room with 5 clickable zones
   - Real-time 3D perspective parallax (mouse pointer + mobile landscape gyroscope)
   - Living volumetric dust-mote canvas concentrated in projector beam, lamp pool & shelf light
   - Subtle ambient projector shimmer & warm lamp breathing + hover radial spotlight dimming
   - Quiet museum index caption showing real archive count & recent titles on hover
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

  /* room hidden = portrait shelf (list) or landscape list mode; portrait room mode keeps it alive */
  function roomOff() {
    const b = document.body.classList;
    if (b.contains("list-mode")) return true;
    return b.contains("portrait") && !b.contains("room-portrait");
  }

  let rootEl = null;
  let sceneEl = null;
  let stage3dEl = null;
  let captionEl = null;
  let dustCanvas = null;
  let zones = [];
  let introTimers = [];

  /* 3D Parallax & volumetric dust animation state */
  const par = { tx: 0, ty: 0, cx: 0, cy: 0, raf: null, motes: null };
  const REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
    if (!zones.length || roomOff() || REDUCED) return;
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

  /* Volumetric dust motes concentrated in real light cones (projector beam, lamp, bookshelf, rack) */
  function initMotes() {
    const zonesCfg = [
      // Projector beam dust (most visible & cinematic)
      { cx: 0.34, cy: 0.48, rx: 0.13, ry: 0.12, count: 16, warm: [255, 240, 206], baseA: 0.34 },
      // Arched floor lamp pool
      { cx: 0.89, cy: 0.54, rx: 0.08, ry: 0.16, count: 11, warm: [255, 222, 168], baseA: 0.28 },
      // Bookshelf recessed strip light
      { cx: 0.09, cy: 0.46, rx: 0.08, ry: 0.26, count: 9,  warm: [255, 226, 182], baseA: 0.20 },
      // Clothing rack overhead pin light
      { cx: 0.68, cy: 0.50, rx: 0.08, ry: 0.14, count: 7,  warm: [255, 236, 204], baseA: 0.20 },
      // Turntable pinpoint light
      { cx: 0.46, cy: 0.70, rx: 0.09, ry: 0.08, count: 6,  warm: [255, 230, 186], baseA: 0.22 }
    ];
    const motes = [];
    for (const z of zonesCfg) {
      for (let i = 0; i < z.count; i++) {
        motes.push({
          zx: z.cx, zy: z.cy, rx: z.rx, ry: z.ry,
          x: z.cx + (Math.random() * 2 - 1) * z.rx,
          y: z.cy + (Math.random() * 2 - 1) * z.ry,
          vx: (Math.random() - 0.5) * 0.00018,
          vy: -(0.00010 + Math.random() * 0.00024),
          r: 0.65 + Math.random() * 1.45,
          phase: Math.random() * Math.PI * 2,
          spd: 0.4 + Math.random() * 1.1,
          warm: z.warm,
          baseA: z.baseA * (0.45 + Math.random() * 0.75)
        });
      }
    }
    return motes;
  }

  function resizeDust() {
    if (!dustCanvas || !rootEl) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const box = sceneEl || rootEl;
    const w = Math.max(1, Math.round(box.clientWidth * dpr));
    const h = Math.max(1, Math.round(box.clientHeight * dpr));
    if (dustCanvas.width !== w || dustCanvas.height !== h) {
      dustCanvas.width = w;
      dustCanvas.height = h;
    }
  }

  function startAtmosphere() {
    if (REDUCED || par.raf !== null) return;
    if (!par.motes) par.motes = initMotes();
    resizeDust();
    const ctx = dustCanvas ? dustCanvas.getContext("2d") : null;
    let lastT = performance.now();

    function tick(now) {
      par.raf = requestAnimationFrame(tick);
      const room = document.getElementById("room");
      if (!rootEl || (room && room.hidden) || roomOff()) return;

      const dt = Math.min(48, now - lastT);
      lastT = now;

      // Smooth damped 3D parallax
      par.cx += (par.tx - par.cx) * 0.065;
      par.cy += (par.ty - par.cy) * 0.065;

      if (stage3dEl && !(room && room.classList.contains("zooming"))) {
        const rx = (-par.cy * 2.1).toFixed(3);
        const ry = (par.cx * 2.8).toFixed(3);
        const tx = (-par.cx * 14).toFixed(2);
        const ty = (-par.cy * 8).toFixed(2);
        stage3dEl.style.transform = `perspective(1400px) scale(1.036) translate3d(${tx}px,${ty}px,0) rotateX(${rx}deg) rotateY(${ry}deg)`;
      }

      // Draw volumetric dust motes
      if (ctx && dustCanvas) {
        const w = dustCanvas.width;
        const h = dustCanvas.height;
        ctx.clearRect(0, 0, w, h);
        const t = now * 0.001;
        for (const m of par.motes) {
          m.x += (m.vx + Math.sin(t * m.spd + m.phase) * 0.00012) * (dt / 16);
          m.y += m.vy * (dt / 16);
          // Wrap softly inside its own light cone
          if (m.y < m.zy - m.ry) m.y = m.zy + m.ry;
          if (m.x < m.zx - m.rx) m.x = m.zx + m.rx;
          if (m.x > m.zx + m.rx) m.x = m.zx - m.rx;

          // Distance fade from cone center
          const dx = (m.x - m.zx) / m.rx;
          const dy = (m.y - m.zy) / m.ry;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist >= 1) continue;
          const falloff = (1 - dist * dist);
          const twinkle = 0.55 + 0.45 * Math.sin(t * (1.2 + m.spd) + m.phase);
          const alpha = m.baseA * falloff * twinkle;
          if (alpha < 0.015) continue;

          const px = m.x * w;
          const py = m.y * h;
          const rad = m.r * (w / 1100);
          const [r, g, b] = m.warm;
          const grad = ctx.createRadialGradient(px, py, 0, px, py, rad * 2.6);
          grad.addColorStop(0, `rgba(${r},${g},${b},${alpha.toFixed(3)})`);
          grad.addColorStop(0.45, `rgba(${r},${g},${b},${(alpha * 0.38).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(px, py, rad * 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    par.raf = requestAnimationFrame(tick);
  }

  function build(root) {
    if (root._built) return;
    root._built = true;
    rootEl = root;

    root.innerHTML = `
      <div class="dg-brand" aria-hidden="true">Taste</div>
      <div class="dg-pan" id="dgPan">
      <div class="dg-scene" id="dgScene">
        <div class="dg-stage3d" id="dgStage3d">
          <img class="dg-room-img" src="assets/room/nocturnal-room.webp" alt="야간 취향의 방" decoding="async" draggable="false">
          <img class="dg-room-fg" src="assets/room/nocturnal-room.webp" alt="" aria-hidden="true" decoding="async" draggable="false">
          <div class="dg-screen-carry" id="dgScreenCarry" aria-hidden="true"></div>
          <div class="dg-ambient-lights" aria-hidden="true">
            <span class="dg-amb-beam"></span>
            <span class="dg-amb-lamp"></span>
            <span class="dg-amb-floor"></span>
            <span class="dg-amb-rack"></span>
            <span class="dg-amb-chair"></span>
          </div>
          <canvas class="dg-dust" id="dgDust" aria-hidden="true"></canvas>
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
        <div class="dg-vignette" aria-hidden="true"></div>
      </div>
      </div>
      <div class="dg-caption" id="dgCaption" aria-live="polite"></div>`;

    sceneEl = root.querySelector("#dgScene");
    // portrait room panning: the far wall trails the finger slightly while the furniture in front
    // moves with it, so a sideways swipe reads as turning your head inside the room
    const panEl = root.querySelector("#dgPan");
    let panRaf = 0;
    if (panEl) panEl.addEventListener("scroll", () => {
      if (panRaf) return;
      panRaf = requestAnimationFrame(() => {
        panRaf = 0;
        sceneEl.style.setProperty("--pan-x", panEl.scrollLeft.toFixed(1) + "px");
      });
    }, { passive: true });
    stage3dEl = root.querySelector("#dgStage3d");
    dustCanvas = root.querySelector("#dgDust");
    captionEl = root.querySelector("#dgCaption");
    zones = Array.from(root.querySelectorAll(".dg-zone"));

    root.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const r = root.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const nx = (e.clientX - r.left) / r.width;
      const ny = (e.clientY - r.top) / r.height;
      sceneEl.style.setProperty("--mx", (nx * 100).toFixed(1) + "%");
      sceneEl.style.setProperty("--my", (ny * 100).toFixed(1) + "%");
      par.tx = (nx - 0.5) * 2;
      par.ty = (ny - 0.5) * 2;
    }, { passive: true });

    root.addEventListener("pointerleave", () => {
      setFocus(null);
      par.tx = 0;
      par.ty = 0;
    });

    // Subtle mobile landscape gyroscope parallax (neutral around comfortable holding angle)
    window.addEventListener("deviceorientation", (e) => {
      if (roomOff()) return;
      if (typeof e.beta !== "number" || typeof e.gamma !== "number") return;
      if (document.body.classList.contains("portrait")) {
        // portrait room: tilting the phone is like turning your head a little in the room
        // (neutral = the usual ~50° reading angle; small range so the room never swims)
        const gx = Math.max(-1, Math.min(1, e.gamma / 24));
        const gy = Math.max(-1, Math.min(1, (e.beta - 50) / 26));
        par.tx = gx * 0.7;
        par.ty = gy * 0.5;
        return;
      }
      const gx = Math.max(-1, Math.min(1, e.beta / 28));
      const gy = Math.max(-1, Math.min(1, ((Math.abs(e.gamma) - 45) / 30)));
      par.tx = gx * 0.75;
      par.ty = gy * 0.55;
    }, { passive: true });

    window.addEventListener("resize", resizeDust, { passive: true });

    zones.forEach((zone) => {
      zone.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "touch") return;
        setFocus(zone);
      });
      zone.addEventListener("pointerleave", (e) => {
        if (e.pointerType === "touch") return;
        setFocus(null);
      });
      // touch: the light gathers on the object under the finger (rest of the room dims) before it opens
      zone.addEventListener("pointerdown", (e) => {
        if (e.pointerType !== "touch") return;
        setFocus(zone);
      });
      zone.addEventListener("pointercancel", () => setFocus(null));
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

    startAtmosphere();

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

  /* Carry last viewed item into the nocturnal room (e.g. film poster onto the cinema screen) */
  function carryItem(item, cat) {
    const screenEl = document.getElementById("dgScreenCarry");
    const targetCat = (item && item.category) || cat || null;
    if (screenEl) {
      let filmItem = (item && item.category === "film") ? item : null;
      if (!filmItem && targetCat === "film" && state.byCat.film.length) filmItem = state.byCat.film[0];
      const img = filmItem && (filmItem.imageUrl || filmItem.frontImageUrl);
      if (img) {
        screenEl.style.backgroundImage = `url("${img.replace(/"/g, '\\"')}")`;
        screenEl.classList.add("on");
      }
    }
    if (targetCat && zones.length) {
      const z = zones.find((el) => el.dataset.cat === targetCat);
      if (z) {
        z.classList.add("is-intro");
        setTimeout(() => z.classList.remove("is-intro"), 1200);
      }
    }
  }

  window.TasteDarkGallery = { render, playIntro, carryItem, resizeDust, clearFocus: () => setFocus(null) };
})();
