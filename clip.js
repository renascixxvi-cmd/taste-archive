"use strict";
(function () {
  const SB_URL = "https://ynelintrgvgrgdisbmfe.supabase.co";
  const KEY_STORE = "taste_clipper_key_v1";
  const MUSIC_TAGS_STORE = "taste_music_custom_tags_v1";
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  const CAT_STATUS_MAP = {
    fashion: [
      { val: "wish", label: "WISH" },
      { val: "owned", label: "OWNED" }
    ],
    book: [
      { val: "wish", label: "WISH" },
      { val: "experienced", label: "READ" },
      { val: "reference", label: "BEST" }
    ],
    film: [
      { val: "wish", label: "WISH" },
      { val: "experienced", label: "SEEN" },
      { val: "owned", label: "띵작" },
      { val: "reference", label: "REF" }
    ],
    furniture: [],
    music: []
  };

  const DEFAULT_MUSIC_TAGS = ["9PM", "DRIVE", "WORK", "MORNING", "FAV"];

  let currentCat = "fashion";
  let currentStatus = "wish";
  let musicTagsPool = DEFAULT_MUSIC_TAGS.slice();
  try {
    const saved = JSON.parse(localStorage.getItem(MUSIC_TAGS_STORE) || "[]");
    if (Array.isArray(saved) && saved.length) {
      musicTagsPool = Array.from(new Set([...DEFAULT_MUSIC_TAGS, ...saved]));
    }
  } catch (e) {}
  let selectedMusicTags = new Set();
  let imageUrl = "";
  let priceKrw = null;

  function detectCategory(url) {
    const u = (url || "").toLowerCase();
    if (/musinsa|29cm|kream|ssense|havehad|zara|uniqlo|cos\.com|milloarchive|eastlogue/.test(u)) return "fashion";
    if (/yes24|kyobobook|aladin|millie|ridibooks/.test(u)) return "book";
    if (/watcha|letterboxd|imdb|themoviedb|netflix/.test(u)) return "film";
    if (/music\.youtube|spotify|music\.apple|soundcloud|bandcamp/.test(u)) return "music";
    if (/hermanmiller|vitra|flos|hay\.dk|ikea|artek|fritzhansen|usm/.test(u)) return "furniture";
    return "fashion";
  }

  function renderMusicTags() {
    const box = $("#musicTagPills");
    if (!box) return;
    box.innerHTML = musicTagsPool.map((t) =>
      `<button type="button" data-mtag="${t.replace(/"/g, "&quot;")}" class="${selectedMusicTags.has(t) ? "active" : ""}">${t}</button>`
    ).join("");
    $$("#musicTagPills button").forEach((b) => {
      b.addEventListener("click", () => {
        const t = b.dataset.mtag;
        if (selectedMusicTags.has(t)) selectedMusicTags.delete(t);
        else selectedMusicTags.add(t);
        b.classList.toggle("active", selectedMusicTags.has(t));
      });
    });
  }

  function setCat(cat) {
    currentCat = cat;
    $$("#catPills button").forEach((b) => b.classList.toggle("active", b.dataset.cat === cat));

    const statusRow = $("#statusRow");
    const statusPills = $("#statusPills");
    const autoNote = $("#autoStatusNote");
    const musicRow = $("#musicGroupRow");

    if (cat === "furniture") {
      currentStatus = "wish";
      statusRow.hidden = false;
      statusPills.innerHTML = "";
      autoNote.hidden = false;
      musicRow.hidden = true;
    } else if (cat === "music") {
      currentStatus = "experienced";
      statusRow.hidden = true;
      autoNote.hidden = true;
      musicRow.hidden = false;
      renderMusicTags();
    } else {
      const opts = CAT_STATUS_MAP[cat] || CAT_STATUS_MAP.fashion;
      currentStatus = opts[0].val;
      statusRow.hidden = false;
      autoNote.hidden = true;
      musicRow.hidden = true;
      statusPills.innerHTML = opts.map((o, i) =>
        `<button type="button" data-status="${o.val}" class="${i === 0 ? "active" : ""}">${o.label}</button>`
      ).join("");
      $$("#statusPills button").forEach((b) => {
        b.addEventListener("click", () => {
          currentStatus = b.dataset.status;
          $$("#statusPills button").forEach((x) => x.classList.toggle("active", x.dataset.status === currentStatus));
        });
      });
    }
  }

  function setMsg(text, cls = "") {
    const el = $("#msg");
    el.textContent = text;
    el.className = "msg" + (cls ? " " + cls : "");
  }

  function buildBookmarklet() {
    const base = new URL("./clip.html", location.href).href;
    const code = `(function(){var m=function(k){var e=document.querySelector('meta[property="'+k+'"],meta[name="'+k+'"]');return e?(e.content||'').trim():''};var u=location.href,t=m('og:title')||document.title||'',i=m('og:image')||m('twitter:image')||'',c=m('author')||'';if(/music\\.youtube\\.com/i.test(location.hostname)){var ms=navigator.mediaSession&&navigator.mediaSession.metadata;if(ms&&ms.title){t=ms.title;c=ms.artist||c;if(ms.artwork&&ms.artwork.length)i=ms.artwork[ms.artwork.length-1].src||i;}var b=document.querySelector('ytmusic-player-bar');if(b){var te=b.querySelector('.title'),be=b.querySelector('.byline'),im=b.querySelector('img');if((!t||/^YouTube Music$/i.test(t))&&te)t=te.textContent.trim();if(!c&&be)c=(be.textContent.split('•')[0]||'').trim();if((!i||/yt_music|logo/i.test(i))&&im)i=im.src;}if(i&&/googleusercontent\\.com/i.test(i))i=i.replace(/=w\\d+-h\\d+[^&?]*/i,'=w600-h600-l90-rj');}if(!i){var g=[].slice.call(document.images).find(function(x){return x.naturalWidth>=260&&!/logo|icon/i.test(x.src)});if(g)i=g.src}location.href=${JSON.stringify(base)}+'?url='+encodeURIComponent(u)+'&title='+encodeURIComponent(t)+'&image='+encodeURIComponent(i)+'&creator='+encodeURIComponent(c);})();`;
    return "javascript:" + code;
  }

  function getSavedKey() {
    return (localStorage.getItem(KEY_STORE) || localStorage.getItem("taste_archive_owner_key") || "").trim();
  }

  function init() {
    const savedKey = getSavedKey();
    if (savedKey) {
      $("#apiKeyInput").value = savedKey;
      $("#keyToggleBtn").classList.add("ok");
    } else {
      $("#keyCard").hidden = false;
    }

    $("#keyToggleBtn").addEventListener("click", () => { $("#keyCard").hidden = !$("#keyCard").hidden; });
    $("#saveKeyBtn").addEventListener("click", () => {
      const k = $("#apiKeyInput").value.trim();
      localStorage.setItem(KEY_STORE, k);
      $("#keyToggleBtn").classList.toggle("ok", !!k);
      $("#keyCard").hidden = true;
      setMsg("API 키를 저장했습니다.", "ok");
    });

    $$("#catPills button").forEach((b) => b.addEventListener("click", () => setCat(b.dataset.cat)));

    const musicInput = $("#musicCustomInput");
    if (musicInput) {
      const addCustomMusicTag = () => {
        const raw = musicInput.value.trim().replace(/,$/, "");
        if (!raw) return;
        raw.split(",").map((s) => s.trim()).filter(Boolean).forEach((t) => {
          if (!musicTagsPool.includes(t)) musicTagsPool.push(t);
          selectedMusicTags.add(t);
        });
        musicInput.value = "";
        renderMusicTags();
        try { localStorage.setItem(MUSIC_TAGS_STORE, JSON.stringify(musicTagsPool)); } catch (e) {}
      };
      musicInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addCustomMusicTag(); }
      });
    }

    const qs = new URLSearchParams(location.search);
    let url = (qs.get("url") || "").trim();
    const sharedText = (qs.get("text") || "").trim();
    if (!url && sharedText) {
      const m = sharedText.match(/https?:\/\/\S+/);
      if (m) url = m[0];
    }
    let title = (qs.get("title") || "").trim()
      .replace(/\s*-\s*모든 취향 곁에,\s*29CM\s*$/i, "")
      .replace(/\s*\|\s*무신사.*$/i, "")
      .replace(/\s*-\s*예스24\s*$/i, "")
      .trim();
    let creator = (qs.get("creator") || "").trim();
    imageUrl = (qs.get("image") || "").trim();
    priceKrw = Number(qs.get("price")) || null;

    if (url) {
      $("#urlInput").value = url;
      setCat(detectCategory(url));
      if (!creator && /havehad/i.test(url)) creator = "해브해드 (HAVE HAD)";
    } else {
      setCat("fashion");
    }
    if (title) $("#titleInput").value = title;
    if (creator) $("#creatorInput").value = creator;
    if (imageUrl) $("#thumbImg").src = imageUrl;

    $("#urlInput").addEventListener("input", () => {
      const u = $("#urlInput").value.trim();
      if (u) setCat(detectCategory(u));
    });

    const bmHref = buildBookmarklet();
    $("#bmDragLink").href = bmHref;
    $("#copyBmBtn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(bmHref);
        setMsg("북마클릿 코드를 복사했습니다!", "ok");
      } catch (e) {
        prompt("아래 코드를 복사해 북마크 URL에 붙여넣으세요:", bmHref);
      }
    });

    $("#saveBtn").addEventListener("click", async () => {
      const key = (getSavedKey() || $("#apiKeyInput").value || "").trim();
      if (!key) {
        $("#keyCard").hidden = false;
        setMsg("먼저 API 키를 입력해 주세요.", "err");
        return;
      }
      const targetUrl = $("#urlInput").value.trim();
      if (!targetUrl) {
        setMsg("링크 URL을 입력해 주세요.", "err");
        return;
      }

      if (currentCat === "music" && musicInput && musicInput.value.trim()) {
        const pending = musicInput.value.trim();
        if (!musicTagsPool.includes(pending)) musicTagsPool.push(pending);
        selectedMusicTags.add(pending);
        try { localStorage.setItem(MUSIC_TAGS_STORE, JSON.stringify(musicTagsPool)); } catch (e) {}
      }

      const btn = $("#saveBtn");
      btn.disabled = true;
      setMsg("아카이브에 저장 중...");

      try {
        const tags = currentCat === "music" ? Array.from(selectedMusicTags) : [];
        const res = await fetch(`${SB_URL}/functions/v1/taste-import`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": key },
          body: JSON.stringify({
            url: targetUrl,
            category: currentCat,
            title: $("#titleInput").value.trim() || undefined,
            creator: $("#creatorInput").value.trim() || undefined,
            status: currentStatus,
            tags,
            image_url: imageUrl || undefined,
            imported_by: "mobile-clipper",
            metadata: {
              product_url: targetUrl,
              needs_enrichment: true,
              ...(priceKrw ? { price_krw: priceKrw } : {})
            }
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);

        const itemId = data.item && data.item.id;
        if (itemId) {
          const curRes = await fetch(`${SB_URL}/functions/v1/taste-curate`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-api-key": key },
            body: JSON.stringify({ action: "confirm", id: itemId })
          });
          setMsg(curRes.ok ? "아카이브에 바로 담겼습니다!" : "인박스(후보)로 저장되었습니다!", "ok");
        } else {
          setMsg("아카이브에 저장되었습니다!", "ok");
        }
      } catch (err) {
        setMsg("저장 실패: " + err.message, "err");
      } finally {
        btn.disabled = false;
      }
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
