/* Taste 독립 PWA 서비스 워커 — 취향 아카이브 (renascixxvi-cmd/taste-archive)
   버전: taste-v8

   캐시 전략
   - 프리캐시: 앱 셸(HTML·CSS·JS·매니페스트·아이콘·햇살 룸 배경) — 깔끔하고 가볍게
   - HTML/CSS/JS(내비게이션 포함): Network-First (4초 타임아웃 → 캐시 폴백, 오프라인에서도 마지막 화면)
   - 이미지(누끼 WebP · 아이콘 등): Stale-While-Revalidate (즉시 표시 + 뒤에서 갱신)
   - Supabase API(ynelintrgvgrgdisbmfe.supabase.co)와 그 밖의 외부 도메인: 절대 가로채지 않음
     → 항상 Network-Only. 최신 데이터·인박스·taste-import 응답을 오래된 캐시로 대신하지 않는다.
   - 새 버전: install 에서 skipWaiting → activate 에서 clients.claim + 구버전 taste-* 캐시 정리
*/
'use strict';

const VERSION = 'taste-v34';
const SHELL_CACHE = VERSION + '-shell'; // taste-v34-shell
const IMG_CACHE = VERSION + '-img';     // taste-v34-img
const SUPABASE_HOST = 'ynelintrgvgrgdisbmfe.supabase.co';
const NETWORK_TIMEOUT_MS = 4000;

/* scope(= /taste-archive/) 기준 상대 경로 */
const PRECACHE = [
  './',
  './index.html',
  './styles.css',
  './portrait-home.js',
  './dark-gallery.js',
  './app.js',
  './data.js',
  './film-enhance.css',
  './film-enhance.js',
  './v7-enhance.css',
  './v7-enhance.js',
  './v9-living.css',
  './v9-living.js',
  './tonight-set.js',
  './fashion3d.js',
  './tilt-physics.js',
  './pwa.js',
  './manifest.webmanifest',
  './assets/room/dark-book.webp',
  './assets/room/dark-film.webp',
  './assets/room/dark-music.webp',
  './assets/room/dark-fashion.webp',
  './assets/room/dark-furniture.webp',
  './assets/room/gallery-room-sunlit.webp',
  './assets/transitions/book-linen-cover.webp',
  './assets/transitions/book-page-edge.webp',
  './assets/transitions/film-lens-flare.webp',
  './assets/transitions/vinyl-disc-real.webp',
  './assets/transitions/linen-curtain.webp',
  './assets/transitions/lamp-wall-wash.webp',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

const OFFLINE_HTML = '<!doctype html><html lang="ko"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Taste</title>' +
  '<style>html,body{margin:0;height:100%}body{display:flex;align-items:center;justify-content:center;' +
  'background:#221A14;color:#F2E8D5;font-family:Pretendard,-apple-system,"Apple SD Gothic Neo",sans-serif;' +
  'text-align:center;padding:24px;box-sizing:border-box}div{max-width:320px;line-height:1.6;font-size:15px}' +
  'b{display:block;font-size:18px;margin-bottom:6px;font-family:Georgia,"Times New Roman",serif;letter-spacing:.02em}' +
  '</style></head><body><div><b>Taste</b>오프라인 상태예요. 한 번이라도 열어 본 화면은 오프라인에서도 볼 수 있어요. ' +
  '연결이 돌아오면 새로고침해 주세요.</div></body></html>';

function scopeUrl(rel) {
  return new URL(rel, self.registration.scope).href;
}

/* 쿼리스트링(?v=...)·해시는 캐시 키에서 뺀다 */
function cacheKey(urlStr) {
  try {
    var u = new URL(urlStr);
    return u.origin + u.pathname;
  } catch (e) {
    return urlStr;
  }
}

/* 리다이렉트된 응답은 navigation respondWith에서 오류가 나므로 항상 복사본으로 정규화한다 */
async function normalize(res) {
  if (!res) return res;
  try {
    var body = await res.clone().blob();
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
  } catch (e) {
    return res;
  }
}

function offlineFallback(navigate) {
  if (navigate) {
    return new Response(OFFLINE_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
  return new Response('', { status: 503, statusText: 'offline' });
}

function fetchWithTimeout(request, ms) {
  return new Promise(function (resolve, reject) {
    var done = false;
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      if (ctrl) { try { ctrl.abort(); } catch (e) {} }
      reject(new Error('network-timeout'));
    }, ms);
    fetch(request, ctrl ? { signal: ctrl.signal } : undefined).then(function (res) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(res);
    }, function (err) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      reject(err);
    });
  });
}

