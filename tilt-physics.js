/* ============================================================
   취향 아카이브 — tilt-physics.js
   Smartphone tilt & shake physics, independent of app.js.

   - Android Chrome (HTTPS): deviceorientation / devicemotion arrive directly.
   - iOS Safari: when DeviceOrientationEvent.requestPermission is a function,
     ask once on the first user gesture; denials / unsupported devices are ignored.
   - Damped pendulum + spring (requestAnimationFrame, low-pass tilt filter).
   - Outputs CSS custom properties on #stage so existing transforms are untouched:
       --tilt-x / --tilt-y              (deg, ±4°, shelf items & detail cover)
       --tilt-axis-x / -y / --tilt-angle (axis-angle rotation for whole items)
       --room-tilt-x / --room-tilt-y    (deg, room parallax, gated while transitioning)
       --gyro-tx / --gyro-ty            (px, room parallax ±10 / ±6)
       --gyro-z                         (px, depth shift)
       --sway-deg                       (deg, hanger pendulum ±9°)
       --bounce-y                       (px, spring bounce ±8)
       --lp-lean-1/2/3                  (deg, music crate jacket lean, 3 staggered groups)
       --lp-px-1/2/3                    (px, music crate jacket lateral parallax)
       --lp-heave-1/2/3                 (px, music crate jacket heave from shake impulses)
       --lp-slide / --lp-disc-rot       (px ±18 / deg, peeking vinyl disc slides with the tilt)
       --lp-glint-rot / --lp-glint-op   (deg / 0..1, vinyl reflection shimmer)
       --film-lean-1/2/3                (deg, film poster lean around Z, 3 staggered groups)
       --film-px-1/2/3 / --film-pz-*    (px, film poster lateral + depth parallax)
       --film-heave-1/2/3               (px, film poster heave from shake impulses)
       --film-ax/ay/az/ang-1/2/3        (axis-angle = tilt + staggered turn(Y)/pitch(X)/lean(Z))
       --film-sheen-x / -y / -op        (unitless ±1 / 0..1, glass sheen drifts across the poster face)
   - Landscape: physical landscape (screen.orientation.angle 90/270) and the CSS-rotated
     `body.rotated` stage both swap the beta/gamma axes so left/right tilt stays left/right on screen.
   - Disabled under prefers-reduced-motion: reduce.
   - No UI. QA hook: window.__tiltDebug.setTilt(gamma, beta) / shake(strength) / reset() / getState()
   ============================================================ */
