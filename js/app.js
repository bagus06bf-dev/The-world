/*
 * The World Studio — Orkestrasi Utama, Dek Komando & Command Palette.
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

  var app = {
    doc: null,
    workspace: null,
    uiPrefs: null,
    currentView: 'dashboard',
    cmdResults: [],
    cmdSelected: 0,
    cmdScope: 'all',
    loreNodeId: null,
    pendingAuthRetry: null,
    authPromptedThisSession: false,

    async init() {
      this.uiPrefs = TWStorage.loadUiPrefs();
      this.applyUiPrefs(this.uiPrefs);

      TWBibleView.init(this);
      TWCardsView.init(this);
      TWWriterView.init(this);
      if (window.TWAiAgentPanel) TWAiAgentPanel.init(this);
      if (window.TWRadialNav) TWRadialNav.init(this, this.uiPrefs);
      this.bindGlobalUi();

      await TWStorage.detectMode();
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
        var mergedPrefs = TWStorage.loadUiPrefs(this.workspace.settings);
        this.uiPrefs = TWStorage.saveUiPrefs(mergedPrefs);
        Object.assign(this.workspace.settings, this.uiPrefs);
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
      this.refreshProgressBadges();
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
      TWBibleView.invalidateCache();

      this.closeCmdPalette();
      this.closeAuthModal();
      this.closeDisplayModal();
      if (window.TWRadialNav) TWRadialNav.close(false);
      TWCardsView.closeDrawer();
      var loreModal = document.getElementById('lore-modal');
      if (loreModal) loreModal.classList.add('hidden');

      ['view-dashboard', 'view-bible', 'view-audit', 'view-cards', 'view-writer', 'cmd-results', 'lore-body', 'drawer-body'].forEach(function (id) {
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
      document.documentElement.setAttribute('data-theme', p.theme);
      document.documentElement.setAttribute('data-ui-font', p.uiFont);
      document.documentElement.setAttribute('data-reduced-glass', p.reducedGlass ? 'true' : 'false');
      document.documentElement.setAttribute('data-hide-radial-zen', p.hideRadialInZen ? 'true' : 'false');
      if (window.TWRadialNav) {
        TWRadialNav.setSide(p.radialSide, false);
        TWRadialNav.setMode(p.mobileNavMode, false);
      }
      this.syncDisplayModalControls();
    },

    updateUiPref(key, value) {
      var next = Object.assign({}, this.uiPrefs || TWStorage.loadUiPrefs());
      next[key] = value;
      var saved = TWStorage.saveUiPrefs(next);
      this.applyUiPrefs(saved);
      if (this.workspace) {
        if (!this.workspace.settings) this.workspace.settings = {};
        Object.assign(this.workspace.settings, saved);
        this.saveWorkspace();
      }
      if ((key === 'editorFont' || key === 'fontSize' || key === 'lineHeight') && this.currentView === 'writer' && this.doc) {
        TWWriterView.render();
      }
    },

    openDisplayModal() {
      var modal = document.getElementById('display-modal');
      if (!modal) return;
      this.syncDisplayModalControls();
      modal.classList.remove('hidden');
      if (!modal.open) modal.showModal();
    },

    closeDisplayModal() {
      var modal = document.getElementById('display-modal');
      if (modal && modal.open) modal.close();
      if (modal) modal.classList.add('hidden');
    },

    syncDisplayModalControls() {
      var p = this.uiPrefs || TWStorage.loadUiPrefs();
      document.querySelectorAll('[data-theme-choice]').forEach(function (btn) {
        var active = btn.getAttribute('data-theme-choice') === p.theme;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
      });
      var uiFontSel = document.getElementById('pref-ui-font');
      if (uiFontSel) uiFontSel.value = p.uiFont;
      var edFontSel = document.getElementById('pref-editor-font');
      if (edFontSel) edFontSel.value = p.editorFont;
      document.querySelectorAll('[data-mobile-mode]').forEach(function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-mobile-mode') === p.mobileNavMode);
      });
      document.querySelectorAll('[data-radial-dock]').forEach(function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-radial-dock') === p.radialSide);
      });
      var rgChk = document.getElementById('pref-reduced-glass');
      if (rgChk) rgChk.checked = !!p.reducedGlass;
      var hzChk = document.getElementById('pref-hide-radial-zen');
      if (hzChk) hzChk.checked = !!p.hideRadialInZen;
    },

    syncDynamicHeaderMeta() {
      if (!this.doc) return;
      var canon = TWStudioMeta.extractCanonVersion(this.doc);
      var badge = document.getElementById('canon-edition-badge');
      if (badge) {
        badge.textContent = canon.isAvailable
          ? (canon.version + ' · EDISI DIMUAT')
          : 'KANON · ' + canon.status;
      }
      document.title = 'THE WORLD — Canon & Writing Studio' + (canon.isAvailable ? ' (' + canon.version + ')' : '');

      var cpEl = document.getElementById('rail-canon-checkpoint');
      if (cpEl) cpEl.textContent = canon.checkpointCode || (canon.version || 'KANON');

      var volEl = document.getElementById('badge-volumes');
      if (volEl) volEl.textContent = (this.doc.stats.volumes || 0) + ' Vol';

      var arcEl = document.getElementById('rail-arcs-meta');
      if (arcEl) arcEl.textContent = this.doc.cards.length + ' Bab · ' + (this.doc.arcs ? this.doc.arcs.length : 0) + ' Arc';
    },

    setSavePill(mode, text) {
      var pill = document.getElementById('save-status-pill');
      var txt = document.getElementById('save-status-text');
      if (!pill || !txt) return;
      pill.classList.remove('saving', 'local', 'locked');
      if (mode === 'saving' || mode === 'local' || mode === 'locked') pill.classList.add(mode);
      txt.textContent = text;
    },

    renderAvatarHtml(user, size) {
      var isLg = size === 'lg';
      var clsImg = isLg ? 'auth-avatar-lg' : 'auth-avatar-sm';
      var clsFallback = isLg ? 'auth-avatar-fallback-lg' : 'auth-avatar-fallback-sm';
      var initial = ((user && (user.name || user.email)) || 'G').trim().charAt(0).toUpperCase() || 'G';
      if (user && typeof user.picture === 'string' && user.picture.indexOf('https://') === 0) {
        return '<img class="' + clsImg + '" src="' + TWBibleView.esc(user.picture) + '" alt="" referrerpolicy="no-referrer" />';
      }
      return '<span class="' + clsFallback + '">' + TWBibleView.esc(initial) + '</span>';
    },

    refreshCloudAuthUi() {
      var btn = document.getElementById('btn-cloud-auth');
      var auth = TWStorage.getAuthState();
      var showAuthBtn = TWStorage.isCloudMode() || auth.authRequired || auth.googleConfigured || !!auth.user;

      if (TWStorage.isCloudMode() || auth.authRequired) {
        if (auth.unlocked) {
          this.setSavePill('disk', 'Cloud Sinkron');
        } else {
          this.setSavePill('locked', 'Terkunci · Wajib Masuk');
        }
      } else {
        this.setSavePill(TWStorage.isDiskMode() ? 'disk' : 'local', TWStorage.isDiskMode() ? 'Tersimpan di Disk' : 'Penyimpanan Lokal');
      }

      if (!btn) return;
      if (!showAuthBtn) {
        btn.classList.add('hidden');
        return;
      }

      btn.classList.remove('hidden', 'btn-cloud-setup', 'btn-cloud-locked', 'btn-cloud-unlocked');
      if (auth.unlocked && auth.user) {
        var shortName = (auth.user.name || auth.user.email || 'Google').split(/\s+/)[0];
        if (shortName.length > 16) shortName = shortName.slice(0, 15) + '…';
        btn.innerHTML = this.renderAvatarHtml(auth.user, 'sm') + '<span>' + TWBibleView.esc(shortName) + '</span>';
        btn.classList.add('btn-cloud-unlocked');
        btn.title = auth.user.email + ' (Penulis Aktif — Klik untuk kelola akun)';
      } else if (auth.unlocked) {
        btn.innerHTML = '🔓 <span>Kunci Aktif</span>';
        btn.classList.add('btn-cloud-unlocked');
        btn.title = 'Sesi Penulis Aktif — Klik untuk kelola akun';
      } else {
        btn.innerHTML = GOOGLE_ICON_SM + '<span>Masuk Google</span>';
        btn.classList.add('btn-cloud-locked');
        btn.title = 'Masuk dengan akun Google / Gmail';
      }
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
        if (!auth.unlocked) {
          return '';
        }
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
          html += '<p class="auth-note">Peramban ini terotentikasi menggunakan <strong>Kunci / PIN Penulis</strong>. Anda juga dapat masuk dengan Google / Gmail di bawah ini.</p>';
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
        envEmails.forEach(function (em) {
          seen[em] = true;
          rows.push({ email: em, source: 'env' });
        });
        kvEmails.forEach(function (em) {
          if (!seen[em]) {
            seen[em] = true;
            rows.push({ email: em, source: 'kv' });
          }
        });
        if (countEl) countEl.textContent = rows.length + ' email';
        if (!rows.length) {
          listEl.innerHTML = '<p class="section-sub">Belum ada email penulis terdaftar. Tambahkan Gmail Anda di bawah agar bisa login dengan Google.</p>';
          return;
        }
        listEl.innerHTML = rows.map(function (r) {
          var right = r.source === 'env'
            ? '<span class="auth-owner-tag" title="Diatur di Runtime Variables Cloudflare">ENV</span>'
            : '<button class="icon-btn" type="button" style="width:26px;height:26px;font-size:11px;" data-remove-owner="' + TWBibleView.esc(r.email) + '" title="Hapus dari daftar penulis">✕</button>';
          return '<div class="auth-owner-row">' +
            '<span class="auth-owner-email">' + TWBibleView.esc(r.email) + '</span>' +
            right +
          '</div>';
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
              app.toast('Email ' + targetEmail + ' dihapus dari daftar penulis.');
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
            if (curAuth.authRequired && !curAuth.unlocked) {
              app.lockStudio('');
            } else {
              app.refreshCloudAuthUi();
            }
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
            app.toast('Email ' + em + ' ditambahkan ke daftar penulis.');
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
          if (curAuth.authRequired && !curAuth.unlocked) {
            app.lockStudio('');
          } else {
            app.refreshCloudAuthUi();
          }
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
          if (!vo && auth.authMethod !== 'google') { errEl.textContent = 'Masukkan Kunci Lama terlebih dahulu.'; return; }
          if (vn.length < 4) { errEl.textContent = 'Kunci Baru minimal 4 karakter.'; return; }
          if (vn !== vc) { errEl.textContent = 'Konfirmasi Kunci Baru tidak cocok.'; return; }
          errEl.textContent = '';
          submitBtn.disabled = true;
          try {
            await TWStorage.changePin(vo, vn);
            app.refreshCloudAuthUi();
            app.closeAuthModal();
            app.toast('Kunci Penulis cadangan berhasil diperbarui.');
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
        if (this.handleCloudAuthError(err, function () { app.saveWorkspace(); }, null, true)) {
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
      this.setSavePill('saving', 'Menyimpan bible…');
      var md = TWParser.serialize(this.doc, serializeOpts || {});
      try {
        await TWStorage.saveBible(md);
      } catch (err) {
        if (this.handleCloudAuthError(err, function () { app.persistBible(msg, serializeOpts); }, null, false)) {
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
      this.setSavePill('saving', 'Memperbarui…');
      this.doc = TWParser.parse(md);
      TWBibleView.invalidateCache();
      try {
        await TWStorage.saveBible(md);
      } catch (err) {
        if (this.handleCloudAuthError(err, function () { app.persistBible(msg); }, null, false)) {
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
        this.toast('Bagian disematkan ke Ruang Tulis.');
      } else {
        this.workspace.pinnedRefs.splice(idx, 1);
        this.toast('Sematkan bagian dilepas.');
      }
      this.saveWorkspace();
    },

    switchView(viewName) {
      this.currentView = viewName;
      if (viewName !== 'writer' && window.TWAiAgentPanel && window.TWAiAgentPanel.onLeaveWriter) {
        window.TWAiAgentPanel.onLeaveWriter();
      }
      document.querySelectorAll('.nav-item').forEach(function (b) {
        var active = b.dataset.view === viewName;
        b.classList.toggle('active', active);
        if (active) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
      });
      document.querySelectorAll('.view').forEach(function (v) {
        v.classList.toggle('active', v.id === 'view-' + viewName);
      });
      if (window.TWRadialNav) TWRadialNav.setActiveView(viewName);
      if (viewName !== 'writer') {
        var shell = document.getElementById('app-shell');
        if (shell) shell.classList.remove('zen-mode');
        document.body.classList.remove('zen-active');
      }
      this.renderCurrentView();
    },

    renderCurrentView() {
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
          return '<h4 style="margin:12px 0 6px;color:var(--accent-cyan);">' + TWBibleView.esc(cn.title) + '</h4>' +
            TWBibleView.renderLinesHtml(cn.lines, this.doc, true);
        }.bind(this)).join('');
      }
      document.getElementById('lore-body').innerHTML = bodyHtml || '<p class="section-sub">(Bagian ini tidak memiliki teks langsung.)</p>';
      var isPinned = (this.workspace.pinnedRefs || []).indexOf(nodeId) !== -1;
      document.getElementById('lore-pin-btn').textContent = isPinned ? '★ Tersemat' : 'Pin ke Ruang Tulis';
      document.getElementById('lore-modal').classList.remove('hidden');
    },

    /* ==================================================================
       DEK KOMANDO (DASHBOARD — DATA AKTUAL & TELEMETRI SISTEM)
       ================================================================== */
    renderDashboard() {
      var container = document.getElementById('view-dashboard');
      var doc = this.doc;
      var meta = (this.workspace && this.workspace.chapterMeta) || {};
      var telemetry = TWStudioMeta.buildDashboardTelemetry(doc, this.workspace, TWStorage.getServerMeta());

      var lastChId = telemetry.checkpoint.activeChapter;
      var lastCard = doc.cardMap[lastChId] || doc.cards[0];

      var syncTone = telemetry.sync.state === 'synced' ? 'tone-emerald' : (['unsynced', 'unverified'].includes(telemetry.sync.state) ? 'tone-amber' : 'tone-cyan');
      var mcpTone = telemetry.mcp.state === 'active' ? 'tone-emerald' : 'tone-violet';
      var aiTone = telemetry.aiProvider.state === 'active' ? 'tone-emerald' : 'tone-muted';

      var issueTypes = Object.keys(telemetry.audit.byType || {});
      var issueTypeLabels = {
        'hierarki-kode': 'Hierarki Kode',
        'bagian-kosong': 'Bagian Kosong',
        'rujukan-putus': 'Rujukan Putus',
        'duplikat-heading': 'Duplikat Heading'
      };
      var unresolvedListHtml = issueTypes.length
        ? issueTypes.map(function (tKey) {
            return '<div class="telemetry-mini-row">' +
              '<span>' + TWBibleView.esc(issueTypeLabels[tKey] || tKey) + '</span>' +
              '<strong class="mono">' + telemetry.audit.byType[tKey] + '</strong>' +
            '</div>';
          }).join('')
        : '<div class="section-sub" style="color:var(--accent-emerald);">Tidak ada temuan struktural yang tersisa.</div>';

      var recentActivityHtml = telemetry.recentActivity.length
        ? telemetry.recentActivity.map(function (act) {
            var dt = '';
            try {
              dt = new Date(act.updatedAt).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
            } catch (e) { dt = act.updatedAt; }
            var stInfo = TWCardsView.getStatusInfo(act.status);
            return '<button type="button" class="activity-row" data-act-chapter="' + TWBibleView.esc(act.id) + '">' +
              '<div class="activity-main">' +
                '<span class="mono badge-chip">' + TWBibleView.esc(act.id) + '</span>' +
                '<span class="activity-title">' + TWBibleView.esc(act.title) + '</span>' +
              '</div>' +
              '<div class="activity-meta">' +
                '<span class="status-badge ' + stInfo.cls + '">' + stInfo.label + '</span>' +
                '<span class="mono">' + act.wordCount.toLocaleString('id-ID') + ' kata</span>' +
                '<span class="mono section-sub">' + TWBibleView.esc(dt) + '</span>' +
              '</div>' +
            '</button>';
          }).join('')
        : '<div class="activity-empty">' +
            '<div>Belum ada draf bab yang tersimpan pada ruang kerja aktif ini.</div>' +
            '<div class="section-sub">Checkpoint bab aktif saat ini: <strong class="mono">' + TWBibleView.esc(lastChId) + '</strong>' +
              (telemetry.bibleUpdatedAt ? (' · Pembaruan Story Bible: <span class="mono">' + TWBibleView.esc(new Date(telemetry.bibleUpdatedAt).toLocaleString('id-ID')) + '</span>') : '') +
            '</div>' +
          '</div>';

      var volCards = doc.roots.map(function (rid) {
        var r = doc.nodes[rid];
        var vNum = r.vol;
        var badge = vNum ? ('VOLUME ' + vNum) : 'KENDALI';
        var desc = vNum ? (VOLUME_DESCRIPTIONS[vNum] || '') : 'Aturan sumber, gerbang kerja & pengesahan';
        return '<button type="button" class="volume-card" data-dash-vol="' + TWBibleView.esc(rid) + '">' +
          '<div class="volume-top"><span class="volume-code">' + badge + '</span><span class="mono section-sub">' + r.children.length + ' bagian</span></div>' +
          '<div class="volume-title">' + TWBibleView.esc(r.title.replace(/^Volume \d+\s*[—–-]\s*/, '')) + '</div>' +
          '<div class="volume-owner">' + TWBibleView.esc(desc) + '</div>' +
          '<div class="volume-foot"><span>Total kata</span><strong class="mono">' + (r.totalWords || 0).toLocaleString('id-ID') + '</strong></div>' +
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
            '<span class="mono badge-chip">Rangkaian B.' + a.index + '</span>' +
            '<span class="arc-range">N' + String(a.from).padStart(3, '0') + '–N' + String(a.to).padStart(3, '0') + ' · ' + TWBibleView.esc(a.years) + '</span>' +
          '</div>' +
          '<div class="arc-title">' + TWBibleView.esc(a.title) + '</div>' +
          '<div class="progress-track" style="height:5px;"><div class="progress-fill" style="width:' + pct + '%;"></div></div>' +
          '<div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text-muted);">' +
            '<span>' + countTotal + ' bab</span><span class="mono">' + countDone + '/' + countTotal + ' ditulis</span>' +
          '</div>' +
        '</div>';
      }).join('');

      container.innerHTML =
        '<div class="view-scroll">' +
          '<div class="hero-banner">' +
            '<div class="hero-copy">' +
              '<div class="hero-meta-line mono">' +
                '<span>APP v' + TWBibleView.esc(telemetry.appVersion) + '</span>' +
                '<span class="meta-sep" aria-hidden="true">/</span>' +
                '<span>KANON ' + TWBibleView.esc(telemetry.canon.label) + '</span>' +
                '<span class="meta-sep" aria-hidden="true">/</span>' +
                '<span class="meta-checkpoint">' + TWBibleView.esc(telemetry.checkpoint.canonCheckpoint) + '</span>' +
              '</div>' +
              '<h1>' + TWBibleView.esc(doc.title) + '</h1>' +
              '<p class="hero-sub">Metrik dibaca langsung dari sumber kanon dan ruang kerja aktif.</p>' +
            '</div>' +
            '<div class="hero-actions">' +
              (lastCard ? '<button type="button" class="btn btn-primary" id="dash-resume-writer">Lanjutkan ' + TWBibleView.esc(lastCard.id) + ' →</button>' : '') +
              '<button type="button" class="btn btn-ghost" id="dash-open-audit">Audit (' + telemetry.audit.totalIssues + ')</button>' +
              '<button type="button" class="btn btn-ghost" id="dash-open-bible">Story Bible</button>' +
            '</div>' +
          '</div>' +

          '<div class="stats-grid">' +
            '<div class="stat-card">' +
              '<span class="stat-label">Kata Story Bible</span>' +
              '<span class="stat-value" style="color:var(--accent-cyan);">' + telemetry.stats.words.toLocaleString('id-ID') + '</span>' +
              '<span class="stat-sub">' + telemetry.stats.volumes + ' vol · ' + telemetry.stats.sections.toLocaleString('id-ID') + ' bagian</span>' +
            '</div>' +
            '<div class="stat-card">' +
              '<span class="stat-label">Progres Bab</span>' +
              '<span class="stat-value" style="color:var(--accent-gold);">' + telemetry.progress.writtenCount + ' <small class="stat-denom">/ ' + telemetry.stats.cards + '</small></span>' +
              '<span class="stat-sub">' + telemetry.progress.percent + '% · ' + telemetry.progress.totalManuscriptWords.toLocaleString('id-ID') + ' kata</span>' +
            '</div>' +
            '<div class="stat-card">' +
              '<span class="stat-label">Checkpoint Bab</span>' +
              '<span class="stat-value" style="color:var(--accent-violet);">' + TWBibleView.esc(telemetry.checkpoint.activeChapter) + '</span>' +
              '<span class="stat-sub">' + telemetry.stats.arcs + ' rangkaian · ' + TWBibleView.esc(telemetry.checkpoint.canonCheckpoint) + '</span>' +
            '</div>' +
            '<div class="stat-card">' +
              '<span class="stat-label">Skor Audit</span>' +
              '<span class="stat-value" style="color:var(--accent-emerald);">' + telemetry.audit.score + '%</span>' +
              '<span class="stat-sub">' + telemetry.audit.errors + ' kritis · ' + telemetry.audit.warnings + ' warn · ' + telemetry.audit.infos + ' info</span>' +
            '</div>' +
          '</div>' +

          '<div class="telemetry-grid">' +
            '<div class="telemetry-card">' +
              '<div class="telemetry-head">' +
                '<span class="telemetry-title">Sinkronisasi</span>' +
                '<span class="status-inline ' + syncTone + '"><span class="status-dot"></span>' + TWBibleView.esc(telemetry.sync.badge) + '</span>' +
              '</div>' +
              '<div class="telemetry-value">' + TWBibleView.esc(telemetry.sync.label) + '</div>' +
              '<p class="telemetry-desc">' + TWBibleView.esc(telemetry.sync.detail) + '</p>' +
            '</div>' +

            '<div class="telemetry-card">' +
              '<div class="telemetry-head">' +
                '<span class="telemetry-title">Remote MCP</span>' +
                '<span class="status-inline ' + mcpTone + '"><span class="status-dot"></span>' + TWBibleView.esc(telemetry.mcp.badge) + '</span>' +
              '</div>' +
              '<div class="telemetry-value">' + TWBibleView.esc(telemetry.mcp.label) + '</div>' +
              '<p class="telemetry-desc">' + TWBibleView.esc(telemetry.mcp.detail) + '</p>' +
            '</div>' +

            '<div class="telemetry-card">' +
              '<div class="telemetry-head">' +
                '<span class="telemetry-title">AI Provider</span>' +
                '<span class="status-inline ' + aiTone + '"><span class="status-dot"></span>' + TWBibleView.esc(telemetry.aiProvider.badge) + '</span>' +
              '</div>' +
              '<div class="telemetry-value">' + TWBibleView.esc(telemetry.aiProvider.label) + '</div>' +
              '<p class="telemetry-desc">' + TWBibleView.esc(telemetry.aiProvider.detail) + '</p>' +
            '</div>' +

            '<div class="telemetry-card">' +
              '<div class="telemetry-head">' +
                '<span class="telemetry-title">Temuan Kanon</span>' +
                '<span class="status-inline ' + (telemetry.audit.totalIssues ? 'tone-rose' : 'tone-emerald') + '"><span class="status-dot"></span>' + telemetry.audit.totalIssues + ' aktif</span>' +
              '</div>' +
              '<div class="telemetry-mini-list">' + unresolvedListHtml + '</div>' +
              '<button type="button" class="btn btn-ghost btn-xs" id="dash-audit-inline" style="margin-top:auto;align-self:flex-start;">Buka Perapian &amp; Audit →</button>' +
            '</div>' +
          '</div>' +

          '<div class="section-head"><div><h2>Aktivitas Terakhir</h2><p class="section-sub">Riwayat perubahan naskah dan checkpoint terbaru dari ruang kerja aktif.</p></div></div>' +
          '<div class="activity-card">' + recentActivityHtml + '</div>' +

          '<div class="section-head"><div><h2>' + telemetry.stats.volumes + ' Volume Kanon &amp; Kendali Sumber</h2><p class="section-sub">Klik kartu volume untuk membuka pembaca dan penyunting Story Bible.</p></div></div>' +
          '<div class="volumes-grid">' + volCards + '</div>' +

          '<div class="section-head"><div><h2>' + telemetry.stats.arcs + ' Rangkaian Utama (V8.B)</h2><p class="section-sub">Klik rangkaian untuk menyaring kartu bab N001–N550 pada rentang tersebut.</p></div></div>' +
          '<div class="arcs-grid">' + arcCards + '</div>' +
        '</div>';

      var btnRes = container.querySelector('#dash-resume-writer');
      if (btnRes && lastCard) btnRes.addEventListener('click', function () { app.openInWriter(lastCard.id); });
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
        box.innerHTML = '<p class="section-sub" style="padding:18px;text-align:center;">Tidak ada hasil yang cocok.</p>';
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
      document.querySelectorAll('.nav-item').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!app.doc) return;
          app.switchView(btn.getAttribute('data-view'));
        });
      });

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
        var collapsed = document.getElementById('app-shell').classList.toggle('rail-collapsed');
        this.setAttribute('aria-expanded', String(!collapsed));
      });

      /* Display Settings Modal */
      var btnDisp = document.getElementById('btn-display-settings');
      if (btnDisp) btnDisp.addEventListener('click', function () { app.openDisplayModal(); });
      var btnDispClose = document.getElementById('display-close');
      if (btnDispClose) btnDispClose.addEventListener('click', function () { app.closeDisplayModal(); });
      var dispModal = document.getElementById('display-modal');
      dispModal.addEventListener('cancel', function (e) {
        e.preventDefault();
        app.closeDisplayModal();
      });
      document.querySelectorAll('[data-file-action]').forEach(function (button) {
        button.addEventListener('click', function () {
          if (!app.doc) return;
          app.closeDisplayModal();
          document.getElementById(button.dataset.fileAction).click();
        });
      });
      if (dispModal) dispModal.addEventListener('click', function (e) {
        if (e.target.id === 'display-modal') app.closeDisplayModal();
      });

      document.querySelectorAll('[data-theme-choice]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var t = btn.getAttribute('data-theme-choice');
          app.updateUiPref('theme', t);
          var info = TWStudioMeta.THEMES.filter(function (x) { return x.id === t; })[0];
          app.toast('Tema beralih ke ' + (info ? info.label : t) + '.');
        });
      });

      var prefUiFont = document.getElementById('pref-ui-font');
      if (prefUiFont) prefUiFont.addEventListener('change', function () {
        app.updateUiPref('uiFont', prefUiFont.value);
      });

      var prefEdFont = document.getElementById('pref-editor-font');
      if (prefEdFont) prefEdFont.addEventListener('change', function () {
        app.updateUiPref('editorFont', prefEdFont.value);
      });

      document.querySelectorAll('[data-mobile-mode]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          app.updateUiPref('mobileNavMode', btn.getAttribute('data-mobile-mode'));
        });
      });

      document.querySelectorAll('[data-radial-dock]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          app.updateUiPref('radialSide', btn.getAttribute('data-radial-dock'));
        });
      });

      var prefRg = document.getElementById('pref-reduced-glass');
      if (prefRg) prefRg.addEventListener('change', function () {
        app.updateUiPref('reducedGlass', prefRg.checked);
      });
      var prefHz = document.getElementById('pref-hide-radial-zen');
      if (prefHz) prefHz.addEventListener('change', function () {
        app.updateUiPref('hideRadialInZen', prefHz.checked);
      });

      document.getElementById('btn-export-md').addEventListener('click', function () {
        if (!app.doc) return;
        var md = TWParser.serialize(app.doc);
        var canon = TWStudioMeta.extractCanonVersion(app.doc);
        var verTag = canon.version || 'canon';
        TWStorage.downloadFile('The-World-Story-Bible-' + verTag + '.md', md, 'text/markdown;charset=utf-8');
        app.toast('Berkas Story Bible (' + verTag + '.md) diunduh.');
      });

      var fileImp = document.getElementById('file-import-md');
      document.getElementById('btn-import-md').addEventListener('click', function () {
        if (!app.doc) return;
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
        if (dispModal.open) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          if (!app.doc || document.body.classList.contains('auth-locked')) return;
          e.preventDefault();
          app.openCmdPalette();
        } else if (e.key === 'Escape') {
          if (document.body.classList.contains('zen-active') && window.TWWriterView && TWWriterView.setZenMode) {
            TWWriterView.setZenMode(false);
          }
          app.closeCmdPalette();
          TWCardsView.closeDrawer();
          document.getElementById('lore-modal').classList.add('hidden');
          app.closeAuthModal();
          app.closeDisplayModal();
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
