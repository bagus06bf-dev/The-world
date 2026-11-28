/*
 * THE WORLD STUDIO — Floating Radial Menu (Mobile-First), Navigasi Alternatif & VisualViewport Guard
 */
(function (root) {
  'use strict';

  var ICON_SVGS = {
    radar:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/>' +
        '<path d="M4 6h.01"/>' +
        '<path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"/>' +
        '<path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"/>' +
        '<path d="M12 18h.01"/>' +
        '<path d="M17.99 11.66A6 6 0 0 1 15.77 16.67"/>' +
        '<circle cx="12" cy="12" r="2"/>' +
        '<path d="m13.41 10.59 5.66-5.66"/>' +
      '</svg>',
    book:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>' +
      '</svg>',
    layers:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<polygon points="12 2 2 7 12 12 22 7 12 2"/>' +
        '<polyline points="2 12 12 17 22 12"/>' +
        '<polyline points="2 17 12 22 22 17"/>' +
      '</svg>',
    shield:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>' +
        '<path d="m9 12 2 2 4-4"/>' +
      '</svg>',
    'pen-sparkles':
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M12 20h9"/>' +
        '<path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>' +
        '<path d="M5 3v4M3 5h4"/>' +
      '</svg>',
    core:
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<circle cx="12" cy="12" r="9" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.72"/>' +
        '<circle cx="12" cy="12" r="5.5" stroke-width="1.6"/>' +
        '<circle cx="12" cy="12" r="2.1" fill="currentColor" stroke="none"/>' +
        '<path d="M12 12 18.2 5.8" stroke-width="1.9"/>' +
        '<path d="M12 2v2.2M12 19.8V22M2 12h2.2M19.8 12H22" stroke-width="1.5" opacity="0.85"/>' +
      '</svg>',
    close:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">' +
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
    layoutWidth: 0,
    mounted: false
  };

  function getIconSvg(name) {
    return ICON_SVGS[name] || ICON_SVGS.core;
  }

  function prefersReducedMotion() {
    return typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function updateViewportMetrics() {
    if (typeof window === 'undefined' || !document.documentElement) return;
    var vv = window.visualViewport;
    var winH = window.innerHeight || document.documentElement.clientHeight || 800;
    var vvh = vv ? Math.round(vv.height) : winH;
    var offsetTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;

    var activeTag = document.activeElement ? document.activeElement.tagName : '';
    var isEditingText = activeTag === 'TEXTAREA' || activeTag === 'INPUT' ||
      (document.activeElement && document.activeElement.isContentEditable);
    // Android can resize the layout viewport too. Keep a reference for this orientation.
    if (state.layoutWidth !== window.innerWidth || !state.baseHeight) {
      state.layoutWidth = window.innerWidth;
      state.baseHeight = winH;
    } else if (!isEditingText || winH > state.baseHeight) {
      state.baseHeight = winH;
    }
    var kbHeight = Math.max(0, winH - vvh - offsetTop, state.baseHeight - winH);
    var kbOpen = kbHeight > 130 && isEditingText && (!vv || vv.scale === 1);

    state.keyboardOpen = kbOpen;
    document.documentElement.style.setProperty('--vvh', vvh + 'px');
    document.documentElement.style.setProperty('--vv-offset-top', offsetTop + 'px');
    document.documentElement.style.setProperty('--kb-offset', kbHeight + 'px');
    document.body.classList.toggle('keyboard-open', kbOpen);

    if (state.open && (kbOpen || window.matchMedia('(min-width: 881px)').matches)) {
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

    var items = root.TWStudioMeta.NAV_ITEMS;

    rootEl.innerHTML =
      '<div class="radial-backdrop hidden" id="radial-backdrop" aria-hidden="true"></div>' +
      '<div class="radial-hub" id="radial-hub" data-side="' + state.side + '">' +
        '<svg class="radial-connectors" id="radial-connectors" viewBox="-170 -170 340 340" aria-hidden="true">' +
          '<circle class="radial-arc-guide" id="radial-arc-guide" cx="0" cy="0" r="108" fill="none" />' +
          items.map(function (item, idx) {
            return '<line class="radial-spoke" data-spoke-idx="' + idx + '" x1="0" y1="0" x2="0" y2="0" stroke="' + item.color + '" />';
          }).join('') +
        '</svg>' +
        '<div class="radial-items-layer" id="radial-menu-list" inert role="menu" aria-label="Navigasi Cepat Studio">' +
          items.map(function (item, idx) {
            return (
              '<button type="button" class="radial-item" role="menuitem" ' +
                'data-radial-view="' + item.id + '" ' +
                'data-radial-idx="' + idx + '" ' +
                'style="--item-color:' + item.color + ';--item-rgb:' + item.colorRgb + ';" ' +
                'aria-label="' + item.label + '" tabindex="-1">' +
                '<span class="radial-item-orb">' + getIconSvg(item.icon) + '</span>' +
                '<span class="radial-item-label">' + item.label + '</span>' +
              '</button>'
            );
          }).join('') +
        '</div>' +
        '<div class="radial-controls" id="radial-controls" inert aria-hidden="true">' +
          '<button type="button" class="radial-dock-btn" id="radial-swap-side" aria-label="Pindah posisi menu antara kanan dan kiri" title="Pindah sisi kanan / kiri">' +
            getIconSvg('swap') +
            '<span id="radial-swap-text">Pindah Kiri</span>' +
          '</button>' +
          '<button type="button" class="radial-dock-btn" id="radial-switch-bar" aria-label="Ganti ke bar navigasi bawah alternatif" title="Ganti ke bar bawah">' +
            '<span>Bar Bawah</span>' +
          '</button>' +
        '</div>' +
        '<button type="button" class="radial-trigger" id="radial-trigger" ' +
          'aria-label="Buka menu navigasi radial" aria-haspopup="menu" aria-expanded="false" aria-controls="radial-menu-list">' +
          '<span class="radial-trigger-ring" aria-hidden="true"></span>' +
          '<span class="radial-trigger-icon" id="radial-trigger-icon">' + getIconSvg('core') + '</span>' +
        '</button>' +
      '</div>';

    barEl.innerHTML =
      '<div class="mobile-alt-bar-inner" role="group" aria-label="Pilihan halaman">' +
        items.map(function (item) {
          return (
            '<button type="button" class="mobile-alt-btn" data-alt-view="' + item.id + '" ' +
              'style="--item-color:' + item.color + ';--item-rgb:' + item.colorRgb + ';" ' +
              'aria-label="' + item.label + '">' +
              '<span class="mobile-alt-icon">' + getIconSvg(item.icon) + '</span>' +
              '<span class="mobile-alt-label">' + item.shortLabel + '</span>' +
            '</button>'
          );
        }).join('') +
        '<button type="button" class="mobile-alt-btn mobile-alt-radial-switch" id="mobile-switch-radial" ' +
          'aria-label="Aktifkan Floating Radial Menu" title="Kembali ke Floating Radial Menu">' +
          '<span class="mobile-alt-icon">' + getIconSvg('core') + '</span>' +
          '<span class="mobile-alt-label">Radial</span>' +
        '</button>' +
      '</div>';

    state.mounted = true;
    bindEvents();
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
      swapText.textContent = state.side === 'right' ? 'Pindah Kiri' : 'Pindah Kanan';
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
      trigger.setAttribute('aria-label', 'Tutup menu navigasi radial');
    }
    if (iconEl) iconEl.innerHTML = getIconSvg('close');
    document.getElementById('radial-menu-list').inert = false;
    controls.inert = false;
    controls.setAttribute('aria-hidden', 'false');

    var items = hub ? hub.querySelectorAll('.radial-item') : [];
    var active = hub.querySelector('.radial-item.is-active') || items[0];
    if (active) { active.tabIndex = 0; active.focus({ preventScroll: true }); }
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
      trigger.setAttribute('aria-label', 'Buka menu navigasi radial');
      if (returnFocus) trigger.focus();
    }
    if (iconEl) iconEl.innerHTML = getIconSvg('core');
    var list = document.getElementById('radial-menu-list');
    if (list) list.inert = true;
    if (controls) {
      controls.inert = true;
      controls.setAttribute('aria-hidden', 'true');
    }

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

  function bindEvents() {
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
          state.app.toast('Menu radial dipindahkan ke sisi ' + (next === 'right' ? 'kanan' : 'kiri') + '.');
        }
      });
    }
    if (barSwitchBtn) {
      barSwitchBtn.addEventListener('click', function () {
        closeMenu(false);
        setMode('bar', true);
        barEl.querySelector('.is-active')?.focus();
        if (state.app && state.app.toast) {
          state.app.toast('Navigasi mobile beralih ke Bar Bawah alternatif.');
        }
      });
    }
    if (radialSwitchBtn) {
      radialSwitchBtn.addEventListener('click', function () {
        setMode('radial', true);
        trigger.focus();
        if (state.app && state.app.toast) {
          state.app.toast('Floating Radial Menu diaktifkan.');
        }
      });
    }

    if (menuList) {
      menuList.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-radial-view]');
        if (!btn) return;
        var view = btn.getAttribute('data-radial-view');
        closeMenu(true);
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
    if (barEl) {
      barEl.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-alt-view]');
        if (!btn) return;
        var view = btn.getAttribute('data-alt-view');
        if (state.app && state.app.doc && view) {
          state.app.switchView(view);
        }
      });
    }

    var hub = document.getElementById('radial-hub');
    hub.addEventListener('keydown', function (e) {
      if (!state.open) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeMenu(true);
      } else if (e.key === 'Tab') {
        var active = menuList.querySelector('.is-active') || menuList.querySelector('button');
        var stops = [active, swapBtn, barSwitchBtn, trigger];
        var current = stops.indexOf(document.activeElement);
        var next = (Math.max(current, 0) + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
        e.preventDefault();
        stops[next].focus();
      }
    });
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
    refreshLayout: layoutRadialGeometry
  };
})(typeof self !== 'undefined' ? self : this);
