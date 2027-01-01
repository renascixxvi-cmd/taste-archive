/* Taste — real page fold for the BOOKS entry (book-turn.js)
   When the black book opens, its right-hand page is picked up by the lower corner and folds over
   the spine like paper: the crease is the perpendicular bisector between the grabbed corner C and
   where that corner is now (P). The flat part, the folded-over flap, the curl highlight on the flap
   and the shadow it casts are each clipped to their own polygon (same folding geometry as the
   Little Wins diary). Two leaves turn one after the other. Only clip-path / transform / opacity. */
(function () {
  "use strict";
  const REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const room = document.getElementById("room");
  const book = document.querySelector(".tm-book3d");
  if (!room || !book || REDUCED) return;

  /* DOM: one fold rig per leaf. The rig spans the right page and the same width to its left, so a
     page that has gone over the spine still has room to land. */
  // both leaves live in one flat layer so their stacking is decided by z-index, not by depth
  // (two sheets at almost the same depth flicker through each other)
  const layer = document.createElement("div");
  layer.className = "tmb-folds";
  book.appendChild(layer);
  function makeRig() {
    const rig = document.createElement("div");
    rig.className = "tmb-fold";
    rig.innerHTML =
      '<div class="tf-layer tf-page"><span class="tf-cast"></span></div>' +
      '<div class="tf-layer tf-flap"><span class="tf-curl"></span></div>';
    layer.appendChild(rig);
    return {
      rig,
      page: rig.querySelector(".tf-page"), flap: rig.querySelector(".tf-flap"),
      cast: rig.querySelector(".tf-cast"), curl: rig.querySelector(".tf-curl")
    };
  }
  const rigs = [makeRig(), makeRig()];
  book.classList.add("has-fold");

  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  // Sutherland–Hodgman against one line: keep the side where s * ((q - M) . n) >= 0
  function clipPoly(poly, n, M, s) {
    const out = [], f = (q) => s * ((q[0] - M.x) * n.x + (q[1] - M.y) * n.y);
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
      if (fa >= 0) out.push(a);
      if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return out;
  }
  const css = (poly) => (poly.length < 3 ? "polygon(0 0,0 0,0 0)"
    : "polygon(" + poly.map((q) => `${q[0].toFixed(2)}px ${q[1].toFixed(2)}px`).join(",") + ")");
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // weighted in-out

  /* draw one leaf at progress s (0 = lying flat on the right, 1 = landed on the left) */
  function draw(R, s) {
    const w = R.rig.clientWidth / 2, h = R.rig.clientHeight;   // rig = [left page | right page], spine at x = w
    if (!w || !h) return;
    if (s <= 0.001) {
      R.page.style.clipPath = css([[w, 0], [2 * w, 0], [2 * w, h], [w, h]]);
      R.flap.style.opacity = "0"; R.cast.style.opacity = "0"; return;
    }
    const gy = h * 0.88;                                        // grabbed near the lower outer corner
    const C = { x: 2 * w, y: gy };
    // peel (first 22%): the corner lifts and creeps in a little, as a finger picks a page up;
    // then the sweep over the spine accelerates and lands softly (no bounce)
    let e, lift;
    if (s < 0.22) { const q = s / 0.22; e = 0.07 * q * q; lift = 0.09 * (q * q * (3 - 2 * q)); }
    else { const q = (s - 0.22) / 0.78; e = 0.07 + 0.93 * ease(q); lift = 0.09 * (1 - q) + 0.2 * Math.sin(Math.PI * q); }
    const u = w - 2 * w * e;                                    // corner travels from the edge (w) to the far side (-w)
    const P = { x: w + u, y: gy - lift * h };
    const dx = P.x - C.x, dy = P.y - C.y, d = Math.hypot(dx, dy) || 0.0001;
    const n = { x: dx / d, y: dy / d }, M = { x: (C.x + P.x) / 2, y: (C.y + P.y) / 2 };
    const page = [[w, 0], [2 * w, 0], [2 * w, h], [w, h]];
    const still = clipPoly(page, n, M, 1), over = clipPoly(page, n, M, -1);
    const mn = M.x * n.x + M.y * n.y;
    const landed = over.map((q) => { const k = 2 * (q[0] * n.x + q[1] * n.y - mn); return [q[0] - k * n.x, q[1] - k * n.y]; });
    R.page.style.clipPath = css(still);
    R.flap.style.clipPath = css(landed);
    // shading strips laid along the crease
    let depth = 1;
    for (const q of landed) depth = Math.max(depth, (q[0] - M.x) * n.x + (q[1] - M.y) * n.y);
    const ang = Math.atan2(n.y, n.x), tall = 3 * (w + h);
    const strip = (el, width, rot) => {
      const st = el.style;
      st.left = M.x + "px"; st.top = (M.y - tall / 2) + "px"; st.width = width + "px"; st.height = tall + "px";
      st.transform = `rotate(${rot}rad)`;
    };
    strip(R.curl, depth, ang);
    strip(R.cast, Math.min(0.42 * w, 0.32 * d + 0.03 * w), ang + Math.PI);
    const k = clamp(d / (0.12 * w)) * clamp((1 - e) / 0.14);  // shading fades as the leaf lands
    R.flap.style.opacity = "1";
    R.curl.style.opacity = k.toFixed(3);
    R.cast.style.opacity = k.toFixed(3);
  }

  /* the entry timeline (2.3s, matches the CSS book entry): cover opens flat 0.55–1.15s,
     pages appear once the cover is out of the way (0.88s), first leaf 1.10–1.90s,
     second leaf 1.36–2.08s, book fades 2.14–2.30s */
  const LEAVES = [[1100, 800], [1360, 720]];
  const SHOW_AT = 880;
  let raf = 0, t0 = 0;
  function frame(now) {
    const t = now - t0;
    layer.style.opacity = clamp((t - SHOW_AT) / 140).toFixed(3);
    rigs.forEach((R, i) => draw(R, clamp((t - LEAVES[i][0]) / LEAVES[i][1])));
    // the sheet in the air is always on top; a sheet that has landed stays above the ones before it
    rigs[0].rig.style.zIndex = "2";
    rigs[1].rig.style.zIndex = t >= LEAVES[1][0] ? "3" : "1";
    if (t < 2400 && room.classList.contains("zooming")) raf = requestAnimationFrame(frame);
    else reset();
  }
  function reset() {
    cancelAnimationFrame(raf); raf = 0;
    layer.style.opacity = "0";
    rigs.forEach((R) => draw(R, 0));
  }
  function play() {
    reset();
    t0 = performance.now();
    raf = requestAnimationFrame(frame);
  }
  rigs.forEach((R) => draw(R, 0));
  // start with the book entry (the room gets .zooming with data-cat="book")
  new MutationObserver(() => {
    const on = room.classList.contains("zooming") && room.dataset.cat === "book";
    if (on && !raf) play();
    else if (!on && raf) reset();
  }).observe(room, { attributes: true, attributeFilter: ["class", "data-cat"] });
})();
