"use strict";
const SB_URL = "https://ynelintrgvgrgdisbmfe.supabase.co";
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

let currentCat = "fashion";
let currentStatus = "wish";
let extracted = { url: "", title: "", creator: "", imageUrl: "", description: "", priceKrw: null, source: "", externalId: "" };

function detectCategory(url) {
  const u = (url || "").toLowerCase();
  if (/musinsa|29cm|kream|ssense|havehad|zara|uniqlo|cos\.com|milloarchive|eastlogue/.test(u)) return "fashion";
  if (/yes24|kyobobook|aladin|millie|ridibooks/.test(u)) return "book";
  if (/watcha|letterboxd|imdb|themoviedb|netflix/.test(u)) return "film";
  if (/music\.youtube|spotify|music\.apple|soundcloud|bandcamp/.test(u)) return "music";
  if (/hermanmiller|vitra|flos|hay\.dk|ikea|artek|fritzhansen|usm/.test(u)) return "furniture";
  return "fashion";
}

function setCat(cat) {
  currentCat = cat;
  $$("#catPills button").forEach((b) => b.classList.toggle("active", b.dataset.cat === cat));
}

function setStatus(st) {
  currentStatus = st;
  $$("#statusPills button").forEach((b) => b.classList.toggle("active", b.dataset.status === st));
}

// Runs inside the active browser tab so even 403-protected sites yield full DOM data
function scrapePageInTab() {
  const meta = (k) => {
    const el = document.querySelector(`meta[property="${k}"], meta[name="${k}"]`);
    return el ? (el.getAttribute("content") || "").trim() : "";
  };
  const url = location.href;
  let title = meta("og:title") || meta("twitter:title") || document.title || "";
  let imageUrl = meta("og:image") || meta("twitter:image") || "";
  const description = meta("og:description") || meta("description") || "";
  let creator = meta("author") || "";
  let priceKrw = null;

  // JSON-LD Product / CreativeWork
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

  // Clean common store suffixes
  title = title
    .replace(/\s*-\s*모든 취향 곁에,\s*29CM\s*$/i, "")
    .replace(/\s*\|\s*무신사.*$/i, "")
    .replace(/\s*-\s*예스24\s*$/i, "")
    .trim();

  // Extract brand prefix like "해브해드(HAVE HAD) ..." on 29CM if creator is empty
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
  const stored = await chrome.storage.local.get(["tasteApiKey"]);
  if (stored.tasteApiKey) {
    $("#apiKeyInput").value = stored.tasteApiKey;
    $("#keyToggleBtn").classList.add("ok");
  } else {
    $("#keyPanel").hidden = false;
  }

  $("#keyToggleBtn").addEventListener("click", () => {
    $("#keyPanel").hidden = !$("#keyPanel").hidden;
  });
  $("#saveKeyBtn").addEventListener("click", async () => {
    const k = $("#apiKeyInput").value.trim();
    await chrome.storage.local.set({ tasteApiKey: k });
    $("#keyToggleBtn").classList.toggle("ok", !!k);
    $("#keyPanel").hidden = true;
    setMsg("API 키를 저장했습니다.", "ok");
  });

  $$("#catPills button").forEach((b) => b.addEventListener("click", () => setCat(b.dataset.cat)));
  $$("#statusPills button").forEach((b) => b.addEventListener("click", () => setStatus(b.dataset.status)));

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
      }
    } catch (e) {
      extracted.url = tab.url || "";
      $("#hostBadge").textContent = "PAGE";
      $("#titleInput").value = tab.title || "";
    }
  }

  $("#saveBtn").addEventListener("click", async () => {
    const { tasteApiKey } = await chrome.storage.local.get(["tasteApiKey"]);
    const key = (tasteApiKey || $("#apiKeyInput").value || "").trim();
    if (!key) {
      $("#keyPanel").hidden = false;
      setMsg("먼저 API 키를 입력해 주세요.", "err");
      return;
    }

    const btn = $("#saveBtn");
    btn.disabled = true;
    setMsg("아카이브에 저장 중...");

    try {
      const tags = $("#tagsInput").value.split(",").map((s) => s.trim()).filter(Boolean);
      const res = await fetch(`${SB_URL}/functions/v1/taste-import`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": key },
        body: JSON.stringify({
          url: extracted.url,
          category: currentCat,
          title: $("#titleInput").value.trim() || extracted.title,
          creator: $("#creatorInput").value.trim(),
          status: currentStatus,
          why: $("#whyInput").value.trim(),
          tags,
          image_url: extracted.imageUrl || "",
          imported_by: "chrome-clipper",
          metadata: {
            product_url: extracted.url,
            ...(extracted.priceKrw ? { price_krw: extracted.priceKrw } : {})
          }
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);

      const itemId = data.item && data.item.id;
      if ($("#confirmNow").checked && itemId) {
        const curRes = await fetch(`${SB_URL}/functions/v1/taste-curate`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": key },
          body: JSON.stringify({ action: "confirm", id: itemId })
        });
        if (curRes.ok) {
          setMsg("아카이브에 바로 확정 진열되었습니다!", "ok");
        } else {
          setMsg("인박스(후보)로 저장되었습니다. (바로 확정은 오너 키 필요)", "ok");
        }
      } else {
        setMsg("인박스(후보)로 저장되었습니다!", "ok");
      }
    } catch (err) {
      setMsg("저장 실패: " + err.message, "err");
    } finally {
      btn.disabled = false;
    }
  });
}

document.addEventListener("DOMContentLoaded", init);