self.addEventListener('install', function (event) {
  event.waitUntil((async function () {
    try {
      var cache = await caches.open(SHELL_CACHE);
      await Promise.all(PRECACHE.map(async function (rel) {
        try {
          var url = scopeUrl(rel);
          var res = await fetch(new Request(url, { cache: 'reload', credentials: 'same-origin' }));
          if (res && res.ok) await cache.put(cacheKey(url), await normalize(res));
        } catch (e) { /* 개별 항목 실패는 무시하고 설치를 계속한다 */ }
      }));
    } catch (e) {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    try {
      var keys = await caches.keys();
      await Promise.all(keys.map(function (k) {
        // 이 앱의 구버전 taste-* 캐시만 정리한다 (같은 origin 의 다른 앱 캐시는 건드리지 않음)
        if (k.indexOf('taste-') === 0 && k !== SHELL_CACHE && k !== IMG_CACHE) return caches.delete(k);
        return null;
      }));
    } catch (e) {}
    await self.clients.claim();
  })());
});

self.addEventListener('message', function (event) {
  var data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return; // POST(taste-import·taste-curate) 등은 절대 가로채지 않음
  var url;
  try { url = new URL(req.url); } catch (e) { return; }

  // Supabase API는 항상 Network-Only — 오래된 데이터·인박스 응답을 캐시로 대신하지 않는다
  if (url.hostname === SUPABASE_HOST || /(^|\.)supabase\.co$/i.test(url.hostname)) return;
  // 그 밖의 외부 도메인(커버 이미지 CDN 등)도 가로채지 않는다
  if (url.origin !== self.location.origin) return;

  var scopePath = new URL(self.registration.scope).pathname;
  if (scopePath.charAt(scopePath.length - 1) !== '/') scopePath += '/';
  if (url.pathname.indexOf(scopePath) !== 0) return; // /taste-archive/ 밖은 패스스루
  var rel = url.pathname.slice(scopePath.length);
  if (rel === 'sw.js' || rel === 'clip.html' || rel === 'clip.js') return;

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, true));
    return;
  }
  if (/\.(?:html?|css|js|webmanifest)$/i.test(rel) || rel === '') {
    event.respondWith(networkFirst(req, false));
    return;
  }
  if (/\.(?:webp|png|jpe?g|gif|svg|ico|woff2?|ttf|otf)$/i.test(rel)) {
    event.respondWith(staleWhileRevalidate(req));
    return;
  }
  event.respondWith(networkFirst(req, false));
});

async function networkFirst(req, navigate) {
  var cache = await caches.open(SHELL_CACHE);
  var key = navigate ? cacheKey(scopeUrl('./')) : cacheKey(req.url);
  var fetchReq;
  try {
    fetchReq = navigate
      ? new Request(req.url, { credentials: 'same-origin', cache: 'no-store' })
      : new Request(req, { cache: 'no-store' });
  } catch (e) {
    fetchReq = req;
  }
  var res = null;
  try {
    res = await fetchWithTimeout(fetchReq.clone(), NETWORK_TIMEOUT_MS);
  } catch (e) {
    var cached = await cache.match(key);
    if (cached) return cached;
    try {
      res = await fetch(fetchReq); // 캐시도 없으면 타임아웃 없이 한 번 더 시도(첫 방문 느린 회선)
    } catch (e2) {
      return offlineFallback(navigate);
    }
  }
  if (res && res.ok) {
    var keeper = await normalize(res);
    try { await cache.put(key, keeper.clone()); } catch (e) {}
    return keeper;
  }
  var cached2 = await cache.match(key);
  if (cached2) return cached2;
  if (navigate) return offlineFallback(true);
  return res || offlineFallback(false);
}

async function staleWhileRevalidate(req) {
  var cache = await caches.open(IMG_CACHE);
  var key = cacheKey(req.url);
  var cached = await cache.match(key);
  var network = fetch(req).then(async function (res) {
    if (res && res.ok) {
      try { await cache.put(key, await normalize(res)); } catch (e) {}
    }
    return res;
  }).catch(function () { return null; });
  if (cached) return cached;
  var res = await network;
  if (res) return res;
  var shell = await caches.open(SHELL_CACHE);
  var shellHit = await shell.match(key);
  if (shellHit) return shellHit;
  return new Response('', { status: 504, statusText: 'offline' });
}
