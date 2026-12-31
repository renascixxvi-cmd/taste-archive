"use strict";
/* ============================================================
   Tonight Set & 9PM Mood Selection (Plastic Vinyl-inspired)
   - FILM: DVD case shelf -> pick up to 3 -> START SCREENING
   - MUSIC: LP sleeve shelf -> pick up to 3 -> ENJOY YOUR SPIN
   - 9PM Mood filter: mood-tag & genre-based evening curation (no random dice)
   ============================================================ */
(function () {
  const MAX_SET = 3;
  const STORAGE_KEY = "taste_tonight_set_v1";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const MOOD_9PM_RE = /밤|야경|느와르|고독|새벽|재즈|소울|앰비언트|로맨스|미스터리|드라마|공간·빛|색감·미술|블루|몽환|잔잔|night|noir|jazz|soul|ambient|late|warm|blue|dream|chill|mood|evening/i;

  const state = {
    film: { ids: [], ninePm: false },
    music: { ids: [], ninePm: false }
  };

  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
    if (saved && saved.film && Array.isArray(saved.film.ids)) state.film.ids = saved.film.ids.slice(0, MAX_SET);
    if (saved && saved.music && Array.isArray(saved.music.ids)) state.music.ids = saved.music.ids.slice(0, MAX_SET);
  } catch (e) {}

  function saveState() {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
        film: { ids: state.film.ids },
        music: { ids: state.music.ids }
      }));
    } catch (e) {}
  }

  function itemUid(it) {
    if (!it) return "";
    return it.id != null ? String(it.id) : String(it.externalId || it.title || "");
  }

  function moodScore(it) {
    const md = (it && it.metadata) || {};
    const text = [
      it && it.title,
      it && it.why,
      Array.isArray(it && it.tags) ? it.tags.join(" ") : "",
      Array.isArray(md.genres) ? md.genres.join(" ") : (md.genres || md.genre || ""),
      md.mood || "",
      md.vibe || "",
      md.summary || ""
    ].filter(Boolean).join(" ");
    const matches = text.match(new RegExp(MOOD_9PM_RE.source, "gi"));
    return matches ? matches.length : 0;
  }

  function applyFilter(cat, list) {
    if (cat !== "film" && cat !== "music") return list;
    if (!state[cat].ninePm) return list;
    const scored = list.map((it) => ({ it, s: moodScore(it) }));
    const matched = scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.it);
    if (matched.length >= 3) return matched;
    // If fewer than 3 explicit mood matches exist in the archive, keep top mood-weighted items cleanly
    return scored.sort((a, b) => b.s - a.s).slice(0, Math.min(6, list.length)).map((x) => x.it);
  }

  function curCat() { return typeof currentCat !== "undefined" ? currentCat : ""; }
  function curItems() { return typeof shelfItems !== "undefined" && Array.isArray(shelfItems) ? shelfItems : []; }
  function curPos() { return typeof pos !== "undefined" ? Math.round(pos) : 0; }
  function curAll() { return typeof allItems !== "undefined" && Array.isArray(allItems) ? allItems : []; }

  function ensureUI() {
    const chrome = $("#shelf .shelf-chrome");
    if (chrome && !$("#tonightBar")) {
      const bar = document.createElement("div");
      bar.id = "tonightBar";
      bar.className = "tonight-bar";
      bar.hidden = true;
      bar.innerHTML = `
        <button type="button" class="tonight-pill" id="ninePmBtn" aria-pressed="false" title="밤 9시 무드에 맞는 작품만 선반에 올리기">9PM</button>
        <button type="button" class="tonight-pill" id="toggleSetBtn" aria-pressed="false" title="오늘 밤 세트에 담기 (최대 3개)">+ SET</button>
      `;
      const countEl = $("#shelfCount");
      if (countEl && countEl.parentNode === chrome) chrome.insertBefore(bar, countEl);
      else chrome.appendChild(bar);

      $("#ninePmBtn").addEventListener("click", () => {
        const cat = curCat();
        if (cat !== "film" && cat !== "music") return;
        state[cat].ninePm = !state[cat].ninePm;
        if (typeof buildShelf === "function") buildShelf(cat, 0.55);
      });

      $("#toggleSetBtn").addEventListener("click", () => {
        const cat = curCat();
        if (cat !== "film" && cat !== "music") return;
        const items = curItems();
        const p = curPos();
        const centerItem = items[Math.max(0, Math.min(items.length - 1, p))];
        if (!centerItem) return;
        const uid = itemUid(centerItem);
        const ids = state[cat].ids;
        const idx = ids.indexOf(uid);
        if (idx >= 0) {
          ids.splice(idx, 1);
        } else {
          if (ids.length >= MAX_SET) ids.shift();
          ids.push(uid);
        }
        saveState();
        syncShelfMarks(cat);
        if (typeof layoutShelf === "function") layoutShelf();
      });
    }

    const shelf = $("#shelf");
    if (shelf && !$("#tonightLaunchBtn")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "tonightLaunchBtn";
      btn.className = "tonight-launch-btn";
      btn.hidden = true;
      shelf.appendChild(btn);
      btn.addEventListener("click", () => launchTonightSet());
      const yt = document.createElement("a");
      yt.id = "ytMusicSetBtn";
      yt.className = "tonight-launch-btn yt-music-btn";
      yt.hidden = true;
      yt.target = "_blank";
      yt.rel = "noopener";
      yt.textContent = "YOUTUBE MUSIC 재생목록 ▶";
      shelf.appendChild(yt);
    }

    const detail = $("#detail");
    if (detail && !$("#tonightQueue")) {
      const q = document.createElement("div");
      q.id = "tonightQueue";
      q.className = "tonight-queue";
      q.hidden = true;
      detail.appendChild(q);
    }
  }

  function resolveSetItems(cat) {
    if (cat !== "film" && cat !== "music") return [];
    const pool = curAll().filter((i) => i && i.category === cat);
    const byId = new Map(pool.map((it) => [itemUid(it), it]));
    return state[cat].ids.map((id) => byId.get(id)).filter(Boolean);
  }

  function syncShelfMarks(cat) {
    const bar = $("#tonightBar");
    const launch = $("#tonightLaunchBtn");
    const isTarget = cat === "film" || cat === "music";
    if (bar) bar.hidden = !isTarget;
    if (!isTarget) {
      if (launch) launch.hidden = true;
      return;
    }

    const nineBtn = $("#ninePmBtn");
    if (nineBtn) {
      nineBtn.classList.toggle("active", state[cat].ninePm);
      nineBtn.setAttribute("aria-pressed", String(state[cat].ninePm));
    }

    const items = curItems();
    const ids = new Set(state[cat].ids);
    $$("#track .item").forEach((el, idx) => {
      const it = items[idx];
      el.classList.toggle("in-set", !!(it && ids.has(itemUid(it))));
    });

    const p = curPos();
    const centerItem = items[Math.max(0, Math.min(items.length - 1, p))];
    const toggleBtn = $("#toggleSetBtn");
    if (toggleBtn) {
      const inSet = !!(centerItem && ids.has(itemUid(centerItem)));
      toggleBtn.classList.toggle("active", inSet);
      toggleBtn.setAttribute("aria-pressed", String(inSet));
      toggleBtn.textContent = inSet ? "IN SET ✓" : "+ SET";
    }

    const setItems = resolveSetItems(cat);
    const ytBtn = $("#ytMusicSetBtn");
    if (ytBtn) {
      const url = cat === "music" ? ytMusicPlaylistUrl(setItems) : "";
      ytBtn.hidden = !url;
      if (url) ytBtn.href = url;
    }
    if (launch) {
      if (setItems.length > 0) {
        launch.hidden = false;
        launch.textContent = cat === "film"
          ? `START SCREENING · ${setItems.length}/${MAX_SET} ▶`
          : `ENJOY YOUR SPIN · ${setItems.length}/${MAX_SET} ▶`;
      } else {
        launch.hidden = true;
      }
    }
  }

  function renderQueueBar(cat, activeIdx) {
    const q = $("#tonightQueue");
    if (!q) return;
    const setItems = resolveSetItems(cat);
    if (!setItems.length) { q.hidden = true; q.innerHTML = ""; return; }
    q.hidden = false;
    q.innerHTML = `
      <span class="tq-label">${cat === "film" ? "TONIGHT SCREENING" : "TONIGHT SPIN"}</span>
      <div class="tq-pills">
        ${setItems.map((it, idx) => `
          <button type="button" class="tq-pill${idx === activeIdx ? " active" : ""}" data-qidx="${idx}">
            <span class="tq-num">${idx + 1}</span>
            <span class="tq-name">${it.title}</span>
          </button>
        `).join("")}
      </div>
    `;
    $$(".tq-pill", q).forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.qidx);
        const target = setItems[idx];
        if (!target || typeof openDetail !== "function") return;
        const el = $$("#track .item")[0] || null;
        openDetail(target, el);
        renderQueueBar(cat, idx);
      });
    });
  }

  function videoIdOf(it) {
    const md = (it && it.metadata) || {};
    const raw = String(md.youtube_music_url || it.url || it.sourceUrl || "");
    const m = raw.match(/(?:[?&]v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(String(it.externalId || ""))) return String(it.externalId);
    return "";
  }
  function ytMusicPlaylistUrl(items) {
    const ids = items.map(videoIdOf).filter(Boolean);
    if (!ids.length) return "";
    if (ids.length === 1) return `https://music.youtube.com/watch?v=${ids[0]}`;
    return `https://music.youtube.com/watch_videos?video_ids=${ids.join(",")}`;
  }
  function launchTonightSet() {
    const cat = curCat();
    const setItems = resolveSetItems(cat);
    if (!setItems.length || typeof openDetail !== "function") return;
    const items = curItems();
    const idxInShelf = items.findIndex((it) => itemUid(it) === itemUid(setItems[0]));
    const sourceEl = idxInShelf >= 0 ? $$("#track .item")[idxInShelf] : $$("#track .item")[0];
    openDetail(setItems[0], sourceEl || null);
    renderQueueBar(cat, 0);
  }

  // Keep + SET button synced as user swipes
  let lastSyncedIdx = -1;
  function pollCenterSync() {
    const shelf = $("#shelf");
    const cat = curCat();
    if (shelf && !shelf.hidden && (cat === "film" || cat === "music")) {
      const p = curPos();
      if (p !== lastSyncedIdx) {
        lastSyncedIdx = p;
        syncShelfMarks(cat);
      }
    }
    requestAnimationFrame(pollCenterSync);
  }

  function onShelfBuilt(cat) {
    ensureUI();
    lastSyncedIdx = -1;
    syncShelfMarks(cat);
  }

  document.addEventListener("DOMContentLoaded", () => {
    ensureUI();
    const closeBtn = $("#backToShelf");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        const q = $("#tonightQueue");
        if (q) q.hidden = true;
      });
    }
    requestAnimationFrame(pollCenterSync);
  });

  window.TonightSet = { applyFilter, onShelfBuilt, syncShelfMarks };
})();
