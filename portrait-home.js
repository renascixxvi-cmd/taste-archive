/* Taste — Mobile Portrait Minimal Feed Home (portrait-home.js)
   Shown only in mobile portrait (body.portrait). Landscape & desktop keep the sunlit Room.
   Minimal structure: Taste wordmark + 1-row category tabs + clean image rails/grids.
   No bottom nav bar, no search box — pure visual browsing. */
(function () {
  "use strict";

  const CAT_ORDER = ["film", "music", "fashion", "book", "furniture"];
  const CAT_INFO = {
    film:      { label: "Film",      shelfBtn: "DVD 선반 →",   ratio: "ph-r-23",  contain: false },
    music:     { label: "Music",     shelfBtn: "LP 선반 →",    ratio: "ph-r-11",  contain: false },
    fashion:   { label: "Fashion",   shelfBtn: "3D 행거 →",    ratio: "ph-r-34",  contain: true  },
    book:      { label: "Books",     shelfBtn: "책장 보기 →",  ratio: "ph-r-23",  contain: false },
    furniture: { label: "Furniture", shelfBtn: "3D 쇼룸 →",    ratio: "ph-r-11",  contain: true  }
  };
  const IGNORED_MUSIC_TAGS = new Set(["유튜브뮤직", "youtube music", "youtube", "ytm"]);

  const state = {
    tab: "all",
    musicTag: "ALL",
    items: []
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function thumbUrl(it) {
    if (!it) return "";
    if (it.category === "fashion") return it.frontImageUrl || it.imageUrl || "";
    if (it.category === "furniture") return it.frontImageUrl || it.imageUrl || "";
    return it.imageUrl || it.frontImageUrl || "";
  }

  function primaryMusicTag(it) {
    if (!it || !Array.isArray(it.tags)) return "";
    for (const raw of it.tags) {
      const t = String(raw || "").trim();
      if (t && !IGNORED_MUSIC_TAGS.has(t.toLowerCase())) return t;
    }
    return "";
  }

  function getMusicTags(list) {
    const counts = new Map();
    for (const it of list) {
      if (it.category !== "music" || !Array.isArray(it.tags)) continue;
      for (const raw of it.tags) {
        const t = String(raw || "").trim();
        if (!t || IGNORED_MUSIC_TAGS.has(t.toLowerCase())) continue;
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"))
      .map(([tag]) => tag);
  }

  function cardHtml(it, isGrid) {
    const info = CAT_INFO[it.category] || CAT_INFO.film;
    const img = thumbUrl(it);
    const cls = `ph-card ${isGrid ? "ph-card-grid" : "ph-card-rail"}`;
    const mediaCls = `ph-media ${info.ratio}${info.contain ? " ph-contain" : ""}`;
    const mtag = it.category === "music" ? primaryMusicTag(it) : "";
    const badge = mtag ? `<span class="ph-badge">${esc(mtag)}</span>` : "";
    const mediaInner = img
      ? `<img src="${esc(img)}" alt="${esc(it.title)}" loading="lazy" decoding="async" draggable="false" onerror="this.style.display='none'">`
      : `<span class="ph-fallback">${esc(it.title)}</span>`;

    return `
      <button type="button" class="${cls}" data-ph-cat="${esc(it.category)}" data-ph-idx="${it._phIdx}">
        <div class="${mediaCls}">
          ${mediaInner}
          ${badge}
        </div>
        <div class="ph-meta">
          <div class="ph-title">${esc(it.title)}</div>
          ${it.creator ? `<div class="ph-sub">${esc(it.creator)}</div>` : ""}
        </div>
      </button>`;
  }

  function ensureShell(root) {
    if (root._built) return;
    root._built = true;
    root.innerHTML = `
      <div class="ph-top">
        <div class="ph-brand-row">
          <h1 class="ph-brand">Taste</h1>
        </div>
        <div class="ph-tabs" role="tablist" aria-label="카테고리 선택">
          <button type="button" class="ph-tab active" data-ph-tab="all" role="tab" aria-selected="true">All</button>
          <button type="button" class="ph-tab" data-ph-tab="film" role="tab" aria-selected="false">Film</button>
          <button type="button" class="ph-tab" data-ph-tab="music" role="tab" aria-selected="false">Music</button>
          <button type="button" class="ph-tab" data-ph-tab="fashion" role="tab" aria-selected="false">Fashion</button>
          <button type="button" class="ph-tab" data-ph-tab="book" role="tab" aria-selected="false">Books</button>
          <button type="button" class="ph-tab" data-ph-tab="furniture" role="tab" aria-selected="false">Furniture</button>
        </div>
        <div class="ph-mtags" id="phMusicTags" hidden role="group" aria-label="음악 태그"></div>
      </div>
      <div class="ph-body" id="phBody"></div>`;

    root.addEventListener("click", (e) => {
      const tabBtn = e.target.closest(".ph-tab[data-ph-tab]");
      if (tabBtn) {
        e.stopPropagation();
        setTab(tabBtn.dataset.phTab);
        return;
      }
      const mtagBtn = e.target.closest(".ph-mtag[data-ph-mtag]");
      if (mtagBtn) {
        e.stopPropagation();
        state.musicTag = mtagBtn.dataset.phMtag;
        renderBody();
        return;
      }
      const jumpBtn = e.target.closest("[data-ph-jump]");
      if (jumpBtn) {
        e.stopPropagation();
        setTab(jumpBtn.dataset.phJump);
        return;
      }
      const shelfBtn = e.target.closest("[data-ph-shelf]");
      if (shelfBtn) {
        e.stopPropagation();
        const cat = shelfBtn.dataset.phShelf;
        if (typeof window.__tasteOpenFromPortrait === "function") {
          window.__tasteOpenFromPortrait(cat, null);
        }
        return;
      }
      const card = e.target.closest(".ph-card[data-ph-idx]");
      if (card) {
        e.stopPropagation();
        const item = state.items[Number(card.dataset.phIdx)];
        if (item && typeof window.__tasteOpenFromPortrait === "function") {
          window.__tasteOpenFromPortrait(item.category, item);
        }
      }
    });
  }

  function setTab(tab) {
    state.tab = tab;
    const root = document.getElementById("portraitHome");
    if (!root) return;
    root.querySelectorAll(".ph-tab").forEach((b) => {
      const on = b.dataset.phTab === tab;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    const body = document.getElementById("phBody");
    if (body) body.scrollTop = 0;
    renderBody();
  }

  function renderBody() {
    const body = document.getElementById("phBody");
    const mtagBar = document.getElementById("phMusicTags");
    if (!body) return;

    // Music tag chips only on Music tab
    if (mtagBar) {
      if (state.tab === "music") {
        const tags = getMusicTags(state.items);
        if (state.musicTag !== "ALL" && !tags.includes(state.musicTag)) state.musicTag = "ALL";
        if (tags.length > 0) {
          mtagBar.hidden = false;
          mtagBar.innerHTML = ["ALL", ...tags].map((t) => {
            const on = t === state.musicTag;
            return `<button type="button" class="ph-mtag${on ? " active" : ""}" data-ph-mtag="${esc(t)}">${esc(t)}</button>`;
          }).join("");
        } else {
          mtagBar.hidden = true;
        }
      } else {
        mtagBar.hidden = true;
      }
    }

    if (state.tab === "all") {
      const sections = [];
      for (const cat of CAT_ORDER) {
        const list = state.items.filter((it) => it.category === cat);
        if (!list.length) continue;
        const info = CAT_INFO[cat];
        // Show most recent 14 items in rail, full list in category tab
        const railItems = list.slice(0, 14);
        sections.push(`
          <section class="ph-sec">
            <div class="ph-sec-head">
              <button type="button" class="ph-sec-title-btn" data-ph-jump="${cat}">
                <span class="ph-sec-title">${info.label}</span>
                <span class="ph-sec-count">${list.length}</span>
              </button>
              <button type="button" class="ph-sec-more" data-ph-jump="${cat}">
                전체 <span aria-hidden="true">›</span>
              </button>
            </div>
            <div class="ph-rail">
              ${railItems.map((it) => cardHtml(it, false)).join("")}
            </div>
          </section>`);
      }
      body.innerHTML = sections.length
        ? sections.join("")
        : `<div class="ph-empty">아카이브를 불러오는 중...</div>`;
    } else {
      const cat = state.tab;
      const info = CAT_INFO[cat] || CAT_INFO.film;
      let list = state.items.filter((it) => it.category === cat);
      if (cat === "music" && state.musicTag !== "ALL") {
        list = list.filter((it) => Array.isArray(it.tags) && it.tags.some((t) => String(t || "").trim() === state.musicTag));
      }
      body.innerHTML = `
        <div class="ph-grid-head">
          <span class="ph-grid-count">${info.label} · ${list.length}</span>
          <button type="button" class="ph-shelf-pill" data-ph-shelf="${cat}">${info.shelfBtn}</button>
        </div>
        ${list.length
          ? `<div class="ph-grid">${list.map((it) => cardHtml(it, true)).join("")}</div>`
          : `<div class="ph-empty">표시할 항목이 없습니다.</div>`}`;
    }
  }

  function render(items) {
    const root = document.getElementById("portraitHome");
    if (!root) return;
    ensureShell(root);
    state.items = (Array.isArray(items) ? items : []).map((it, i) => {
      it._phIdx = i;
      return it;
    });
    renderBody();
  }

  window.TastePortraitHome = { render, setTab };
})();
