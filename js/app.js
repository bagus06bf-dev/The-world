/*
 * The World Studio — Orkestrasi Utama, Editorial Home, Profile Menu,
 * 10-Category Settings Center & Command Palette (TW-UX-002).
 */
(function () {
  'use strict';

  var VOLUME_DESCRIPTIONS = {
    1: 'Premis, kematian, Someone & 6 gift',
    2: 'Karakter, silsilah, Dilireba & sapaan',
    3: 'Tanjung Agung, Madrid, Manchester & stadion',
    4: 'Sagara, NIT, Sutasoma, Æther & ledger',
    5: 'Real Madrid, Man United & Timnas Indonesia',
    6: 'Pendidikan, IMO, Fields Medal & P = NP',
    7: 'Linimasa 2005–2026 & indeks 550 bab',
    8: '16 rangkaian & 550 kartu bab N001–N550',
    9: 'Pedoman gaya prosa, diksi & audit V9',
    10: 'Indeks tokoh, keputusan & direktori resmi'
  };

  var GOOGLE_ICON_SVG =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
      '<path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>' +
      '<path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>' +
      '<path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>' +
      '<path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>' +
    '</svg>';

  var GOOGLE_ICON_SM = GOOGLE_ICON_SVG.replace('width="18" height="18"', 'width="15" height="15"');

  var SETTINGS_CATEGORIES = [
    { id: 'profile', icon: '👤', key: 'settings.cat.profile' },
    { id: 'language', icon: '🌐', key: 'settings.cat.language' },
    { id: 'appearance', icon: '🎨', key: 'settings.cat.appearance' },
    { id: 'typography', icon: 'Aa', key: 'settings.cat.typography' },
    { id: 'writing', icon: '✍', key: 'settings.cat.writing' },
    { id: 'layout', icon: '▦', key: 'settings.cat.layout' },
    { id: 'accessibility', icon: '♿', key: 'settings.cat.accessibility' },
    { id: 'ai', icon: '✦', key: 'settings.cat.ai' },
    { id: 'account', icon: '🔒', key: 'settings.cat.account' },
    { id: 'about', icon: 'ⓘ', key: 'settings.cat.about' }
  ];

  var PRESET_AVATARS = [
    { id: 'ink-quill', label: 'Ink Nib', bg: '#1D4ED8', fg: '#FFFFFF', text: '✒' },
    { id: 'warm-paper', label: 'Archival', bg: '#B45309', fg: '#FFFFFF', text: 'W' },
    { id: 'forest-leaf', label: 'Botanical', bg: '#15803D', fg: '#FFFFFF', text: '✦' },
    { id: 'midnight-moon', label: 'Midnight', bg: '#1E293B', fg: '#E2E8F0', text: '☾' }
  ];

  function buildSvgAvatarDataUrl(preset) {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">' +
      '<rect width="128" height="128" rx="64" fill="' + preset.bg + '"/>' +
      '<text x="64" y="76" text-anchor="middle" font-family="Georgia,serif" font-size="54" fill="' + preset.fg + '">' + preset.text + '</text>' +
      '</svg>';
    return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
  }

  function resizeAvatarFileToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('Gagal membaca berkas gambar.')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('Berkas gambar tidak valid.')); };
        img.onload = function () {
          var size = 160;
          var canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          var ctx = canvas.getContext('2d');
          var minDim = Math.min(img.width, img.height);
          var sx = Math.max(0, (img.width - minDim) / 2);
          var sy = Math.max(0, (img.height - minDim) / 2);
          ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
          try {
            var out = canvas.toDataURL('image/webp', 0.84);
            if (!out || out.indexOf('data:image/webp') !== 0) {
              out = canvas.toDataURL('image/jpeg', 0.84);
            }
            resolve(out);
          } catch (e) {
            reject(e);
          }
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  var app = {
    doc: null,
    workspace: null,
    uiPrefs: null,
    currentView: 'dashboard',
    lastStudioView: 'dashboard',
    settingsTab: 'appearance',
    profileMenuOpen: false,
    topbarMoreOpen: false,
    systemDarkMql: null,
    cmdResults: [],
    cmdSelected: 0,
    cmdScope: 'all',
    loreNodeId: null,
    pendingAuthRetry: null,

    t(key, vars) {
      var lang = (this.uiPrefs && this.uiPrefs.uiLanguage) || 'id';
      return TWStudioMeta.t(key, vars, lang);
    },

    isEn() {
      return Boolean(this.uiPrefs && this.uiPrefs.uiLanguage === 'en');
    },

    async init() {
      this.uiPrefs = TWStorage.loadUiPrefs();
      this.initSystemColorSchemeWatcher();
      this.applyUiPrefs(this.uiPrefs);

      TWBibleView.init(this);
      TWCardsView.init(this);
      TWWriterView.init(this);
      this.bindGlobalUi();

      await TWStorage.detectMode();
      var aiEnabled = TWStorage.getServerMeta().experimentalAiEnabled !== false;
      if (aiEnabled) {
        if (window.TWAiControlCenter) TWAiControlCenter.init(this);
        if (window.TWAiAgentPanel) TWAiAgentPanel.init(this);
      } else {
        var writerNav = document.querySelector('.nav-item[data-view="writer"]');
        if (writerNav) {
          var plainWriterLabel = this.isEn() ? 'Writing Space' : 'Ruang Tulis';
          writerNav.title = plainWriterLabel;
          var lblNode = writerNav.querySelector('.nav-label');
          if (lblNode) lblNode.textContent = plainWriterLabel;
        }
      }
      if (window.TWRadialNav) TWRadialNav.init(this, this.uiPrefs);
      var redirectInfo = this.consumeAuthRedirectParams();
      this.refreshCloudAuthUi();

      var auth = TWStorage.getAuthState();
      if (auth.authRequired && !auth.unlocked) {
        this.showAuthGate(redirectInfo.errorMessage);
        if (redirectInfo.errorMessage) this.toast(redirectInfo.errorMessage);
        return;
      }

      await this.unlockAndLoadStudio(redirectInfo.welcomeMessage);
    },

    initSystemColorSchemeWatcher() {
      if (typeof window === 'undefined' || !window.matchMedia || this.systemDarkMql) return;
      this.systemDarkMql = window.matchMedia('(prefers-color-scheme: dark)');
      var onChange = function () {
        if (app.uiPrefs && app.uiPrefs.colorMode === 'system') {
          app.applyUiPrefs(app.uiPrefs);
          if (app.currentView === 'settings') app.renderSettingsView();
        }
      };
      if (this.systemDarkMql.addEventListener) {
        this.systemDarkMql.addEventListener('change', onChange);
      } else if (this.systemDarkMql.addListener) {
        this.systemDarkMql.addListener(onChange);
      }
    },

    isSystemDark() {
      return Boolean(this.systemDarkMql && this.systemDarkMql.matches);
    },

    consumeAuthRedirectParams() {
      var info = { welcomeMessage: '', errorMessage: '' };
      try {
        var params = new URLSearchParams(window.location.search);
        var loginStatus = params.get('auth_login');
        var authErr = params.get('auth_error');
        if (!loginStatus && !authErr) return info;

        params.delete('auth_login');
        params.delete('auth_error');
        var nextQs = params.toString();
        var cleanUrl = window.location.pathname + (nextQs ? '?' + nextQs : '') + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);

        var auth = TWStorage.getAuthState();
        var email = auth.user && auth.user.email ? auth.user.email : '';
        if (loginStatus === 'google' && auth.unlocked) {
          info.welcomeMessage = 'Berhasil masuk dengan Google' + (email ? ' (' + email + ')' : '') + '.';
        } else if (authErr) {
          var errMap = {
            unauthorized_email: 'Akun Google tersebut tidak terdaftar dalam GOOGLE_ALLOWED_EMAILS. Gunakan akun Gmail penulis yang terdaftar.',
            cancelled: 'Login Google dibatalkan.',
            google_not_configured: 'Google OAuth belum dikonfigurasi di server.',
            unverified_email: 'Email Google Anda belum terverifikasi oleh Google.',
            invalid_state: 'Sesi login Google kedaluwarsa atau tidak valid. Silakan coba lagi.',
            invalid_token: 'Token identitas Google tidak valid. Silakan coba lagi.',
            token_exchange_failed: 'Gagal menukar kode OAuth Google. Periksa konfigurasi Client ID, Secret & Redirect URI.',
            userinfo_failed: 'Gagal memverifikasi profil akun Google.',
            oauth_failed: 'Login Google gagal. Silakan coba lagi.'
          };
          info.errorMessage = errMap[authErr] || 'Gagal memverifikasi login Google.';
        }
      } catch (e) { /* abaikan */ }
      return info;
    },

    showAuthGate(alertMessage) {
      document.body.classList.add('auth-locked');
      var shell = document.getElementById('app-shell');
      if (shell) shell.classList.add('hidden');
      var gate = document.getElementById('auth-gate');
      if (gate) gate.classList.remove('hidden');

      var alertEl = document.getElementById('auth-gate-alert');
      if (alertEl) {
        if (alertMessage) {
          alertEl.textContent = alertMessage;
          alertEl.classList.remove('hidden');
        } else {
          alertEl.textContent = '';
          alertEl.classList.add('hidden');
        }
      }

      var auth = TWStorage.getAuthState();
      var googleSlot = document.getElementById('auth-gate-google-slot');
      if (googleSlot) {
        googleSlot.innerHTML = this.buildGoogleButtonHtml('Masuk dengan Google', auth.googleConfigured || !TWStorage.isCloudMode());
        if (TWStorage.isCloudMode() && !auth.googleConfigured) {
          googleSlot.innerHTML += '<div class="auth-callout" style="margin-top:10px;"><strong>Konfigurasi OAuth belum terbaca:</strong> Pastikan variabel <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>, dan <code>GOOGLE_ALLOWED_EMAILS</code> aktif pada deployment Worker production.</div>';
        }
      }

      var pinSlot = document.getElementById('auth-gate-pin-slot');
      if (pinSlot) {
        if (auth.pinConfigured) {
          pinSlot.innerHTML =
            '<div class="auth-or">atau Kunci / PIN cadangan</div>' +
            '<details class="auth-details">' +
              '<summary>🔑 Masuk dengan Kunci / PIN Penulis (Cadangan)</summary>' +
              '<form class="auth-form" id="gate-form-verify">' +
                '<div class="auth-field">' +
                  '<label for="gate-pin-verify">Kunci / PIN Penulis</label>' +
                  '<input id="gate-pin-verify" class="input" type="password" autocomplete="current-password" required />' +
                '</div>' +
                '<div class="auth-error" id="gate-pin-error"></div>' +
                '<button class="btn btn-primary" type="submit" id="gate-pin-submit">Buka Studio</button>' +
              '</form>' +
            '</details>';

          var gateForm = document.getElementById('gate-form-verify');
          var gateInp = document.getElementById('gate-pin-verify');
          var gateErr = document.getElementById('gate-pin-error');
          var gateBtn = document.getElementById('gate-pin-submit');
          if (gateForm) {
            gateForm.addEventListener('submit', async function (e) {
              e.preventDefault();
              var val = (gateInp.value || '').trim();
              if (!val) { gateErr.textContent = 'Masukkan Kunci / PIN Penulis.'; return; }
              gateErr.textContent = '';
              gateBtn.disabled = true;
              try {
                await TWStorage.verifyPin(val);
                await app.unlockAndLoadStudio('Kunci diterima! Studio berhasil dibuka.');
              } catch (err) {
                gateErr.textContent = err.message || 'Kunci / PIN salah.';
                gateBtn.disabled = false;
              }
            });
          }
        } else {
          pinSlot.innerHTML = '';
        }
      }
    },

    async unlockAndLoadStudio(welcomeToast) {
      this.setSavePill('saving', 'Memuat Studio…');
      try {
        var ws = await TWStorage.loadWorkspace();
        var md = await TWStorage.loadBible();
        this.workspace = ws;
        if (!this.workspace.settings) this.workspace.settings = {};

        /* Local-first UI preferences take precedence over legacy workspace settings */
        var localPrefs = TWStorage.loadUiPrefs();
        this.uiPrefs = localPrefs;
        this.applyUiPrefs(this.uiPrefs);

        this.doc = TWParser.parse(md);
        TWBibleView.invalidateCache();
      } catch (err) {
        if (err && err.code === 'AUTH_REQUIRED') {
          this.lockStudio(err.message || 'Sesi berakhir. Silakan Masuk dengan Google kembali.');
          return false;
        }
        throw err;
      }

      var gate = document.getElementById('auth-gate');
      if (gate) gate.classList.add('hidden');
      document.body.classList.remove('auth-locked');
      var shell = document.getElementById('app-shell');
      if (shell) shell.classList.remove('hidden');

      this.syncDynamicHeaderMeta();
      this.refreshCloudAuthUi();
      this.refreshProfileBadgeUi();
      this.refreshProgressBadges();
      this.applyLocale();
      this.switchView(this.currentView || 'dashboard');
      if (welcomeToast) this.toast(welcomeToast);
      return true;
    },

    lockStudio(alertMessage) {
      this.doc = null;
      this.workspace = null;
      this.cmdResults = [];
      this.loreNodeId = null;
      this.pendingAuthRetry = null;
      this.closeProfileMenu();
      this.closeTopbarMore();
      TWBibleView.invalidateCache();

      this.closeCmdPalette();
      this.closeAuthModal();
      if (window.TWAiControlCenter) TWAiControlCenter.close();
      if (window.TWRadialNav) TWRadialNav.close(false);
      TWCardsView.closeDrawer();
      var loreModal = document.getElementById('lore-modal');
      if (loreModal) loreModal.classList.add('hidden');

      ['view-dashboard', 'view-bible', 'view-audit', 'view-cards', 'view-writer', 'view-settings', 'cmd-results', 'lore-body', 'drawer-body'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.innerHTML = '';
      });

      this.refreshCloudAuthUi();
      this.showAuthGate(alertMessage || '');
    },

    applyTheme(theme) {
      var normalized = TWStudioMeta.normalizeTheme(theme);
      document.documentElement.setAttribute('data-theme', normalized);
      return normalized;
    },

    applyUiPrefs(prefs) {
      var p = TWStudioMeta.normalizeUiPrefs(prefs);
      this.uiPrefs = p;
      var rootEl = document.documentElement;
      var resolved = TWStudioMeta.resolveAppearanceTokens(p, this.isSystemDark());

      rootEl.setAttribute('lang', p.uiLanguage);
      rootEl.setAttribute('data-theme', resolved.effectiveMode === 'dark' ? 'dark-focus' : 'light-paper');
      rootEl.setAttribute('data-color-mode', p.colorMode);
      rootEl.setAttribute('data-effective-mode', resolved.effectiveMode);
      rootEl.setAttribute('data-preset', resolved.presetId);
      rootEl.setAttribute('data-custom-theme', resolved.isCustom ? 'true' : 'false');
      rootEl.setAttribute('data-ui-font', p.uiFont);
      rootEl.setAttribute('data-density', p.layoutDensity);
      rootEl.setAttribute('data-high-contrast', p.highContrast ? 'true' : 'false');
      rootEl.setAttribute('data-reduced-motion', p.reducedMotion ? 'true' : 'false');
      rootEl.setAttribute('data-touch-targets', p.comfortableTouchTargets ? 'comfortable' : 'standard');
      rootEl.setAttribute('data-reduced-glass', p.reducedGlass ? 'true' : 'false');
      rootEl.setAttribute('data-hide-radial-zen', p.hideRadialInZen ? 'true' : 'false');
      rootEl.setAttribute('data-manuscript-align', p.manuscriptAlign);
      rootEl.setAttribute('data-manuscript-indent', p.paragraphIndent);
      rootEl.setAttribute('data-toolbar-visibility', p.toolbarVisibility);
      rootEl.setAttribute('data-distraction-free', p.distractionFree ? 'true' : 'false');

      /* Apply centralized CSS custom properties */
      Object.keys(resolved.cssVars).forEach(function (varName) {
        rootEl.style.setProperty(varName, resolved.cssVars[varName]);
      });

      rootEl.style.setProperty('--font-ui', TWStudioMeta.getUiFontStack(p.uiFont));
      rootEl.style.setProperty('--font-manuscript', TWStudioMeta.getManuscriptFontStack(p.editorFont));
      rootEl.style.setProperty('--ui-scale', String((p.uiScale || 100) / 100));
      rootEl.style.setProperty('--manuscript-font-size', (p.fontSize || 18) + 'px');
      rootEl.style.setProperty('--manuscript-line-height', String(p.lineHeight || 1.85));
      rootEl.style.setProperty('--manuscript-para-spacing', (p.paragraphSpacing || 1.0) + 'em');
      rootEl.style.setProperty('--manuscript-letter-spacing', (p.letterSpacing || 0) + 'em');
      rootEl.style.setProperty('--manuscript-max-width', (p.manuscriptWidth || 720) + 'px');
      rootEl.style.setProperty('--manuscript-align', p.manuscriptAlign === 'justify' ? 'justify' : 'left');
      rootEl.style.setProperty('--manuscript-indent',
        p.paragraphIndent === 'classic' ? '2.2em' : (p.paragraphIndent === 'subtle' ? '1.45em' : '0em'));

      var aiW = p.aiPanelSize === 'compact' ? '320px' : (p.aiPanelSize === 'wide' ? '450px' : '375px');
      rootEl.style.setProperty('--ai-panel-width', aiW);

      var shell = document.getElementById('app-shell');
      if (shell) {
        shell.classList.toggle('rail-collapsed', Boolean(p.sidebarCollapsed));
      }

      if (window.TWRadialNav) {
        TWRadialNav.setSide(p.radialSide, false);
        TWRadialNav.setMode(p.mobileNavMode, false);
      }

      this.refreshProfileBadgeUi();
    },

    applyLocale() {
      var p = this.uiPrefs || TWStorage.loadUiPrefs();
      document.documentElement.setAttribute('lang', p.uiLanguage);

      var subEl = document.getElementById('brand-subtitle');
      if (subEl) subEl.textContent = this.t('app.subtitle');

      var cmdPh = document.getElementById('cmd-trigger-placeholder');
      if (cmdPh) cmdPh.textContent = this.t('topbar.searchPlaceholder');

      var cmdInput = document.getElementById('cmd-input');
      if (cmdInput) cmdInput.setAttribute('placeholder', this.t('cmd.placeholder'));

      var scopeMap = { all: 'cmd.all', cards: 'cmd.cards', sections: 'cmd.sections', content: 'cmd.content' };
      Object.keys(scopeMap).forEach(function (sc) {
        var el = document.getElementById('cmd-scope-' + sc);
        if (el) el.textContent = app.t(scopeMap[sc]);
      });

      var impLbl = document.getElementById('label-import-md');
      if (impLbl) impLbl.textContent = this.t('topbar.importMd');
      var expLbl = document.getElementById('label-export-md');
      if (expLbl) expLbl.textContent = this.t('topbar.exportMd');

      var railProgLbl = document.getElementById('rail-progress-label');
      if (railProgLbl) railProgLbl.textContent = this.t('nav.progressTitle');

      document.querySelectorAll('[data-i18n]').forEach(function (el) {
        var k = el.getAttribute('data-i18n');
        el.textContent = app.t(k);
      });

      if (window.TWRadialNav && typeof window.TWRadialNav.refreshLocale === 'function') {
        window.TWRadialNav.refreshLocale();
      }
      this.syncDynamicHeaderMeta();
      this.refreshCloudAuthUi();
      this.refreshProgressBadges();
      this.refreshProfileBadgeUi();
    },

    updateUiPref(key, value, opts) {
      var options = opts || {};
      var next = Object.assign({}, this.uiPrefs || TWStorage.loadUiPrefs());
      if (key === 'profile' && value && typeof value === 'object') {
        next.profile = Object.assign({}, next.profile || {}, value);
      } else if (key === 'customTheme' && value && typeof value === 'object') {
        next.customTheme = Object.assign({}, next.customTheme || {}, value);
      } else {
        next[key] = value;
      }

      var saved = TWStorage.saveUiPrefs(next);
      this.applyUiPrefs(saved);

      if (key === 'uiLanguage') {
        this.applyLocale();
      }
      if (key === 'focusMode' && window.TWWriterView && typeof TWWriterView.setZenMode === 'function') {
        if (this.currentView === 'writer') TWWriterView.setZenMode(Boolean(value));
      }
      if (key === 'reducedMotion' && window.TWRadialNav) {
        TWRadialNav.refreshLayout();
      }

      /* Keep workspace mirror for editor typography compatibility */
      if (this.workspace && (key === 'editorFont' || key === 'fontSize' || key === 'lineHeight')) {
        if (!this.workspace.settings) this.workspace.settings = {};
        this.workspace.settings[key] = saved[key];
        this.saveWorkspace();
      }

      if (!options.skipRerender) {
        if (this.currentView === 'settings') {
          this.renderSettingsView(options.preserveFocusId);
        } else if (this.currentView === 'writer' && this.doc) {
          TWWriterView.render();
        } else if (this.currentView === 'cards' && this.doc && (key === 'expandableFilters' || key === 'uiLanguage' || key === 'layoutDensity')) {
          TWCardsView.render();
        } else if (this.currentView === 'dashboard' && this.doc && (key === 'uiLanguage' || key === 'layoutDensity')) {
          this.renderDashboard();
        } else if ((this.currentView === 'bible' || this.currentView === 'audit') && this.doc && key === 'uiLanguage') {
          this.renderCurrentView();
        }
      }
      if (window.TWAiAgentPanel && typeof TWAiAgentPanel.refreshPreferences === 'function' && this.currentView === 'writer') {
        TWAiAgentPanel.refreshPreferences();
      }
    },

    resetAllUiPrefs() {
      var reset = TWStorage.resetUiPrefs();
      this.applyUiPrefs(reset);
      this.applyLocale();
      if (this.currentView === 'settings') this.renderSettingsView();
      else this.renderCurrentView();
      this.toast(this.t('settings.resetSuccess'));
    },

    openSettings(tabId) {
      if (tabId) this.settingsTab = tabId;
      this.closeProfileMenu();
      this.closeTopbarMore();
      this.switchView('settings');
    },

    openDisplayModal() {
      this.openSettings('appearance');
    },

    closeDisplayModal() {
      /* Legacy compatibility no-op */
    },

    syncDynamicHeaderMeta() {
      if (!this.doc) return;
      var canon = TWStudioMeta.extractCanonVersion(this.doc);
      var badge = document.getElementById('canon-edition-badge');
      if (badge) {
        badge.textContent = canon.isAvailable
          ? (canon.version + ' · ' + canon.status)
          : ('KANON · ' + canon.status);
      }
      var appTitle = this.isEn() ? 'THE WORLD — Novel Writing Studio' : 'THE WORLD — Studio Penulisan Novel';
      document.title = appTitle + (canon.isAvailable ? ' (' + canon.version + ')' : '');

      var cpEl = document.getElementById('rail-canon-checkpoint');
      if (cpEl) cpEl.textContent = canon.checkpointCode || (canon.version || 'KANON');

      var volEl = document.getElementById('badge-volumes');
      if (volEl) volEl.textContent = (this.doc.stats.volumes || 0) + ' Vol';

      var arcEl = document.getElementById('rail-arcs-meta');
      if (arcEl) {
        arcEl.textContent = this.doc.cards.length + ' ' + this.t('nav.chapters') + ' · ' + (this.doc.arcs ? this.doc.arcs.length : 0) + ' ' + this.t('nav.arcs');
      }
    },

    setSavePill(mode, text) {
      var pill = document.getElementById('save-status-pill');
      var txt = document.getElementById('save-status-text');
      if (!pill || !txt) return;
      pill.classList.remove('saving', 'local', 'locked');
      if (mode === 'saving' || mode === 'local' || mode === 'locked') pill.classList.add(mode);
      txt.textContent = text;
    },

    getEffectiveProfile() {
      var prefs = this.uiPrefs || TWStorage.loadUiPrefs();
      var prof = (prefs && prefs.profile) || {};
      var auth = TWStorage.getAuthState();
      var fallbackName = (auth.user && (auth.user.name || auth.user.email)) || prof.displayName || 'Penulis The World';
      var picture = prof.picture || (auth.user && auth.user.picture) || '';
      return {
        displayName: prof.displayName && prof.displayName !== TWStudioMeta.DEFAULT_PROFILE.displayName
          ? prof.displayName
          : fallbackName,
        bio: prof.bio || TWStudioMeta.DEFAULT_PROFILE.bio,
        picture: picture
      };
    },

    renderAvatarHtml(userOrProfile, size) {
      var isLg = size === 'lg';
      var clsImg = isLg ? 'auth-avatar-lg' : 'auth-avatar-sm';
      var clsFallback = isLg ? 'auth-avatar-fallback-lg' : 'auth-avatar-fallback-sm';
      var name = (userOrProfile && (userOrProfile.displayName || userOrProfile.name || userOrProfile.email)) || 'P';
      var initial = name.trim().charAt(0).toUpperCase() || 'P';
      var pic = userOrProfile && userOrProfile.picture;
      if (typeof pic === 'string' && (pic.indexOf('https://') === 0 || pic.indexOf('data:image/') === 0)) {
        return '<img class="' + clsImg + '" src="' + TWBibleView.esc(pic) + '" alt="" referrerpolicy="no-referrer" />';
      }
      return '<span class="' + clsFallback + '">' + TWBibleView.esc(initial) + '</span>';
    },

    refreshProfileBadgeUi() {
      var avatarSlot = document.getElementById('topbar-profile-avatar');
      var nameEl = document.getElementById('topbar-profile-name');
      var prof = this.getEffectiveProfile();
      if (avatarSlot) avatarSlot.innerHTML = this.renderAvatarHtml(prof, 'sm');
      if (nameEl) {
        var shortName = prof.displayName.split(/\s+/)[0] || prof.displayName;
        if (shortName.length > 16) shortName = shortName.slice(0, 15) + '…';
        nameEl.textContent = shortName;
      }
      if (this.profileMenuOpen) this.renderProfilePopover();
    },

    toggleProfileMenu() {
      this.profileMenuOpen = !this.profileMenuOpen;
      if (this.profileMenuOpen) this.closeTopbarMore();
      var pop = document.getElementById('profile-menu-popover');
      var btn = document.getElementById('btn-profile-menu');
      if (this.profileMenuOpen) {
        this.renderProfilePopover();
        if (pop) pop.classList.remove('hidden');
        if (btn) btn.setAttribute('aria-expanded', 'true');
      } else {
        if (pop) pop.classList.add('hidden');
        if (btn) btn.setAttribute('aria-expanded', 'false');
      }
    },

    closeProfileMenu() {
      this.profileMenuOpen = false;
      var pop = document.getElementById('profile-menu-popover');
      var btn = document.getElementById('btn-profile-menu');
      if (pop) pop.classList.add('hidden');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    },

    closeTopbarMore() {
      this.topbarMoreOpen = false;
      var pop = document.getElementById('topbar-more-popover');
      var btn = document.getElementById('btn-topbar-more');
      if (pop) pop.classList.add('hidden');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    },

    renderProfilePopover() {
      var pop = document.getElementById('profile-menu-popover');
      if (!pop) return;
      var p = this.uiPrefs || TWStorage.loadUiPrefs();
      var prof = this.getEffectiveProfile();
      var auth = TWStorage.getAuthState();
      var en = this.isEn();

      pop.innerHTML =
        '<div class="profile-pop-head">' +
          this.renderAvatarHtml(prof, 'lg') +
          '<div class="profile-pop-info">' +
            '<div class="profile-pop-name">' + TWBibleView.esc(prof.displayName) + '</div>' +
            '<div class="profile-pop-bio">' + TWBibleView.esc(prof.bio) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="profile-pop-quick">' +
          '<div class="profile-quick-row">' +
            '<span>' + TWBibleView.esc(this.t('profile.quickTheme')) + '</span>' +
            '<div class="seg-mini">' +
              '<button type="button" class="seg-mini-btn' + (p.colorMode === 'light' ? ' active' : '') + '" data-pop-mode="light">' + (en ? 'Light' : 'Terang') + '</button>' +
              '<button type="button" class="seg-mini-btn' + (p.colorMode === 'dark' ? ' active' : '') + '" data-pop-mode="dark">' + (en ? 'Dark' : 'Gelap') + '</button>' +
              '<button type="button" class="seg-mini-btn' + (p.colorMode === 'system' ? ' active' : '') + '" data-pop-mode="system">' + (en ? 'System' : 'Sistem') + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="profile-quick-row">' +
            '<span>' + TWBibleView.esc(this.t('profile.quickLang')) + '</span>' +
            '<div class="seg-mini">' +
              '<button type="button" class="seg-mini-btn' + (p.uiLanguage === 'id' ? ' active' : '') + '" data-pop-lang="id">ID</button>' +
              '<button type="button" class="seg-mini-btn' + (p.uiLanguage === 'en' ? ' active' : '') + '" data-pop-lang="en">EN</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="popover-divider"></div>' +
        '<button type="button" class="popover-item" data-pop-settings="profile">👤 ' + TWBibleView.esc(this.t('profile.openSettings')) + '</button>' +
        '<button type="button" class="popover-item" data-pop-settings="appearance">🎨 ' + TWBibleView.esc(this.t('profile.appearance')) + '</button>' +
        '<button type="button" class="popover-item" data-pop-settings="typography">Aa ' + TWBibleView.esc(this.t('profile.typography')) + '</button>' +
        '<button type="button" class="popover-item" data-pop-settings="account">🔒 ' + TWBibleView.esc(this.t('profile.account')) + '</button>' +
        (auth.unlocked && auth.user
          ? '<div class="popover-divider"></div><button type="button" class="popover-item popover-danger" id="pop-logout-btn">↩ ' + TWBibleView.esc(this.t('profile.logout')) + '</button>'
          : '');

      pop.querySelectorAll('[data-pop-mode]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          app.updateUiPref('colorMode', btn.getAttribute('data-pop-mode'));
          app.renderProfilePopover();
        });
      });
      pop.querySelectorAll('[data-pop-lang]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          app.updateUiPref('uiLanguage', btn.getAttribute('data-pop-lang'));
          app.renderProfilePopover();
        });
      });
      pop.querySelectorAll('[data-pop-settings]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          app.openSettings(btn.getAttribute('data-pop-settings'));
        });
      });
      var logoutBtn = pop.querySelector('#pop-logout-btn');
      if (logoutBtn) {
        logoutBtn.addEventListener('click', async function () {
          app.closeProfileMenu();
          try {
            await TWStorage.logoutGoogle();
            var curAuth = TWStorage.getAuthState();
            if (curAuth.authRequired && !curAuth.unlocked) app.lockStudio('');
            else app.refreshCloudAuthUi();
            app.toast(en ? 'Signed out.' : 'Anda telah keluar dari Studio.');
          } catch (err) {
            app.toast(err.message || 'Gagal keluar.');
          }
        });
      }
    },

    refreshCloudAuthUi() {
      var btn = document.getElementById('btn-cloud-auth');
      var auth = TWStorage.getAuthState();
      var showAuthBtn = TWStorage.isCloudMode() || auth.authRequired || auth.googleConfigured || !!auth.user;

      if (TWStorage.isCloudMode() || auth.authRequired) {
        if (auth.unlocked) {
          this.setSavePill('disk', this.t('status.cloudSynced'));
        } else {
          this.setSavePill('locked', this.t('status.locked'));
        }
      } else {
        this.setSavePill(
          TWStorage.isDiskMode() ? 'disk' : 'local',
          TWStorage.isDiskMode() ? this.t('status.diskSaved') : this.t('status.localSaved')
        );
      }

      if (!btn) return;
      if (!showAuthBtn || (auth.unlocked && document.getElementById('btn-profile-menu'))) {
        /* When unlocked, profile menu handles account access cleanly; keep btn-cloud-auth when locked */
        if (auth.unlocked) btn.classList.add('hidden');
        else if (!showAuthBtn) btn.classList.add('hidden');
        else btn.classList.remove('hidden');
      }
      if (!auth.unlocked && showAuthBtn) {
        btn.classList.remove('hidden', 'btn-cloud-setup', 'btn-cloud-unlocked');
        btn.innerHTML = GOOGLE_ICON_SM + '<span>' + TWBibleView.esc(this.t('profile.loginGoogle')) + '</span>';
        btn.classList.add('btn-cloud-locked');
      }
      this.refreshProfileBadgeUi();
    },

    handleCloudAuthError(err, retryFn, customMsg) {
      this.refreshCloudAuthUi();
      if (!err || err.code !== 'AUTH_REQUIRED') return false;
      var msg = customMsg || err.message || 'Sesi berakhir. Silakan Masuk dengan Google kembali.';
      if (retryFn) this.pendingAuthRetry = retryFn;
      this.lockStudio(msg);
      this.toast(msg);
      return true;
    },

    closeAuthModal() {
      var modal = document.getElementById('auth-modal');
      if (modal) modal.classList.add('hidden');
    },

    buildGoogleButtonHtml(label, enabled) {
      if (enabled) {
        return '<a class="btn-google" href="' + TWStorage.getGoogleLoginUrl() + '">' +
          GOOGLE_ICON_SVG + '<span>' + TWBibleView.esc(label) + '</span>' +
        '</a>';
      }
      return '<button class="btn-google disabled" type="button" disabled>' +
        GOOGLE_ICON_SVG + '<span>' + TWBibleView.esc(label) + ' (Belum Dikonfigurasi)</span>' +
      '</button>';
    },

    buildUserCardHtml(user) {
      return '<div class="auth-user-card">' +
        this.renderAvatarHtml(user, 'lg') +
        '<div class="auth-user-meta">' +
          '<div class="auth-user-name">' + TWBibleView.esc(user.name || 'Penulis Google') + '</div>' +
          '<div class="auth-user-email">' + TWBibleView.esc(user.email || '') + '</div>' +
        '</div>' +
        '<span class="auth-role-badge writer">PENULIS</span>' +
      '</div>';
    },

    buildBackupPinFormHtml(auth, isOpenByDefault) {
      var openAttr = isOpenByDefault ? ' open' : '';
      if (!auth.pinConfigured) {
        if (!auth.unlocked) return '';
        return '<details class="auth-details"' + openAttr + '>' +
          '<summary>🔑 Atur Kunci / PIN Penulis (Cadangan)</summary>' +
          '<form class="auth-form" id="auth-form-setup">' +
            '<div class="auth-field">' +
              '<label for="auth-pin-1">Kunci / PIN Baru (minimal 4 karakter)</label>' +
              '<input id="auth-pin-1" class="input" type="password" minlength="4" autocomplete="new-password" required />' +
            '</div>' +
            '<div class="auth-field">' +
              '<label for="auth-pin-2">Konfirmasi Kunci / PIN</label>' +
              '<input id="auth-pin-2" class="input" type="password" minlength="4" autocomplete="new-password" required />' +
            '</div>' +
            '<div class="auth-error" id="auth-error"></div>' +
            '<button class="btn btn-primary" type="submit" id="auth-submit-btn">Simpan Kunci Cadangan</button>' +
          '</form>' +
        '</details>';
      }

      if (!auth.unlocked) {
        return '<details class="auth-details"' + openAttr + '>' +
          '<summary>🔑 Masuk dengan Kunci / PIN Penulis (Cadangan)</summary>' +
          '<form class="auth-form" id="auth-form-verify">' +
            '<div class="auth-field">' +
              '<label for="auth-pin-verify">Kunci / PIN Penulis</label>' +
              '<input id="auth-pin-verify" class="input" type="password" autocomplete="current-password" required />' +
            '</div>' +
            '<div class="auth-error" id="auth-error"></div>' +
            '<button class="btn btn-primary" type="submit" id="auth-submit-btn">Buka Studio</button>' +
          '</form>' +
        '</details>';
      }

      var oldPinLabel = auth.authMethod === 'google'
        ? 'Kunci Lama (opsional saat masuk Google)'
        : 'Kunci Lama';
      var oldPinRequired = auth.authMethod === 'google' ? '' : ' required';
      return '<details class="auth-details">' +
        '<summary>🔑 Ubah Kunci / PIN Cadangan</summary>' +
        '<form class="auth-form" id="auth-form-change">' +
          '<div class="auth-field">' +
            '<label for="auth-pin-old">' + oldPinLabel + '</label>' +
            '<input id="auth-pin-old" class="input" type="password" autocomplete="current-password"' + oldPinRequired + ' />' +
          '</div>' +
          '<div class="auth-field">' +
            '<label for="auth-pin-new">Kunci Baru (minimal 4 karakter)</label>' +
            '<input id="auth-pin-new" class="input" type="password" minlength="4" autocomplete="new-password" required />' +
          '</div>' +
          '<div class="auth-field">' +
            '<label for="auth-pin-confirm">Konfirmasi Kunci Baru</label>' +
            '<input id="auth-pin-confirm" class="input" type="password" minlength="4" autocomplete="new-password" required />' +
          '</div>' +
          '<div class="auth-error" id="auth-error"></div>' +
          '<button class="btn btn-emerald" type="submit" id="auth-submit-btn">Perbarui Kunci Cadangan</button>' +
        '</form>' +
      '</details>';
    },

    openAuthModal(onUnlocked) {
      if (typeof onUnlocked === 'function') this.pendingAuthRetry = onUnlocked;
      var modal = document.getElementById('auth-modal');
      var titleEl = document.getElementById('auth-title');
      var badgeEl = document.getElementById('auth-badge');
      var bodyEl = document.getElementById('auth-body');
      if (!modal || !titleEl || !bodyEl) return;

      var auth = TWStorage.getAuthState();
      var html = '';

      if (auth.unlocked) {
        if (badgeEl) badgeEl.textContent = auth.authMethod === 'google' ? 'GOOGLE AKTIF' : 'SESI AKTIF';
        titleEl.textContent = 'Akun & Akses Penulis';

        if (auth.user) {
          html += this.buildUserCardHtml(auth.user);
          html += '<p class="auth-note">Sesi privat penulis aktif. Seluruh Story Bible, kartu kanon, dan draf bab tersinkron secara aman ke Cloud.</p>';
          html += '<div class="auth-actions-row">' +
            (auth.googleConfigured ? '<a class="btn btn-ghost" href="' + TWStorage.getGoogleLoginUrl() + '">Ganti Akun Google</a>' : '') +
            '<button class="btn btn-rose" type="button" id="auth-google-logout-btn">Keluar dari Studio</button>' +
          '</div>';
        } else {
          html += '<p class="auth-note">Peramban ini aktif menggunakan <strong>' + (TWStorage.isCloudMode() ? 'Kunci / PIN Penulis' : 'Mode Studio Lokal') + '</strong>.</p>';
          if (auth.googleConfigured) {
            html += this.buildGoogleButtonHtml('Masuk dengan Google', true);
          }
          if (TWStorage.isCloudMode() || auth.authRequired) {
            html += '<button class="btn btn-rose" type="button" id="auth-lock-btn">Kunci &amp; Keluar dari Studio</button>';
          }
        }

        if (TWStorage.isCloudMode() || auth.googleConfigured) {
          html += '<div class="auth-section" id="auth-owners-section">' +
            '<div class="auth-section-title"><span>Daftar Email Penulis (Whitelist Gmail)</span><span class="mono section-sub" id="auth-owners-count">…</span></div>' +
            '<div class="auth-owner-list" id="auth-owner-list"><p class="section-sub">Memuat daftar email…</p></div>' +
            '<form class="auth-owner-add" id="auth-owner-add-form">' +
              '<input id="auth-owner-email-input" class="input" type="email" placeholder="nama@gmail.com" required />' +
              '<button class="btn btn-primary btn-sm" type="submit" id="auth-owner-add-btn">Tambah</button>' +
            '</form>' +
            '<div class="auth-error" id="auth-owner-error"></div>' +
          '</div>';
        }

        if (TWStorage.isCloudMode()) {
          html += this.buildBackupPinFormHtml(auth, false);
        }
      } else {
        if (badgeEl) badgeEl.textContent = 'AKSES PRIVAT';
        titleEl.textContent = 'Masuk dengan Google';
        html += '<p class="auth-note">Masuk menggunakan akun <strong>Google / Gmail</strong> yang terdaftar untuk membuka dan menyunting Story Bible.</p>';
        html += this.buildGoogleButtonHtml('Masuk dengan Google', auth.googleConfigured);
        if (TWStorage.isCloudMode() && auth.pinConfigured) {
          html += '<div class="auth-or">atau Kunci / PIN cadangan</div>';
          html += this.buildBackupPinFormHtml(auth, !auth.googleConfigured);
        }
      }

      bodyEl.innerHTML = html;
      modal.classList.remove('hidden');
      this.bindAuthModalHandlers();
      if (auth.unlocked && document.getElementById('auth-owner-list')) {
        this.loadAuthOwnersUi();
      }
    },

    async loadAuthOwnersUi() {
      var listEl = document.getElementById('auth-owner-list');
      var countEl = document.getElementById('auth-owners-count');
      var errEl = document.getElementById('auth-owner-error');
      if (!listEl) return;
      try {
        var data = await TWStorage.getAuthOwners();
        var envEmails = data.envEmails || [];
        var kvEmails = data.kvEmails || [];
        var seen = {};
        var rows = [];
        envEmails.forEach(function (em) { seen[em] = true; rows.push({ email: em, source: 'env' }); });
        kvEmails.forEach(function (em) {
          if (!seen[em]) { seen[em] = true; rows.push({ email: em, source: 'kv' }); }
        });
        if (countEl) countEl.textContent = rows.length + ' email';
        if (!rows.length) {
          listEl.innerHTML = '<p class="section-sub">Belum ada email penulis terdaftar.</p>';
          return;
        }
        listEl.innerHTML = rows.map(function (r) {
          var right = r.source === 'env'
            ? '<span class="auth-owner-tag">ENV</span>'
            : '<button class="icon-btn" type="button" style="width:26px;height:26px;font-size:11px;" data-remove-owner="' + TWBibleView.esc(r.email) + '">✕</button>';
          return '<div class="auth-owner-row"><span class="auth-owner-email">' + TWBibleView.esc(r.email) + '</span>' + right + '</div>';
        }).join('');

        listEl.querySelectorAll('[data-remove-owner]').forEach(function (rmBtn) {
          rmBtn.addEventListener('click', async function () {
            var targetEmail = rmBtn.getAttribute('data-remove-owner');
            if (errEl) errEl.textContent = '';
            rmBtn.disabled = true;
            try {
              await TWStorage.removeAuthOwner(targetEmail);
              var curAuth = TWStorage.getAuthState();
              if (curAuth.authRequired && !curAuth.unlocked) {
                app.lockStudio('Sesi berakhir karena email dihapus dari daftar penulis.');
                return;
              }
              app.refreshCloudAuthUi();
              app.toast('Email ' + targetEmail + ' dihapus.');
              await app.loadAuthOwnersUi();
            } catch (err) {
              if (errEl) errEl.textContent = err.message || 'Gagal menghapus email.';
              rmBtn.disabled = false;
            }
          });
        });
      } catch (err) {
        listEl.innerHTML = '<p class="section-sub">' + TWBibleView.esc(err.message || 'Gagal memuat daftar email.') + '</p>';
      }
    },

    bindAuthModalHandlers() {
      var errEl = document.getElementById('auth-error');
      var submitBtn = document.getElementById('auth-submit-btn');
      var finishUnlock = async function (toastText) {
        app.closeAuthModal();
        if (!app.doc) {
          await app.unlockAndLoadStudio(toastText);
        } else {
          app.refreshCloudAuthUi();
          app.toast(toastText);
        }
        if (typeof app.pendingAuthRetry === 'function') {
          var retry = app.pendingAuthRetry;
          app.pendingAuthRetry = null;
          await retry();
        }
      };

      var googleLogoutBtn = document.getElementById('auth-google-logout-btn');
      if (googleLogoutBtn) {
        googleLogoutBtn.addEventListener('click', async function () {
          googleLogoutBtn.disabled = true;
          app.pendingAuthRetry = null;
          try {
            await TWStorage.logoutGoogle();
            app.closeAuthModal();
            var curAuth = TWStorage.getAuthState();
            if (curAuth.authRequired && !curAuth.unlocked) app.lockStudio('');
            else app.refreshCloudAuthUi();
            app.toast('Anda telah keluar dari Studio.');
          } catch (err) {
            app.toast(err.message || 'Gagal keluar dari akun Google.');
            googleLogoutBtn.disabled = false;
          }
        });
      }

      var addOwnerForm = document.getElementById('auth-owner-add-form');
      if (addOwnerForm) {
        var emailInp = document.getElementById('auth-owner-email-input');
        var addBtn = document.getElementById('auth-owner-add-btn');
        var ownerErr = document.getElementById('auth-owner-error');
        addOwnerForm.addEventListener('submit', async function (e) {
          e.preventDefault();
          var em = (emailInp.value || '').trim().toLowerCase();
          if (!em) return;
          if (ownerErr) ownerErr.textContent = '';
          addBtn.disabled = true;
          try {
            await TWStorage.addAuthOwner(em);
            emailInp.value = '';
            app.refreshCloudAuthUi();
            app.toast('Email ' + em + ' ditambahkan.');
            await app.loadAuthOwnersUi();
          } catch (err) {
            if (ownerErr) ownerErr.textContent = err.message || 'Gagal menambahkan email.';
          } finally {
            addBtn.disabled = false;
          }
        });
      }

      var setupForm = document.getElementById('auth-form-setup');
      if (setupForm) {
        var p1 = document.getElementById('auth-pin-1');
        var p2 = document.getElementById('auth-pin-2');
        setupForm.addEventListener('submit', async function (e) {
          e.preventDefault();
          var v1 = (p1.value || '').trim();
          var v2 = (p2.value || '').trim();
          if (v1.length < 4) { errEl.textContent = 'Kunci / PIN minimal 4 karakter.'; return; }
          if (v1 !== v2) { errEl.textContent = 'Konfirmasi Kunci / PIN tidak cocok.'; return; }
          errEl.textContent = '';
          submitBtn.disabled = true;
          try {
            await TWStorage.setupPin(v1);
            await finishUnlock('Kunci Penulis cadangan disimpan.');
          } catch (err) {
            errEl.textContent = err.message || 'Gagal mengatur Kunci Penulis.';
            submitBtn.disabled = false;
          }
        });
      }

      var verifyForm = document.getElementById('auth-form-verify');
      if (verifyForm) {
        var pv = document.getElementById('auth-pin-verify');
        verifyForm.addEventListener('submit', async function (e) {
          e.preventDefault();
          var val = (pv.value || '').trim();
          if (!val) { errEl.textContent = 'Masukkan Kunci / PIN Penulis.'; return; }
          errEl.textContent = '';
          submitBtn.disabled = true;
          try {
            await TWStorage.verifyPin(val);
            await finishUnlock('Kunci diterima! Studio berhasil dibuka.');
          } catch (err) {
            errEl.textContent = err.message || 'Kunci / PIN salah.';
            submitBtn.disabled = false;
          }
        });
      }

      var lockBtn = document.getElementById('auth-lock-btn');
      if (lockBtn) {
        lockBtn.addEventListener('click', async function () {
          lockBtn.disabled = true;
          app.pendingAuthRetry = null;
          await TWStorage.clearPin();
          app.closeAuthModal();
          var curAuth = TWStorage.getAuthState();
          if (curAuth.authRequired && !curAuth.unlocked) app.lockStudio('');
          else app.refreshCloudAuthUi();
          app.toast('Sesi Studio telah dikunci.');
        });
      }

      var changeForm = document.getElementById('auth-form-change');
      if (changeForm) {
        var po = document.getElementById('auth-pin-old');
        var pn = document.getElementById('auth-pin-new');
        var pc = document.getElementById('auth-pin-confirm');
        changeForm.addEventListener('submit', async function (e) {
          e.preventDefault();
          var auth = TWStorage.getAuthState();
          var vo = (po.value || '').trim();
          var vn = (pn.value || '').trim();
          var vc = (pc.value || '').trim();
          if (!vo && auth.authMethod !== 'google') { errEl.textContent = 'Masukkan Kunci Lama.'; return; }
          if (vn.length < 4) { errEl.textContent = 'Kunci Baru minimal 4 karakter.'; return; }
          if (vn !== vc) { errEl.textContent = 'Konfirmasi Kunci Baru tidak cocok.'; return; }
          errEl.textContent = '';
          submitBtn.disabled = true;
          try {
            await TWStorage.changePin(vo, vn);
            app.refreshCloudAuthUi();
            app.closeAuthModal();
            app.toast('Kunci Penulis cadangan diperbarui.');
          } catch (err) {
            errEl.textContent = err.message || 'Gagal memperbarui Kunci Penulis.';
            submitBtn.disabled = false;
          }
        });
      }
    },

    toast(msg) {
      var box = document.getElementById('toast-container');
      if (!box) return;
      var el = document.createElement('div');
      el.className = 'toast';
      el.textContent = msg;
      box.appendChild(el);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3400);
    },

    async saveWorkspace() {
      try {
        await TWStorage.saveWorkspace(this.workspace);
      } catch (err) {
        if (this.handleCloudAuthError(err, function () { app.saveWorkspace(); })) {
          this.refreshProgressBadges();
          return false;
        }
        this.toast(err.message || 'Gagal menyimpan ruang kerja.');
        return false;
      }
      this.refreshProgressBadges();
      return true;
    },

    async persistBible(msg, serializeOpts) {
      this.setSavePill('saving', this.t('status.saving'));
      var md = TWParser.serialize(this.doc, serializeOpts || {});
      try {
        await TWStorage.saveBible(md);
      } catch (err) {
        if (this.handleCloudAuthError(err, function () { app.persistBible(msg, serializeOpts); })) {
          this.refreshProgressBadges();
          return false;
        }
        this.refreshCloudAuthUi();
        this.toast(err.message || 'Gagal menyimpan Story Bible.');
        return false;
      }
      this.refreshProgressBadges();
      this.refreshCloudAuthUi();
      if (msg) this.toast(msg);
      return true;
    },

    async replaceBibleMarkdown(md, msg) {
      this.setSavePill('saving', this.t('status.saving'));
      this.doc = TWParser.parse(md);
      TWBibleView.invalidateCache();
      try {
        await TWStorage.saveBible(md);
      } catch (err) {
        if (this.handleCloudAuthError(err, function () { app.persistBible(msg); })) {
          this.refreshProgressBadges();
          this.renderCurrentView();
          return false;
        }
        this.refreshCloudAuthUi();
        this.toast(err.message || 'Gagal memperbarui Story Bible.');
        return false;
      }
      this.syncDynamicHeaderMeta();
      this.refreshProgressBadges();
      this.refreshCloudAuthUi();
      if (msg) this.toast(msg);
      this.renderCurrentView();
      return true;
    },

    refreshProgressBadges() {
      var doc = this.doc;
      if (!doc) return;
      var badgeIss = document.getElementById('badge-issues');
      if (badgeIss) badgeIss.textContent = String((doc.issues || []).length);
      var badgeCards = document.getElementById('badge-cards');
      if (badgeCards) badgeCards.textContent = String(doc.cards.length);
      var badgeCh = document.getElementById('badge-active-ch');
      if (badgeCh) badgeCh.textContent = this.workspace.lastChapter || 'N001';

      var meta = this.workspace.chapterMeta || {};
      var done = 0;
      Object.keys(meta).forEach(function (k) {
        if (meta[k] && (meta[k].status === 'draf' || meta[k].status === 'revisi' || meta[k].status === 'lulus')) done++;
      });
      var total = doc.cards.length || 550;
      var pct = Math.min(100, Math.round((done / total) * 100));
      var rpText = document.getElementById('rail-progress-text');
      var rpBar = document.getElementById('rail-progress-bar');
      if (rpText) rpText.textContent = done + ' / ' + total;
      if (rpBar) rpBar.style.width = pct + '%';
    },

    pushRecentChapter(id) {
      var list = this.workspace.recentChapters || [];
      list = [id].concat(list.filter(function (x) { return x !== id; })).slice(0, 8);
      this.workspace.recentChapters = list;
    },

    setChapterStatus(id, status) {
      if (!this.workspace.chapterMeta) this.workspace.chapterMeta = {};
      var cur = this.workspace.chapterMeta[id] || { wordCount: 0, gates: {} };
      cur.status = status;
      cur.updatedAt = new Date().toISOString();
      this.workspace.chapterMeta[id] = cur;
      this.saveWorkspace();
      this.toast('Status ' + id + ' → ' + TWCardsView.getStatusInfo(status).label);
    },

    togglePin(nodeId) {
      if (!this.workspace.pinnedRefs) this.workspace.pinnedRefs = [];
      var idx = this.workspace.pinnedRefs.indexOf(nodeId);
      if (idx === -1) {
        this.workspace.pinnedRefs.push(nodeId);
        this.toast(this.isEn() ? 'Pinned to Writing Space.' : 'Bagian disematkan ke Ruang Tulis.');
      } else {
        this.workspace.pinnedRefs.splice(idx, 1);
        this.toast(this.isEn() ? 'Unpinned.' : 'Sematkan bagian dilepas.');
      }
      this.saveWorkspace();
    },

    switchView(viewName) {
      if (viewName !== 'settings') this.lastStudioView = viewName;
      this.currentView = viewName;
      if (viewName !== 'writer' && window.TWAiAgentPanel && window.TWAiAgentPanel.onLeaveWriter) {
        window.TWAiAgentPanel.onLeaveWriter();
      }
      document.querySelectorAll('.nav-item[data-view]').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-view') === viewName);
      });
      var railSettings = document.getElementById('rail-open-settings');
      if (railSettings) railSettings.classList.toggle('active', viewName === 'settings');

      document.querySelectorAll('.view').forEach(function (v) {
        v.classList.toggle('active', v.id === 'view-' + viewName);
      });
      if (window.TWRadialNav && viewName !== 'settings') TWRadialNav.setActiveView(viewName);
      if (viewName !== 'writer') {
        var shell = document.getElementById('app-shell');
        if (shell) shell.classList.remove('zen-mode');
        document.body.classList.remove('zen-active');
      }
      this.renderCurrentView();
    },

    renderCurrentView() {
      if (this.currentView === 'settings') {
        this.renderSettingsView();
        return;
      }
      if (!this.doc) return;
      if (this.currentView === 'dashboard') this.renderDashboard();
      else if (this.currentView === 'bible') TWBibleView.renderBible();
      else if (this.currentView === 'audit') TWBibleView.renderAudit();
      else if (this.currentView === 'cards') TWCardsView.render();
      else if (this.currentView === 'writer') TWWriterView.render();
    },

    openBibleNode(nodeId) {
      this.switchView('bible');
      TWBibleView.selectNode(nodeId);
    },

    openInWriter(cardId) {
      this.switchView('writer');
      TWWriterView.openChapter(cardId);
    },

    openCardDrawer(cardId) {
      TWCardsView.openDrawer(cardId);
    },

    openLoreModal(nodeId) {
      var node = this.doc.nodes[nodeId];
      if (!node) return;
      this.loreNodeId = nodeId;
      document.getElementById('lore-ref-badge').textContent = (node.volNum ? 'Volume ' + node.volNum : 'Kanon') + (node.code ? ' · ' + node.code : '');
      document.getElementById('lore-title').textContent = node.title;
      var bodyHtml = TWBibleView.renderLinesHtml(node.lines, this.doc, true);
      if (!bodyHtml && node.children.length) {
        bodyHtml = node.children.slice(0, 12).map(function (cid) {
          var cn = this.doc.nodes[cid];
          return '<h4 style="margin:12px 0 6px;color:var(--accent-primary);">' + TWBibleView.esc(cn.title) + '</h4>' +
            TWBibleView.renderLinesHtml(cn.lines, this.doc, true);
        }.bind(this)).join('');
      }
      document.getElementById('lore-body').innerHTML = bodyHtml || '<p class="section-sub">(Bagian ini tidak memiliki teks langsung.)</p>';
      var isPinned = (this.workspace.pinnedRefs || []).indexOf(nodeId) !== -1;
      document.getElementById('lore-pin-btn').textContent = isPinned ? '★ Tersemat' : 'Pin ke Ruang Tulis';
      document.getElementById('lore-modal').classList.remove('hidden');
    },

    /* ==================================================================
       BERANDA STUDIO (MODERN EDITORIAL OVERVIEW)
       ================================================================== */
    renderDashboard() {
      var container = document.getElementById('view-dashboard');
      var doc = this.doc;
      var en = this.isEn();
      var locale = en ? 'en-US' : 'id-ID';
      var meta = (this.workspace && this.workspace.chapterMeta) || {};
      var telemetry = TWStudioMeta.buildDashboardTelemetry(doc, this.workspace, TWStorage.getServerMeta());

      var lastChId = telemetry.checkpoint.activeChapter;
      var lastCard = doc.cardMap[lastChId] || doc.cards[0];

      var syncTone = telemetry.sync.state === 'synced' ? 'tone-emerald' : (telemetry.sync.state === 'unsynced' ? 'tone-amber' : 'tone-cyan');
      var mcpTone = telemetry.mcp.state === 'active' ? 'tone-emerald' : 'tone-violet';
      var aiTone = telemetry.aiProvider.state === 'active' ? 'tone-emerald' : 'tone-muted';

      var issueTypes = Object.keys(telemetry.audit.byType || {});
      var issueTypeLabels = {
        'hierarki-kode': en ? 'Code Hierarchy' : 'Hierarki Kode',
        'bagian-kosong': en ? 'Empty Sections' : 'Bagian Kosong',
        'rujukan-putus': en ? 'Broken References' : 'Rujukan Putus',
        'duplikat-heading': en ? 'Duplicate Headings' : 'Duplikat Heading'
      };
      var unresolvedListHtml = issueTypes.length
        ? issueTypes.map(function (tKey) {
            return '<div class="telemetry-mini-row">' +
              '<span>' + TWBibleView.esc(issueTypeLabels[tKey] || tKey) + '</span>' +
              '<strong class="mono">' + telemetry.audit.byType[tKey] + '</strong>' +
            '</div>';
          }).join('')
        : '<div class="section-sub" style="color:var(--accent-emerald);">' + (en ? 'No remaining structural issues.' : 'Tidak ada temuan struktural yang tersisa.') + '</div>';

      var recentActivityHtml = telemetry.recentActivity.length
        ? telemetry.recentActivity.map(function (act) {
            var dt = '';
            try {
              dt = new Date(act.updatedAt).toLocaleString(locale, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
            } catch (e) { dt = act.updatedAt; }
            var stInfo = TWCardsView.getStatusInfo(act.status);
            return '<button type="button" class="activity-row" data-act-chapter="' + TWBibleView.esc(act.id) + '">' +
              '<div class="activity-main">' +
                '<span class="mono badge-chip">' + TWBibleView.esc(act.id) + '</span>' +
                '<span class="activity-title">' + TWBibleView.esc(act.title) + '</span>' +
              '</div>' +
              '<div class="activity-meta">' +
                '<span class="status-badge ' + stInfo.cls + '"><span aria-hidden="true">' + stInfo.symbol + '</span> ' + TWBibleView.esc(stInfo.label) + '</span>' +
                '<span class="mono">' + act.wordCount.toLocaleString(locale) + ' ' + TWBibleView.esc(this.t('cards.wordsUnit')) + '</span>' +
                '<span class="mono section-sub">' + TWBibleView.esc(dt) + '</span>' +
              '</div>' +
            '</button>';
          }.bind(this)).join('')
        : '<div class="activity-empty">' +
            '<div>' + TWBibleView.esc(this.t('dash.recentEmpty')) + '</div>' +
            '<div class="section-sub">' + (en ? 'Active chapter checkpoint: ' : 'Checkpoint bab aktif saat ini: ') + '<strong class="mono">' + TWBibleView.esc(lastChId) + '</strong></div>' +
          '</div>';

      var volCards = doc.roots.map(function (rid) {
        var r = doc.nodes[rid];
        var vNum = r.vol;
        var badge = vNum ? ('VOLUME ' + vNum) : (en ? 'SOURCE' : 'KENDALI');
        var desc = vNum ? (VOLUME_DESCRIPTIONS[vNum] || '') : (en ? 'Source rules & validation gates' : 'Aturan sumber & pengesahan');
        return '<button type="button" class="volume-card" data-dash-vol="' + TWBibleView.esc(rid) + '">' +
          '<div class="volume-top"><span class="volume-code">' + badge + '</span><span class="mono section-sub">' + r.children.length + (en ? ' sec' : ' bag') + '</span></div>' +
          '<div class="volume-title">' + TWBibleView.esc(r.title.replace(/^Volume \d+\s*[—–-]\s*/, '')) + '</div>' +
          '<div class="volume-owner">' + TWBibleView.esc(desc) + '</div>' +
          '<div class="volume-foot"><span>' + (en ? 'Words' : 'Kata') + '</span><strong class="mono">' + (r.totalWords || 0).toLocaleString(locale) + '</strong></div>' +
        '</button>';
      }).join('');

      var arcCards = doc.arcs.map(function (a) {
        var countTotal = (a.to - a.from) + 1;
        var countDone = 0;
        for (var n = a.from; n <= a.to; n++) {
          var cid = 'N' + String(n).padStart(3, '0');
          if (meta[cid] && (meta[cid].status === 'draf' || meta[cid].status === 'revisi' || meta[cid].status === 'lulus')) countDone++;
        }
        var pct = Math.round((countDone / countTotal) * 100);
        return '<div class="arc-card" data-dash-arc="' + a.index + '">' +
          '<div class="arc-head">' +
            '<span class="mono badge-chip">B.' + a.index + '</span>' +
            '<span class="arc-range">N' + String(a.from).padStart(3, '0') + '–N' + String(a.to).padStart(3, '0') + ' · ' + TWBibleView.esc(a.years) + '</span>' +
          '</div>' +
          '<div class="arc-title">' + TWBibleView.esc(a.title) + '</div>' +
          '<div class="progress-track" style="height:4px;"><div class="progress-fill" style="width:' + pct + '%;"></div></div>' +
          '<div class="arc-foot">' +
            '<span>' + countTotal + ' ' + TWBibleView.esc(this.t('nav.chapters').toLowerCase()) + '</span><span class="mono">' + countDone + '/' + countTotal + '</span>' +
          '</div>' +
        '</div>';
      }.bind(this)).join('');

      container.innerHTML =
        '<div class="view-scroll">' +
          '<div class="hero-banner editorial-hero">' +
            '<div class="hero-copy">' +
              '<div class="hero-meta-line mono">' +
                '<span>' + TWBibleView.esc(telemetry.canon.label) + '</span>' +
                '<span class="meta-sep" aria-hidden="true">·</span>' +
                '<span class="meta-checkpoint">' + TWBibleView.esc(telemetry.checkpoint.canonCheckpoint) + '</span>' +
                '<span class="meta-sep" aria-hidden="true">·</span>' +
                '<span>' + TWBibleView.esc(lastCard ? lastCard.id : 'N001') + '</span>' +
              '</div>' +
              '<h1>' + TWBibleView.esc(lastCard ? (lastCard.id + ' — ' + lastCard.title) : doc.title) + '</h1>' +
              '<p class="hero-sub">' + TWBibleView.esc(lastCard && lastCard.fields.fokus ? lastCard.fields.fokus : this.t('dash.heroSub')) + '</p>' +
            '</div>' +
            '<div class="hero-actions">' +
              (lastCard ? '<button type="button" class="btn btn-primary" id="dash-resume-writer">' + TWBibleView.esc(this.t('dash.resumeWriter')) + ' (' + TWBibleView.esc(lastCard.id) + ') →</button>' : '') +
              '<button type="button" class="btn btn-ghost" id="dash-open-cards">' + TWBibleView.esc(this.t('dash.openCards')) + '</button>' +
              '<button type="button" class="btn btn-ghost" id="dash-open-bible">' + TWBibleView.esc(this.t('dash.openBible')) + '</button>' +
              '<button type="button" class="btn btn-ghost" id="dash-open-audit">' + TWBibleView.esc(this.t('dash.openAudit')) + ' (' + telemetry.audit.totalIssues + ')</button>' +
            '</div>' +
          '</div>' +

          '<div class="stats-grid">' +
            '<div class="stat-card">' +
              '<span class="stat-label">' + TWBibleView.esc(this.t('dash.statBibleWords')) + '</span>' +
              '<span class="stat-value">' + telemetry.stats.words.toLocaleString(locale) + '</span>' +
              '<span class="stat-sub">' + telemetry.stats.volumes + ' vol · ' + telemetry.stats.sections.toLocaleString(locale) + (en ? ' sections' : ' bagian') + '</span>' +
            '</div>' +
            '<div class="stat-card">' +
              '<span class="stat-label">' + TWBibleView.esc(this.t('dash.statProgress')) + '</span>' +
              '<span class="stat-value">' + telemetry.progress.writtenCount + ' <small class="stat-denom">/ ' + telemetry.stats.cards + '</small></span>' +
              '<span class="stat-sub">' + telemetry.progress.percent + '% · ' + telemetry.progress.totalManuscriptWords.toLocaleString(locale) + ' ' + TWBibleView.esc(this.t('cards.wordsUnit')) + '</span>' +
            '</div>' +
            '<div class="stat-card">' +
              '<span class="stat-label">' + TWBibleView.esc(this.t('dash.statCheckpoint')) + '</span>' +
              '<span class="stat-value">' + TWBibleView.esc(telemetry.checkpoint.activeChapter) + '</span>' +
              '<span class="stat-sub">' + telemetry.stats.arcs + (en ? ' arcs' : ' rangkaian') + ' · ' + TWBibleView.esc(telemetry.checkpoint.canonCheckpoint) + '</span>' +
            '</div>' +
            '<div class="stat-card">' +
              '<span class="stat-label">' + TWBibleView.esc(this.t('dash.statAudit')) + '</span>' +
              '<span class="stat-value">' + telemetry.audit.score + '%</span>' +
              '<span class="stat-sub">' + telemetry.audit.errors + (en ? ' critical · ' : ' kritis · ') + telemetry.audit.warnings + ' warn · ' + telemetry.audit.infos + ' info</span>' +
            '</div>' +
          '</div>' +

          '<details class="system-status-drawer">' +
            '<summary class="system-status-summary">' +
              '<span>' + TWBibleView.esc(this.t('dash.systemToggle')) + '</span>' +
              '<span class="status-inline ' + syncTone + '"><span class="status-dot"></span>' + TWBibleView.esc(telemetry.sync.badge) + '</span>' +
            '</summary>' +
            '<div class="telemetry-grid">' +
              '<div class="telemetry-card">' +
                '<div class="telemetry-head"><span class="telemetry-title">Sinkronisasi</span><span class="status-inline ' + syncTone + '"><span class="status-dot"></span>' + TWBibleView.esc(telemetry.sync.badge) + '</span></div>' +
                '<div class="telemetry-value">' + TWBibleView.esc(telemetry.sync.label) + '</div>' +
                '<p class="telemetry-desc">' + TWBibleView.esc(telemetry.sync.detail) + '</p>' +
              '</div>' +
              '<div class="telemetry-card">' +
                '<div class="telemetry-head"><span class="telemetry-title">Remote MCP</span><span class="status-inline ' + mcpTone + '"><span class="status-dot"></span>' + TWBibleView.esc(telemetry.mcp.badge) + '</span></div>' +
                '<div class="telemetry-value">' + TWBibleView.esc(telemetry.mcp.label) + '</div>' +
                '<p class="telemetry-desc">' + TWBibleView.esc(telemetry.mcp.detail) + '</p>' +
              '</div>' +
              '<div class="telemetry-card">' +
                '<div class="telemetry-head"><span class="telemetry-title">AI Provider</span><span class="status-inline ' + aiTone + '"><span class="status-dot"></span>' + TWBibleView.esc(telemetry.aiProvider.badge) + '</span></div>' +
                '<div class="telemetry-value">' + TWBibleView.esc(telemetry.aiProvider.label) + '</div>' +
                '<p class="telemetry-desc">' + TWBibleView.esc(telemetry.aiProvider.detail) + '</p>' +
              '</div>' +
              '<div class="telemetry-card">' +
                '<div class="telemetry-head"><span class="telemetry-title">Temuan Kanon</span><span class="status-inline ' + (telemetry.audit.totalIssues ? 'tone-rose' : 'tone-emerald') + '"><span class="status-dot"></span>' + telemetry.audit.totalIssues + ' aktif</span></div>' +
                '<div class="telemetry-mini-list">' + unresolvedListHtml + '</div>' +
                '<button type="button" class="btn btn-ghost btn-xs" id="dash-audit-inline" style="margin-top:auto;align-self:flex-start;">' + TWBibleView.esc(this.t('dash.openAudit')) + ' →</button>' +
              '</div>' +
            '</div>' +
          '</details>' +

          '<div class="section-head"><div><h2>' + TWBibleView.esc(this.t('dash.recentTitle')) + '</h2><p class="section-sub">' + TWBibleView.esc(this.t('dash.recentSub')) + '</p></div></div>' +
          '<div class="activity-card">' + recentActivityHtml + '</div>' +

          '<div class="section-head"><div><h2>' + telemetry.stats.volumes + ' ' + TWBibleView.esc(this.t('dash.volumesTitle')) + '</h2><p class="section-sub">' + TWBibleView.esc(this.t('dash.volumesSub')) + '</p></div></div>' +
          '<div class="volumes-grid">' + volCards + '</div>' +

          '<div class="section-head"><div><h2>' + telemetry.stats.arcs + ' ' + TWBibleView.esc(this.t('dash.arcsTitle')) + '</h2><p class="section-sub">' + TWBibleView.esc(this.t('dash.arcsSub')) + '</p></div></div>' +
          '<div class="arcs-grid">' + arcCards + '</div>' +
        '</div>';

      var btnRes = container.querySelector('#dash-resume-writer');
      if (btnRes && lastCard) btnRes.addEventListener('click', function () { app.openInWriter(lastCard.id); });
      var btnCards = container.querySelector('#dash-open-cards');
      if (btnCards) btnCards.addEventListener('click', function () { app.switchView('cards'); });
      var btnAud = container.querySelector('#dash-open-audit');
      if (btnAud) btnAud.addEventListener('click', function () { app.switchView('audit'); });
      var btnAudInline = container.querySelector('#dash-audit-inline');
      if (btnAudInline) btnAudInline.addEventListener('click', function () { app.switchView('audit'); });
      var btnBib = container.querySelector('#dash-open-bible');
      if (btnBib) btnBib.addEventListener('click', function () { app.switchView('bible'); });

      container.querySelectorAll('[data-act-chapter]').forEach(function (el) {
        el.addEventListener('click', function () { app.openInWriter(el.getAttribute('data-act-chapter')); });
      });
      container.querySelectorAll('[data-dash-vol]').forEach(function (el) {
        el.addEventListener('click', function () { app.openBibleNode(el.getAttribute('data-dash-vol')); });
      });
      container.querySelectorAll('[data-dash-arc]').forEach(function (el) {
        el.addEventListener('click', function () {
          TWCardsView.setArcFilter(el.getAttribute('data-dash-arc'));
          app.switchView('cards');
        });
      });
    },

    /* ==================================================================
       10-CATEGORY PERSONALIZATION & SETTINGS CENTER
       ================================================================== */
    renderSettingsView(preserveFocusId) {
      var container = document.getElementById('view-settings');
      if (!container) return;
      var p = this.uiPrefs || TWStorage.loadUiPrefs();
      var en = this.isEn();
      var tab = this.settingsTab || 'appearance';

      var navHtml = SETTINGS_CATEGORIES.map(function (cat) {
        var act = cat.id === tab;
        return '<button type="button" class="settings-cat-btn' + (act ? ' active' : '') + '" data-settings-tab="' + cat.id + '" aria-current="' + (act ? 'page' : 'false') + '">' +
          '<span class="settings-cat-icon" aria-hidden="true">' + cat.icon + '</span>' +
          '<span>' + TWBibleView.esc(app.t(cat.key)) + '</span>' +
        '</button>';
      }).join('');

      var panelHtml = this.renderSettingsTabContent(tab, p, en);

      container.innerHTML =
        '<div class="settings-shell">' +
          '<div class="settings-top-bar">' +
            '<div>' +
              '<h1>' + TWBibleView.esc(this.t('settings.title')) + '</h1>' +
              '<p class="section-sub">' + TWBibleView.esc(this.t('settings.subtitle')) + '</p>' +
            '</div>' +
            '<div class="settings-top-actions">' +
              '<span class="settings-saved-pill">' + TWBibleView.esc(this.t('settings.savedLocal')) + '</span>' +
              '<button type="button" class="btn btn-primary btn-sm" id="settings-back-btn">' + TWBibleView.esc(this.t('settings.backBtn')) + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="settings-body-grid">' +
            '<nav class="settings-nav" aria-label="Settings Categories">' + navHtml + '</nav>' +
            '<div class="settings-content" id="settings-content-pane">' + panelHtml + '</div>' +
          '</div>' +
        '</div>';

      this.bindSettingsEvents(container);

      if (preserveFocusId) {
        var el = document.getElementById(preserveFocusId);
        if (el) {
          el.focus();
          if (el.setSelectionRange && typeof el.value === 'string') {
            el.setSelectionRange(el.value.length, el.value.length);
          }
        }
      }
    },

    renderSettingsTabContent(tab, p, en) {
      var auth = TWStorage.getAuthState();
      var meta = TWStorage.getServerMeta();
      var resolved = TWStudioMeta.resolveAppearanceTokens(p, this.isSystemDark());

      if (tab === 'profile') {
        var effProf = this.getEffectiveProfile();
        var presetBtns = PRESET_AVATARS.map(function (av) {
          return '<button type="button" class="btn btn-ghost btn-xs" data-avatar-preset="' + av.id + '">' + av.text + ' ' + av.label + '</button>';
        }).join('');

        return (
          '<div class="settings-panel">' +
            '<div class="settings-panel-head"><h2>' + TWBibleView.esc(this.t('settings.cat.profile')) + '</h2><p class="section-sub">' + (en ? 'Personalize your local studio identity. Credentials and tokens are never stored here.' : 'Personalisasi identitas penulis di studio ini. Kredensial dan token tidak disimpan di preferensi UI.') + '</p></div>' +
            '<div class="settings-card">' +
              '<div class="profile-editor-avatar-row">' +
                this.renderAvatarHtml(effProf, 'lg') +
                '<div class="profile-avatar-actions">' +
                  '<input type="file" id="pref-avatar-file" accept="image/*" hidden />' +
                  '<button type="button" class="btn btn-primary btn-sm" id="pref-avatar-upload-btn">' + (en ? 'Upload Picture' : 'Unggah Foto') + '</button>' +
                  (auth.user && auth.user.picture ? '<button type="button" class="btn btn-ghost btn-sm" id="pref-avatar-google-btn">' + (en ? 'Use Google Photo' : 'Pakai Foto Google') + '</button>' : '') +
                  '<button type="button" class="btn btn-ghost btn-sm" id="pref-avatar-clear-btn">' + (en ? 'Use Initials' : 'Pakai Inisial') + '</button>' +
                '</div>' +
              '</div>' +
              '<div class="profile-avatar-presets">' + presetBtns + '</div>' +
              '<div class="pref-field">' +
                '<label class="pref-label" for="pref-profile-name">' + (en ? 'Display Name' : 'Nama Tampilan') + '</label>' +
                '<input id="pref-profile-name" type="text" class="input" maxlength="64" value="' + TWBibleView.esc(p.profile.displayName) + '" />' +
              '</div>' +
              '<div class="pref-field">' +
                '<label class="pref-label" for="pref-profile-bio">' + (en ? 'Author Biography' : 'Biografi Penulis') + '</label>' +
                '<textarea id="pref-profile-bio" class="textarea" rows="3" maxlength="280">' + TWBibleView.esc(p.profile.bio) + '</textarea>' +
              '</div>' +
            '</div>' +
            '<div class="settings-card">' +
              '<h3>' + (en ? 'Available Account Information' : 'Informasi Akun Tersedia') + '</h3>' +
              '<div class="info-kv-list">' +
                '<div class="info-kv"><span>' + (en ? 'Environment Mode' : 'Mode Lingkungan') + '</span><strong class="mono">' + TWBibleView.esc(meta.mode.toUpperCase()) + '</strong></div>' +
                '<div class="info-kv"><span>' + (en ? 'Session Auth' : 'Autentikasi Sesi') + '</span><strong>' + TWBibleView.esc(auth.unlocked ? (auth.authMethod === 'google' ? 'Google OAuth' : (auth.authRequired ? 'PIN Penulis' : (en ? 'Local Unlocked' : 'Terbuka Lokal'))) : (en ? 'Locked' : 'Terkunci')) + '</strong></div>' +
                (auth.user ? '<div class="info-kv"><span>' + (en ? 'Signed-in Email' : 'Email Terdaftar') + '</span><strong class="mono">' + TWBibleView.esc(auth.user.email || '—') + '</strong></div>' : '') +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }

      if (tab === 'language') {
        var locales = TWStudioMeta.getAvailableLocales();
        var uiLangOpts = locales.map(function (loc) {
          return '<option value="' + TWBibleView.esc(loc.code) + '"' + (p.uiLanguage === loc.code ? ' selected' : '') + '>' + TWBibleView.esc(loc.nativeName) + ' (' + TWBibleView.esc(loc.code.toUpperCase()) + ')</option>';
        }).join('');

        return (
          '<div class="settings-panel">' +
            '<div class="settings-panel-head"><h2>' + TWBibleView.esc(this.t('settings.cat.language')) + '</h2><p class="section-sub">' + (en ? 'Interface language and manuscript language are stored and applied independently.' : 'Bahasa antarmuka terpisah sepenuhnya dari bahasa naskah dan tidak mengubah teks kanon.') + '</p></div>' +
            '<div class="settings-card">' +
              '<div class="pref-grid-2">' +
                '<div class="pref-field">' +
                  '<label class="pref-label" for="pref-ui-language">' + (en ? 'Interface Language (UI)' : 'Bahasa Antarmuka (Default: Indonesia)') + '</label>' +
                  '<select id="pref-ui-language" class="select">' + uiLangOpts + '</select>' +
                  '<p class="section-sub">' + (en ? 'Translates menus, buttons, and studio settings cleanly.' : 'Mengubah bahasa menu, tombol, dan pengaturan studio.') + '</p>' +
                '</div>' +
                '<div class="pref-field">' +
                  '<label class="pref-label" for="pref-ms-language">' + (en ? 'Manuscript Language (Editor)' : 'Bahasa Naskah / Manuscript') + '</label>' +
                  '<select id="pref-ms-language" class="select">' +
                    '<option value="id"' + (p.manuscriptLanguage === 'id' ? ' selected' : '') + '>Bahasa Indonesia (id)</option>' +
                    '<option value="en"' + (p.manuscriptLanguage === 'en' ? ' selected' : '') + '>English (en)</option>' +
                    '<option value="id-en"' + (p.manuscriptLanguage === 'id-en' ? ' selected' : '') + '>' + (en ? 'Bilingual (ID / EN)' : 'Dwibahasa (ID / EN)') + '</option>' +
                  '</select>' +
                  '<p class="section-sub">' + (en ? 'Controls browser spellcheck & language attribute on the writing canvas.' : 'Mengatur atribut bahasa & pemeriksa ejaan di kanvas naskah tanpa mengubah teks cerita.') + '</p>' +
                '</div>' +
              '</div>' +
              '<div class="callout-info">' +
                '<strong>' + (en ? 'Extensible Localization Architecture' : 'Arsitektur Lokalisasi Ekstensibel') + ':</strong> ' +
                (en ? 'Active dictionary registry supports runtime locale registration via TWStudioMeta.registerLocale().' : 'Kamus antarmuka mendukung penambahan bahasa baru secara modular melalui TWStudioMeta.registerLocale().') +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }

      if (tab === 'appearance') {
        var presetCards = TWStudioMeta.PRESET_ORDER.map(function (pid) {
          var pr = TWStudioMeta.THEME_PRESETS[pid];
          var pal = pr[resolved.effectiveMode] || pr.light;
          var active = p.themePreset === pid && !p.customTheme.enabled;
          return (
            '<button type="button" class="theme-option' + (active ? ' active' : '') + '" data-preset-choice="' + pid + '">' +
              '<span class="theme-swatch-editorial" style="background:' + pal.bg + ';border-color:' + pal.border + ';">' +
                '<span class="swatch-surface" style="background:' + pal.surface + ';border-color:' + pal.border + ';">' +
                  '<span class="swatch-dot" style="background:' + pal.accent + ';"></span>' +
                  '<span class="swatch-line" style="background:' + pal.text + ';"></span>' +
                '</span>' +
              '</span>' +
              '<span class="theme-option-name">' + TWBibleView.esc(pr.name[en ? 'en' : 'id']) + '</span>' +
              '<span class="theme-option-desc">' + TWBibleView.esc(pr.desc[en ? 'en' : 'id']) + '</span>' +
            '</button>'
          );
        }).join('');

        var ct = p.customTheme;
        var activePal = resolved.palette;
        var dispCustom = ct.enabled ? ct : {
          accent: activePal.accent,
          bg: activePal.bg,
          surface: activePal.surface,
          text: activePal.text,
          border: activePal.border
        };
        var contrastBg = resolved.contrastBg;
        var contrastPass = contrastBg >= 4.5;

        return (
          '<div class="settings-panel">' +
            '<div class="settings-panel-head">' +
              '<h2>' + TWBibleView.esc(this.t('settings.cat.appearance')) + '</h2>' +
              '<button type="button" class="btn btn-ghost btn-sm" id="pref-reset-appearance">' + (en ? 'Reset to Default' : 'Reset ke Default') + '</button>' +
            '</div>' +

            '<div class="settings-card">' +
              '<div class="pref-label">' + (en ? 'Color Mode' : 'Mode Warna') + '</div>' +
              '<div class="seg-group seg-group-3" role="radiogroup" aria-label="Color Mode">' +
                '<button type="button" class="seg-btn' + (p.colorMode === 'light' ? ' active' : '') + '" data-color-mode="light">☀ ' + (en ? 'Light Mode' : 'Light Mode') + '</button>' +
                '<button type="button" class="seg-btn' + (p.colorMode === 'dark' ? ' active' : '') + '" data-color-mode="dark">☾ ' + (en ? 'Dark Mode' : 'Dark Mode') + '</button>' +
                '<button type="button" class="seg-btn' + (p.colorMode === 'system' ? ' active' : '') + '" data-color-mode="system">◐ ' + (en ? 'System Mode' : 'System Mode') + '</button>' +
              '</div>' +
            '</div>' +

            '<div class="settings-card">' +
              '<div class="pref-label">' + (en ? 'Editorial Theme Presets' : 'Preset Tema Editorial') + '</div>' +
              '<div class="theme-picker-grid" id="theme-picker-grid">' + presetCards + '</div>' +
            '</div>' +

            '<div class="settings-card">' +
              '<div class="settings-card-row">' +
                '<div>' +
                  '<h3>' + (en ? 'Custom Theme Editor' : 'Editor Tema Kustom') + '</h3>' +
                  '<p class="section-sub">' + (en ? 'Customize accent, background, surface, text, and border colors with live preview.' : 'Sesuaikan warna aksen, latar, permukaan, teks, dan border dengan pratinjau langsung.') + '</p>' +
                '</div>' +
                '<label class="toggle-switch"><input type="checkbox" id="pref-custom-enabled" ' + (ct.enabled ? 'checked' : '') + ' /><span>' + (en ? 'Enable Custom' : 'Aktifkan Kustom') + '</span></label>' +
              '</div>' +
              '<div class="color-editor-grid">' +
                this.renderColorControlHtml('accent', en ? 'Primary Accent' : 'Warna Aksen Utama', dispCustom.accent) +
                this.renderColorControlHtml('bg', en ? 'Background' : 'Warna Latar', dispCustom.bg) +
                this.renderColorControlHtml('surface', en ? 'Surface / Card' : 'Warna Permukaan', dispCustom.surface) +
                this.renderColorControlHtml('text', en ? 'Text Color' : 'Warna Teks', dispCustom.text) +
                this.renderColorControlHtml('border', en ? 'Border Color' : 'Warna Border', dispCustom.border) +
              '</div>' +
              '<div class="contrast-badge ' + (contrastPass ? 'pass' : 'warn') + '">' +
                '<span>' + (contrastPass ? '✓ WCAG AA' : '⚠ ' + (en ? 'Low Contrast' : 'Kontras Rendah')) + '</span>' +
                '<strong class="mono">' + contrastBg + ':1</strong>' +
                '<span class="section-sub">' + (en ? '(Target ≥ 4.5:1 for long-session reading)' : '(Disarankan ≥ 4.5:1 untuk kenyamanan baca jangka panjang)') + '</span>' +
              '</div>' +
            '</div>' +

            '<div class="settings-card">' +
              '<div class="pref-label">' + (en ? 'Live Preview' : 'Pratinjau Langsung') + '</div>' +
              '<div class="live-theme-preview">' +
                '<div class="preview-surface-box">' +
                  '<div class="preview-box-head">' +
                    '<span class="badge-chip mono">N001 · LIVE PREVIEW</span>' +
                    '<span class="status-badge st-draf">◑ ' + (en ? 'Drafting' : 'Draf') + '</span>' +
                  '</div>' +
                  '<h4 style="margin:6px 0;">Kehidupan yang Pernah Dijalani</h4>' +
                  '<p class="preview-sample-prose">' + (en ? 'Rain fell quietly over the harbor before the lamp flickered across the wooden desk.' : 'Hujan turun pelan di atas dermaga sebelum lampu meja menyala di sudut ruangan yang tenang.') + '</p>' +
                  '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                    '<span class="btn btn-primary btn-xs">' + (en ? 'Primary Action' : 'Tombol Utama') + '</span>' +
                    '<span class="btn btn-ghost btn-xs">' + (en ? 'Secondary Action' : 'Tombol Sekunder') + '</span>' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }

      if (tab === 'typography') {
        var uiFontOpts = TWStudioMeta.UI_FONTS.map(function (f) {
          return '<option value="' + f.id + '"' + (p.uiFont === f.id ? ' selected' : '') + '>' + TWBibleView.esc(f.label) + '</option>';
        }).join('');
        var msFontOpts = TWStudioMeta.MANUSCRIPT_FONTS.map(function (f) {
          return '<option value="' + f.id + '"' + (p.editorFont === f.id ? ' selected' : '') + '>' + TWBibleView.esc(f.label) + '</option>';
        }).join('');

        return (
          '<div class="settings-panel">' +
            '<div class="settings-panel-head"><h2>' + TWBibleView.esc(this.t('settings.cat.typography')) + '</h2><p class="section-sub">' + (en ? 'UI typography and manuscript typography are configured separately with safe system fallbacks.' : 'Font antarmuka dan font naskah diatur terpisah dengan fallback sistem yang aman.') + '</p></div>' +
            '<div class="settings-card">' +
              '<div class="pref-grid-2">' +
                '<div class="pref-field">' +
                  '<label class="pref-label" for="pref-ui-font">' + (en ? 'Interface Font (UI)' : 'Font Antarmuka (UI)') + '</label>' +
                  '<select id="pref-ui-font" class="select">' + uiFontOpts + '</select>' +
                '</div>' +
                '<div class="pref-field">' +
                  '<label class="pref-label" for="pref-editor-font">' + (en ? 'Manuscript Font (Separate)' : 'Font Naskah / Manuscript') + '</label>' +
                  '<select id="pref-editor-font" class="select">' + msFontOpts + '</select>' +
                '</div>' +
              '</div>' +
              '<div class="pref-sliders-grid">' +
                '<div class="slider-field">' +
                  '<div class="slider-head"><label for="pref-ms-fontsize">' + (en ? 'Manuscript Font Size' : 'Ukuran Font Naskah') + '</label><span class="mono">' + p.fontSize + ' px</span></div>' +
                  '<input id="pref-ms-fontsize" type="range" min="14" max="26" step="1" value="' + p.fontSize + '" />' +
                '</div>' +
                '<div class="slider-field">' +
                  '<div class="slider-head"><label for="pref-ms-lineheight">' + (en ? 'Line Height' : 'Tinggi Baris (Line Height)') + '</label><span class="mono">' + p.lineHeight + '</span></div>' +
                  '<input id="pref-ms-lineheight" type="range" min="1.4" max="2.25" step="0.05" value="' + p.lineHeight + '" />' +
                '</div>' +
                '<div class="slider-field">' +
                  '<div class="slider-head"><label for="pref-ms-paraspacing">' + (en ? 'Paragraph Spacing' : 'Jarak Paragraf') + '</label><span class="mono">' + p.paragraphSpacing + ' em</span></div>' +
                  '<input id="pref-ms-paraspacing" type="range" min="0.4" max="1.8" step="0.1" value="' + p.paragraphSpacing + '" />' +
                '</div>' +
                '<div class="slider-field">' +
                  '<div class="slider-head"><label for="pref-ms-letterspacing">' + (en ? 'Letter Spacing' : 'Jarak Huruf (Letter Spacing)') + '</label><span class="mono">' + p.letterSpacing + ' em</span></div>' +
                  '<input id="pref-ms-letterspacing" type="range" min="-0.02" max="0.08" step="0.005" value="' + p.letterSpacing + '" />' +
                '</div>' +
                '<div class="slider-field">' +
                  '<div class="slider-head"><label for="pref-ms-width">' + (en ? 'Manuscript Column Width' : 'Lebar Kolom Naskah') + '</label><span class="mono">' + p.manuscriptWidth + ' px</span></div>' +
                  '<input id="pref-ms-width" type="range" min="580" max="960" step="20" value="' + p.manuscriptWidth + '" />' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="settings-card">' +
              '<div class="pref-label">' + (en ? 'Live Manuscript Typography Preview' : 'Pratinjau Tipografi Naskah') + '</div>' +
              '<div class="typo-preview-paper">' +
                '<p class="preview-para">Angin subuh berhembus pelan dari sisi dermaga ketika Bagus menutup buku catatannya. Setiap angka di halaman pertama masih terasa hangat seperti baru ditulis semalam.</p>' +
                '<p class="preview-para">“Kita mulai dari langkah paling kecil lebih dulu,” ucapnya pelan, menatap cahaya pagi yang menyentuh tepi meja kayu.</p>' +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }

      if (tab === 'writing') {
        return (
          '<div class="settings-panel">' +
            '<div class="settings-panel-head"><h2>' + TWBibleView.esc(this.t('settings.cat.writing')) + '</h2><p class="section-sub">' + (en ? 'Configure editor behavior, alignment, indentation, and distraction-free focus.' : 'Atur perilaku editor, perataan paragraf, indentasi, dan fokus penulisan.') + '</p></div>' +
            '<div class="settings-card">' +
              '<div class="pref-grid-2">' +
                '<div class="pref-field">' +
                  '<label class="pref-label" for="pref-ms-align">' + (en ? 'Manuscript Alignment' : 'Perataan Naskah') + '</label>' +
                  '<select id="pref-ms-align" class="select">' +
                    '<option value="left"' + (p.manuscriptAlign === 'left' ? ' selected' : '') + '>' + (en ? 'Left (Ragged Right)' : 'Rata Kiri (Nyaman Dibaca)') + '</option>' +
                    '<option value="justify"' + (p.manuscriptAlign === 'justify' ? ' selected' : '') + '>' + (en ? 'Justified (Book Style)' : 'Rata Kiri-Kanan (Justify)') + '</option>' +
                  '</select>' +
                '</div>' +
                '<div class="pref-field">' +
                  '<label class="pref-label" for="pref-ms-indent">' + (en ? 'Paragraph Indentation' : 'Indentasi Awal Paragraf') + '</label>' +
                  '<select id="pref-ms-indent" class="select">' +
                    '<option value="none"' + (p.paragraphIndent === 'none' ? ' selected' : '') + '>' + (en ? 'None (Block Paragraphs)' : 'Tanpa Indentasi') + '</option>' +
                    '<option value="subtle"' + (p.paragraphIndent === 'subtle' ? ' selected' : '') + '>' + (en ? 'Subtle (1.45em)' : 'Halus (1.45em)') + '</option>' +
                    '<option value="classic"' + (p.paragraphIndent === 'classic' ? ' selected' : '') + '>' + (en ? 'Classic Novel (2.2em)' : 'Klasik Novel (2.2em)') + '</option>' +
                  '</select>' +
                '</div>' +
              '</div>' +
              '<div class="pref-field" style="margin-top:12px;">' +
                '<label class="pref-label" for="pref-toolbar-vis">' + (en ? 'Editor Toolbar Visibility' : 'Tampilan Bilah Alat Editor') + '</label>' +
                '<select id="pref-toolbar-vis" class="select">' +
                  '<option value="contextual"' + (p.toolbarVisibility === 'contextual' ? ' selected' : '') + '>' + (en ? 'Contextual (Clean on mobile, accessible on desktop)' : 'Kontekstual (Ringkas di mobile)') + '</option>' +
                  '<option value="always"' + (p.toolbarVisibility === 'always' ? ' selected' : '') + '>' + (en ? 'Always Visible' : 'Selalu Tampilkan') + '</option>' +
                  '<option value="hidden"' + (p.toolbarVisibility === 'hidden' ? ' selected' : '') + '>' + (en ? 'Hidden (Keyboard Shortcuts Only)' : 'Sembunyikan (Gunakan Pintasan Keyboard)') + '</option>' +
                '</select>' +
              '</div>' +
            '</div>' +
            '<div class="settings-card settings-toggles-stack">' +
              this.renderToggleRow('pref-focus-mode', en ? 'Default Focus Mode (Zen)' : 'Mode Fokus Penulisan (Zen)', en ? 'Hide outer chrome and center the manuscript.' : 'Sembunyikan navigasi luar saat menulis di Ruang Tulis.', p.focusMode) +
              this.renderToggleRow('pref-distraction-free', en ? 'Distraction-Free Writing' : 'Penulisan Bebas Gangguan', en ? 'Hide bottom word gauge and formatting bar inside Ruang Tulis.' : 'Sembunyikan bilah metrik bawah & toolbar format saat menulis.', p.distractionFree) +
              this.renderToggleRow('pref-show-outline', en ? 'Show Scene Outline Panel' : 'Tampilkan Panel Outline Adegan', en ? 'Keep the left scene & handover sidebar visible on desktop.' : 'Tampilkan kolom kiri outline & catatan serah terima di desktop.', p.showSceneOutline) +
              this.renderToggleRow('pref-show-copilot', en ? 'Show Co-Pilot Kanon Panel' : 'Tampilkan Panel Co-Pilot Kanon', en ? 'Keep the right card, reference, and V9 audit panel visible on desktop.' : 'Tampilkan kolom kanan Kartu Bab, Rujukan & Audit V9 di desktop.', p.showCopilotSidebar) +
              this.renderToggleRow('pref-show-meter', en ? 'Show Word Target Gauge' : 'Tampilkan Pengukur Target Kata', en ? 'Show word progress & reading time in the editor footer.' : 'Tampilkan progres jumlah kata & estimasi baca di footer editor.', p.showWordTargetMeter) +
              this.renderToggleRow('pref-spellcheck', en ? 'Enable Browser Spellcheck' : 'Aktifkan Pemeriksa Ejaan Browser', en ? 'Uses your selected Manuscript Language.' : 'Mengikuti pilihan Bahasa Naskah Anda.', p.spellcheckEnabled) +
              this.renderToggleRow('pref-typewriter-pad', en ? 'Typewriter Bottom Breathing Room' : 'Ruang Kosong Bawah Ala Mesin Tik', en ? 'Adds generous bottom scroll space beneath the cursor.' : 'Memberi ruang gulir ekstra di bawah baris ketikan terakhir.', p.typewriterScrolling) +
            '</div>' +
          '</div>'
        );
      }

      if (tab === 'layout') {
        return (
          '<div class="settings-panel">' +
            '<div class="settings-panel-head"><h2>' + TWBibleView.esc(this.t('settings.cat.layout')) + '</h2><p class="section-sub">' + (en ? 'Adjust spacing density, navigation ergonomics, and progressive disclosure.' : 'Atur kepadatan ruang kerja, navigasi desktop/mobile, dan menu kontekstual.') + '</p></div>' +
            '<div class="settings-card">' +
              '<div class="pref-label">' + (en ? 'Interface Density' : 'Kepadatan Antarmuka') + '</div>' +
              '<div class="seg-group seg-group-3" role="radiogroup" aria-label="Interface Density">' +
                '<button type="button" class="seg-btn' + (p.layoutDensity === 'compact' ? ' active' : '') + '" data-density-choice="compact">' + (en ? 'Compact' : 'Padat (Compact)') + '</button>' +
                '<button type="button" class="seg-btn' + (p.layoutDensity === 'comfortable' ? ' active' : '') + '" data-density-choice="comfortable">' + (en ? 'Comfortable' : 'Nyaman') + '</button>' +
                '<button type="button" class="seg-btn' + (p.layoutDensity === 'spacious' ? ' active' : '') + '" data-density-choice="spacious">' + (en ? 'Spacious' : 'Lega (Spacious)') + '</button>' +
              '</div>' +
            '</div>' +
            '<div class="settings-card">' +
              '<div class="pref-grid-2">' +
                '<div class="pref-field">' +
                  '<div class="pref-label">' + (en ? 'Mobile Navigation Style' : 'Navigasi Mobile') + '</div>' +
                  '<div class="seg-group">' +
                    '<button type="button" class="seg-btn' + (p.mobileNavMode === 'radial' ? ' active' : '') + '" data-mobile-mode="radial">Floating Radial</button>' +
                    '<button type="button" class="seg-btn' + (p.mobileNavMode === 'bar' ? ' active' : '') + '" data-mobile-mode="bar">' + (en ? 'Bottom Bar' : 'Bar Bawah') + '</button>' +
                  '</div>' +
                '</div>' +
                '<div class="pref-field">' +
                  '<div class="pref-label">' + (en ? 'Radial Button Side' : 'Posisi Tombol Radial') + '</div>' +
                  '<div class="seg-group">' +
                    '<button type="button" class="seg-btn' + (p.radialSide === 'right' ? ' active' : '') + '" data-radial-dock="right">' + (en ? 'Right' : 'Kanan') + '</button>' +
                    '<button type="button" class="seg-btn' + (p.radialSide === 'left' ? ' active' : '') + '" data-radial-dock="left">' + (en ? 'Left' : 'Kiri') + '</button>' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="settings-card settings-toggles-stack">' +
              this.renderToggleRow('pref-sidebar-collapsed', en ? 'Collapse Desktop Sidebar' : 'Ciutkan Sidebar Desktop', en ? 'Keep left navigation rail slim to maximize writing width.' : 'Gunakan bilah navigasi ramping agar ruang kanvas lebih luas.', p.sidebarCollapsed) +
              this.renderToggleRow('pref-contextual-toolbars', en ? 'Contextual Toolbars (Progressive Disclosure)' : 'Bilah Alat Kontekstual', en ? 'Group secondary editor tools into a clean “Tools” menu.' : 'Pindahkan tombol sekunder ke menu “⋯ Alat” agar tidak padat.', p.contextualToolbars) +
              this.renderToggleRow('pref-expandable-filters', en ? 'Expandable Card Filters' : 'Filter Kartu Ekspansif', en ? 'Collapse Arc/Year/Status filters behind a toggle button.' : 'Sembunyikan filter Arc/Tahun/Status di balik tombol Filter agar ringkas.', p.expandableFilters) +
              this.renderToggleRow('pref-ondemand-ai', en ? 'On-Demand AI Panel' : 'Panel AI Sesuai Permintaan (On-Demand)', en ? 'Hide mobile AI bottom bar until you explicitly tap AI.' : 'Sembunyikan bar bawah AI di mobile hingga Anda menekan tombol AI.', p.onDemandAiPanel) +
              this.renderToggleRow('pref-hide-radial-zen', en ? 'Hide Radial Nav in Focus Mode' : 'Sembunyikan Navigasi Radial di Mode Fokus', en ? 'Keep focus mode completely clean.' : 'Kanvas fokus benar-benar bebas tombol mengambang.', p.hideRadialInZen) +
              this.renderToggleRow('pref-reduced-glass', en ? 'Lightweight Solid Surfaces (Disable Blur)' : 'Mode Permukaan Solid (Tanpa Blur)', en ? 'Disable backdrop blur for maximum performance.' : 'Nonaktifkan efek blur kaca demi performa ringan.', p.reducedGlass) +
            '</div>' +
          '</div>'
        );
      }

      if (tab === 'accessibility') {
        return (
          '<div class="settings-panel">' +
            '<div class="settings-panel-head"><h2>' + TWBibleView.esc(this.t('settings.cat.accessibility')) + '</h2><p class="section-sub">' + (en ? 'Ensure readability, comfortable touch targets, reduced motion, and keyboard control.' : 'Pastikan keterbacaan tinggi, target sentuh nyaman, animasi minim, dan dukungan keyboard.') + '</p></div>' +
            '<div class="settings-card settings-toggles-stack">' +
              this.renderToggleRow('pref-high-contrast', en ? 'High Contrast Mode' : 'Mode Kontras Tinggi', en ? 'Sharpen borders, text contrast, and focus rings across all views.' : 'Pertajam kontras teks, garis batas, dan indikator fokus.', p.highContrast) +
              this.renderToggleRow('pref-reduced-motion', en ? 'Reduced Motion' : 'Kurangi Animasi (Reduced Motion)', en ? 'Minimize transitions and disable radial spring animations.' : 'Matikan animasi transisi dan efek pegas menu radial.', p.reducedMotion) +
              this.renderToggleRow('pref-touch-targets', en ? 'Comfortable Touch Targets (≥ 44px)' : 'Target Sentuh Nyaman (≥ 44px)', en ? 'Keep buttons and controls generously sized for touch input.' : 'Pertahankan ukuran minimum tombol agar nyaman ditekan di layar sentuh.', p.comfortableTouchTargets) +
              this.renderToggleRow('pref-keyboard-hints', en ? 'Keyboard Shortcut Hints' : 'Petunjuk Pintasan Keyboard', en ? 'Show key hints such as Ctrl+K and Esc in dialogs.' : 'Tampilkan label pintasan seperti Ctrl+K dan Esc.', p.keyboardHints) +
            '</div>' +
            '<div class="settings-card">' +
              '<div class="slider-field">' +
                '<div class="slider-head"><label for="pref-ui-scale">' + (en ? 'Interface Scaling' : 'Skala Antarmuka') + '</label><span class="mono">' + p.uiScale + '%</span></div>' +
                '<input id="pref-ui-scale" type="range" min="90" max="115" step="5" value="' + p.uiScale + '" />' +
              '</div>' +
              '<div class="callout-info" style="margin-top:12px;">' +
                '<strong>' + (en ? 'Keyboard Shortcuts' : 'Pintasan Keyboard') + ':</strong> ' +
                '<code>Ctrl+K</code> ' + (en ? 'Quick Search' : 'Pencarian Cepat') + ' · ' +
                '<code>Ctrl+B / I</code> ' + (en ? 'Bold / Italic' : 'Tebal / Miring') + ' · ' +
                '<code>Ctrl+Z / Y</code> Undo / Redo · ' +
                '<code>Esc</code> ' + (en ? 'Close Modal / Exit Focus' : 'Tutup Dialog / Keluar Fokus') +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }

      if (tab === 'ai') {
        return (
          '<div class="settings-panel">' +
            '<div class="settings-panel-head"><h2>' + TWBibleView.esc(this.t('settings.cat.ai')) + '</h2><p class="section-sub">' + (en ? 'Customize how the AI Writing Agent panel appears in Ruang Tulis.' : 'Atur tampilan dan tata letak panel Asisten AI di Ruang Tulis.') + '</p></div>' +
            '<div class="settings-card">' +
              '<div class="pref-grid-2">' +
                '<div class="pref-field">' +
                  '<div class="pref-label">' + (en ? 'Desktop Panel Position' : 'Posisi Panel AI (Desktop)') + '</div>' +
                  '<div class="seg-group">' +
                    '<button type="button" class="seg-btn' + (p.aiPanelPosition === 'right' ? ' active' : '') + '" data-ai-pos="right">' + (en ? 'Right Side' : 'Sisi Kanan') + '</button>' +
                    '<button type="button" class="seg-btn' + (p.aiPanelPosition === 'left' ? ' active' : '') + '" data-ai-pos="left">' + (en ? 'Left Side' : 'Sisi Kiri') + '</button>' +
                  '</div>' +
                '</div>' +
                '<div class="pref-field">' +
                  '<label class="pref-label" for="pref-ai-size">' + (en ? 'Panel Size' : 'Ukuran Panel') + '</label>' +
                  '<select id="pref-ai-size" class="select">' +
                    '<option value="compact"' + (p.aiPanelSize === 'compact' ? ' selected' : '') + '>' + (en ? 'Compact (320px)' : 'Ringkas (320px)') + '</option>' +
                    '<option value="medium"' + (p.aiPanelSize === 'medium' ? ' selected' : '') + '>' + (en ? 'Standard (375px)' : 'Standar (375px)') + '</option>' +
                    '<option value="wide"' + (p.aiPanelSize === 'wide' ? ' selected' : '') + '>' + (en ? 'Wide (450px)' : 'Lebar (450px)') + '</option>' +
                  '</select>' +
                '</div>' +
              '</div>' +
              '<div class="pref-field" style="margin-top:12px;">' +
                '<label class="pref-label" for="pref-ai-style">' + (en ? 'AI Output Presentation' : 'Tampilan Hasil AI') + '</label>' +
                '<select id="pref-ai-style" class="select">' +
                  '<option value="concise"' + (p.aiResponseStyle === 'concise' ? ' selected' : '') + '>' + (en ? 'Concise (Clean chat stream)' : 'Ringkas (Alur bersih)') + '</option>' +
                  '<option value="detailed"' + (p.aiResponseStyle === 'detailed' ? ' selected' : '') + '>' + (en ? 'Detailed (Includes role taglines & notices)' : 'Lengkap (Dengan deskripsi peran)') + '</option>' +
                '</select>' +
              '</div>' +
            '</div>' +
            '<div class="settings-card settings-toggles-stack">' +
              this.renderToggleRow('pref-ai-default-open', en ? 'Expanded by Default in Writing Space' : 'Buka Panel Otomatis saat Masuk Ruang Tulis', en ? 'Automatically open the desktop AI side dock.' : 'Buka panel AI secara otomatis di tampilan desktop.', p.aiPanelDefaultOpen) +
              this.renderToggleRow('pref-ai-expand-diff', en ? 'Auto-Expand Revision Diff Previews' : 'Otomatis Buka Pratinjau Diff Usulan', en ? 'Show line diff details immediately on AI revision proposals.' : 'Tampilkan rincian diff baris-per-baris langsung pada kartu usulan.', p.aiAutoExpandDiff) +
              this.renderToggleRow('pref-ai-context-tags', en ? 'Show Context Pills & Metadata' : 'Tampilkan Tag Konteks & Metadata', en ? 'Display active canon context chips in the AI panel.' : 'Tampilkan pill konteks bab/kartu/audit di panel AI.', p.aiShowContextTags) +
            '</div>' +
            '<div class="callout-info">' +
              '<strong>' + (en ? 'Architecture Boundary' : 'Batasan Arsitektur') + ':</strong> ' +
              (en ? 'These preferences control UI layout only. System prompts, model routing, eligibility, hard gates, and inference activation remain untouched.' : 'Pengaturan ini hanya mengatur tampilan UI. System prompt, model routing, eligibility, hard gate, dan aktivasi inference tidak diubah.') +
            '</div>' +
          '</div>'
        );
      }

      if (tab === 'account') {
        return (
          '<div class="settings-panel">' +
            '<div class="settings-panel-head"><h2>' + TWBibleView.esc(this.t('settings.cat.account')) + '</h2><p class="section-sub">' + (en ? 'Manage your existing session and writer whitelist using the built-in studio gateway.' : 'Gunakan konfigurasi akun dan autentikasi bawaan Studio tanpa sistem login tambahan.') + '</p></div>' +
            '<div class="settings-card">' +
              '<div class="info-kv-list">' +
                '<div class="info-kv"><span>' + (en ? 'Storage Mode' : 'Mode Penyimpanan') + '</span><strong class="mono">' + TWBibleView.esc(meta.mode.toUpperCase()) + '</strong></div>' +
                '<div class="info-kv"><span>' + (en ? 'Auth Required' : 'Proteksi Akses') + '</span><strong>' + (auth.authRequired ? (en ? 'Private (Login Required)' : 'Privat (Wajib Login)') : (en ? 'Local Studio Mode' : 'Mode Studio Lokal')) + '</strong></div>' +
                '<div class="info-kv"><span>' + (en ? 'Google OAuth' : 'Google OAuth') + '</span><strong>' + (auth.googleConfigured ? (en ? 'Configured' : 'Terkonfigurasi') : (en ? 'Not configured locally' : 'Tidak aktif di mode lokal')) + '</strong></div>' +
                (auth.user ? '<div class="info-kv"><span>' + (en ? 'Active Writer' : 'Penulis Aktif') + '</span><strong class="mono">' + TWBibleView.esc(auth.user.email) + '</strong></div>' : '') +
              '</div>' +
              '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px;">' +
                '<button type="button" class="btn btn-primary btn-sm" id="settings-open-auth-modal">' + (en ? 'Open Account & Access Manager' : 'Kelola Akun, Whitelist &amp; PIN') + '</button>' +
                (auth.googleConfigured && !auth.unlocked ? '<a class="btn btn-ghost btn-sm" href="' + TWStorage.getGoogleLoginUrl() + '">' + TWBibleView.esc(this.t('profile.loginGoogle')) + '</a>' : '') +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }

      /* J. About */
      var canon = this.doc ? TWStudioMeta.extractCanonVersion(this.doc) : { label: '—', checkpointCode: '—' };
      var relHtml = TWStudioMeta.RELEASE_NOTES.map(function (rn) {
        var list = (rn.items[en ? 'en' : 'id'] || []).map(function (it) {
          return '<li>' + TWBibleView.esc(it) + '</li>';
        }).join('');
        return '<div class="release-note-block">' +
          '<div class="release-note-head"><strong class="mono">' + TWBibleView.esc(rn.version) + '</strong><span class="section-sub mono">' + TWBibleView.esc(rn.date) + '</span></div>' +
          '<div style="font-weight:600;margin:4px 0 6px;">' + TWBibleView.esc(rn.title[en ? 'en' : 'id']) + '</div>' +
          '<ul class="release-note-list">' + list + '</ul>' +
        '</div>';
      }).join('');

      return (
        '<div class="settings-panel">' +
          '<div class="settings-panel-head"><h2>' + TWBibleView.esc(this.t('settings.cat.about')) + '</h2><p class="section-sub">The World Studio · https://theworld.my.id</p></div>' +
          '<div class="settings-card">' +
            '<h3>' + (en ? 'Build & Studio Information' : 'Informasi Versi &amp; Build') + '</h3>' +
            '<div class="info-kv-list" style="margin-top:10px;">' +
              '<div class="info-kv"><span>' + (en ? 'Application Version' : 'Versi Aplikasi') + '</span><strong class="mono">v' + TWBibleView.esc(meta.appVersion || TWStudioMeta.APP_VERSION) + '</strong></div>' +
              '<div class="info-kv"><span>' + (en ? 'UI Release' : 'Rilis Antarmuka') + '</span><strong class="mono">' + TWBibleView.esc(TWStudioMeta.UI_RELEASE_ID) + '</strong></div>' +
              '<div class="info-kv"><span>' + (en ? 'Active Canon' : 'Edisi Kanon Aktif') + '</span><strong class="mono">' + TWBibleView.esc(canon.label) + ' · ' + TWBibleView.esc(canon.checkpointCode || '—') + '</strong></div>' +
              '<div class="info-kv"><span>' + (en ? 'Preference Contract' : 'Kontrak Sinkronisasi') + '</span><strong class="mono">tw-ux-002-ui-prefs-v1</strong></div>' +
            '</div>' +
          '</div>' +
          '<div class="settings-card">' +
            '<h3>' + (en ? 'Release Notes' : 'Catatan Rilis') + '</h3>' +
            relHtml +
          '</div>' +
          '<div class="settings-card">' +
            '<h3>' + (en ? 'Preferences Backup & Reset' : 'Cadangan &amp; Reset Preferensi') + '</h3>' +
            '<p class="section-sub">' + (en ? 'Reset only resets UI preferences (themes, typography, layout). Your Story Bible and manuscripts remain untouched.' : 'Reset hanya mengembalikan preferensi UI (tema, font, tata letak) tanpa menyentuh Story Bible atau draf naskah.') + '</p>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">' +
              '<button type="button" class="btn btn-ghost btn-sm" id="pref-export-json">' + (en ? 'Export UI Prefs (.json)' : 'Ekspor Preferensi (.json)') + '</button>' +
              '<input type="file" id="pref-import-file" accept=".json,application/json" hidden />' +
              '<button type="button" class="btn btn-ghost btn-sm" id="pref-import-json">' + (en ? 'Import UI Prefs (.json)' : 'Impor Preferensi (.json)') + '</button>' +
              '<button type="button" class="btn btn-rose btn-sm" id="pref-reset-all">' + (en ? 'Reset All Preferences' : 'Reset Semua Preferensi') + '</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    },

    renderColorControlHtml(key, label, value) {
      return (
        '<div class="color-control-item">' +
          '<label class="pref-label" for="pref-color-' + key + '">' + TWBibleView.esc(label) + '</label>' +
          '<div class="color-input-row">' +
            '<input type="color" id="pref-color-' + key + '" data-custom-color="' + key + '" value="' + TWBibleView.esc(value) + '" />' +
            '<input type="text" class="input mono color-hex-input" data-custom-hex="' + key + '" value="' + TWBibleView.esc(value) + '" maxlength="7" aria-label="' + TWBibleView.esc(label) + ' Hex" />' +
          '</div>' +
        '</div>'
      );
    },

    renderToggleRow(id, title, desc, checked) {
      return (
        '<label class="pref-toggle-row" for="' + id + '">' +
          '<div><strong>' + TWBibleView.esc(title) + '</strong><div class="section-sub">' + TWBibleView.esc(desc) + '</div></div>' +
          '<input type="checkbox" id="' + id + '" ' + (checked ? 'checked' : '') + ' />' +
        '</label>'
      );
    },

    bindSettingsEvents(container) {
      var backBtn = container.querySelector('#settings-back-btn');
      if (backBtn) {
        backBtn.addEventListener('click', function () {
          app.switchView(app.lastStudioView || 'dashboard');
        });
      }

      container.querySelectorAll('[data-settings-tab]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          app.settingsTab = btn.getAttribute('data-settings-tab');
          app.renderSettingsView();
        });
      });

      /* A. Profile */
      var nameInp = container.querySelector('#pref-profile-name');
      if (nameInp) nameInp.addEventListener('input', function () {
        app.updateUiPref('profile', { displayName: nameInp.value }, { preserveFocusId: 'pref-profile-name', skipRerender: true });
      });
      var bioInp = container.querySelector('#pref-profile-bio');
      if (bioInp) bioInp.addEventListener('input', function () {
        app.updateUiPref('profile', { bio: bioInp.value }, { preserveFocusId: 'pref-profile-bio', skipRerender: true });
      });
      var upBtn = container.querySelector('#pref-avatar-upload-btn');
      var fileInp = container.querySelector('#pref-avatar-file');
      if (upBtn && fileInp) {
        upBtn.addEventListener('click', function () { fileInp.click(); });
        fileInp.addEventListener('change', async function () {
          var f = fileInp.files && fileInp.files[0];
          if (!f) return;
          try {
            var dataUrl = await resizeAvatarFileToDataUrl(f);
            app.updateUiPref('profile', { picture: dataUrl });
            app.toast(app.isEn() ? 'Profile picture updated.' : 'Foto profil diperbarui.');
          } catch (err) {
            app.toast(err.message || 'Gagal memuat gambar.');
          }
        });
      }
      var gPicBtn = container.querySelector('#pref-avatar-google-btn');
      if (gPicBtn) {
        gPicBtn.addEventListener('click', function () {
          var auth = TWStorage.getAuthState();
          if (auth.user && auth.user.picture) {
            app.updateUiPref('profile', { picture: auth.user.picture });
          }
        });
      }
      var clrPicBtn = container.querySelector('#pref-avatar-clear-btn');
      if (clrPicBtn) {
        clrPicBtn.addEventListener('click', function () {
          app.updateUiPref('profile', { picture: '' });
        });
      }
      container.querySelectorAll('[data-avatar-preset]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-avatar-preset');
          var pr = PRESET_AVATARS.filter(function (x) { return x.id === id; })[0];
          if (pr) app.updateUiPref('profile', { picture: buildSvgAvatarDataUrl(pr) });
        });
      });

      /* B. Language */
      var uiLangSel = container.querySelector('#pref-ui-language');
      if (uiLangSel) uiLangSel.addEventListener('change', function () {
        app.updateUiPref('uiLanguage', uiLangSel.value);
      });
      var msLangSel = container.querySelector('#pref-ms-language');
      if (msLangSel) msLangSel.addEventListener('change', function () {
        app.updateUiPref('manuscriptLanguage', msLangSel.value);
      });

      /* C. Appearance */
      container.querySelectorAll('[data-color-mode]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          app.updateUiPref('colorMode', btn.getAttribute('data-color-mode'));
        });
      });
      container.querySelectorAll('[data-preset-choice]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var pid = btn.getAttribute('data-preset-choice');
          var next = Object.assign({}, app.uiPrefs, {
            themePreset: pid,
            customTheme: Object.assign({}, app.uiPrefs.customTheme, { enabled: false })
          });
          var saved = TWStorage.saveUiPrefs(next);
          app.applyUiPrefs(saved);
          app.renderSettingsView();
        });
      });
      function buildSeededCustomPatch(extraPatch) {
        var patch = {};
        if (!app.uiPrefs || !app.uiPrefs.customTheme || !app.uiPrefs.customTheme.enabled) {
          var pal = TWStudioMeta.resolveAppearanceTokens(app.uiPrefs, app.isSystemDark()).palette;
          patch.accent = pal.accent;
          patch.bg = pal.bg;
          patch.surface = pal.surface;
          patch.text = pal.text;
          patch.border = pal.border;
        }
        return Object.assign(patch, extraPatch || {});
      }
      function syncAppearanceDomState(editedKey) {
        var p = app.uiPrefs;
        var en = app.isEn();
        var resolved = TWStudioMeta.resolveAppearanceTokens(p, app.isSystemDark());
        var ct = p.customTheme || {};
        var enChk = container.querySelector('#pref-custom-enabled');
        if (enChk) enChk.checked = Boolean(ct.enabled);
        container.querySelectorAll('[data-preset-choice]').forEach(function (btn) {
          var pid = btn.getAttribute('data-preset-choice');
          btn.classList.toggle('active', !ct.enabled && p.themePreset === pid);
        });
        ['accent', 'bg', 'surface', 'text', 'border'].forEach(function (k) {
          if (k === editedKey) return;
          var val = ct.enabled ? ct[k] : resolved.palette[k];
          if (!val) return;
          var colEl = container.querySelector('[data-custom-color="' + k + '"]');
          if (colEl) colEl.value = val;
          var hexEl = container.querySelector('[data-custom-hex="' + k + '"]');
          if (hexEl) hexEl.value = String(val).toUpperCase();
        });
        var badge = container.querySelector('.contrast-badge');
        if (badge) {
          var contrastBg = resolved.contrastBg;
          var contrastPass = contrastBg >= 4.5;
          badge.className = 'contrast-badge ' + (contrastPass ? 'pass' : 'warn');
          badge.innerHTML =
            '<span>' + (contrastPass ? '✓ WCAG AA' : '⚠ ' + (en ? 'Low Contrast' : 'Kontras Rendah')) + '</span>' +
            '<strong class="mono">' + contrastBg + ':1</strong>' +
            '<span class="section-sub">' + (en ? '(Target ≥ 4.5:1 for long-session reading)' : '(Disarankan ≥ 4.5:1 untuk kenyamanan baca jangka panjang)') + '</span>';
        }
      }
      var customChk = container.querySelector('#pref-custom-enabled');
      if (customChk) customChk.addEventListener('change', function () {
        var patch = customChk.checked ? buildSeededCustomPatch({ enabled: true }) : { enabled: false };
        app.updateUiPref('customTheme', patch, { skipRerender: true });
        syncAppearanceDomState(null);
      });
      container.querySelectorAll('[data-custom-color]').forEach(function (inp) {
        inp.addEventListener('input', function () {
          var k = inp.getAttribute('data-custom-color');
          var extra = { enabled: true };
          extra[k] = inp.value;
          app.updateUiPref('customTheme', buildSeededCustomPatch(extra), { skipRerender: true });
          var hexEl = container.querySelector('[data-custom-hex="' + k + '"]');
          if (hexEl) hexEl.value = inp.value.toUpperCase();
          syncAppearanceDomState(k);
        });
        inp.addEventListener('change', function () {
          syncAppearanceDomState(inp.getAttribute('data-custom-color'));
        });
      });
      container.querySelectorAll('[data-custom-hex]').forEach(function (inp) {
        function commitHex(normalizeInputText) {
          var k = inp.getAttribute('data-custom-hex');
          var clean = TWStudioMeta.sanitizeHexColor(inp.value, null);
          if (!clean) return;
          var extra = { enabled: true };
          extra[k] = clean;
          app.updateUiPref('customTheme', buildSeededCustomPatch(extra), { skipRerender: true });
          var colEl = container.querySelector('[data-custom-color="' + k + '"]');
          if (colEl) colEl.value = clean;
          if (normalizeInputText) inp.value = clean.toUpperCase();
          syncAppearanceDomState(k);
        }
        inp.addEventListener('input', function () { commitHex(false); });
        inp.addEventListener('change', function () { commitHex(true); });
      });
      var resetAppBtn = container.querySelector('#pref-reset-appearance');
      if (resetAppBtn) {
        resetAppBtn.addEventListener('click', function () {
          var next = Object.assign({}, app.uiPrefs, {
            colorMode: TWStudioMeta.DEFAULT_UI_PREFS.colorMode,
            themePreset: TWStudioMeta.DEFAULT_UI_PREFS.themePreset,
            customTheme: Object.assign({}, TWStudioMeta.DEFAULT_CUSTOM_THEME)
          });
          var saved = TWStorage.saveUiPrefs(next);
          app.applyUiPrefs(saved);
          app.renderSettingsView();
          app.toast(app.isEn() ? 'Appearance reset to default.' : 'Tampilan dikembalikan ke default.');
        });
      }

      /* D. Typography */
      var uiFontSel = container.querySelector('#pref-ui-font');
      if (uiFontSel) uiFontSel.addEventListener('change', function () { app.updateUiPref('uiFont', uiFontSel.value); });
      var edFontSel = container.querySelector('#pref-editor-font');
      if (edFontSel) edFontSel.addEventListener('change', function () { app.updateUiPref('editorFont', edFontSel.value); });

      [
        ['#pref-ms-fontsize', 'fontSize', Number],
        ['#pref-ms-lineheight', 'lineHeight', Number],
        ['#pref-ms-paraspacing', 'paragraphSpacing', Number],
        ['#pref-ms-letterspacing', 'letterSpacing', Number],
        ['#pref-ms-width', 'manuscriptWidth', Number],
        ['#pref-ui-scale', 'uiScale', Number]
      ].forEach(function (row) {
        var el = container.querySelector(row[0]);
        if (!el) return;
        el.addEventListener('input', function () {
          app.updateUiPref(row[1], row[2](el.value), { skipRerender: true });
          var headVal = el.parentNode && el.parentNode.querySelector('.slider-head span');
          if (headVal) {
            var unit = row[1] === 'fontSize' || row[1] === 'manuscriptWidth' ? ' px' : (row[1] === 'uiScale' ? '%' : (row[1] === 'lineHeight' ? '' : ' em'));
            headVal.textContent = el.value + unit;
          }
        });
      });

      /* E. Writing Preferences */
      var alignSel = container.querySelector('#pref-ms-align');
      if (alignSel) alignSel.addEventListener('change', function () { app.updateUiPref('manuscriptAlign', alignSel.value); });
      var indentSel = container.querySelector('#pref-ms-indent');
      if (indentSel) indentSel.addEventListener('change', function () { app.updateUiPref('paragraphIndent', indentSel.value); });
      var tbVisSel = container.querySelector('#pref-toolbar-vis');
      if (tbVisSel) tbVisSel.addEventListener('change', function () { app.updateUiPref('toolbarVisibility', tbVisSel.value); });

      [
        ['#pref-focus-mode', 'focusMode'],
        ['#pref-distraction-free', 'distractionFree'],
        ['#pref-show-outline', 'showSceneOutline'],
        ['#pref-show-copilot', 'showCopilotSidebar'],
        ['#pref-show-meter', 'showWordTargetMeter'],
        ['#pref-spellcheck', 'spellcheckEnabled'],
        ['#pref-typewriter-pad', 'typewriterScrolling'],
        ['#pref-sidebar-collapsed', 'sidebarCollapsed'],
        ['#pref-contextual-toolbars', 'contextualToolbars'],
        ['#pref-expandable-filters', 'expandableFilters'],
        ['#pref-ondemand-ai', 'onDemandAiPanel'],
        ['#pref-hide-radial-zen', 'hideRadialInZen'],
        ['#pref-reduced-glass', 'reducedGlass'],
        ['#pref-high-contrast', 'highContrast'],
        ['#pref-reduced-motion', 'reducedMotion'],
        ['#pref-touch-targets', 'comfortableTouchTargets'],
        ['#pref-keyboard-hints', 'keyboardHints'],
        ['#pref-ai-default-open', 'aiPanelDefaultOpen'],
        ['#pref-ai-expand-diff', 'aiAutoExpandDiff'],
        ['#pref-ai-context-tags', 'aiShowContextTags']
      ].forEach(function (pair) {
        var chk = container.querySelector(pair[0]);
        if (chk) chk.addEventListener('change', function () {
          app.updateUiPref(pair[1], chk.checked);
        });
      });

      /* F. Layout */
      container.querySelectorAll('[data-density-choice]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          app.updateUiPref('layoutDensity', btn.getAttribute('data-density-choice'));
        });
      });
      container.querySelectorAll('[data-mobile-mode]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          app.updateUiPref('mobileNavMode', btn.getAttribute('data-mobile-mode'));
        });
      });
      container.querySelectorAll('[data-radial-dock]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          app.updateUiPref('radialSide', btn.getAttribute('data-radial-dock'));
        });
      });

      /* H. AI */
      container.querySelectorAll('[data-ai-pos]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          app.updateUiPref('aiPanelPosition', btn.getAttribute('data-ai-pos'));
        });
      });
      var aiSizeSel = container.querySelector('#pref-ai-size');
      if (aiSizeSel) aiSizeSel.addEventListener('change', function () { app.updateUiPref('aiPanelSize', aiSizeSel.value); });
      var aiStyleSel = container.querySelector('#pref-ai-style');
      if (aiStyleSel) aiStyleSel.addEventListener('change', function () { app.updateUiPref('aiResponseStyle', aiStyleSel.value); });

      /* I. Account */
      var openAuthBtn = container.querySelector('#settings-open-auth-modal');
      if (openAuthBtn) openAuthBtn.addEventListener('click', function () { app.openAuthModal(); });

      /* J. About */
      var expPrefsBtn = container.querySelector('#pref-export-json');
      if (expPrefsBtn) {
        expPrefsBtn.addEventListener('click', function () {
          var payload = TWStorage.buildPrefsSyncContractPayload(app.uiPrefs);
          TWStorage.downloadFile('the-world-ui-preferences.json', JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
          app.toast(app.isEn() ? 'Preferences exported.' : 'Preferensi UI diekspor.');
        });
      }
      var impPrefsBtn = container.querySelector('#pref-import-json');
      var impPrefsFile = container.querySelector('#pref-import-file');
      if (impPrefsBtn && impPrefsFile) {
        impPrefsBtn.addEventListener('click', function () { impPrefsFile.click(); });
        impPrefsFile.addEventListener('change', async function () {
          var f = impPrefsFile.files && impPrefsFile.files[0];
          if (!f) return;
          try {
            var txt = await TWStorage.readUploadedFile(f);
            var imported = TWStorage.importUiPrefsJson(txt);
            app.applyUiPrefs(imported);
            app.applyLocale();
            app.renderSettingsView();
            app.toast(app.isEn() ? 'Preferences imported.' : 'Preferensi UI berhasil diimpor.');
          } catch (err) {
            app.toast(err.message || 'Gagal mengimpor preferensi.');
          }
          impPrefsFile.value = '';
        });
      }
      var resetAllBtn = container.querySelector('#pref-reset-all');
      if (resetAllBtn) {
        resetAllBtn.addEventListener('click', function () {
          var msg = app.isEn()
            ? 'Reset all UI preferences (themes, fonts, layout, profile) to safe defaults? Your Story Bible and chapters will not be affected.'
            : 'Kembalikan seluruh preferensi tampilan (tema, font, tata letak, profil) ke pengaturan awal? Story Bible dan naskah Anda tetap aman.';
          if (window.confirm(msg)) {
            app.resetAllUiPrefs();
          }
        });
      }
    },

    /* ==================================================================
       COMMAND PALETTE (CTRL+K)
       ================================================================== */
    openCmdPalette() {
      if (!this.doc || document.body.classList.contains('auth-locked')) return;
      document.getElementById('cmd-modal').classList.remove('hidden');
      var inp = document.getElementById('cmd-input');
      inp.value = '';
      inp.focus();
      this.runCmdSearch('');
    },

    closeCmdPalette() {
      document.getElementById('cmd-modal').classList.add('hidden');
    },

    runCmdSearch(query) {
      if (!this.doc) return;
      var q = String(query || '').trim().toLowerCase();
      var doc = this.doc;
      var results = [];

      if (!q) {
        doc.cards.slice(0, 8).forEach(function (c) {
          results.push({ kind: 'Kartu Bab', badge: c.id, title: c.title, sub: c.fields.waktu || c.group, action: function () { app.openCardDrawer(c.id); } });
        });
        doc.roots.slice(1, 6).forEach(function (rid) {
          var r = doc.nodes[rid];
          results.push({ kind: 'Volume', badge: 'V' + r.vol, title: r.title, sub: r.children.length + ' bagian', action: function () { app.openBibleNode(rid); } });
        });
      } else {
        if (this.cmdScope === 'all' || this.cmdScope === 'cards') {
          for (var i = 0; i < doc.cards.length && results.length < 30; i++) {
            var c = doc.cards[i];
            if (c.id.toLowerCase().indexOf(q) !== -1 || c.title.toLowerCase().indexOf(q) !== -1 || (c.fields.fokus || '').toLowerCase().indexOf(q) !== -1) {
              (function (card) {
                results.push({ kind: 'Kartu Bab', badge: card.id, title: card.title, sub: (card.fields.fokus || '').slice(0, 90), action: function () { app.openCardDrawer(card.id); } });
              })(c);
            }
          }
        }
        if (this.cmdScope === 'all' || this.cmdScope === 'sections') {
          for (var j = 0; j < doc.order.length && results.length < 45; j++) {
            var nid = doc.order[j];
            var n = doc.nodes[nid];
            if (n.card) continue;
            if ((n.title || '').toLowerCase().indexOf(q) !== -1 || (n.volNum && ('v' + n.volNum + '.' + (n.code || '')).toLowerCase().indexOf(q) !== -1)) {
              (function (node) {
                results.push({ kind: 'Bagian', badge: node.volNum ? ('V' + node.volNum + (node.code ? '.' + node.code : '')) : 'Dok', title: node.title, sub: 'H' + node.level + ' · ' + node.words + ' kata', action: function () { app.openBibleNode(node.id); } });
              })(n);
            }
          }
        }
        if (this.cmdScope === 'all' || this.cmdScope === 'content') {
          for (var k = 0; k < doc.paragraphs.length && results.length < 60; k++) {
            var p = doc.paragraphs[k];
            if (p.text.toLowerCase().indexOf(q) !== -1) {
              var pn = doc.nodes[p.node];
              (function (node, txt) {
                results.push({ kind: 'Paragraf', badge: node.volNum ? ('V' + node.volNum) : 'Kanon', title: node.title, sub: txt.slice(0, 110) + '…', action: function () { app.openBibleNode(node.id); } });
              })(pn, p.text);
            }
          }
        }
      }

      this.cmdResults = results;
      this.cmdSelected = 0;
      this.renderCmdResults();
    },

    renderCmdResults() {
      var box = document.getElementById('cmd-results');
      if (!this.cmdResults.length) {
        box.innerHTML = '<p class="section-sub" style="padding:18px;text-align:center;">' + (this.isEn() ? 'No matching results.' : 'Tidak ada hasil yang cocok.') + '</p>';
        return;
      }
      box.innerHTML = this.cmdResults.map(function (r, idx) {
        return '<div class="cmd-item' + (idx === app.cmdSelected ? ' selected' : '') + '" data-cmd-idx="' + idx + '">' +
          '<div style="min-width:0;">' +
            '<div style="font-weight:600;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + TWBibleView.esc(r.title) + '</div>' +
            '<div class="section-sub" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + TWBibleView.esc(r.sub) + '</div>' +
          '</div>' +
          '<span class="mono badge-chip">' + TWBibleView.esc(r.badge) + '</span>' +
        '</div>';
      }).join('');
    },

    bindGlobalUi() {
      document.querySelectorAll('.nav-item[data-view]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!app.doc) return;
          app.switchView(btn.getAttribute('data-view'));
        });
      });

      var railSettingsBtn = document.getElementById('rail-open-settings');
      if (railSettingsBtn) {
        railSettingsBtn.addEventListener('click', function () {
          if (!app.doc) return;
          app.openSettings('profile');
        });
      }

      var brandHome = document.getElementById('brand-home');
      brandHome.addEventListener('click', function () {
        if (!app.doc) return;
        app.switchView('dashboard');
      });
      brandHome.addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.key === ' ') && app.doc) {
          e.preventDefault();
          app.switchView('dashboard');
        }
      });

      document.getElementById('btn-toggle-rail').addEventListener('click', function () {
        var cur = Boolean(app.uiPrefs && app.uiPrefs.sidebarCollapsed);
        app.updateUiPref('sidebarCollapsed', !cur, { skipRerender: true });
      });

      var btnDisp = document.getElementById('btn-display-settings');
      if (btnDisp) btnDisp.addEventListener('click', function () {
        if (!app.doc) return;
        app.openSettings('appearance');
      });

      var btnProf = document.getElementById('btn-profile-menu');
      var popProf = document.getElementById('profile-menu-popover');
      if (btnProf) btnProf.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!app.doc) return;
        app.toggleProfileMenu();
      });
      if (popProf) popProf.addEventListener('click', function (e) {
        e.stopPropagation();
      });

      var btnMore = document.getElementById('btn-topbar-more');
      var popMore = document.getElementById('topbar-more-popover');
      if (btnMore && popMore) {
        btnMore.addEventListener('click', function (e) {
          e.stopPropagation();
          if (!app.doc) return;
          app.topbarMoreOpen = !app.topbarMoreOpen;
          if (app.topbarMoreOpen) app.closeProfileMenu();
          popMore.classList.toggle('hidden', !app.topbarMoreOpen);
          btnMore.setAttribute('aria-expanded', app.topbarMoreOpen ? 'true' : 'false');
        });
        popMore.addEventListener('click', function (e) {
          e.stopPropagation();
        });
      }

      document.addEventListener('click', function (e) {
        if (app.profileMenuOpen && !e.target.closest('#profile-menu-wrap')) {
          app.closeProfileMenu();
        }
        if (app.topbarMoreOpen && !e.target.closest('#topbar-io-wrap')) {
          app.closeTopbarMore();
        }
      });

      document.getElementById('btn-export-md').addEventListener('click', function () {
        if (!app.doc) return;
        app.closeTopbarMore();
        var md = TWParser.serialize(app.doc);
        var canon = TWStudioMeta.extractCanonVersion(app.doc);
        var verTag = canon.version || 'canon';
        TWStorage.downloadFile('The-World-Story-Bible-' + verTag + '.md', md, 'text/markdown;charset=utf-8');
        app.toast((app.isEn() ? 'Story Bible exported: ' : 'Berkas Story Bible diunduh: ') + verTag + '.md');
      });

      var fileImp = document.getElementById('file-import-md');
      document.getElementById('btn-import-md').addEventListener('click', function () {
        if (!app.doc) return;
        app.closeTopbarMore();
        fileImp.click();
      });
      fileImp.addEventListener('change', async function () {
        if (!app.doc) return;
        var f = fileImp.files && fileImp.files[0];
        if (!f) return;
        var text = await TWStorage.readUploadedFile(f);
        if (text.trim().length < 50) { app.toast('Berkas terlalu pendek atau kosong.'); return; }
        await app.replaceBibleMarkdown(text, 'Story Bible diperbarui dari “' + f.name + '”.');
        fileImp.value = '';
      });

      /* Command Palette */
      document.getElementById('btn-open-cmd').addEventListener('click', function () { app.openCmdPalette(); });
      document.getElementById('cmd-close').addEventListener('click', function () { app.closeCmdPalette(); });
      document.getElementById('cmd-modal').addEventListener('click', function (e) {
        if (e.target.id === 'cmd-modal') app.closeCmdPalette();
      });

      var cmdInp = document.getElementById('cmd-input');
      cmdInp.addEventListener('input', function () { app.runCmdSearch(cmdInp.value); });
      cmdInp.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          app.cmdSelected = Math.min(app.cmdResults.length - 1, app.cmdSelected + 1);
          app.renderCmdResults();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          app.cmdSelected = Math.max(0, app.cmdSelected - 1);
          app.renderCmdResults();
        } else if (e.key === 'Enter' && app.cmdResults[app.cmdSelected]) {
          e.preventDefault();
          var act = app.cmdResults[app.cmdSelected].action;
          app.closeCmdPalette();
          act();
        }
      });

      document.getElementById('cmd-filters').addEventListener('click', function (e) {
        var ch = e.target.closest('[data-scope]');
        if (!ch) return;
        app.cmdScope = ch.getAttribute('data-scope');
        document.querySelectorAll('#cmd-filters .chip').forEach(function (c) { c.classList.toggle('active', c === ch); });
        app.runCmdSearch(cmdInp.value);
      });

      document.getElementById('cmd-results').addEventListener('click', function (e) {
        var row = e.target.closest('[data-cmd-idx]');
        if (!row) return;
        var item = app.cmdResults[parseInt(row.getAttribute('data-cmd-idx'), 10)];
        if (item) { app.closeCmdPalette(); item.action(); }
      });

      /* Quick Lore Modal */
      document.getElementById('lore-close').addEventListener('click', function () {
        document.getElementById('lore-modal').classList.add('hidden');
      });
      document.getElementById('lore-modal').addEventListener('click', function (e) {
        if (e.target.id === 'lore-modal') document.getElementById('lore-modal').classList.add('hidden');
      });

      /* Cloud Writer Auth Button */
      var btnAuth = document.getElementById('btn-cloud-auth');
      if (btnAuth) {
        btnAuth.addEventListener('click', function () {
          var auth = TWStorage.getAuthState();
          if (!auth.unlocked && auth.googleConfigured) {
            window.location.href = TWStorage.getGoogleLoginUrl();
            return;
          }
          app.openAuthModal();
        });
      }
      var authClose = document.getElementById('auth-close');
      if (authClose) authClose.addEventListener('click', function () { app.closeAuthModal(); });
      var authModal = document.getElementById('auth-modal');
      if (authModal) authModal.addEventListener('click', function (e) {
        if (e.target.id === 'auth-modal') app.closeAuthModal();
      });
      document.getElementById('lore-open-bible').addEventListener('click', function () {
        var nid = app.loreNodeId;
        document.getElementById('lore-modal').classList.add('hidden');
        if (nid) app.openBibleNode(nid);
      });
      document.getElementById('lore-pin-btn').addEventListener('click', function () {
        if (!app.loreNodeId || !app.workspace) return;
        app.togglePin(app.loreNodeId);
        var isPinned = (app.workspace.pinnedRefs || []).indexOf(app.loreNodeId) !== -1;
        document.getElementById('lore-pin-btn').textContent = isPinned ? '★ Tersemat' : 'Pin ke Ruang Tulis';
      });
      document.getElementById('lore-body').addEventListener('click', function (e) {
        var refNode = e.target.closest('.ref-pill[data-node]');
        if (refNode) { app.openLoreModal(refNode.getAttribute('data-node')); return; }
        var refCard = e.target.closest('.ref-pill[data-card]');
        if (refCard) {
          document.getElementById('lore-modal').classList.add('hidden');
          app.openCardDrawer(refCard.getAttribute('data-card'));
        }
      });

      /* Global Ctrl+K & Esc */
      document.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          if (!app.doc || document.body.classList.contains('auth-locked')) return;
          e.preventDefault();
          app.openCmdPalette();
        } else if (e.key === 'Escape') {
          app.closeProfileMenu();
          app.closeTopbarMore();
          if (document.body.classList.contains('zen-active') && window.TWWriterView && TWWriterView.setZenMode) {
            TWWriterView.setZenMode(false);
          }
          app.closeCmdPalette();
          TWCardsView.closeDrawer();
          document.getElementById('lore-modal').classList.add('hidden');
          app.closeAuthModal();
          if (window.TWAiControlCenter) TWAiControlCenter.close();
        }
      });
    }
  };

  window.TWApp = app;
  window.addEventListener('DOMContentLoaded', function () {
    app.init().catch(function (err) {
      console.error(err);
      var msg = 'Gagal memuat studio: ' + (err && err.message ? err.message : 'Kesalahan tidak dikenal.');
      app.toast(msg);
      var alertEl = document.getElementById('auth-gate-alert');
      if (alertEl) {
        alertEl.textContent = msg;
        alertEl.classList.remove('hidden');
      }
    });
  });
})();
