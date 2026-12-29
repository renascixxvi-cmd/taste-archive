"use strict";
const SB_URL = "https://ynelintrgvgrgdisbmfe.supabase.co";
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
  furniture: [], // auto-wish
  music: []      // custom tags
};

const DEFAULT_MUSIC_TAGS = ["9PM", "DRIVE", "WORK", "MORNING", "FAV"];

let currentCat = "fashion";
let currentStatus = "wish";
let musicTagsPool = DEFAULT_MUSIC_TAGS.slice();
let selectedMusicTags = new Set();
let extracted = { url: "", title: "", creator: "", imageUrl: "", description: "", priceKrw: null };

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

function scrapePageInTab() {
  const meta = (k) => {
    const el = document.querySelector(`meta[property="${k}"], meta[name="${k}"]`);
    return el ? (el.getAttribute("content") || "").trim() : "";
  };
  let url = location.href;
  let title = meta("og:title") || meta("twitter:title") || document.title || "";
  let imageUrl = meta("og:image") || meta("twitter:image") || "";
  const description = meta("og:description") || meta("description") || "";
  let creator = meta("author") || "";
  let priceKrw = null;

  // YouTube Music SPA: og:title/og:image stay static, so read live MediaSession + player bar + playlist/queue tracks
  if (/^music\.youtube\.com$/i.test(location.hostname)) {
    const ms = navigator.mediaSession && navigator.mediaSession.metadata;
    if (ms && ms.title) {
      title = ms.title;
      if (ms.artist) creator = ms.artist;
      if (Array.isArray(ms.artwork) && ms.artwork.length) {
        imageUrl = ms.artwork[ms.artwork.length - 1].src || imageUrl;
      }
    }
    const bar = document.querySelector("ytmusic-player-bar");
    if (bar) {
      const tEl = bar.querySelector(".title");
      const bEl = bar.querySelector(".byline");
      const imgEl = bar.querySelector("img.image, img");
      if (tEl && tEl.textContent.trim() && (!title || /^YouTube Music$/i.test(title))) {
        title = tEl.textContent.trim();
      }
      if (bEl && !creator) {
        const firstLink = bEl.querySelector("a");
        creator = (firstLink ? firstLink.textContent : bEl.textContent.split("•")[0]).trim();
      }
      if (imgEl && imgEl.src && (!imageUrl || /yt_music|favicon|logo/i.test(imageUrl))) {
        imageUrl = imgEl.src;
      }
    }
    const mainCover = document.querySelector("#song-image img, ytmusic-player img, ytmusic-responsive-header-renderer img");
    if (mainCover && mainCover.src && (!imageUrl || /yt_music|favicon|logo/i.test(imageUrl))) {
      imageUrl = mainCover.src;
    }
    const upArt = (u) => u && /googleusercontent\.com/i.test(u)
      ? u.replace(/=w\d+-h\d+[^&?]*/i, "=w600-h600-l90-rj")
      : (u || "");
    imageUrl = upArt(imageUrl);
    const watchLink = document.querySelector('ytmusic-player-bar a[href*="watch?v="], a.ytp-title-link[href*="watch?v="]');
    if (watchLink && watchLink.href && !/[?&]v=/.test(url)) {
      url = watchLink.href;
    }

    // Collect playlist / album / queue tracks
    const isPlaylistPage = /\/playlist|list=/i.test(location.pathname + location.search);
    const rowNodes = Array.from(document.querySelectorAll(
      isPlaylistPage
        ? "ytmusic-responsive-list-item-renderer"
        : "ytmusic-responsive-list-item-renderer, ytmusic-player-queue-item"
    ));
    const tracks = [];
    const seen = new Set();
    for (const row of rowNodes) {
      const aEl = row.querySelector('a[href*="watch?v="]');
      const tNode = row.querySelector(".title, yt-formatted-string.song-title, .title-column yt-formatted-string");
      const tText = tNode ? tNode.textContent.trim() : (aEl ? aEl.textContent.trim() : "");
      if (!tText) continue;
      let trUrl = aEl ? aEl.href : "";
      let vid = "";
      if (trUrl) {
        try { vid = new URL(trUrl, location.origin).searchParams.get("v") || ""; } catch (e) {}
        if (vid) trUrl = `https://music.youtube.com/watch?v=${vid}`;
      }
      const cNode = row.querySelector('.secondary-flex-columns a, .secondary-flex-columns yt-formatted-string, yt-formatted-string.byline');
      const cText = cNode ? cNode.textContent.split("•")[0].trim() : "";
      const imgNode = row.querySelector("img");
      const trImg = upArt((imgNode && imgNode.src) || imageUrl);
      const dedupKey = vid || `${tText}::${cText}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      tracks.push({ title: tText, creator: cText, url: trUrl || url, externalId: vid || dedupKey, imageUrl: trImg });
      if (tracks.length >= 100) break;
    }
    return { url, title, creator, imageUrl, description, priceKrw, host: location.hostname.replace(/^www\./, ""), tracks, isPlaylistPage };
  }

  document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try {
      const data = JSON.parse(s.textContent || "null");
      const items = Array.isArray(data) ? data : [data];
      items.forEach((d) => {
        if (!d || typeof d !== "object") return;
        if (!title && d.name) title = String(d.name);
        if (!imageUrl && d.image) imageUrl = Array.isArray(d.image) ? String(d.image[0]) : String(d.image);
        if (!creator && d.brand) creator = typeof d.brand === "string" ? d.brand : (d.brand.name || "");
        if (!creator && d.author) creator = typeof d.author === "string" ? d.author : (d.author.name || "");
        if (!creator && d.director) creator = typeof d.director === "string" ? d.director : (d.director.name || "");
        const offer = d.offers && (Array.isArray(d.offers) ? d.offers[0] : d.offers);
        if (offer && offer.price && !priceKrw) priceKrw = Number(String(offer.price).replace(/[^\d]/g, "")) || null;
      });
    } catch (e) {}
  });

  title = title
    .replace(/\s*-\s*모든 취향 곁에,\s*29CM\s*$/i, "")
    .replace(/\s*\|\s*무신사.*$/i, "")
    .replace(/\s*-\s*예스24\s*$/i, "")
    .trim();

  if (!creator) {
    const m = title.match(/^([^(]+(?:\([^)]+\))?)\s+(.+)$/);
    if (m && /29cm|musinsa/i.test(location.hostname)) {
      creator = m[1].trim();
      title = m[2].trim();
    } else if (/havehad/i.test(location.hostname)) {
      creator = "해브해드 (HAVE HAD)";
    }
  }

  if (!imageUrl) {
    const img = Array.from(document.querySelectorAll("img")).find((i) => i.naturalWidth >= 300 && i.src && !/logo|icon/i.test(i.src));
    if (img) imageUrl = img.src;
  }

  return { url, title, creator, imageUrl, description, priceKrw, host: location.hostname.replace(/^www\./, "") };
}

function setMsg(text, cls = "") {
  const el = $("#msg");
  el.textContent = text;
  el.className = "msg" + (cls ? " " + cls : "");
}

async function init() {
  const stored = await chrome.storage.local.get(["tasteApiKey", "tasteMusicTags"]);
  if (Array.isArray(stored.tasteMusicTags) && stored.tasteMusicTags.length) {
    musicTagsPool = Array.from(new Set([...DEFAULT_MUSIC_TAGS, ...stored.tasteMusicTags]));
  }
  if (stored.tasteApiKey) {
    $("#apiKeyInput").value = stored.tasteApiKey;
    $("#keyToggleBtn").classList.add("ok");
  } else {
    $("#keyPanel").hidden = false;
  }

  $("#keyToggleBtn").addEventListener("click", () => { $("#keyPanel").hidden = !$("#keyPanel").hidden; });
  $("#saveKeyBtn").addEventListener("click", async () => {
    const k = $("#apiKeyInput").value.trim();
    await chrome.storage.local.set({ tasteApiKey: k });
    $("#keyToggleBtn").classList.toggle("ok", !!k);
    $("#keyPanel").hidden = true;
    setMsg("API 키를 저장했습니다.", "ok");
  });

  $$("#catPills button").forEach((b) => b.addEventListener("click", () => setCat(b.dataset.cat)));

  const musicInput = $("#musicCustomInput");
  if (musicInput) {
    const addCustomMusicTag = async () => {
      const raw = musicInput.value.trim().replace(/,$/, "");
      if (!raw) return;
      raw.split(",").map((s) => s.trim()).filter(Boolean).forEach((t) => {
        if (!musicTagsPool.includes(t)) musicTagsPool.push(t);
        selectedMusicTags.add(t);
      });
      musicInput.value = "";
      renderMusicTags();
      await chrome.storage.local.set({ tasteMusicTags: musicTagsPool });
    };
    musicInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addCustomMusicTag(); }
    });
  }

  let playlistAll = false;
  const syncPlaylistMode = () => {
    const hasTracks = Array.isArray(extracted.tracks) && extracted.tracks.length > 1;
    const banner = $("#playlistBanner");
    if (banner) banner.hidden = !hasTracks;
    if (!hasTracks) {
      playlistAll = false;
      $("#saveBtn").textContent = "아카이브에 담기";
      return;
    }
    $("#plCountText").textContent = `플레이리스트 ${extracted.tracks.length}곡 감지됨`;
    $("#plModeAll").classList.toggle("active", playlistAll);
    $("#plModeOne").classList.toggle("active", !playlistAll);
    $("#saveBtn").textContent = playlistAll
      ? `${extracted.tracks.length}곡 한꺼번에 담기`
      : "아카이브에 담기";
  };
  if ($("#plModeAll")) {
    $("#plModeAll").addEventListener("click", () => { playlistAll = true; syncPlaylistMode(); });
    $("#plModeOne").addEventListener("click", () => { playlistAll = false; syncPlaylistMode(); });
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.id) {
    setCat(detectCategory(tab.url || ""));
    try {
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scrapePageInTab });
      if (result) {
        extracted = result;
        $("#hostBadge").textContent = result.host || "-";
        $("#titleInput").value = result.title || "";
        $("#creatorInput").value = result.creator || "";
        if (result.imageUrl) $("#thumbImg").src = result.imageUrl;
        if (Array.isArray(result.tracks) && result.tracks.length > 1) {
          playlistAll = true;
        }
        syncPlaylistMode();
      }
    } catch (e) {
      extracted.url = tab.url || "";
      $("#hostBadge").textContent = "PAGE";
      $("#titleInput").value = tab.title || "";
    }
  } else {
    setCat("fashion");
  }

  $("#saveBtn").addEventListener("click", async () => {
    const { tasteApiKey } = await chrome.storage.local.get(["tasteApiKey"]);
    const key = (tasteApiKey || $("#apiKeyInput").value || "").trim();
    if (!key) {
      $("#keyPanel").hidden = false;
      setMsg("먼저 API 키를 입력해 주세요.", "err");
      return;
    }

    // Include any pending typed music tag
    if (currentCat === "music" && musicInput && musicInput.value.trim()) {
      const pending = musicInput.value.trim();
      if (!musicTagsPool.includes(pending)) musicTagsPool.push(pending);
      selectedMusicTags.add(pending);
      await chrome.storage.local.set({ tasteMusicTags: musicTagsPool });
    }

    const btn = $("#saveBtn");
    btn.disabled = true;
    setMsg(playlistAll ? `${extracted.tracks.length}곡 저장 중...` : "아카이브에 저장 중...");

    try {
      const tags = currentCat === "music" ? Array.from(selectedMusicTags) : [];
      if (playlistAll && Array.isArray(extracted.tracks) && extracted.tracks.length > 1) {
        const items = extracted.tracks.map((tr) => ({
          category: currentCat,
          title: tr.title,
          creator: tr.creator || "",
          status: currentStatus,
          tags,
          image_url: tr.imageUrl || extracted.imageUrl || "",
          source: "youtube_music",
          source_url: tr.url || extracted.url,
          external_id: tr.externalId || tr.title,
          imported_by: "chrome-clipper-playlist",
          metadata: {
            product_url: tr.url || extracted.url,
            playlist_url: extracted.url,
            needs_enrichment: true
          }
        }));
        const res = await fetch(`${SB_URL}/functions/v1/taste-import`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": key },
          body: JSON.stringify({ items })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

        const ids = Array.isArray(data.items) ? data.items.map((x) => x && x.id).filter(Boolean) : [];
        if (ids.length) {
          const curRes = await fetch(`${SB_URL}/functions/v1/taste-curate`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-api-key": key },
            body: JSON.stringify({ action: "confirm", ids })
          });
          const skipMsg = data.skipped ? ` (이미 있는 ${data.skipped}곡 제외)` : "";
          setMsg(curRes.ok
            ? `${ids.length}곡이 아카이브에 바로 담겼습니다!${skipMsg}`
            : `${ids.length}곡이 인박스로 저장되었습니다!${skipMsg}`, "ok");
        } else {
          setMsg(`모두 이미 담긴 곡입니다 (${data.skipped || items.length}곡).`, "ok");
        }
        return;
      }

      const res = await fetch(`${SB_URL}/functions/v1/taste-import`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": key },
        body: JSON.stringify({
          url: extracted.url,
          category: currentCat,
          title: $("#titleInput").value.trim() || extracted.title,
          creator: $("#creatorInput").value.trim(),
          status: currentStatus,
          tags,
          image_url: extracted.imageUrl || "",
          imported_by: "chrome-clipper",
          metadata: {
            product_url: extracted.url,
            needs_enrichment: true,
            ...(extracted.priceKrw ? { price_krw: extracted.priceKrw } : {})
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