(function () {
  "use strict";

  const stage = document.getElementById("stage");
  if (!stage) return;
  const roomEl = document.getElementById("room");

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const reducedMq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  let disabled = !!(reducedMq && reducedMq.matches);

  /* ---------------- state ---------------- */
  let tx = 0, ty = 0;          // target normalized tilt (x = left/right, y = front/back)
  let cx = 0, cy = 0;          // smoothed tilt
  let sway = 0, swayV = 0;     // hanger pendulum (deg, deg/s)
  let by = 0, bv = 0;          // spring bounce (px, px/s)
  let inputMode = "none";      // none | sensor | debug
  let lastSensorAt = 0, lastKick = 0, lastMotionKick = 0;
  let raf = null, lastT = 0;
  let written = {};
  let base = null;             // first orientation reading = neutral holding pose
  let prevG = null, prevB = null, prevT = 0;
  let grav = null;             // low-pass gravity estimate for devicemotion fallback
  let attached = false;

  /* ---------------- LP crate physics state (music shelf) -------------
     3 stagger groups (nth-child 3n+1 / 3n+2 / 3n) with slightly different stiffness so
     front/back jackets lean, shift and heave with a visible time lag. Separate CSS vars only —
     never touches app.js drag/scroll (pos · velocity · lean). */
  const LP_LEAN_AMP = [2.4, 1.95, 1.6];      // deg, gravity lean per group
  const LP_PX_AMP = [5.0, 3.9, 3.1];         // px, lateral card parallax
  const LP_HEAVE_AMP = [-2.0, -1.6, -1.25];  // px, front/back tilt lift
  const LP_LEAN_W = [5.4, 6.7, 8.1], LP_LEAN_Z = [0.32, 0.36, 0.40];
  const LP_PX_W = [6.1, 7.4, 8.8], LP_PX_Z = [0.40, 0.43, 0.46];
  const LP_HEAVE_W = [7.0, 8.4, 9.8], LP_HEAVE_Z = [0.20, 0.23, 0.26];
  const LP_SLIDE_W = 8.6, LP_SLIDE_Z = 0.30, LP_SLIDE_MAX = 16, LP_SLIDE_LIMIT = 18;
  const lpLean = [0, 0, 0], lpLeanV = [0, 0, 0];
  const lpShift = [0, 0, 0], lpShiftV = [0, 0, 0];
  const lpHeave = [0, 0, 0], lpHeaveV = [0, 0, 0];
  let lpSlide = 0, lpSlideV = 0;

  /* ---------------- Film shelf poster physics state ----------------
     Same spring + damped-pendulum language as the LP crate, tuned for posters: staggered
     lean (Z), turn (Y) and pitch (X) are combined into one per-group axis-angle so the
     poster spines stay attached, plus lateral/depth parallax, vertical heave on shake and
     a thin glass sheen drifting across the poster face. */
  const FILM_LEAN_AMP = [2.6, 2.1, 1.7];
  const FILM_TURN_AMP = [3.4, 2.7, 2.2];
  const FILM_PITCH_AMP = [1.9, 1.5, 1.2];
  const FILM_PX_AMP = [4.6, 3.6, 2.8];
  const FILM_HEAVE_AMP = [-1.8, -1.4, -1.05];
  const FILM_LEAN_W = [5.0, 6.3, 7.7], FILM_LEAN_Z = [0.30, 0.34, 0.38];
  const FILM_TURN_W = [5.8, 7.1, 8.5], FILM_TURN_Z = [0.38, 0.42, 0.45];
  const FILM_PITCH_W = [5.6, 6.9, 8.3], FILM_PITCH_Z = [0.36, 0.40, 0.43];
  const FILM_PX_W = [5.9, 7.2, 8.6], FILM_PX_Z = [0.40, 0.43, 0.46];
  const FILM_HEAVE_W = [6.6, 8.0, 9.4], FILM_HEAVE_Z = [0.18, 0.21, 0.24];
  const FILM_SHEEN_W = 6.4, FILM_SHEEN_Z = 0.30;
  const filmLean = [0, 0, 0], filmLeanV = [0, 0, 0];
  const filmTurn = [0, 0, 0], filmTurnV = [0, 0, 0];
  const filmPitch = [0, 0, 0], filmPitchV = [0, 0, 0];
  const filmShift = [0, 0, 0], filmShiftV = [0, 0, 0];
  const filmHeave = [0, 0, 0], filmHeaveV = [0, 0, 0];
  let filmSheenX = 0, filmSheenXV = 0, filmSheenY = 0, filmSheenYV = 0;

  /* ---------------- CSS variable output ---------------- */
  function setVar(name, val, force) {
    if (!force && written[name] === val) return;
    written[name] = val;
    stage.style.setProperty(name, val);
  }

  function writeVars(force) {
    const tiltX = cy * 4.0;   // ±4° full scale
    const tiltY = cx * 4.0;
    const mag = Math.sqrt(tiltX * tiltX + tiltY * tiltY);
    const ax = mag > 0.01 ? tiltX / mag : 0;
    const ay = mag > 0.01 ? tiltY / mag : 1;
    const ang = mag > 0.01 ? mag : 0;
    const roomActive = !!roomEl && !roomEl.hidden &&
      !roomEl.classList.contains("zooming") &&
      !roomEl.classList.contains("elevating") &&
      !roomEl.classList.contains("returning");
    const roomX = roomActive ? tiltX : 0;
    const roomY = roomActive ? tiltY : 0;
    const gx = roomActive ? -cx * 10 : 0;   // ±10px
    const gy = roomActive ? -cy * 6 : 0;    // ±6px
    const gz = cy * 6;                      // ±6px depth
    setVar("--tilt-x", tiltX.toFixed(2) + "deg", force);
    setVar("--tilt-y", tiltY.toFixed(2) + "deg", force);
    setVar("--tilt-axis-x", ax.toFixed(3), force);
    setVar("--tilt-axis-y", ay.toFixed(3), force);
    setVar("--tilt-angle", ang.toFixed(2) + "deg", force);
    setVar("--room-tilt-x", roomX.toFixed(2) + "deg", force);
    setVar("--room-tilt-y", roomY.toFixed(2) + "deg", force);
    setVar("--gyro-tx", gx.toFixed(2) + "px", force);
    setVar("--gyro-ty", gy.toFixed(2) + "px", force);
    setVar("--gyro-z", gz.toFixed(2) + "px", force);
    setVar("--sway-deg", sway.toFixed(2) + "deg", force);
    setVar("--bounce-y", by.toFixed(2) + "px", force);
    // LP crate: staggered jacket stiffness + vinyl disc slide / rotation / reflection
    for (let g = 0; g < 3; g++) {
      const n = g + 1;
      setVar("--lp-lean-" + n, lpLean[g].toFixed(2) + "deg", force);
      setVar("--lp-px-" + n, lpShift[g].toFixed(2) + "px", force);
      setVar("--lp-heave-" + n, lpHeave[g].toFixed(2) + "px", force);
    }
    const slide = clamp(lpSlide, -LP_SLIDE_LIMIT, LP_SLIDE_LIMIT);
    setVar("--lp-slide", slide.toFixed(2) + "px", force);
    setVar("--lp-disc-rot", (slide * 0.32).toFixed(2) + "deg", force);
    setVar("--lp-glint-rot", (slide * 0.55).toFixed(2) + "deg", force);
    setVar("--lp-glint-op", (0.86 + (slide / LP_SLIDE_LIMIT) * 0.14).toFixed(2), force);
    // film shelf: staggered poster springs -> per-group axis-angle + drifting glass sheen
    for (let g = 0; g < 3; g++) {
      const n = g + 1;
      setVar("--film-lean-" + n, filmLean[g].toFixed(2) + "deg", force);
      setVar("--film-px-" + n, filmShift[g].toFixed(2) + "px", force);
      setVar("--film-pz-" + n, (-filmShift[g] * 0.9).toFixed(2) + "px", force);
      setVar("--film-heave-" + n, filmHeave[g].toFixed(2) + "px", force);
      const bx = tiltX + filmPitch[g], by = tiltY + filmTurn[g], bz = filmLean[g];
      const bm = Math.sqrt(bx * bx + by * by + bz * bz);
      setVar("--film-ax-" + n, (bm > 0.002 ? bx / bm : 0).toFixed(3), force);
      setVar("--film-ay-" + n, (bm > 0.002 ? by / bm : 1).toFixed(3), force);
      setVar("--film-az-" + n, (bm > 0.002 ? bz / bm : 0).toFixed(3), force);
      setVar("--film-ang-" + n, bm.toFixed(2) + "deg", force);
    }
    setVar("--film-sheen-x", filmSheenX.toFixed(3), force);
    setVar("--film-sheen-y", filmSheenY.toFixed(3), force);
    setVar("--film-sheen-op", (0.35 + 0.65 * Math.min(1, Math.abs(filmSheenX) * 0.8 + Math.abs(filmSheenY) * 0.45)).toFixed(2), force);
    if (roomEl) {
      const live = roomActive &&
        (Math.abs(gx) > 0.05 || Math.abs(gy) > 0.05 ||
          Math.abs(roomX) > 0.005 || Math.abs(roomY) > 0.005);
      roomEl.classList.toggle("tilt-live", live);
    }
  }

  /* ---------------- physics loop ---------------- */
  function ensureLoop() {
    if (disabled || raf !== null) return;
    lastT = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function frame(now) {
    raf = null;
    if (disabled) return;
    const dt = clamp((now - lastT) / 1000 || 0.016, 0.001, 0.05);
    lastT = now;

    // sensor silence → let the tilt targets relax toward neutral
    if (inputMode === "sensor" && now - lastSensorAt > 350) { tx = 0; ty = 0; }

    // smooth low-pass tilt (no overshoot)
    const k = 1 - Math.exp(-dt * 6.5);
    cx += (tx - cx) * k;
    cy += (ty - cy) * k;

    // light spring bounce (sleeves / depth)
    const wb = 9.0, zb = 0.30;
    bv += (-wb * wb * by - 2 * zb * wb * bv) * dt;
    by += bv * dt;
    if (by > 8) { by = 8; if (bv > 0) bv = 0; }
    if (by < -8) { by = -8; if (bv < 0) bv = 0; }

    // damped hanger pendulum: side-tilt bias + shake impulse, clamped ±9°
    const wp = 3.6, zp = 0.14;
    const bias = -cx * 4.6;
    swayV += (-wp * wp * (sway - bias) - 2 * zp * wp * swayV) * dt;
    sway += swayV * dt;
    if (sway > 9) { sway = 9; if (swayV > 0) swayV = 0; }
    if (sway < -9) { sway = -9; if (swayV < 0) swayV = 0; }

    // LP crate: jacket lean / parallax / heave springs + peeking vinyl disc slide spring
    const cxT = clamp(cx, -1, 1), cyT = clamp(cy, -1, 1);
    for (let g = 0; g < 3; g++) {
      let w = LP_LEAN_W[g], z = LP_LEAN_Z[g], tgt = cxT * LP_LEAN_AMP[g];
      lpLeanV[g] += (-w * w * (lpLean[g] - tgt) - 2 * z * w * lpLeanV[g]) * dt;
      lpLean[g] += lpLeanV[g] * dt;
      if (lpLean[g] > 5) { lpLean[g] = 5; if (lpLeanV[g] > 0) lpLeanV[g] = 0; }
      if (lpLean[g] < -5) { lpLean[g] = -5; if (lpLeanV[g] < 0) lpLeanV[g] = 0; }
      w = LP_PX_W[g]; z = LP_PX_Z[g]; tgt = cxT * LP_PX_AMP[g];
      lpShiftV[g] += (-w * w * (lpShift[g] - tgt) - 2 * z * w * lpShiftV[g]) * dt;
      lpShift[g] += lpShiftV[g] * dt;
      if (lpShift[g] > 9) { lpShift[g] = 9; if (lpShiftV[g] > 0) lpShiftV[g] = 0; }
      if (lpShift[g] < -9) { lpShift[g] = -9; if (lpShiftV[g] < 0) lpShiftV[g] = 0; }
      w = LP_HEAVE_W[g]; z = LP_HEAVE_Z[g]; tgt = cyT * LP_HEAVE_AMP[g];
      lpHeaveV[g] += (-w * w * (lpHeave[g] - tgt) - 2 * z * w * lpHeaveV[g]) * dt;
      lpHeave[g] += lpHeaveV[g] * dt;
      if (lpHeave[g] > 9) { lpHeave[g] = 9; if (lpHeaveV[g] > 0) lpHeaveV[g] = 0; }
      if (lpHeave[g] < -9) { lpHeave[g] = -9; if (lpHeaveV[g] < 0) lpHeaveV[g] = 0; }
    }
    {
      const tgt = cxT * LP_SLIDE_MAX;
      lpSlideV += (-LP_SLIDE_W * LP_SLIDE_W * (lpSlide - tgt) - 2 * LP_SLIDE_Z * LP_SLIDE_W * lpSlideV) * dt;
      lpSlide += lpSlideV * dt;
      if (lpSlide > LP_SLIDE_LIMIT) { lpSlide = LP_SLIDE_LIMIT; if (lpSlideV > 0) lpSlideV = 0; }
      if (lpSlide < -LP_SLIDE_LIMIT) { lpSlide = -LP_SLIDE_LIMIT; if (lpSlideV < 0) lpSlideV = 0; }
    }

    // film shelf: poster lean / turn / pitch / parallax / heave springs + drifting sheen
    for (let g = 0; g < 3; g++) {
      let w = FILM_LEAN_W[g], z = FILM_LEAN_Z[g], tgt = cxT * FILM_LEAN_AMP[g];
      filmLeanV[g] += (-w * w * (filmLean[g] - tgt) - 2 * z * w * filmLeanV[g]) * dt;
      filmLean[g] += filmLeanV[g] * dt;
      if (filmLean[g] > 5) { filmLean[g] = 5; if (filmLeanV[g] > 0) filmLeanV[g] = 0; }
      if (filmLean[g] < -5) { filmLean[g] = -5; if (filmLeanV[g] < 0) filmLeanV[g] = 0; }
      w = FILM_TURN_W[g]; z = FILM_TURN_Z[g]; tgt = cxT * FILM_TURN_AMP[g];
      filmTurnV[g] += (-w * w * (filmTurn[g] - tgt) - 2 * z * w * filmTurnV[g]) * dt;
      filmTurn[g] += filmTurnV[g] * dt;
      if (filmTurn[g] > 8) { filmTurn[g] = 8; if (filmTurnV[g] > 0) filmTurnV[g] = 0; }
      if (filmTurn[g] < -8) { filmTurn[g] = -8; if (filmTurnV[g] < 0) filmTurnV[g] = 0; }
      w = FILM_PITCH_W[g]; z = FILM_PITCH_Z[g]; tgt = cyT * FILM_PITCH_AMP[g];
      filmPitchV[g] += (-w * w * (filmPitch[g] - tgt) - 2 * z * w * filmPitchV[g]) * dt;
      filmPitch[g] += filmPitchV[g] * dt;
      if (filmPitch[g] > 5) { filmPitch[g] = 5; if (filmPitchV[g] > 0) filmPitchV[g] = 0; }
      if (filmPitch[g] < -5) { filmPitch[g] = -5; if (filmPitchV[g] < 0) filmPitchV[g] = 0; }
      w = FILM_PX_W[g]; z = FILM_PX_Z[g]; tgt = cxT * FILM_PX_AMP[g];
      filmShiftV[g] += (-w * w * (filmShift[g] - tgt) - 2 * z * w * filmShiftV[g]) * dt;
      filmShift[g] += filmShiftV[g] * dt;
      if (filmShift[g] > 9) { filmShift[g] = 9; if (filmShiftV[g] > 0) filmShiftV[g] = 0; }
      if (filmShift[g] < -9) { filmShift[g] = -9; if (filmShiftV[g] < 0) filmShiftV[g] = 0; }
      w = FILM_HEAVE_W[g]; z = FILM_HEAVE_Z[g]; tgt = cyT * FILM_HEAVE_AMP[g];
      filmHeaveV[g] += (-w * w * (filmHeave[g] - tgt) - 2 * z * w * filmHeaveV[g]) * dt;
      filmHeave[g] += filmHeaveV[g] * dt;
      if (filmHeave[g] > 9) { filmHeave[g] = 9; if (filmHeaveV[g] > 0) filmHeaveV[g] = 0; }
      if (filmHeave[g] < -9) { filmHeave[g] = -9; if (filmHeaveV[g] < 0) filmHeaveV[g] = 0; }
    }
    {
      filmSheenXV += (-FILM_SHEEN_W * FILM_SHEEN_W * (filmSheenX - cxT) - 2 * FILM_SHEEN_Z * FILM_SHEEN_W * filmSheenXV) * dt;
      filmSheenX += filmSheenXV * dt;
      if (filmSheenX > 1.25) { filmSheenX = 1.25; if (filmSheenXV > 0) filmSheenXV = 0; }
      if (filmSheenX < -1.25) { filmSheenX = -1.25; if (filmSheenXV < 0) filmSheenXV = 0; }
      filmSheenYV += (-FILM_SHEEN_W * FILM_SHEEN_W * (filmSheenY - cyT) - 2 * FILM_SHEEN_Z * FILM_SHEEN_W * filmSheenYV) * dt;
      filmSheenY += filmSheenYV * dt;
      if (filmSheenY > 1.25) { filmSheenY = 1.25; if (filmSheenYV > 0) filmSheenYV = 0; }
      if (filmSheenY < -1.25) { filmSheenY = -1.25; if (filmSheenYV < 0) filmSheenYV = 0; }
    }

    writeVars(false);

    const lpBusy =
      Math.abs(lpSlide) > 0.02 || Math.abs(lpSlideV) > 0.5 ||
      Math.abs(lpLean[0]) + Math.abs(lpLean[1]) + Math.abs(lpLean[2]) > 0.03 ||
      Math.abs(lpLeanV[0]) + Math.abs(lpLeanV[1]) + Math.abs(lpLeanV[2]) > 0.5 ||
      Math.abs(lpShift[0]) + Math.abs(lpShift[1]) + Math.abs(lpShift[2]) > 0.03 ||
      Math.abs(lpShiftV[0]) + Math.abs(lpShiftV[1]) + Math.abs(lpShiftV[2]) > 0.5 ||
      Math.abs(lpHeave[0]) + Math.abs(lpHeave[1]) + Math.abs(lpHeave[2]) > 0.03 ||
      Math.abs(lpHeaveV[0]) + Math.abs(lpHeaveV[1]) + Math.abs(lpHeaveV[2]) > 0.5;
    const filmBusy =
      Math.abs(filmSheenX) > 0.002 || Math.abs(filmSheenXV) > 0.03 ||
      Math.abs(filmSheenY) > 0.002 || Math.abs(filmSheenYV) > 0.03 ||
      Math.abs(filmLean[0]) + Math.abs(filmLean[1]) + Math.abs(filmLean[2]) > 0.03 ||
      Math.abs(filmLeanV[0]) + Math.abs(filmLeanV[1]) + Math.abs(filmLeanV[2]) > 0.5 ||
      Math.abs(filmTurn[0]) + Math.abs(filmTurn[1]) + Math.abs(filmTurn[2]) > 0.03 ||
      Math.abs(filmTurnV[0]) + Math.abs(filmTurnV[1]) + Math.abs(filmTurnV[2]) > 0.5 ||
      Math.abs(filmPitch[0]) + Math.abs(filmPitch[1]) + Math.abs(filmPitch[2]) > 0.03 ||
      Math.abs(filmPitchV[0]) + Math.abs(filmPitchV[1]) + Math.abs(filmPitchV[2]) > 0.5 ||
      Math.abs(filmShift[0]) + Math.abs(filmShift[1]) + Math.abs(filmShift[2]) > 0.03 ||
      Math.abs(filmShiftV[0]) + Math.abs(filmShiftV[1]) + Math.abs(filmShiftV[2]) > 0.5 ||
      Math.abs(filmHeave[0]) + Math.abs(filmHeave[1]) + Math.abs(filmHeave[2]) > 0.03 ||
      Math.abs(filmHeaveV[0]) + Math.abs(filmHeaveV[1]) + Math.abs(filmHeaveV[2]) > 0.5;
    const busy = Math.abs(tx) > 0.001 || Math.abs(ty) > 0.001 ||
      Math.abs(cx) > 0.001 || Math.abs(cy) > 0.001 ||
      Math.abs(by) > 0.02 || Math.abs(bv) > 0.2 ||
      Math.abs(sway) > 0.02 || Math.abs(swayV) > 0.2 ||
      lpBusy || filmBusy ||
      (inputMode === "sensor" && now - lastSensorAt < 700);
    if (busy) {
      raf = requestAnimationFrame(frame);
    } else {
      tx = ty = cx = cy = 0; sway = swayV = by = bv = 0;
      lpSlide = lpSlideV = 0;
      for (let g = 0; g < 3; g++) {
        lpLean[g] = lpLeanV[g] = lpShift[g] = lpShiftV[g] = lpHeave[g] = lpHeaveV[g] = 0;
        filmLean[g] = filmLeanV[g] = filmTurn[g] = filmTurnV[g] = filmPitch[g] = filmPitchV[g] = 0;
        filmShift[g] = filmShiftV[g] = filmHeave[g] = filmHeaveV[g] = 0;
      }
      filmSheenX = filmSheenXV = filmSheenY = filmSheenYV = 0;
      writeVars(true);
    }
  }

  /* ---------------- impulses ---------------- */
  function kickSway(strength) {
    if (disabled) return;
    swayV = clamp(swayV + 38 * strength, -340, 340);
    ensureLoop();
  }
  function kickBounce(strength) {
    if (disabled) return;
    bv = clamp(bv + 60 * Math.abs(strength), -240, 240);
    ensureLoop();
  }
  /* LP crate shake impulse: front sleeve (group 1) kicks first & hardest, the outer
     neighbors follow with softer, slower springs → a staggered settle like real records. */
  function kickLp(strength, dir) {
    if (disabled) return;
    const s = clamp(Math.abs(Number(strength) || 0), 0, 3);
    if (s <= 0) return;
    const d = dir >= 0 ? 1 : -1;
    const hv = [34, 26, 19], lv = [22, 16, 11];
    for (let g = 0; g < 3; g++) {
      lpHeaveV[g] = clamp(lpHeaveV[g] + d * hv[g] * s, -260, 260);
      lpLeanV[g] = clamp(lpLeanV[g] + d * lv[g] * s, -180, 180);
    }
    lpSlideV = clamp(lpSlideV + d * 70 * s, -300, 300);
    ensureLoop();
  }
  /* Film poster shake impulse: the front poster (group 1) kicks first & hardest, neighbours
     follow softer and slower → a staggered settle like posters swaying on the wall. */
  function kickFilm(strength, dir) {
    if (disabled) return;
    const s = clamp(Math.abs(Number(strength) || 0), 0, 3);
    if (s <= 0) return;
    const d = dir >= 0 ? 1 : -1;
    const hv = [30, 23, 17], lv = [26, 19, 14], tv = [18, 13, 9];
    for (let g = 0; g < 3; g++) {
      filmHeaveV[g] = clamp(filmHeaveV[g] + d * hv[g] * s, -260, 260);
      filmLeanV[g] = clamp(filmLeanV[g] + d * lv[g] * s, -200, 200);
      filmTurnV[g] = clamp(filmTurnV[g] + d * tv[g] * s, -160, 160);
    }
    filmSheenXV = clamp(filmSheenXV + d * 2.2 * s, -6, 6);
    ensureLoop();
  }

  /* ---------------- sensor handlers ---------------- */
  /* Screen rotation in degrees (0 portrait · 90/270 landscape · 180 upside-down). */
  function screenAngle() {
    let ang = 0;
    try {
      if (typeof screen !== "undefined" && screen.orientation && typeof screen.orientation.angle === "number") {
        ang = screen.orientation.angle;
      } else if (typeof window.orientation === "number") {
        ang = window.orientation;
      }
    } catch (e) { ang = 0; }
    ang = Math.round((Number(ang) || 0) / 90) * 90;
    return ((ang % 360) + 360) % 360;
  }
  let lastScreenAngle = screenAngle();

  function applyAxes(dx, dy) {
    const ang = screenAngle();
    if (ang !== lastScreenAngle) {
      // rotated between portrait/landscape: re-baseline so the tilt does not jump
      lastScreenAngle = ang;
      if (prevG !== null && prevB !== null) base = { g: prevG, b: prevB };
    }
    if (document.body.classList.contains("rotated")) {
      // stage is CSS-rotated 90° clockwise: the UI's horizontal axis is the device's
      // front/back tilt (beta) and its vertical axis is the device's left/right tilt (gamma).
      // Tilting the phone toward screen-left (device top edge down, beta↓) moves the scene left.
      tx = clamp(-dy, -1, 1);
      ty = clamp(dx, -1, 1);
    } else if (ang === 90) {
      // physical landscape (device rotated 90° CCW): UI horizontal = beta, UI vertical = gamma
      tx = clamp(dy, -1, 1);
      ty = clamp(dx, -1, 1);
    } else if (ang === 270) {
      // physical landscape (device rotated 90° CW): UI horizontal = -beta, UI vertical = -gamma
      tx = clamp(-dy, -1, 1);
      ty = clamp(-dx, -1, 1);
    } else {
      tx = clamp(dx, -1, 1);
      ty = clamp(dy, -1, 1);
    }
  }

  function onOrientation(e) {
    if (disabled) return;
    if (e.gamma == null && e.beta == null) return;
    const g = Number(e.gamma || 0), b = Number(e.beta || 0);
    if (base === null) {
      base = { g: g, b: b };
      prevG = g; prevB = b; prevT = performance.now();
    }
    applyAxes((g - base.g) / 22, (b - base.b) / 22);
    const now = performance.now();
    const dtE = Math.max(0.008, (now - prevT) / 1000);
    const jerk = Math.abs(g - prevG) + Math.abs(b - prevB);
    const rate = jerk / dtE; // deg/s
    if (rate > 420 && now - lastKick > 110) {
      lastKick = now;
      const dir = Math.sign(g - prevG) || 1;
      const strength = clamp((rate - 300) / 900, 0.15, 1);
      kickSway(dir * strength);
      kickLp(strength, dir);
      kickFilm(strength, dir);
    }
    prevG = g; prevB = b; prevT = now;
    inputMode = "sensor";
    lastSensorAt = now;
    ensureLoop();
  }

  function onMotion(e) {
    if (disabled) return;
    const acc = e.accelerationIncludingGravity || e.acceleration;
    if (!acc || acc.x == null || acc.y == null || acc.z == null) return;
    let lx, ly, lz;
    if (e.acceleration && e.acceleration.x != null) {
      lx = Number(e.acceleration.x) || 0;
      ly = Number(e.acceleration.y) || 0;
      lz = Number(e.acceleration.z) || 0;
    } else {
      if (!grav) grav = { x: acc.x, y: acc.y, z: acc.z };
      const k = 0.14;
      grav.x += (acc.x - grav.x) * k;
      grav.y += (acc.y - grav.y) * k;
      grav.z += (acc.z - grav.z) * k;
      lx = acc.x - grav.x; ly = acc.y - grav.y; lz = acc.z - grav.z;
    }
    const mag = Math.sqrt(lx * lx + ly * ly + lz * lz);
    const now = performance.now();
    if (mag > 3.4 && now - lastMotionKick > 140) {
      lastMotionKick = now;
      const s = clamp((mag - 2.8) / 9, 0.12, 1);
      const dir = Math.sign(lx || ly) || 1;
      kickSway(dir * s);
      kickBounce(s);
      kickLp(s, dir);
      kickFilm(s, dir);
    }
    inputMode = "sensor";
    lastSensorAt = now;
    ensureLoop();
  }

  function attachSensors() {
    if (attached || disabled) return;
    attached = true;
    window.addEventListener("deviceorientation", onOrientation, true);
    window.addEventListener("devicemotion", onMotion, true);
  }

  /* ---------------- iOS permission (silent, once per gesture) ---------------- */
  const DOE = window.DeviceOrientationEvent;
  const needsPerm = !!(DOE && typeof DOE.requestPermission === "function");
  let iosPerm = needsPerm ? "unknown" : "granted";

  // Listeners are inert until the OS delivers events, so attach them right away
  // (Android Chrome / desktop deliver events directly; iOS Safari only after permission).
  attachSensors();
  if (needsPerm) {
    const ask = () => {
      window.removeEventListener("pointerdown", ask, true);
      window.removeEventListener("touchend", ask, true);
      window.removeEventListener("click", ask, true);
      window.removeEventListener("keydown", ask, true);
      try {
        Promise.resolve(DOE.requestPermission()).then((res) => {
          iosPerm = res === "granted" ? "granted" : "denied";
        }).catch(() => { iosPerm = "denied"; });
      } catch (e) { iosPerm = "denied"; }
    };
    window.addEventListener("pointerdown", ask, true);
    window.addEventListener("touchend", ask, true);
    window.addEventListener("click", ask, true);
    window.addEventListener("keydown", ask, true);
  }

  /* ---------------- reduced motion ---------------- */
  function resetAll() {
    if (raf !== null) { cancelAnimationFrame(raf); raf = null; }
    tx = ty = cx = cy = 0; sway = swayV = by = bv = 0;
    lpSlide = lpSlideV = 0;
    for (let g = 0; g < 3; g++) {
      lpLean[g] = lpLeanV[g] = lpShift[g] = lpShiftV[g] = lpHeave[g] = lpHeaveV[g] = 0;
      filmLean[g] = filmLeanV[g] = filmTurn[g] = filmTurnV[g] = filmPitch[g] = filmPitchV[g] = 0;
      filmShift[g] = filmShiftV[g] = filmHeave[g] = filmHeaveV[g] = 0;
    }
    filmSheenX = filmSheenXV = filmSheenY = filmSheenYV = 0;
    written = {};
    [
      "--tilt-x", "--tilt-y", "--tilt-axis-x", "--tilt-axis-y", "--tilt-angle",
      "--room-tilt-x", "--room-tilt-y", "--gyro-tx", "--gyro-ty", "--gyro-z",
      "--sway-deg", "--bounce-y",
      "--lp-lean-1", "--lp-lean-2", "--lp-lean-3",
      "--lp-px-1", "--lp-px-2", "--lp-px-3",
      "--lp-heave-1", "--lp-heave-2", "--lp-heave-3",
      "--lp-slide", "--lp-disc-rot", "--lp-glint-rot", "--lp-glint-op",
      "--film-lean-1", "--film-lean-2", "--film-lean-3",
      "--film-px-1", "--film-px-2", "--film-px-3",
      "--film-pz-1", "--film-pz-2", "--film-pz-3",
      "--film-heave-1", "--film-heave-2", "--film-heave-3",
      "--film-ax-1", "--film-ax-2", "--film-ax-3",
      "--film-ay-1", "--film-ay-2", "--film-ay-3",
      "--film-az-1", "--film-az-2", "--film-az-3",
      "--film-ang-1", "--film-ang-2", "--film-ang-3",
      "--film-sheen-x", "--film-sheen-y", "--film-sheen-op"
    ].forEach((n) => stage.style.removeProperty(n));
    if (roomEl) roomEl.classList.remove("tilt-live");
  }

  function onReducedChange() {
    disabled = !!(reducedMq && reducedMq.matches);
    if (disabled) resetAll();
    else attachSensors();
  }
  if (reducedMq) {
    if (reducedMq.addEventListener) reducedMq.addEventListener("change", onReducedChange);
    else if (reducedMq.addListener) reducedMq.addListener(onReducedChange);
  }

  /* ---------------- debug / QA hook (no UI) ---------------- */
  function snapshot() {
    const tiltX = cy * 4.0, tiltY = cx * 4.0;
    const roomActive = !!roomEl && !roomEl.hidden &&
      !roomEl.classList.contains("zooming") &&
      !roomEl.classList.contains("elevating") &&
      !roomEl.classList.contains("returning");
    return {
      enabled: !disabled,
      tx: +tx.toFixed(4), ty: +ty.toFixed(4),
      cx: +cx.toFixed(4), cy: +cy.toFixed(4),
      tiltX: +tiltX.toFixed(3), tiltY: +tiltY.toFixed(3),
      gyroTx: +(roomActive ? -cx * 10 : 0).toFixed(2),
      gyroTy: +(roomActive ? -cy * 6 : 0).toFixed(2),
      gyroZ: +(cy * 6).toFixed(2),
      sway: +sway.toFixed(3), bounce: +by.toFixed(3),
      lpSlide: +lpSlide.toFixed(2), lpLean: lpLean.map((v) => +v.toFixed(2)),
      lpShift: lpShift.map((v) => +v.toFixed(2)), lpHeave: lpHeave.map((v) => +v.toFixed(2)),
      filmSheenX: +filmSheenX.toFixed(3), filmSheenY: +filmSheenY.toFixed(3),
      filmLean: filmLean.map((v) => +v.toFixed(2)), filmTurn: filmTurn.map((v) => +v.toFixed(2)),
      filmPitch: filmPitch.map((v) => +v.toFixed(2)), filmShift: filmShift.map((v) => +v.toFixed(2)),
      filmHeave: filmHeave.map((v) => +v.toFixed(2)),
      screenAngle: screenAngle(),
      roomActive: roomActive
    };
  }

  window.__tiltDebug = {
    setTilt: function (gamma, beta) {
      if (disabled) return snapshot();
      inputMode = "debug";
      lastSensorAt = 0;
      tx = clamp((Number(gamma) || 0) / 20, -1, 1);
      ty = clamp((Number(beta) || 0) / 20, -1, 1);
      ensureLoop();
      return snapshot();
    },
    shake: function (strength) {
      if (disabled) return snapshot();
      const s = clamp(Number(strength) || 1, 0, 3);
      inputMode = "debug";
      lastSensorAt = 0;
      kickSway(s);
      kickBounce(s);
      kickLp(s, 1);
      kickFilm(s, 1);
      return snapshot();
    },
    reset: function () {
      if (disabled) return snapshot();
      tx = ty = cx = cy = 0; sway = swayV = by = bv = 0;
      lpSlide = lpSlideV = 0;
      for (let g = 0; g < 3; g++) {
        lpLean[g] = lpLeanV[g] = lpShift[g] = lpShiftV[g] = lpHeave[g] = lpHeaveV[g] = 0;
        filmLean[g] = filmLeanV[g] = filmTurn[g] = filmTurnV[g] = filmPitch[g] = filmPitchV[g] = 0;
        filmShift[g] = filmShiftV[g] = filmHeave[g] = filmHeaveV[g] = 0;
      }
      filmSheenX = filmSheenXV = filmSheenY = filmSheenYV = 0;
      inputMode = "debug"; lastSensorAt = 0;
      writeVars(true);
      ensureLoop();
      return snapshot();
    },
    getState: snapshot,
    get enabled() { return !disabled; }
  };

  // publish the resting (zero) vars once so the glass / vinyl glow starts from its designed
  // balance instead of the CSS fallback values (no jump on the first tilt)
  if (!disabled) writeVars(true);
})();
