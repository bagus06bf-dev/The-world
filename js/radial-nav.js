/*
 * THE WORLD STUDIO — Floating Radial Menu (Mobile-First), Navigasi Alternatif & VisualViewport Guard
 */
(function (root) {
  'use strict';

  var ICON_SVGS = {
    radar:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>' +
      '</svg>',
    book:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>' +
      '</svg>',
    layers:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<polygon points="12 2 2 7 12 12 22 7 12 2"/>' +
        '<polyline points="2 12 12 17 22 12"/>' +
        '<polyline points="2 17 12 22 22 17"/>' +
      '</svg>',
    shield:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>' +
        '<path d="m9 12 2 2 4-4"/>' +
      '</svg>',
    'pen-sparkles':
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M12 20h9"/>' +
        '<path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>' +
      '</svg>',
    core:
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<circle cx="12" cy="12" r="9"/>' +
        '<circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/>' +
        '<path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>' +
      '</svg>',
    close:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true">' +
        '<path d="M18 6 6 18M6 6l12 12"/>' +
      '</svg>',
    swap:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>' +
      '</svg>'
  };

  var state = {
    app: null,
    open: false,
    side: 'right',
    mode: 'radial', // 'radial' | 'bar'
    activeView: 'dashboard',
    keyboardOpen: false,
    baseHeight: 0,
    mounted: false,
    eventsBound: false
  };

  function tr(key, fallback) {
    var lang = (state.app && state.app.uiPrefs && state.app.uiPrefs.uiLanguage) || 'id';
    if (root.TWStudioMeta && typeof root.TWStudioMeta.t === 'function') {
      var res = root.TWStudioMeta.t(key, null, lang);
      if (res && res !== key) return res;
    }
    return fallback || key;
  }

  function isEnglish() {
    var lang = (state.app && state.app.uiPrefs && state.app.uiPrefs.uiLanguage) || 'id';
    return lang === 'en';
  }

  function getIconSvg(name) {
    return ICON_SVGS[name] || ICON_SVGS.core;
  }

  function prefersReducedMotion() {
    var prefReduced = Boolean(state.app && state.app.uiPrefs && state.app.uiPrefs.reducedMotion);
    var osReduced = typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return prefReduced || osReduced;
  }

  function updateViewportMetrics() {
    if (typeof window === 'undefined' || !document.documentElement) return;
    var vv = window.visualViewport;
    var winH = window.innerHeight || document.documentElement.clientHeight || 800;
    var vvh = vv ? Math.round(vv.height) : winH;
    var offsetTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;

    if (!state.baseHeight || winH > state.baseHeight) {
      state.baseHeight = winH;
    }

    var kbHeight = vv ? Math.max(0, Math.round(winH - vv.height - vv.offsetTop)) : 0;
    var activeTag = document.activeElement ? document.activeElement.tagName : '';
    var isEditingText = activeTag === 'TEXTAREA' || activeTag === 'INPUT' ||
      (document.activeElement && document.activeElement.isContentEditable);
    var kbOpen = kbHeight > 130 && isEditingText;

    state.keyboardOpen = kbOpen;
    document.documentElement.style.setProperty('--vvh', vvh + 'px');
    document.documentElement.style.setProperty('--vv-offset-top', offsetTop + 'px');
    document.documentElement.style.setProperty('--kb-offset', kbHeight + 'px');
    document.body.classList.toggle('keyboard-open', kbOpen);

    if (kbOpen && state.open) {
      closeMenu(false);
    }

    if (state.mounted) {
      layoutRadialGeometry();
    }
  }

  function initViewportWatcher() {
    updateViewportMetrics();
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', updateViewportMetrics);
      window.visualViewport.addEventListener('scroll', updateViewportMetrics);
    }
    window.addEventListener('resize', updateViewportMetrics);
    window.addEventListener('orientationchange', function () {
      state.baseHeight = 0;
      setTimeout(updateViewportMetrics, 160);
    });
    document.addEventListener('focusin', function () {
      setTimeout(updateViewportMetrics, 120);
    });
    document.addEventListener('focusout', function () {
      setTimeout(updateViewportMetrics, 140);
    });
  }

  function mountDom() {
    var rootEl = document.getElementById('radial-nav-root');
    var barEl = document.getElementById('mobile-alt-nav');
    if (!rootEl || !barEl || !root.TWStudioMeta) return;

    var aiEnabled = !root.TWStorage || root.TWStorage.getServerMeta().experimentalAiEnabled !== false;
    var en = isEnglish();
    var items = root.TWStudioMeta.NAV_ITEMS.map(function (item) {
      return !aiEnabled && item.id === 'writer'
        ? Object.assign({}, item, { label: en ? 'Writing Space' : 'Ruang Tulis', labelKey: null })
        : item;
    });

    rootEl.innerHTML =
      '<div class="radial-backdrop hidden" id="radial-backdrop" aria-hidden="true"></div>' +
      '<div class="radial-hub" id="radial-hub" data-side="' + state.side + '">' +
        '<svg class="radial-connectors" id="radial-connectors" viewBox="-170 -170 340 340" aria-hidden="true">' +
          '<circle class="radial-arc-guide" id="radial-arc-guide" cx="0" cy="0" r="108" fill="none" />' +
          items.map(function (item, idx) {
            return '<line class="radial-spoke" data-spoke-idx="' + idx + '" x1="0" y1="0" x2="0" y2="0" />';
          }).join('') +
        '</svg>' +
        '<div class="radial-items-layer" id="radial-menu-list" role="menu" aria-label="' + (en ? 'Studio Quick Navigation' : 'Navigasi Cepat Studio') + '">' +
          items.map(function (item, idx) {
            var lbl = item.labelKey ? tr(item.labelKey, item.label) : item.label;
            return (
              '<button type="button" class="radial-item" role="menuitem" ' +
                'data-radial-view="' + item.id + '" ' +
                'data-radial-idx="' + idx + '" ' +
                'aria-label="' + lbl + '" tabindex="-1">' +
                '<span class="radial-item-orb">' + getIconSvg(item.icon) + '</span>' +
                '<span class="radial-item-label">' + lbl + '</span>' +
              '</button>'
            );
          }).join('') +
        '</div>' +
        '<div class="radial-controls" id="radial-controls" aria-hidden="true">' +
          '<button type="button" class="radial-dock-btn" id="radial-swap-side" aria-label="' + (en ? 'Move menu between left and right' : 'Pindah posisi menu antara kanan dan kiri') + '">' +
            getIconSvg('swap') +
            '<span id="radial-swap-text">' + (state.side === 'right' ? (en ? 'Move Left' : 'Pindah Kiri') : (en ? 'Move Right' : 'Pindah Kanan')) + '</span>' +
          '</button>' +
          '<button type="button" class="radial-dock-btn" id="radial-switch-bar">' +
            '<span>' + (en ? 'Bottom Bar' : 'Bar Bawah') + '</span>' +
          '</button>' +
        '</div>' +
        '<button type="button" class="radial-trigger" id="radial-trigger" ' +
          'aria-label="' + (en ? 'Open navigation menu' : 'Buka menu navigasi') + '" aria-haspopup="menu" aria-expanded="false" aria-controls="radial-menu-list">' +
          '<span class="radial-trigger-ring" aria-hidden="true"></span>' +
          '<span class="radial-trigger-icon" id="radial-trigger-icon">' + getIconSvg('core') + '</span>' +
        '</button>' +
      '</div>';

    barEl.innerHTML =
      '<div class="mobile-alt-bar-inner" role="tablist" aria-label="' + (en ? 'Mobile Navigation Bar' : 'Navigasi Bawah Mobile') + '">' +
        items.map(function (item) {
          var lbl = item.labelKey ? tr(item.labelKey, item.label) : item.label;
          var shortLbl = item.shortKey ? tr(item.shortKey, item.shortLabel) : item.shortLabel;
          return (
            '<button type="button" class="mobile-alt-btn" data-alt-view="' + item.id + '" ' +
              'aria-label="' + lbl + '">' +
              '<span class="mobile-alt-icon">' + getIconSvg(item.icon) + '</span>' +
              '<span class="mobile-alt-label">' + shortLbl + '</span>' +
            '</button>'
          );
        }).join('') +
        '<button type="button" class="mobile-alt-btn mobile-alt-radial-switch" id="mobile-switch-radial" ' +
          'aria-label="' + (en ? 'Switch to Floating Radial' : 'Aktifkan Menu Radial') + '">' +
          '<span class="mobile-alt-icon">' + getIconSvg('core') + '</span>' +
          '<span class="mobile-alt-label">Radial</span>' +
        '</button>' +
      '</div>';

    state.mounted = true;
    bindDynamicEvents();
    if (!state.eventsBound) {
      state.eventsBound = true;
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && state.open) {
          closeMenu(true);
        }
      });
    }
    applyModeAndSide();
    setActiveView(state.activeView);
    layoutRadialGeometry();
  }

  function layoutRadialGeometry() {
    var hub = document.getElementById('radial-hub');
    if (!hub || !root.TWStudioMeta) return;

    var vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
    var vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    var geo = root.TWStudioMeta.computeRadialArcPositions({
      count: root.TWStudioMeta.NAV_ITEMS.length,
      side: state.side,
      viewportWidth: vw,
      viewportHeight: vh,
      reducedMotion: prefersReducedMotion()
    });

    hub.style.setProperty('--radial-trigger-y', geo.triggerY + 'px');
    hub.style.setProperty('--radial-radius', geo.radius + 'px');
    hub.setAttribute('data-side', state.side);

    var guide = document.getElementById('radial-arc-guide');
    if (guide) guide.setAttribute('r', String(geo.radius));

    var spokes = hub.querySelectorAll('.radial-spoke');
    var buttons = hub.querySelectorAll('.radial-item');
    buttons.forEach(function (btn, idx) {
      var pos = geo.items[idx];
      if (!pos) return;
      btn.style.setProperty('--tx', pos.dx + 'px');
      btn.style.setProperty('--ty', pos.dy + 'px');
      btn.style.setProperty('--delay', pos.delayMs + 'ms');
      btn.style.setProperty('--label-max-w', pos.maxLabelWidth + 'px');

      var spoke = spokes[idx];
      if (spoke) {
        var len = Math.max(1, Math.round(Math.hypot(pos.dx, pos.dy)));
        spoke.setAttribute('x2', String(pos.dx));
        spoke.setAttribute('y2', String(pos.dy));
        spoke.style.setProperty('--spoke-len', String(len));
        spoke.style.setProperty('--delay', pos.delayMs + 'ms');
      }
    });

    var swapText = document.getElementById('radial-swap-text');
    if (swapText) {
      var en = isEnglish();
      swapText.textContent = state.side === 'right'
        ? (en ? 'Move Left' : 'Pindah Kiri')
        : (en ? 'Move Right' : 'Pindah Kanan');
    }
  }

  function applyModeAndSide() {
    var rootEl = document.getElementById('radial-nav-root');
    var barEl = document.getElementById('mobile-alt-nav');
    document.body.setAttribute('data-mobile-nav', state.mode);
    document.body.setAttribute('data-radial-side', state.side);
    if (rootEl) rootEl.classList.toggle('radial-disabled', state.mode === 'bar');
    if (barEl) barEl.classList.toggle('alt-bar-enabled', state.mode === 'bar');
    if (state.mode === 'bar' && state.open) {
      closeMenu(false);
    }
    layoutRadialGeometry();
  }

  function openMenu() {
    if (state.mode !== 'radial') return;
    if (document.body.classList.contains('auth-locked')) return;
    state.open = true;
    layoutRadialGeometry();

    var hub = document.getElementById('radial-hub');
    var backdrop = document.getElementById('radial-backdrop');
    var trigger = document.getElementById('radial-trigger');
    var iconEl = document.getElementById('radial-trigger-icon');
    var controls = document.getElementById('radial-controls');

    if (hub) hub.classList.add('is-open');
    if (backdrop) {
      backdrop.classList.remove('hidden');
      backdrop.setAttribute('aria-hidden', 'false');
    }
    if (trigger) {
      trigger.setAttribute('aria-expanded', 'true');
      trigger.setAttribute('aria-label', isEnglish() ? 'Close navigation menu' : 'Tutup menu navigasi');
    }
    if (iconEl) iconEl.innerHTML = getIconSvg('close');
    if (controls) controls.setAttribute('aria-hidden', 'false');

    var items = hub ? hub.querySelectorAll('.radial-item') : [];
    items.forEach(function (el) { el.setAttribute('tabindex', '0'); });
  }

  function closeMenu(returnFocus) {
    state.open = false;
    var hub = document.getElementById('radial-hub');
    var backdrop = document.getElementById('radial-backdrop');
    var trigger = document.getElementById('radial-trigger');
    var iconEl = document.getElementById('radial-trigger-icon');
    var controls = document.getElementById('radial-controls');

    if (hub) hub.classList.remove('is-open');
    if (backdrop) {
      backdrop.classList.add('hidden');
      backdrop.setAttribute('aria-hidden', 'true');
    }
    if (trigger) {
      trigger.setAttribute('aria-expanded', 'false');
      trigger.setAttribute('aria-label', isEnglish() ? 'Open navigation menu' : 'Buka menu navigasi');
      if (returnFocus) trigger.focus();
    }
    if (iconEl) iconEl.innerHTML = getIconSvg('core');
    if (controls) controls.setAttribute('aria-hidden', 'true');

    var items = hub ? hub.querySelectorAll('.radial-item') : [];
    items.forEach(function (el) { el.setAttribute('tabindex', '-1'); });
  }

  function toggleMenu() {
    if (state.open) closeMenu(true);
    else openMenu();
  }

  function setActiveView(viewName) {
    state.activeView = viewName || 'dashboard';
    document.querySelectorAll('.radial-item').forEach(function (btn) {
      var isAct = btn.getAttribute('data-radial-view') === state.activeView;
      btn.classList.toggle('is-active', isAct);
      if (isAct) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    document.querySelectorAll('.mobile-alt-btn[data-alt-view]').forEach(function (btn) {
      var isAct = btn.getAttribute('data-alt-view') === state.activeView;
      btn.classList.toggle('is-active', isAct);
      if (isAct) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
  }

  function setSide(nextSide, persist) {
    state.side = nextSide === 'left' ? 'left' : 'right';
    applyModeAndSide();
    if (persist && state.app && typeof state.app.updateUiPref === 'function') {
      state.app.updateUiPref('radialSide', state.side);
    }
  }

  function setMode(nextMode, persist) {
    state.mode = nextMode === 'bar' ? 'bar' : 'radial';
    applyModeAndSide();
    if (persist && state.app && typeof state.app.updateUiPref === 'function') {
      state.app.updateUiPref('mobileNavMode', state.mode);
    }
  }

  function bindDynamicEvents() {
    var trigger = document.getElementById('radial-trigger');
    var backdrop = document.getElementById('radial-backdrop');
    var swapBtn = document.getElementById('radial-swap-side');
    var barSwitchBtn = document.getElementById('radial-switch-bar');
    var radialSwitchBtn = document.getElementById('mobile-switch-radial');
    var menuList = document.getElementById('radial-menu-list');

    if (trigger) {
      trigger.addEventListener('click', function () {
        toggleMenu();
      });
    }
    if (backdrop) {
      backdrop.addEventListener('click', function () {
        closeMenu(true);
      });
    }
    if (swapBtn) {
      swapBtn.addEventListener('click', function () {
        var next = state.side === 'right' ? 'left' : 'right';
        setSide(next, true);
        if (state.app && state.app.toast) {
          state.app.toast(isEnglish()
            ? ('Radial menu moved to ' + next + ' side.')
            : ('Menu radial dipindahkan ke sisi ' + (next === 'right' ? 'kanan' : 'kiri') + '.'));
        }
      });
    }
    if (barSwitchBtn) {
      barSwitchBtn.addEventListener('click', function () {
        closeMenu(false);
        setMode('bar', true);
        if (state.app && state.app.toast) {
          state.app.toast(isEnglish()
            ? 'Switched to bottom navigation bar.'
            : 'Navigasi mobile beralih ke Bar Bawah.');
        }
      });
    }
    if (radialSwitchBtn) {
      radialSwitchBtn.addEventListener('click', function () {
        setMode('radial', true);
        if (state.app && state.app.toast) {
          state.app.toast(isEnglish()
            ? 'Floating Radial Menu enabled.'
            : 'Floating Radial Menu diaktifkan.');
        }
      });
    }

    if (menuList) {
      menuList.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-radial-view]');
        if (!btn) return;
        var view = btn.getAttribute('data-radial-view');
        closeMenu(false);
        if (state.app && state.app.doc && view) {
          state.app.switchView(view);
        }
      });

      menuList.addEventListener('keydown', function (e) {
        var items = Array.prototype.slice.call(menuList.querySelectorAll('.radial-item'));
        var idx = items.indexOf(document.activeElement);
        if (e.key === 'Escape') {
          e.preventDefault();
          closeMenu(true);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
          e.preventDefault();
          var next = items[(idx + 1 + items.length) % items.length];
          if (next) next.focus();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
          e.preventDefault();
          var prev = items[(idx - 1 + items.length) % items.length];
          if (prev) prev.focus();
        } else if (e.key === 'Home') {
          e.preventDefault();
          if (items[0]) items[0].focus();
        } else if (e.key === 'End') {
          e.preventDefault();
          if (items[items.length - 1]) items[items.length - 1].focus();
        }
      });
    }

    var barEl = document.getElementById('mobile-alt-nav');
    if (barEl && !barEl._boundClick) {
      barEl._boundClick = true;
      barEl.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-alt-view]');
        if (!btn) return;
        var view = btn.getAttribute('data-alt-view');
        if (state.app && state.app.doc && view) {
          state.app.switchView(view);
        }
      });
    }
  }

  function init(appRef, prefs) {
    state.app = appRef;
    if (prefs) {
      state.side = prefs.radialSide === 'left' ? 'left' : 'right';
      state.mode = prefs.mobileNavMode === 'bar' ? 'bar' : 'radial';
    }
    initViewportWatcher();
    mountDom();
  }

  root.TWRadialNav = {
    init: init,
    open: openMenu,
    close: closeMenu,
    toggle: toggleMenu,
    setActiveView: setActiveView,
    setSide: setSide,
    setMode: setMode,
    getIconSvg: getIconSvg,
    refreshLayout: layoutRadialGeometry,
    refreshLocale: mountDom
  };
})(typeof self !== 'undefined' ? self : this);
