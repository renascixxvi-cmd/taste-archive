/* Taste — Stacking Orientation Transition (stack-morph.js)
   Continuous 1.15s physics transition between Landscape Nocturnal Room and Portrait List:
   - Landscape → Portrait: Room light dims to black → real items fly out from their
     exact room objects along curved Quadratic Bezier arcs and stack into portrait rows/grid
     (no bounce, critically damped easing) → headers & counts fade in.
   - Portrait → Landscape: Grid/rows unstack and disperse along curved arcs back into
     their room object anchors → room lights awaken sequentially → last viewed item
     carries over into the room (e.g. film poster subtly projected onto the cinema screen). */
(function () {
  "use strict";

  const REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Exact 16:9 nocturnal room object anchor centers (in 0..1 viewport coords) */
  const ANCHORS = {
    book:      { x: 0.10, y: 0.49, arcSide:  1 },
    film:      { x: 0.33, y: 0.47, arcSide:  1 },
    music:     { x: 0.49, y: 0.76, arcSide: -1 },
    fashion:   { x: 0.69, y: 0.56, arcSide: -1 },
    furniture: { x: 0.88, y: 0.62, arcSide: -1 }
  };

  let stageEl = null;
  let activeRaf = null;
  let activeTimers = [];
  let lastViewedItem = null;
  let lastViewedCat = null;
  let lastPortraitSnapshot = [];

  function ensureStage() {
    if (stageEl) return stageEl;
    stageEl = document.createElement("div");
    stageEl.id = "morphStage";
    stageEl.className = "morph-stage";
    stageEl.setAttribute("aria-hidden", "true");
    (document.getElementById("stage") || document.body).appendChild(stageEl);
    return stageEl;
  }

  function clearMorph() {
    if (activeRaf !== null) { cancelAnimationFrame(activeRaf); activeRaf = null; }
    activeTimers.forEach(clearTimeout);
    activeTimers = [];
    if (stageEl) stageEl.innerHTML = "";
    document.body.classList.remove("morph-to-portrait", "morph-to-landscape", "morph-room-dim", "morph-reveal-meta");
    document.querySelectorAll(".ph-card.morph-hidden").forEach((el) => el.classList.remove("morph-hidden"));
  }

  /* Critically-damped smooth ease-out (zero bounce) */
  function easeDamped(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 - Math.pow(1 - t, 3.2);
  }

  /* Map room object normalized coords (1600x900 slice) to current viewport pixels */
  function anchorPx(cat, W, H) {
    const a = ANCHORS[cat] || ANCHORS.film;
    const imgRatio = 16 / 9;
    const vpRatio = W / Math.max(1, H);
    let drawW = W, drawH = H, offX = 0, offY = 0;
    if (vpRatio > imgRatio) {
      drawW = W;
      drawH = W / imgRatio;
      offY = (H - drawH) * 0.5;
    } else {
      drawH = H;
      drawW = H * imgRatio;
      offX = (W - drawW) * 0.5;
    }
    return {
      x: Math.max(24, Math.min(W - 24, offX + a.x * drawW)),
      y: Math.max(48, Math.min(H - 48, offY + a.y * drawH)),
      arcSide: a.arcSide
    };
  }

  /* Capture visible portrait cards before portrait → landscape swap */
  function capturePortraitCards() {
    const ph = document.getElementById("portraitHome");
    if (!ph) return [];
    const W = window.innerWidth;
    const H = window.innerHeight;
    const cards = Array.from(ph.querySelectorAll(".ph-card"));
    const out = [];
    for (const card of cards) {
      const media = card.querySelector(".ph-media");
      if (!media) continue;
      const r = media.getBoundingClientRect();
      if (r.width < 12 || r.height < 12) continue;
      if (r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) continue;
      const img = media.querySelector("img");
      out.push({
        el: card,
        cat: card.dataset.phCat || "film",
        src: img ? img.currentSrc || img.src : "",
        contain: media.classList.contains("ph-contain"),
        rect: { left: r.left, top: r.top, width: r.width, height: r.height }
      });
      if (out.length >= 18) break;
    }
    return out;
  }

  function createFlyer(entry) {
    const div = document.createElement("div");
    div.className = `morph-flyer morph-cat-${entry.cat}${entry.contain ? " morph-contain" : ""}`;
    if (entry.src) {
      const im = document.createElement("img");
      im.src = entry.src;
      im.alt = "";
      im.decoding = "sync";
      div.appendChild(im);
    }
    return div;
  }

  /* Apply category-specific starting physical form (book spine, widescreen film, fashion silhouette, etc.) */
  function startShape(cat, w, h) {
    if (cat === "book")      return { sx: 0.28, sy: 0.92, rot: -6 };
    if (cat === "film")      return { sx: 1.42, sy: 0.62, rot: -2 };
    if (cat === "music")     return { sx: 0.72, sy: 0.72, rot: -8 };
    if (cat === "fashion")   return { sx: 0.88, sy: 1.05, rot: 4 };
    if (cat === "furniture") return { sx: 1.24, sy: 1.24, rot: 2 };
    return { sx: 0.7, sy: 0.7, rot: 0 };
  }

  /* ---- A) LANDSCAPE ROOM → PORTRAIT LIST (1.2s) ---- */
  function manuallyRotated() {
    return document.body.classList.contains("rotated") || document.body.classList.contains("rotated-ccw");
  }
  function runToPortrait() {
    clearMorph();
    if (manuallyRotated()) {
      document.body.classList.add("morph-to-portrait", "morph-room-dim");
      activeTimers.push(setTimeout(() => document.body.classList.add("morph-reveal-meta"), 420));
      activeTimers.push(setTimeout(clearMorph, 950));
      return;
    }
    const room = document.getElementById("room");
    if (REDUCED || !room || room.hidden) return;

    const stage = ensureStage();
    document.body.classList.add("morph-to-portrait", "morph-room-dim");

    // Let portrait layout settle for 1 frame so we can read exact target card coordinates
    requestAnimationFrame(() => {
      const W = window.innerWidth;
      const H = window.innerHeight;
      const targets = capturePortraitCards();
      if (!targets.length) {
        activeTimers.push(setTimeout(clearMorph, 350));
        return;
      }

      // Hide real cards until their flying counterpart lands right on top of them
      targets.forEach((t) => t.el.classList.add("morph-hidden"));

      // Group stagger per category so each row cascades cleanly
      const catSeen = {};
      const flyers = targets.map((t) => {
        const idxInCat = (catSeen[t.cat] = (catSeen[t.cat] || 0) + 1) - 1;
        const orig = anchorPx(t.cat, W, H);
        const dstX = t.rect.left + t.rect.width * 0.5;
        const dstY = t.rect.top + t.rect.height * 0.5;
        // Curved Quadratic Bezier control point
        const bend = (34 + idxInCat * 12) * orig.arcSide;
        const ctrlX = (orig.x + dstX) * 0.5 + bend;
        const ctrlY = Math.min(orig.y, dstY) - (26 + idxInCat * 6);
        const shp = startShape(t.cat, t.rect.width, t.rect.height);

        const el = createFlyer(t);
        el.style.width = t.rect.width + "px";
        el.style.height = t.rect.height + "px";
        el.style.left = "0px";
        el.style.top = "0px";
        el.style.opacity = "0";
        stage.appendChild(el);

        return {
          el,
          targetEl: t.el,
          w: t.rect.width,
          h: t.rect.height,
          x0: orig.x, y0: orig.y,
          cx: ctrlX, cy: ctrlY,
          x1: dstX, y1: dstY,
          sx0: shp.sx, sy0: shp.sy, rot0: shp.rot,
          delay: 240 + idxInCat * 42,
          dur: 580,
          landed: false
        };
      });

      const tStart = performance.now();
      // Reveal category titles & counts at 0.80s as rows finish settling
      activeTimers.push(setTimeout(() => {
        document.body.classList.add("morph-reveal-meta");
      }, 780));

      function step(now) {
        const elapsed = now - tStart;
        let allDone = true;
        for (const f of flyers) {
          if (f.landed) continue;
          const local = elapsed - f.delay;
          if (local < 0) {
            allDone = false;
            continue;
          }
          const raw = Math.min(1, local / f.dur);
          const u = easeDamped(raw);
          const inv = 1 - u;
          const x = inv * inv * f.x0 + 2 * inv * u * f.cx + u * u * f.x1;
          const y = inv * inv * f.y0 + 2 * inv * u * f.cy + u * u * f.y1;
          const sx = f.sx0 + (1 - f.sx0) * u;
          const sy = f.sy0 + (1 - f.sy0) * u;
          const rot = f.rot0 * (1 - u);
          const op = Math.min(1, raw * 3.8);

          f.el.style.opacity = op.toFixed(3);
          f.el.style.transform = `translate3d(${(x - f.w * 0.5).toFixed(1)}px,${(y - f.h * 0.5).toFixed(1)}px,0) rotate(${rot.toFixed(2)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;

          if (raw >= 1) {
            f.landed = true;
            f.targetEl.classList.remove("morph-hidden");
            f.el.remove();
          } else {
            allDone = false;
          }
        }
        if (!allDone && elapsed < 1500) {
          activeRaf = requestAnimationFrame(step);
        } else {
          flyers.forEach((f) => {
            if (!f.landed) { f.targetEl.classList.remove("morph-hidden"); f.el.remove(); }
          });
          activeRaf = null;
          activeTimers.push(setTimeout(clearMorph, 320));
        }
      }
      activeRaf = requestAnimationFrame(step);
    });
  }

  /* ---- B) PORTRAIT LIST → LANDSCAPE ROOM (1.2s, reverse) ---- */
  function runToLandscape(snapshot) {
    clearMorph();
    if (manuallyRotated()) {
      document.body.classList.add("morph-to-landscape", "morph-room-dim");
      activeTimers.push(setTimeout(() => {
        document.body.classList.remove("morph-room-dim");
        if (window.TasteDarkGallery && typeof window.TasteDarkGallery.playIntro === "function") window.TasteDarkGallery.playIntro();
      }, 480));
      activeTimers.push(setTimeout(clearMorph, 1050));
      return;
    }
    const room = document.getElementById("room");
    if (REDUCED || !room || room.hidden) return;

    const stage = ensureStage();
    const W = window.innerWidth;
    const H = window.innerHeight;
    document.body.classList.add("morph-to-landscape", "morph-room-dim");

    // Carry last viewed item into the room (e.g. film poster onto the cinema screen)
    if (window.TasteDarkGallery && typeof window.TasteDarkGallery.carryItem === "function") {
      window.TasteDarkGallery.carryItem(lastViewedItem, lastViewedCat);
    }

    const cards = (snapshot && snapshot.length) ? snapshot : [];
    const catSeen = {};
    const flyers = cards.map((t) => {
      const idxInCat = (catSeen[t.cat] = (catSeen[t.cat] || 0) + 1) - 1;
      // Scale old portrait rect proportionally into the new landscape viewport center column
      const srcX = Math.max(24, Math.min(W - 24, (t.rect.left + t.rect.width * 0.5) * (W / Math.max(1, H)) + (W - H) * 0.25));
      const srcY = Math.max(48, Math.min(H - 48, (t.rect.top + t.rect.height * 0.5) * (H / Math.max(1, W))));
      const dst = anchorPx(t.cat, W, H);
      const bend = (36 + idxInCat * 12) * -dst.arcSide;
      const ctrlX = (srcX + dst.x) * 0.5 + bend;
      const ctrlY = Math.min(srcY, dst.y) - (24 + idxInCat * 6);
      const shp = startShape(t.cat, t.rect.width, t.rect.height);

      const fw = Math.min(t.rect.width, 96);
      const fh = fw * (t.rect.height / Math.max(1, t.rect.width));
      const el = createFlyer(t);
      el.style.width = fw + "px";
      el.style.height = fh + "px";
      el.style.left = "0px";
      el.style.top = "0px";
      el.style.opacity = "0.95";
      stage.appendChild(el);

      return {
        el,
        w: fw, h: fh,
        x0: srcX, y0: srcY,
        cx: ctrlX, cy: ctrlY,
        x1: dst.x, y1: dst.y,
        sx1: shp.sx * 0.65, sy1: shp.sy * 0.65, rot1: shp.rot,
        delay: 60 + idxInCat * 32,
        dur: 620,
        done: false
      };
    });

    // Room lights begin waking back up at 0.58s
    activeTimers.push(setTimeout(() => {
      document.body.classList.remove("morph-room-dim");
      if (window.TasteDarkGallery && typeof window.TasteDarkGallery.playIntro === "function") {
        window.TasteDarkGallery.playIntro();
      }
    }, 580));

    if (!flyers.length) {
      activeTimers.push(setTimeout(clearMorph, 1050));
      return;
    }

    const tStart = performance.now();
    function step(now) {
      const elapsed = now - tStart;
      let allDone = true;
      for (const f of flyers) {
        if (f.done) continue;
        const local = elapsed - f.delay;
        if (local < 0) {
          allDone = false;
          continue;
        }
        const raw = Math.min(1, local / f.dur);
        const u = easeDamped(raw);
        const inv = 1 - u;
        const x = inv * inv * f.x0 + 2 * inv * u * f.cx + u * u * f.x1;
        const y = inv * inv * f.y0 + 2 * inv * u * f.cy + u * u * f.y1;
        const sx = 1 + (f.sx1 - 1) * u;
        const sy = 1 + (f.sy1 - 1) * u;
        const rot = f.rot1 * u;
        const op = raw > 0.72 ? Math.max(0, 1 - (raw - 0.72) / 0.28) : 0.95;

        f.el.style.opacity = op.toFixed(3);
        f.el.style.transform = `translate3d(${(x - f.w * 0.5).toFixed(1)}px,${(y - f.h * 0.5).toFixed(1)}px,0) rotate(${rot.toFixed(2)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;

        if (raw >= 1) {
          f.done = true;
          f.el.remove();
        } else {
          allDone = false;
        }
      }
      if (!allDone && elapsed < 1350) {
        activeRaf = requestAnimationFrame(step);
      } else {
        flyers.forEach((f) => f.el.remove());
        activeRaf = null;
        activeTimers.push(setTimeout(clearMorph, 260));
      }
    }
    activeRaf = requestAnimationFrame(step);
  }

  /* Keep a fresh lightweight snapshot of portrait cards while scrolling in portrait
     so that when the browser resizes to landscape, we already have their pre-resize rects. */
  function refreshSnapshotSoon() {
    if (!document.body.classList.contains("portrait")) return;
    lastPortraitSnapshot = capturePortraitCards();
  }
  window.addEventListener("scroll", refreshSnapshotSoon, { capture: true, passive: true });
  window.addEventListener("resize", () => setTimeout(refreshSnapshotSoon, 160), { passive: true });
  setTimeout(refreshSnapshotSoon, 600);
  document.addEventListener("click", () => setTimeout(refreshSnapshotSoon, 80), { passive: true });

  window.TasteStackMorph = {
    onOrientationChange(wasPortrait, isPortrait) {
      if (wasPortrait === isPortrait) return;
      if (isPortrait) {
        // Landscape → Portrait
        if (lastViewedCat && window.TastePortraitHome && typeof window.TastePortraitHome.setTab === "function") {
          window.TastePortraitHome.setTab(lastViewedCat);
        }
        runToPortrait();
      } else {
        // Portrait → Landscape
        runToLandscape(lastPortraitSnapshot);
      }
    },
    rememberItem(item) {
      if (!item) return;
      lastViewedItem = item;
      if (item.category) lastViewedCat = item.category;
    },
    rememberCategory(cat) {
      if (cat) lastViewedCat = cat;
    }
  };
})();
