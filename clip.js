"use strict";
(function () {
  const SB_URL = "https://ynelintrgvgrgdisbmfe.supabase.co";
  const KEY_STORE = "taste_clipper_key_v1";
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  let currentCat = "fashion";
  let currentStatus = "wish";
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

  function setCat(cat) {
    currentCat = cat;
    $$("#catPills button").forEach((b) => b.classList.toggle("active", b.dataset.cat === cat));
  }
  function setStatus(st) {
    currentStatus = st;
    $$("#statusPills button").forEach((b) => b.classList.toggle("active", b.dataset.status === st));
  }
  function setMsg(text, cls = "") {
    const el = $("#msg");
    el.textContent = text;
    el.className = "msg" + (cls ? " " + cls : "");
  }

  function buildBookmarklet() {
    const base = new URL("./clip.html", location.href).href;
    const code = `(function(){var m=function(k){var e=document.querySelector('meta[property="'+k+'"],meta[name="'+k+'"]');return e?(e.content||'').trim():''};var u=location.href,t=m('og:title')||document.title||'',i=m('og:image')||m('twitter:image')||'',c=m('author')||'';if(!i){var g=[].slice.call(document.images).find(function(x){return x.naturalWidth>=260&&!/logo|icon/i.test(x.src)});if(g)i=g.src}location.href=${JSON.stringify(base)}+'?url='+encodeURIComponent(u)+'&title='+encodeURIComponent(t)+'&image='+encodeURIComponent(i)+'&creator='+encodeURIComponent(c);})();`;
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

    $("#keyToggleBtn").addEventListener("click", () => {
      $("#keyCard").hidden = !$("#keyCard").hidden;
    });
    $("#saveKeyBtn").addEventListener("click", () => {
      const k = $("#apiKeyInput").value.trim();
      localStorage.setItem(KEY_STORE, k);
      $("#keyToggleBtn").classList.toggle("ok", !!k);
      $("#keyCard").hidden = true;
      setMsg("API 키를 저장했습니다.", "ok");
    });

    $$("#catPills button").forEach((b) => b.addEventListener("click", () => setCat(b.dataset.cat)));
    $$("#statusPills button").forEach((b) => b.addEventListener("click", () => setStatus(b.dataset.status)));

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
      const btn = $("#saveBtn");
      btn.disabled = true;
      setMsg("아카이브에 저장 중...");

      try {
        const tags = $("#tagsInput").value.split(",").map((s) => s.trim()).filter(Boolean);
        const res = await fetch(`${SB_URL}/functions/v1/taste-import`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": key },
          body: JSON.stringify({
            url: targetUrl,
            category: currentCat,
            title: $("#titleInput").value.trim() || undefined,
            creator: $("#creatorInput").value.trim() || undefined,
            status: currentStatus,
            why: $("#whyInput").value.trim(),
            tags,
            image_url: imageUrl || undefined,
            imported_by: "mobile-clipper",
            metadata: {
              product_url: targetUrl,
              ...(priceKrw ? { price_krw: priceKrw } : {})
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
})();
