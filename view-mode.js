/* Taste — Room / Shelf view modes (view-mode.js)
   Two home modes that work in BOTH orientations:
   - room  : the nocturnal room (#darkGallery). In portrait the 16:9 room pans sideways, and
             entering it plays a "walk into the room and stop in front of one wall" camera move,
             so the room never just appears cropped.
   - shelf : the image list (#portraitHome), in portrait and landscape.
   Rotating the phone never changes the mode (default: room); only the button does.
   Also: inside a category (shelf / detail) the room buttons hide, and the back button stays
   out of sight until the person touches the screen, then fades away again. */
(function () {
  "use strict";

  const KEY = "taste_view_mode_v1";
  const REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* centre x of each room object in the 16:9 room (same anchors as the room zones) */
  const WALL_X = { book: 0.10, film: 0.33, music: 0.49, fashion: 0.69, furniture: 0.88 };
  const body = document.body;

  let stored = null;
  try {
    const v = localStorage.getItem(KEY);
    if (v === "room" || v === "shelf") stored = v;
  } catch (e) { /* private mode */ }
  let lastCat = null;
  let busy = false;
  let anim = null;

  const $ = (id) => document.getElementById(id);
  const isPortrait = () => body.classList.contains("portrait");
  // rotation never changes the mode: room unless the person picked the shelf
  const effective = () => stored || "room";

  /* ---------------- mode classes ---------------- */
  function apply() {
    const p = isPortrait();
    const m = effective();
    body.classList.toggle("list-mode", !p && m === "shelf");
    body.classList.toggle("room-portrait", p && m === "room");
    body.classList.toggle("view-room", m === "room");
    body.classList.toggle("view-shelf", m === "shelf");
    syncBtn();
    if (m === "room" && window.TasteDarkGallery && window.TasteDarkGallery.resizeDust) {
      requestAnimationFrame(() => window.TasteDarkGallery.resizeDust());
    }
  }

  function syncBtn() {
    const btn = $("viewModeBtn");
    if (!btn) return;
    const m = effective();
    btn.dataset.mode = m;
    btn.setAttribute("aria-label", m === "room" ? "목록으로 보기" : "방으로 보기");
    btn.title = m === "room" ? "목록으로 보기" : "방으로 보기";
  }

  /* ---------------- camera moves ----------------
     Only transform (scene) and opacity (a black shade layer) are animated, so the GPU composites
     every frame: no filter / blur on the 1500px-wide room, no layout during the move. */
  let shadeAnim = null;
  function stopAnim() {
    if (anim) { try { anim.cancel(); } catch (e) {} anim = null; }
    if (shadeAnim) { try { shadeAnim.cancel(); } catch (e) {} shadeAnim = null; }
  }
  function shadeEl() {
    const g = $("darkGallery");
    if (!g) return null;
    let s = g.querySelector(".dg-walk-shade");
    if (!s) {
      s = document.createElement("div");
      s.className = "dg-walk-shade";
      s.setAttribute("aria-hidden", "true");
      const pan = $("dgPan");
      if (pan && pan.nextSibling) g.insertBefore(s, pan.nextSibling); else g.appendChild(s);
    }
    return s;
  }
  function shade(frames, opts) {
    const s = shadeEl();
    if (!s || !s.animate) return null;
    shadeAnim = s.animate(frames, opts);
    return shadeAnim;
  }

  /* Portrait room: scroll the panorama so the chosen wall sits in the middle. */
  function aimAtWall(cat) {
    const pan = $("dgPan"), scene = $("dgScene");
    if (!pan || !scene) return 0;
    const vw = pan.clientWidth, W = scene.offsetWidth;
    if (W <= vw) { pan.scrollLeft = 0; return 0; }
    const x = WALL_X[cat] != null ? WALL_X[cat] : 0.49;
    const left = Math.round(Math.max(0, Math.min(W - vw, x * W - vw / 2)));
    pan.scrollLeft = left;
    return left;
  }

  /* Walk in: start with the whole room in view (as it looks in landscape), then move the
     camera forward until one wall fills the portrait screen. ~1.35s, weighted, no bounce. */
  function walkIn(done) {
    stopAnim();
    const pan = $("dgPan"), scene = $("dgScene");
    if (!pan || !scene) { if (done) done(); return; }
    requestAnimationFrame(() => {
      const vw = pan.clientWidth, W = scene.offsetWidth, H = scene.offsetHeight;
      const left = aimAtWall(lastCat);
      if (REDUCED || !scene.animate || !W || !H || W <= vw * 1.05) {
        if (!REDUCED && scene.animate) {
          anim = scene.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: "cubic-bezier(.22,.61,.25,1)" });
          anim.onfinish = () => { anim = null; if (done) done(); };
        } else if (done) done();
        return;
      }
      const s0 = vw / W;
      const ty0 = (H * (1 - s0)) / 2;
      const from = `translate(${left}px, ${ty0}px) scale(${s0})`;
      body.classList.add("walking-in");
      const mid = `translate(${(left * 0.2).toFixed(1)}px, ${(ty0 * 0.16).toFixed(1)}px) scale(${(s0 + (1 - s0) * 0.86).toFixed(4)})`;
      // 0–14%: stand at the doorway and take in the whole room · 14–80%: walk forward (slow start,
      // steady stride) · 80–100%: last half-step that settles without overshoot
      anim = scene.animate([
        { transformOrigin: "0 0", transform: from, offset: 0 },
        { transformOrigin: "0 0", transform: from, offset: 0.14, easing: "cubic-bezier(.45,0,.2,1)" },
        { transformOrigin: "0 0", transform: mid, offset: 0.8, easing: "cubic-bezier(.16,.6,.3,1)" },
        { transformOrigin: "0 0", transform: "translate(0px, 0px) scale(1)", offset: 1 }
      ], { duration: 1400, fill: "none" });
      // the room is dim from the doorway and brightens as you get close
      shade([
        { opacity: 0.62, offset: 0 },
        { opacity: 0.38, offset: 0.14 },
        { opacity: 0, offset: 0.86 }
      ], { duration: 1400, easing: "cubic-bezier(.4,0,.2,1)", fill: "none" });
      const end = () => {
        anim = null; body.classList.remove("walking-in");
        // once standing in the room, the objects light up one by one so the finger knows what to touch
        if (window.TasteDarkGallery && window.TasteDarkGallery.playIntro) window.TasteDarkGallery.playIntro();
        if (done) done();
      };
      anim.onfinish = end;
      anim.oncancel = () => body.classList.remove("walking-in");
    });
  }

  /* Walk out (portrait room → shelf): step back until the whole room is small again. */
  function walkOut(done) {
    stopAnim();
    const pan = $("dgPan"), scene = $("dgScene");
    if (REDUCED || !pan || !scene || !scene.animate) { done(); return; }
    const vw = pan.clientWidth, W = scene.offsetWidth, H = scene.offsetHeight;
    const left = pan.scrollLeft;
    let to, origin;
    if (isPortrait() && W > vw * 1.05) {
      const s0 = vw / W;
      origin = "0 0";
      to = `translate(${left}px, ${((H * (1 - s0)) / 2).toFixed(1)}px) scale(${s0.toFixed(4)})`;
    } else {
      origin = "50% 55%";
      to = "scale(.92)";
    }
    anim = scene.animate([
      { transformOrigin: origin, transform: "translate(0px, 0px) scale(1)", opacity: 1 },
      { transformOrigin: origin, transform: to, opacity: 0, offset: 1 }
    ], { duration: 640, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" });
    shade([{ opacity: 0 }, { opacity: 0.7 }], { duration: 640, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" });
    anim.onfinish = () => {
      const a = anim, sa = shadeAnim; anim = null; shadeAnim = null; done();
      requestAnimationFrame(() => { try { a.cancel(); } catch (e) {} try { sa && sa.cancel(); } catch (e) {} });
    };
  }

  /* Landscape: list → room is a short dolly forward into the room. */
  function dollyIn(done) {
    stopAnim();
    const scene = $("dgScene");
    if (REDUCED || !scene || !scene.animate) { if (done) done(); return; }
    anim = scene.animate([
      { transformOrigin: "50% 55%", transform: "scale(.92)", opacity: 0 },
      { transformOrigin: "50% 55%", transform: "scale(1)", opacity: 1 }
    ], { duration: 860, easing: "cubic-bezier(.22,.61,.25,1)" });
    shade([{ opacity: 0.6 }, { opacity: 0 }], { duration: 860, easing: "cubic-bezier(.4,0,.2,1)" });
    anim.onfinish = () => { anim = null; if (done) done(); };
  }

  function fadeInList() {
    const ph = $("portraitHome");
    if (REDUCED || !ph || !ph.animate) return;
    ph.animate([
      { opacity: 0, transform: "translateY(14px)" },
      { opacity: 1, transform: "translateY(0)" }
    ], { duration: 460, easing: "cubic-bezier(.22,.61,.25,1)" });
  }

  /* ---------------- button ---------------- */
  function toggle() {
    if (busy) return;
    const room = $("room");
    if (room && room.hidden) return;
    const next = effective() === "room" ? "shelf" : "room";
    stored = next;
    try { localStorage.setItem(KEY, next); } catch (e) {}
    busy = true;
    const release = () => { busy = false; };
    if (next === "room") {
      apply();
      if (isPortrait()) walkIn(release); else dollyIn(release);
    } else {
      walkOut(() => { apply(); fadeInList(); release(); });
    }
  }

  /* ---------------- rotation (called by app.js once the size has settled) ----------------
     returns true when this module handled it (a mode was chosen), false = keep the old morph */
  function onOrientationChange(wasPortrait, nowPortrait) {
    apply();
    if (effective() === "room") {
      if (nowPortrait) walkIn();
      else dollyIn();
    }
    return true; // the mode stays; only its layout follows the screen
  }

  /* ---------------- inside a category: hide room buttons, back button on touch ---------------- */
  let awakeTimer = null;
  function wakeBack(e) {
    if (!body.classList.contains("in-element")) return;
    if (e && e.type === "pointermove" && e.pointerType !== "mouse") return;
    body.classList.add("back-awake");
    clearTimeout(awakeTimer);
    awakeTimer = setTimeout(() => body.classList.remove("back-awake"), 2800);
  }
  ["pointerdown", "pointermove", "keydown", "wheel"].forEach((ev) =>
    document.addEventListener(ev, wakeBack, { passive: true, capture: true }));

  function enterElement() {
    body.classList.add("in-element");
    body.classList.remove("back-awake");
    clearTimeout(awakeTimer);
  }
  function leaveElement() {
    body.classList.remove("in-element", "back-awake");
    clearTimeout(awakeTimer);
  }

  /* remember which object was opened, so the portrait room faces that wall next time */
  function wrapOpeners() {
    const oc = window.__tasteOpenCategory;
    if (typeof oc === "function" && !oc._vm) {
      const w = function (cat, el) { if (cat) lastCat = cat; return oc.apply(this, arguments); };
      w._vm = true;
      window.__tasteOpenCategory = w;
    }
    const op = window.__tasteOpenFromPortrait;
    if (typeof op === "function" && !op._vm) {
      const w2 = function (cat) { if (cat) lastCat = cat; return op.apply(this, arguments); };
      w2._vm = true;
      window.__tasteOpenFromPortrait = w2;
    }
  }

  function init() {
    const btn = $("viewModeBtn");
    if (btn) btn.addEventListener("click", (e) => { e.stopPropagation(); toggle(); });
    wrapOpeners();
    apply();
    if (effective() === "room" && isPortrait()) walkIn();
  }

  window.TasteViewMode = { apply, toggle, onOrientationChange, enterElement, leaveElement, effective, hasChoice: () => !!stored };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
