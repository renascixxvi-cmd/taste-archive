/* Taste — Landscape Dark Gallery Home (dark-gallery.js)
   Minimal architectural obsidian gallery with 5 studio-grade objects
   (Bookshelf · Sony PVM Monitor · Turntable · Garment Rack · Sculptural Lamp).
   On hover/focus: other objects dim, overhead pin spotlight illuminates the object,
   and recent real items from that category awaken softly on the dark gallery wall behind it. */
(function () {
  "use strict";

  const BAYS = [
    { cat: "book",      label: "BOOKS",     ox: "12", oy: "56", img: "assets/room/dark-book.webp",      alt: "Bookshelf" },
    { cat: "film",      label: "FILM",      ox: "31", oy: "56", img: "assets/room/dark-film.webp",      alt: "Vintage Cinema Monitor" },
    { cat: "music",     label: "MUSIC",     ox: "50", oy: "56", img: "assets/room/dark-music.webp",     alt: "Audiophile Turntable" },
    { cat: "fashion",   label: "FASHION",   ox: "69", oy: "56", img: "assets/room/dark-fashion.webp",   alt: "Garment Rack" },
    { cat: "furniture", label: "FURNITURE", ox: "88", oy: "56", img: "assets/room/dark-furniture.webp", alt: "Sculptural Floor Lamp" }
  ];

  const state = {
    byCat: { book: [], film: [], music: [], fashion: [], furniture: [] },
    activeCat: null,
    introPlayed: false
  };

  let rootEl = null;
  let rowEl = null;
  let wakeEl = null;
  let captionEl = null;
  let introTimers = [];

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function thumbUrl(it) {
    if (!it) return "";
    if (it.category === "fashion" || it.category === "furniture") {
      return it.frontImageUrl || it.imageUrl || "";
    }
    return it.imageUrl || it.frontImageUrl || "";
  }

  function clearIntro() {
    introTimers.forEach(clearTimeout);
    introTimers = [];
    if (!rowEl) return;
    rowEl.querySelectorAll(".dg-bay.is-intro").forEach((b) => b.classList.remove("is-intro"));
  }

  function playIntro() {
    if (!rowEl || document.body.classList.contains("portrait")) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    clearIntro();
    const bays = Array.from(rowEl.querySelectorAll(".dg-bay"));
    bays.forEach((bay, i) => {
      introTimers.push(setTimeout(() => {
        if (state.activeCat) return;
        bays.forEach((b) => b.classList.remove("is-intro"));
        bay.classList.add("is-intro");
      }, 360 + i * 380));
    });
    introTimers.push(setTimeout(clearIntro, 360 + bays.length * 380 + 460));
  }

  function renderWake(cat) {
    if (!wakeEl || !captionEl) return;
    if (!cat) {
      wakeEl.classList.remove("on");
      captionEl.classList.remove("on");
      return;
    }
    const list = state.byCat[cat] || [];
    const info = BAYS.find((b) => b.cat === cat) || BAYS[0];
    const recent = list.slice(0, 4);
    const isContain = cat === "fashion" || cat === "furniture";
    const ratioCls = cat === "music" || cat === "furniture" ? "dg-w-11" : (cat === "fashion" ? "dg-w-34" : "dg-w-23");

    if (recent.length > 0) {
      wakeEl.innerHTML = recent.map((it, idx) => {
        const src = thumbUrl(it);
        const tilt = (idx - (recent.length - 1) / 2) * 3.2;
        const yOff = Math.abs(idx - (recent.length - 1) / 2) * 6;
        return `<div class="dg-wake-card ${ratioCls}${isContain ? " dg-contain" : ""}" style="--tilt:${tilt.toFixed(1)}deg;--yoff:${yOff.toFixed(0)}px;--d:${idx * 45}ms">
          ${src ? `<img src="${esc(src)}" alt="" loading="eager" decoding="async" draggable="false" onerror="this.style.display='none'">` : ""}
        </div>`;
      }).join("");
      wakeEl.style.setProperty("--wx", info.ox + "%");
      requestAnimationFrame(() => wakeEl.classList.add("on"));
    } else {
      wakeEl.classList.remove("on");
    }

    const titles = recent.slice(0, 3).map((it) => it.title).filter(Boolean).join("  ·  ");
    captionEl.innerHTML = `<span class="dg-cap-cat">${info.label}</span><span class="dg-cap-num">${list.length}</span>${titles ? `<span class="dg-cap-sep">—</span><span class="dg-cap-titles">${esc(titles)}</span>` : ""}`;
    requestAnimationFrame(() => captionEl.classList.add("on"));
  }

  function setFocus(cat) {
    state.activeCat = cat || null;
    if (!rowEl) return;
    if (cat) {
      clearIntro();
      rowEl.classList.add("has-focus");
      rowEl.querySelectorAll(".dg-bay").forEach((b) => {
        b.classList.toggle("is-focused", b.dataset.cat === cat);
      });
      renderWake(cat);
    } else {
      rowEl.classList.remove("has-focus");
      rowEl.querySelectorAll(".dg-bay").forEach((b) => b.classList.remove("is-focused"));
      renderWake(null);
    }
  }

  function build(root) {
    if (root._built) return;
    root._built = true;
    rootEl = root;

    root.innerHTML = `
      <div class="dg-arch" aria-hidden="true">
        <div class="dg-wall"></div>
        <div class="dg-joints"><span></span><span></span><span></span><span></span></div>
        <div class="dg-ceil-wash"></div>
        <div class="dg-floor"></div>
        <div class="dg-horizon"></div>
        <div class="dg-cursor-glow" id="dgCursorGlow"></div>
      </div>
      <div class="dg-brand" aria-hidden="true">Taste</div>
      <div class="dg-wake" id="dgWake" aria-hidden="true"></div>
      <div class="dg-row" id="dgRow">
        ${BAYS.map((b) => {
          const fx = b.cat === "film"
            ? `<span class="dg-pvm-glow" aria-hidden="true"></span>`
            : (b.cat === "furniture" ? `<span class="dg-lamp-aura" aria-hidden="true"></span>` : "");
          return `
            <button type="button" class="dg-bay" data-cat="${b.cat}" data-ox="${b.ox}" data-oy="${b.oy}" aria-label="${b.label} 열기">
              <span class="dg-pin" aria-hidden="true"></span>
              <span class="dg-pool" aria-hidden="true"></span>
              <div class="dg-figure">
                ${fx}
                <img class="dg-img" src="${b.img}" alt="${b.alt}" decoding="async" draggable="false">
              </div>
            </button>`;
        }).join("")}
      </div>
      <div class="dg-caption" id="dgCaption" aria-live="polite"></div>`;

    rowEl = root.querySelector("#dgRow");
    wakeEl = root.querySelector("#dgWake");
    captionEl = root.querySelector("#dgCaption");

    root.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const r = root.getBoundingClientRect();
      if (!r.width || !r.height) return;
      root.style.setProperty("--mx", (((e.clientX - r.left) / r.width) * 100).toFixed(1) + "%");
      root.style.setProperty("--my", (((e.clientY - r.top) / r.height) * 100).toFixed(1) + "%");
    }, { passive: true });

    root.addEventListener("pointerleave", () => setFocus(null));

    rowEl.querySelectorAll(".dg-bay").forEach((bay) => {
      bay.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "touch") return;
        setFocus(bay.dataset.cat);
      });
      bay.addEventListener("focus", () => setFocus(bay.dataset.cat));
      bay.addEventListener("blur", () => {
        if (state.activeCat === bay.dataset.cat) setFocus(null);
      });
      bay.addEventListener("click", (e) => {
        e.stopPropagation();
        const cat = bay.dataset.cat;
        setFocus(null);
        if (typeof window.__tasteOpenCategory === "function") {
          window.__tasteOpenCategory(cat, bay);
        }
      });
    });

    if (!state.introPlayed) {
      state.introPlayed = true;
      setTimeout(playIntro, 380);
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
    if (state.activeCat) renderWake(state.activeCat);
  }

  window.TasteDarkGallery = { render, playIntro, clearFocus: () => setFocus(null) };
})();
