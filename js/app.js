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
    currentView: 'dashboard',
    cmdResults: [],
    cmdSelected: 0,
    cmdScope: 'all',
    loreNodeId: null,
    pendingAuthRetry: null,
    authPromptedThisSession: false,

    async init() {
      await TWStorage.detectMode();
      var ws = await TWStorage.loadWorkspace();
      this.workspace = ws;
      this.applyTheme(ws.settings && ws.settings.theme ? ws.settings.theme : 'dark');

      var md = await TWStorage.loadBible();
      this.doc = TWParser.parse(md);

      TWBibleView.init(this);
      TWCardsView.init(this);
      TWWriterView.init(this);

      this.bindGlobalUi();
      this.refreshCloudAuthUi();
      this.refreshProgressBadges();
      this.switchView('dashboard');
      this.handleAuthRedirectNotice();
    },

    handleAuthRedirectNotice() {
      try {
        var params = new URLSearchParams(window.location.search);
        var loginStatus = params.get('auth_login');
        var authErr = params.get('auth_error');
        if (!loginStatus && !authErr) return;

        params.delete('auth_login');
        params.delete('auth_error');
        var nextQs = params.toString();
        var cleanUrl = window.location.pathname + (nextQs ? '?' + nextQs : '') + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);

        var auth = TWStorage.getAuthState();
        var email = auth.user && auth.user.email ? auth.user.email : '';
        if (loginStatus === 'google') {
          this.toast('Berhasil masuk dengan Google' + (email ? ' (' + email + ')' : '') + '. Mode tulis aktif.');
        } else if (loginStatus === 'readonly') {
          this.toast('Masuk sebagai ' + (email || 'akun Google') + ' (Mode Baca — email belum terdaftar sebagai penulis).');
          this.openAuthModal();
        } else if (authErr) {
          var errMap = {
            cancelled: 'Login Google dibatalkan.',
            google_not_configured: 'Google OAuth belum dikonfigurasi di server.',
            unverified_email: 'Email Google Anda belum terverifikasi oleh Google.',
            invalid_state: 'Sesi login Google kedaluwarsa. Silakan coba lagi.',
            token_exchange_failed: 'Gagal menukar token Google OAuth. Periksa konfigurasi Client ID/Secret.',
            userinfo_failed: 'Gagal mengambil profil akun Google.',
            oauth_failed: 'Login Google gagal. Silakan coba lagi.'
          };
          this.toast(errMap[authErr] || 'Gagal memverifikasi login Google.');
        }
      } catch (e) { /* abaikan */ }
    },

    applyTheme(theme) {
      document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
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
      var showAuthBtn = TWStorage.isCloudMode() || auth.googleConfigured || !!auth.user;

      if (TWStorage.isCloudMode()) {
        if (auth.unlocked) {
          this.setSavePill('disk', 'Cloud Sinkron');
        } else {
          this.setSavePill('locked', 'Cloud · Mode Baca');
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
      if (auth.user) {
        var shortName = (auth.user.name || auth.user.email || 'Google').split(/\s+/)[0];
        if (shortName.length > 16) shortName = shortName.slice(0, 15) + '…';
        btn.innerHTML = this.renderAvatarHtml(auth.user, 'sm') + '<span>' + TWBibleView.esc(shortName) + '</span>';
        btn.classList.add(auth.unlocked ? 'btn-cloud-unlocked' : 'btn-cloud-locked');
        btn.title = auth.user.email + (auth.unlocked ? ' (Penulis Aktif)' : ' (Mode Baca)');
      } else if (auth.unlocked && TWStorage.isCloudMode()) {
        btn.innerHTML = '🔓 <span>Kunci Aktif</span>';
        btn.classList.add('btn-cloud-unlocked');
        btn.title = 'Kunci Penulis Aktif — Klik untuk kelola akun';
      } else if (auth.googleConfigured) {
        btn.innerHTML = GOOGLE_ICON_SM + '<span>Masuk Google</span>';
        btn.classList.add(TWStorage.isCloudMode() ? 'btn-cloud-locked' : 'btn-cloud-setup');
        btn.title = 'Masuk dengan akun Google / Gmail';
      } else if (!auth.pinConfigured && !auth.googleOwnerConfigured) {
        btn.innerHTML = '🔑 <span>Atur Akses</span>';
        btn.classList.add('btn-cloud-setup');
        btn.title = 'Atur akses penulis Cloud';
      } else {
        btn.innerHTML = '🔒 <span>Masuk Penulis</span>';
        btn.classList.add('btn-cloud-locked');
        btn.title = 'Masuk untuk menyimpan perubahan ke Cloud';
      }
    },

    handleCloudAuthError(err, retryFn, customMsg, quiet) {
      this.refreshCloudAuthUi();
      if (!err || err.code !== 'AUTH_REQUIRED') return false;
      var auth = TWStorage.getAuthState();
      var defaultMsg = auth.user && !auth.user.canWrite
        ? 'Akun ' + auth.user.email + ' berada dalam Mode Baca. Masuk dengan akun Gmail penulis.'
        : (auth.googleConfigured
          ? 'Mode Baca aktif — masuk dengan Google atau Kunci Penulis untuk menyimpan ke Cloud.'
          : 'Mode Baca aktif — masukkan Kunci Penulis untuk menyimpan ke Cloud.');
      this.toast(customMsg || defaultMsg);
      if (retryFn) this.pendingAuthRetry = retryFn;
      if (!quiet || !this.authPromptedThisSession) {
        this.authPromptedThisSession = true;
        this.openAuthModal(this.pendingAuthRetry);
      }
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

    buildUserCardHtml(user, canWrite) {
      var badgeCls = canWrite ? 'writer' : 'reader';
      var badgeText = canWrite ? 'PENULIS' : 'MODE BACA';
      return '<div class="auth-user-card">' +
        this.renderAvatarHtml(user, 'lg') +
        '<div class="auth-user-meta">' +
          '<div class="auth-user-name">' + TWBibleView.esc(user.name || 'Pengguna Google') + '</div>' +
          '<div class="auth-user-email">' + TWBibleView.esc(user.email || '') + '</div>' +
        '</div>' +
        '<span class="auth-role-badge ' + badgeCls + '">' + badgeText + '</span>' +
      '</div>';
    },

    buildBackupPinFormHtml(auth, isOpenByDefault) {
      var openAttr = isOpenByDefault ? ' open' : '';
      if (!auth.pinConfigured) {
        if (auth.googleOwnerConfigured && !auth.unlocked) {
          return '<p class="auth-note">Kunci / PIN cadangan belum diatur. Masuk terlebih dahulu dengan akun Google penulis jika ingin menambahkan PIN cadangan.</p>';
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
            '<button class="btn btn-primary" type="submit" id="auth-submit-btn">Buka Kunci Tulis</button>' +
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
          html += this.buildUserCardHtml(auth.user, auth.user.canWrite);
          html += '<p class="auth-note">Sesi tulis aktif. Setiap perubahan Story Bible, kartu kanon, dan draf bab otomatis tersinkron ke server.</p>';
          if (!auth.user.canWrite) {
            html += '<button class="btn btn-emerald" type="button" id="auth-trust-current-email">Tambahkan ' + TWBibleView.esc(auth.user.email) + ' ke Daftar Penulis</button>';
          }
          html += '<div class="auth-actions-row">' +
            (auth.googleConfigured ? '<a class="btn btn-ghost" href="' + TWStorage.getGoogleLoginUrl() + '">Ganti Akun Google</a>' : '') +
            '<button class="btn btn-rose" type="button" id="auth-google-logout-btn">Keluar dari Google</button>' +
          '</div>';
        } else {
          html += '<p class="auth-note">Peramban ini terotentikasi menggunakan <strong>Kunci / PIN Penulis</strong>. Anda juga dapat menautkan login Google / Gmail di bawah ini.</p>';
          if (auth.googleConfigured) {
            html += this.buildGoogleButtonHtml('Masuk dengan Google / Gmail', true);
          }
          if (TWStorage.isCloudMode()) {
            html += '<button class="btn btn-rose" type="button" id="auth-lock-btn">Kunci Kembali Sesi PIN (Mode Baca)</button>';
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
      } else if (auth.user) {
        if (badgeEl) badgeEl.textContent = 'MODE BACA';
        titleEl.textContent = 'Akun Google Belum Terdaftar';
        html += this.buildUserCardHtml(auth.user, false);
        html += '<p class="auth-note">Story Bible tetap dapat dibaca publik, tetapi email <strong>' + TWBibleView.esc(auth.user.email) + '</strong> belum masuk daftar penulis yang diizinkan. Masuk dengan akun Gmail penulis atau buka sementara dengan Kunci / PIN cadangan.</p>';
        html += '<div class="auth-actions-row">' +
          (auth.googleConfigured ? '<a class="btn btn-primary" href="' + TWStorage.getGoogleLoginUrl() + '">Ganti Akun Google</a>' : '') +
          '<button class="btn btn-rose" type="button" id="auth-google-logout-btn">Keluar</button>' +
        '</div>';
        html += '<div class="auth-or">atau Kunci / PIN cadangan</div>';
        html += this.buildBackupPinFormHtml(auth, false);
      } else {
        if (badgeEl) badgeEl.textContent = 'MASUK PENULIS';
        titleEl.textContent = 'Masuk dengan Google / Gmail';
        html += '<p class="auth-note">Story Bible dapat dibaca publik. Masuk dengan akun <strong>Google / Gmail</strong> penulis untuk menyunting dan menyinkronkan Story Bible serta draf bab ke Cloud.</p>';
        html += this.buildGoogleButtonHtml('Masuk dengan Google / Gmail', auth.googleConfigured);
        if (!auth.googleConfigured) {
          html += '<div class="auth-callout"><strong>Konfigurasi belum aktif:</strong> Tambahkan secret <code>GOOGLE_CLIENT_ID</code> dan <code>GOOGLE_CLIENT_SECRET</code> (serta opsional <code>GOOGLE_ALLOWED_EMAILS</code>) di pengaturan Cloudflare Workers. Lihat panduan lengkap di <code>README.md</code>.</div>';
        }
        if (TWStorage.isCloudMode()) {
          html += '<div class="auth-or">atau gunakan Kunci / PIN (cadangan)</div>';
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
            ? '<span class="auth-owner-tag" title="Diatur di variabel Cloudflare">ENV</span>'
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
        app.refreshCloudAuthUi();
        app.closeAuthModal();
        app.toast(toastText);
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
            app.refreshCloudAuthUi();
            app.closeAuthModal();
            app.toast('Anda telah keluar dari akun Google.');
          } catch (err) {
            app.toast(err.message || 'Gagal keluar dari akun Google.');
            googleLogoutBtn.disabled = false;
          }
        });
      }

      var trustBtn = document.getElementById('auth-trust-current-email');
      if (trustBtn) {
        trustBtn.addEventListener('click', async function () {
          var auth = TWStorage.getAuthState();
          if (!auth.user || !auth.user.email) return;
          trustBtn.disabled = true;
          try {
            await TWStorage.addAuthOwner(auth.user.email);
            app.refreshCloudAuthUi();
            app.toast(auth.user.email + ' ditambahkan sebagai penulis.');
            app.openAuthModal();
          } catch (err) {
            app.toast(err.message || 'Gagal menambahkan email.');
            trustBtn.disabled = false;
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
            await finishUnlock('Kunci Penulis cadangan disimpan & sesi tulis aktif.');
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
            await finishUnlock('Kunci diterima! Mode tulis Cloud aktif.');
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
          app.refreshCloudAuthUi();
          app.closeAuthModal();
          app.toast('Sesi PIN dikunci kembali ke Mode Baca.');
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
      document.querySelectorAll('.nav-item').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-view') === viewName);
      });
      document.querySelectorAll('.view').forEach(function (v) {
        v.classList.toggle('active', v.id === 'view-' + viewName);
      });
      if (viewName !== 'writer') {
        var shell = document.getElementById('app-shell');
        if (shell) shell.classList.remove('zen-mode');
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
       DEK KOMANDO (DASHBOARD)
       ================================================================== */
    renderDashboard() {
      var container = document.getElementById('view-dashboard');
      var doc = this.doc;
      var meta = this.workspace.chapterMeta || {};
      var totalDraftWords = 0;
      var doneCount = 0;
      Object.keys(meta).forEach(function (k) {
        if (!meta[k]) return;
        totalDraftWords += (meta[k].wordCount || 0);
        if (meta[k].status === 'draf' || meta[k].status === 'revisi' || meta[k].status === 'lulus') doneCount++;
      });

      var issues = doc.issues || [];
      var errs = issues.filter(function (i) { return i.sev === 'error'; }).length;
      var warns = issues.filter(function (i) { return i.sev === 'warn'; }).length;
      var infos = issues.filter(function (i) { return i.sev === 'info'; }).length;
      var health = Math.max(0, Math.round(100 - (errs * 5 + warns * 1.5 + infos * 0.25)));

      var lastChId = this.workspace.lastChapter || 'N001';
      var lastCard = doc.cardMap[lastChId] || doc.cards[0];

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
            '<div>' +
              '<h1>' + TWBibleView.esc(doc.title) + '</h1>' +
              '<p class="hero-sub">' + TWBibleView.esc(doc.subtitle) + ' — Pusat kendali struktur kanon 10 volume, perapian hirarki, registri 550 kartu bab, dan ruang penulisan novel berstandar editorial V9.</p>' +
            '</div>' +
            '<div class="hero-actions">' +
              (lastCard ? '<button type="button" class="btn btn-primary" id="dash-resume-writer">Lanjutkan Tulis ' + lastCard.id + ' →</button>' : '') +
              '<button type="button" class="btn btn-ghost" id="dash-open-audit">Periksa Audit Struktur (' + issues.length + ')</button>' +
              '<button type="button" class="btn btn-ghost" id="dash-open-bible">Jelajahi Story Bible</button>' +
            '</div>' +
          '</div>' +

          '<div class="stats-grid">' +
            '<div class="stat-card"><span class="stat-label">Total Kata Story Bible</span><span class="stat-value" style="color:var(--accent-cyan);">' + doc.stats.words.toLocaleString('id-ID') + '</span><span class="stat-sub">' + doc.stats.sections.toLocaleString('id-ID') + ' bagian terstruktur (H1–H4)</span></div>' +
            '<div class="stat-card"><span class="stat-label">Kesehatan Struktur</span><span class="stat-value" style="color:var(--accent-emerald);">' + health + '%</span><span class="stat-sub">' + errs + ' kritis · ' + warns + ' peringatan · ' + infos + ' info</span></div>' +
            '<div class="stat-card"><span class="stat-label">Registri Kartu Bab</span><span class="stat-value" style="color:var(--accent-gold);">' + doc.cards.length + '</span><span class="stat-sub">' + doneCount + ' bab dalam progres draf / selesai</span></div>' +
            '<div class="stat-card"><span class="stat-label">Total Kata Naskah</span><span class="stat-value" style="color:var(--accent-violet);">' + totalDraftWords.toLocaleString('id-ID') + '</span><span class="stat-sub">Sasaran 3.000–5.000 kata per bab (V9.A.4)</span></div>' +
          '</div>' +

          '<div class="section-head"><div><h2>10 Volume Kanon &amp; Kendali Sumber</h2><p class="section-sub">Klik kartu volume untuk membuka pembaca dan penyunting Story Bible.</p></div></div>' +
          '<div class="volumes-grid">' + volCards + '</div>' +

          '<div class="section-head"><div><h2>16 Rangkaian Utama (V8.B)</h2><p class="section-sub">Klik rangkaian untuk menyaring kartu bab N001–N550 pada rentang tersebut.</p></div></div>' +
          '<div class="arcs-grid">' + arcCards + '</div>' +
        '</div>';

      var btnRes = container.querySelector('#dash-resume-writer');
      if (btnRes && lastCard) btnRes.addEventListener('click', function () { app.openInWriter(lastCard.id); });
      var btnAud = container.querySelector('#dash-open-audit');
      if (btnAud) btnAud.addEventListener('click', function () { app.switchView('audit'); });
      var btnBib = container.querySelector('#dash-open-bible');
      if (btnBib) btnBib.addEventListener('click', function () { app.switchView('bible'); });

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
        btn.addEventListener('click', function () { app.switchView(btn.getAttribute('data-view')); });
      });

      document.getElementById('brand-home').addEventListener('click', function () { app.switchView('dashboard'); });

      document.getElementById('btn-toggle-rail').addEventListener('click', function () {
        document.getElementById('app-shell').classList.toggle('rail-collapsed');
      });

      document.getElementById('btn-toggle-theme').addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        app.applyTheme(next);
        app.workspace.settings.theme = next;
        app.saveWorkspace();
      });

      document.getElementById('btn-export-md').addEventListener('click', function () {
        var md = TWParser.serialize(app.doc);
        TWStorage.downloadFile('The-World-Story-Bible-v1.18.md', md, 'text/markdown;charset=utf-8');
        app.toast('Berkas Story Bible (.md) diunduh.');
      });

      var fileImp = document.getElementById('file-import-md');
      document.getElementById('btn-import-md').addEventListener('click', function () { fileImp.click(); });
      fileImp.addEventListener('change', async function () {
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

      /* Cloud Writer Auth Modal */
      var btnAuth = document.getElementById('btn-cloud-auth');
      if (btnAuth) btnAuth.addEventListener('click', function () { app.openAuthModal(); });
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
        if (!app.loreNodeId) return;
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
          e.preventDefault();
          app.openCmdPalette();
        } else if (e.key === 'Escape') {
          app.closeCmdPalette();
          TWCardsView.closeDrawer();
          document.getElementById('lore-modal').classList.add('hidden');
          app.closeAuthModal();
        }
      });
    }
  };

  window.TWApp = app;
  window.addEventListener('DOMContentLoaded', function () {
    app.init().catch(function (err) {
      console.error(err);
      alert('Gagal memuat studio: ' + err.message);
    });
  });
})();
