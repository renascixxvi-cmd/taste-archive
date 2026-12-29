/* Taste 독립 PWA 클라이언트 — 서비스 워커 등록 + 안드로이드 뒤로가기(popstate) 내비게이션
   - 서비스 워커: sw.js (scope: /taste-archive/)
   - 뒤로가기: 인박스 → 상세 → 선반 → 메인 방 순서로 한 단계씩 깔끔하게 닫는다.
     레이어가 열리면 history.pushState 로 엔트리를 하나씩 쌓고, 뒤로가기(popstate)에서 가장 위 레이어만
     앱의 기존 닫기 동작(버튼 클릭)으로 닫는다. 메인 방(최상위)에서는 엔트리를 쌓지 않아
     브라우저 기본 동작(앱 종료/이전 페이지)을 그대로 둔다.
   - 화면의 닫기/뒤로 버튼으로 직접 닫힌 경우엔 쌓아 둔 히스토리 엔트리를 history.go 로 걷어내
     유령 엔트리가 다음 뒤로가기를 먹지 않게 한다. 기존 클릭·전환 로직은 건드리지 않는다. */
(function () {
  'use strict';

  /* ---------- 1) service worker ---------- */
  if ('serviceWorker' in navigator) {
    var register = function () {
      navigator.serviceWorker.register('sw.js', { scope: './' }).then(function (reg) {
        try { reg.update(); } catch (e) {}
      }).catch(function (err) {
        if (window.console && console.warn) console.warn('[taste-pwa] service worker 등록 실패', err);
      });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);
  }

  /* ---------- 2) back navigation (popstate) ---------- */
  var MARK = '__tasteBack';
  var inboxEl = document.getElementById('inboxModal');
  var detailEl = document.getElementById('detail');
  var shelfEl = document.getElementById('shelf');
  if (!detailEl || !shelfEl) return;

  var histDepth = 0;   /* 현재 쌓아 둔 히스토리 엔트리 깊이 (0 = 메인 방) */
  var suppress = 0;    /* 우리가 부른 history.go 로 생기는 popstate 를 무시할 횟수 */
  var suppressTimer = null;
  var initCleaning = false;

  function detailOpen() { return !detailEl.hidden && detailEl.classList.contains('open'); }
  function shelfOpen() { return !shelfEl.hidden && shelfEl.classList.contains('shelf-in') && !detailOpen(); }
  function inboxOpen() { return !!(inboxEl && !inboxEl.hidden); }

  /* 화면 깊이: 메인 방 0 → 선반 1 → 상세 2, 인박스가 열려 있으면 그 위에 +1 */
  function depthNow() {
    var d = 0;
    if (detailOpen()) d = 2;
    else if (shelfOpen()) d = 1;
    if (inboxOpen()) d += 1;
    return d;
  }

  function mark(d) { var o = {}; o[MARK] = 1; o.d = d; return o; }
  function depthOf(st) {
    return (st && st[MARK] === 1 && typeof st.d === 'number') ? st.d : -1;
  }

  function clickEl(sel) {
    var btn = document.querySelector(sel);
    if (btn && typeof btn.click === 'function') {
      try { btn.click(); return true; } catch (e) {}
    }
    return false;
  }

  /* 가장 위 레이어 하나를 앱의 기존 닫기 동작으로 닫는다 */
  function closeTop() {
    if (inboxOpen()) {
      if (clickEl('#closeInbox')) return true;
      if (inboxEl) inboxEl.hidden = true;
      return true;
    }
    if (detailOpen()) {
      if (clickEl('#backToShelf')) return true;
      if (typeof window.backToShelf === 'function') { window.backToShelf(); return true; }
      detailEl.classList.remove('open'); detailEl.hidden = true;
      shelfEl.hidden = false; shelfEl.classList.add('shelf-in');
      return true;
    }
    if (shelfOpen()) {
      if (clickEl('#backToRoom')) return true;
      if (typeof window.backToRoom === 'function') { window.backToRoom(); return true; }
      shelfEl.classList.remove('shelf-in'); shelfEl.hidden = true;
      var room = document.getElementById('room');
      if (room) room.hidden = false;
      return true;
    }
    return false;
  }

  function closeDownTo(target) {
    var guard = 0;
    while (depthNow() > target && guard < 8) {
      guard += 1;
      if (!closeTop()) break;
    }
  }

  function sync() {
    if (initCleaning) return;
    var n = depthNow();
    if (n > histDepth) {
      while (histDepth < n) {
        try {
          history.pushState(mark(histDepth + 1), '');
          histDepth += 1;
        } catch (e) { break; }
      }
    } else if (n < histDepth) {
      var drop = histDepth - n;
      histDepth = n;
      suppress += 1;
      if (suppressTimer) clearTimeout(suppressTimer);
      suppressTimer = setTimeout(function () {
        suppressTimer = null;
        if (suppress > 0) suppress = 0;
      }, 900);
      try { history.go(-drop); } catch (e) { suppress = Math.max(0, suppress - 1); }
    }
  }

  function onPop() {
    if (initCleaning) {
      initCleaning = false;
      try { history.replaceState(mark(0), ''); } catch (e) {}
      histDepth = 0;
      sync();
      return;
    }
    if (suppress > 0) {
      suppress -= 1;
      if (suppressTimer) { clearTimeout(suppressTimer); suppressTimer = null; }
      var sd = depthOf(history.state);
      histDepth = sd >= 0 ? sd : 0;
      return;
    }
    var nd = depthOf(history.state);
    var n = depthNow();
    if (nd < 0) {
      /* 우리가 쌓지 않은 기저 이전 엔트리로 내려옴: 열린 레이어만 닫는다 */
      if (n > 0) closeDownTo(0);
      histDepth = 0;
      return;
    }
    if (n > nd) closeDownTo(nd);
    histDepth = nd;
  }

  function attachObservers() {
    if (typeof MutationObserver === 'undefined') return;
    var mo = new MutationObserver(function () { sync(); });
    mo.observe(shelfEl, { attributes: true, attributeFilter: ['hidden', 'class'] });
    mo.observe(detailEl, { attributes: true, attributeFilter: ['hidden', 'class'] });
    if (inboxEl) mo.observe(inboxEl, { attributes: true, attributeFilter: ['hidden'] });
  }

  function boot() {
    attachObservers();
    window.addEventListener('popstate', onPop);
    window.addEventListener('pageshow', function (ev) {
      if (ev.persisted) {
        var d0 = depthOf(history.state);
        histDepth = d0 >= 0 ? d0 : 0;
        sync();
      }
    });
    var cur = depthOf(history.state);
    if (cur > 0) {
      /* 레이어가 열린 채로 리로드된 경우: 기저 엔트리로 되돌아가 정리한 뒤 이어 간다 */
      initCleaning = true;
      try { history.go(-cur); } catch (e) {
        initCleaning = false;
        try { history.replaceState(mark(0), ''); } catch (e2) {}
      }
    } else {
      try { history.replaceState(mark(0), ''); } catch (e3) {}
    }
    histDepth = 0;
    sync();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* ---------- 3) PWA 앱 설치 버튼 (beforeinstallprompt + 브라우저별 설치 안내) ---------- */
  (function initInstallUI() {
    var btn = document.getElementById('installAppBtn');
    if (!btn) return;

    function isStandalone() {
      return !!(
        (window.matchMedia && (window.matchMedia('(display-mode: fullscreen)').matches ||
          window.matchMedia('(display-mode: standalone)').matches)) ||
        window.navigator.standalone === true
      );
    }

    if (isStandalone()) {
      btn.hidden = true;
      return;
    }

    var deferredPrompt = null;
    var guideModal = null;

    /* 일반 브라우저에서는 설치 버튼 노출 (이미 앱 모드면 위에서 숨김) */
    btn.hidden = false;

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredPrompt = e;
      btn.hidden = false;
      btn.classList.add('pwa-ready');
    });

    window.addEventListener('appinstalled', function () {
      deferredPrompt = null;
      btn.hidden = true;
      if (guideModal) guideModal.hidden = true;
    });

    function detectGuideSteps() {
      var ua = navigator.userAgent || '';
      if (/SamsungBrowser/i.test(ua)) {
        return {
          browser: '삼성 인터넷',
          steps: [
            '주소창 오른쪽의 ↓(설치) 아이콘 또는 하단 메뉴(≡)를 누르세요.',
            '「현재 페이지 추가」 → 「홈 화면」 또는 「앱 설치」를 선택하면 독립 앱으로 설치됩니다.'
          ]
        };
      }
      if (/iPhone|iPad|iPod/i.test(ua)) {
        return {
          browser: 'Safari (iOS)',
          steps: [
            '하단 가운데의 공유 버튼(□↑)을 누르세요.',
            '「홈 화면에 추가」를 선택하면 전체화면 앱처럼 실행됩니다.'
          ]
        };
      }
      return {
        browser: 'Chrome / Edge',
        steps: [
          '브라우저 우상단 메뉴(⋮) 또는 주소창 오른쪽의 설치 아이콘을 누르세요.',
          '「앱 설치」 또는 「홈 화면에 추가」를 선택하면 Taste 앱이 설치됩니다.'
        ]
      };
    }

    function openGuideModal() {
      if (!guideModal) {
        var info = detectGuideSteps();
        guideModal = document.createElement('div');
        guideModal.className = 'qd-modal';
        guideModal.id = 'pwaInstallModal';
        guideModal.setAttribute('role', 'dialog');
        guideModal.setAttribute('aria-modal', 'true');
        guideModal.setAttribute('aria-label', 'Taste 앱 설치 안내');
        guideModal.innerHTML =
          '<div class="qd-card">' +
            '<p class="qd-kicker">INSTALL APP · ' + info.browser + '</p>' +
            '<h3 class="qd-title">Taste를 앱으로 설치</h3>' +
            '<p class="qd-sub" style="text-align:left;line-height:1.65;margin-bottom:18px">' +
              '1. ' + info.steps[0] + '<br><br>2. ' + info.steps[1] +
            '</p>' +
            '<div class="qd-actions">' +
              '<button type="button" class="ghost" id="pwaGuideClose">닫기</button>' +
            '</div>' +
          '</div>';
        document.body.appendChild(guideModal);
        guideModal.addEventListener('click', function (ev) {
          if (ev.target === guideModal || (ev.target.closest && ev.target.closest('#pwaGuideClose'))) {
            guideModal.hidden = true;
          }
        });
      }
      guideModal.hidden = false;
    }

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (deferredPrompt) {
        var p = deferredPrompt;
        deferredPrompt = null;
        try {
          p.prompt();
          if (p.userChoice && typeof p.userChoice.then === 'function') {
            p.userChoice.then(function (res) {
              if (res && res.outcome === 'accepted') btn.hidden = true;
            }, function () {});
          }
        } catch (err) {
          openGuideModal();
        }
      } else {
        openGuideModal();
      }
    });
  })();
})();
