/*
 * The World Studio — Lapisan penyimpanan seragam (Cloud KV / Server Disk API / fallback lokal).
 */
(function (root) {
  'use strict';

  var LS_BIBLE = 'tw_studio_bible_v1';
  var LS_WS = 'tw_studio_workspace_v1';
  var LS_CH_PREFIX = 'tw_studio_chapter_';
  var LS_WRITER_KEY = 'tw_studio_writer_key';
  var LS_UI_PREFS_V1 = 'tw_studio_ui_prefs_v1';
  var LS_UI_PREFS_V2 = 'tw_studio_ui_prefs_v2';
  var IDB_NAME = 'tw_studio_idb';
  var IDB_STORE = 'kv';

  var DEFAULT_WS = {
    chapterMeta: {},
    pinnedRefs: ['v1-d', 'v2-a', 'v7-a', 'v8-a', 'v9-m', 'v9-n'],
    recentChapters: [],
    lastChapter: 'N001',
    settings: {
      hideAuditLogs: true,
      theme: 'light-paper',
      uiFont: 'jakarta',
      editorFont: 'serif',
      fontSize: 18,
      lineHeight: 1.85,
      radialSide: 'right',
      mobileNavMode: 'radial',
      reducedGlass: false,
      hideRadialInZen: true
    }
  };

  var FRONTEND_APP_VERSION = 'v1.32-ai-intelligence-foundation';
  var serverMode = null;
  var serverMeta = {
    mode: 'local',
    appVersion: '1.36.0',
    backendVersion: FRONTEND_APP_VERSION,
    assetDeliveryMode: 'local',
    frontendAssetRef: null,
    experimentalAiEnabled: true,
    aiControlDbBound: false,
    intelligenceFoundation: false,
    mcpEnabled: false,
    mcpToolsCount: 10,
    aiProviderStatus: 'NOT_CONFIGURED',
    hasBible: false,
    updatedAt: null
  };
  var authState = {
    isCloud: false,
    authRequired: false,
    googleConfigured: false,
    googleOwnerConfigured: false,
    pinConfigured: false,
    unlocked: false,
    authMethod: null,
    user: null
  };

  function isCloudHostname() {
    if (typeof location === 'undefined' || !location.hostname) return false;
    var h = location.hostname.toLowerCase();
    return h === 'theworld.my.id' || h.slice(-15) === '.theworld.my.id' || h.slice(-12) === '.workers.dev';
  }

  function getWriterKey() {
    try { return localStorage.getItem(LS_WRITER_KEY) || ''; } catch (e) { return ''; }
  }

  function setWriterKey(key) {
    try {
      if (key) localStorage.setItem(LS_WRITER_KEY, key);
      else localStorage.removeItem(LS_WRITER_KEY);
    } catch (e) { /* abaikan */ }
  }

  function authHeaders(extra, isMutation) {
    var h = Object.assign({ 'X-TW-Frontend-Version': FRONTEND_APP_VERSION }, extra || {});
    if (isMutation) h['X-Requested-With'] = 'TWStudio';
    var key = getWriterKey();
    if (key) h['X-Writer-Key'] = key;
    return h;
  }

  function makeAuthError(msg) {
    var err = new Error(msg || 'Autentikasi diperlukan. Silakan Masuk dengan Google terlebih dahulu.');
    err.code = 'AUTH_REQUIRED';
    return err;
  }

  function applyStatusPayload(json) {
    var mode = (json && json.mode === 'cloud') ? 'cloud' : 'disk';
    serverMode = mode;
    serverMeta = {
      mode: mode,
      appVersion: (json && json.appVersion) || '1.36.0',
      backendVersion: (json && json.backendVersion) || FRONTEND_APP_VERSION,
      assetDeliveryMode: (json && json.assetDeliveryMode) || mode,
      frontendAssetRef: (json && json.frontendAssetRef) || null,
      experimentalAiEnabled: json && json.experimentalAiEnabled !== false,
      aiControlDbBound: !!(json && json.aiControlDbBound),
      intelligenceFoundation: !!(json && json.intelligenceFoundation === true),
      mcpEnabled: !!(json && json.mcpEnabled),
      mcpToolsCount: Number(json && json.mcpToolsCount) || 10,
      aiProviderStatus: (json && json.aiProviderStatus) || 'NOT_CONFIGURED',
      hasBible: !!(json && json.hasBible),
      updatedAt: (json && json.updatedAt) || null
    };
    authState = {
      isCloud: mode === 'cloud',
      authRequired: !!(json && json.authRequired),
      googleConfigured: !!(json && json.googleConfigured),
      googleOwnerConfigured: !!(json && json.googleOwnerConfigured),
      pinConfigured: !!(json && json.pinConfigured),
      unlocked: !!(json && json.unlocked),
      authMethod: (json && json.authMethod) || null,
      user: (json && json.user && typeof json.user === 'object') ? json.user : null
    };
  }

  function sanitizePrefsObject(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (root.TWStudioMeta && typeof root.TWStudioMeta.normalizeUiPrefs === 'function') {
      return root.TWStudioMeta.normalizeUiPrefs(raw);
    }
    return Object.assign({}, DEFAULT_WS.settings, raw);
  }

  function safeReadJsonStorage(key) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function loadUiPrefs() {
    var parsedV2 = safeReadJsonStorage(LS_UI_PREFS_V2);
    if (parsedV2) {
      return sanitizePrefsObject(parsedV2);
    }
    var parsedV1 = safeReadJsonStorage(LS_UI_PREFS_V1);
    if (parsedV1) {
      var migrated = sanitizePrefsObject(parsedV1);
      try {
        localStorage.setItem(LS_UI_PREFS_V2, JSON.stringify(migrated));
      } catch (e) { /* abaikan */ }
      return migrated;
    }
    return sanitizePrefsObject({});
  }

  function saveUiPrefs(prefs) {
    var normalized = sanitizePrefsObject(prefs || {});
    try {
      localStorage.setItem(LS_UI_PREFS_V2, JSON.stringify(normalized));
    } catch (e) { /* abaikan */ }
    return normalized;
  }

  function resetUiPrefs() {
    try {
      localStorage.removeItem(LS_UI_PREFS_V2);
      localStorage.removeItem(LS_UI_PREFS_V1);
    } catch (e) { /* abaikan */ }
    return sanitizePrefsObject({});
  }

  function buildPrefsSyncContractPayload(prefs) {
    var clean = sanitizePrefsObject(prefs || loadUiPrefs());
    return {
      contract: 'tw-ux-002-ui-prefs-v1',
      schemaVersion: 2,
      updatedAt: new Date().toISOString(),
      preferences: clean
    };
  }

  function importUiPrefsJson(rawText) {
    var parsed = JSON.parse(String(rawText || ''));
    var candidate = (parsed && parsed.preferences && typeof parsed.preferences === 'object')
      ? parsed.preferences
      : parsed;
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      throw new Error('Format JSON preferensi tidak valid.');
    }
    return saveUiPrefs(candidate);
  }

  function openIdb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB tidak tersedia')); return; }
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('Gagal membuka IndexedDB')); };
    });
  }

  function idbGet(key) {
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = function () { db.close(); resolve(req.result); };
        req.onerror = function () { db.close(); reject(req.error); };
      });
    });
  }

  function idbSet(key, val) {
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        var req = tx.objectStore(IDB_STORE).put(val, key);
        req.onsuccess = function () { db.close(); resolve(true); };
        req.onerror = function () { db.close(); reject(req.error); };
      });
    });
  }

  function idbDel(key) {
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        var req = tx.objectStore(IDB_STORE).delete(key);
        req.onsuccess = function () { db.close(); resolve(true); };
        req.onerror = function () { db.close(); reject(req.error); };
      });
    });
  }

  async function refreshAuthState() {
    try {
      var res = await fetch('api/status', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: authHeaders()
      });
      var ctype = res.headers.get('content-type') || '';
      if (res.ok && ctype.indexOf('application/json') !== -1) {
        var json = await res.json();
        if (json && json.ok) {
          applyStatusPayload(json);
          return Object.assign({}, authState);
        }
      }
    } catch (e) { /* cek apakah berada di domain cloud */ }

    if (isCloudHostname()) {
      serverMode = 'cloud';
      authState = {
        isCloud: true,
        authRequired: true,
        googleConfigured: true,
        googleOwnerConfigured: true,
        pinConfigured: false,
        unlocked: false,
        authMethod: null,
        user: null
      };
      return Object.assign({}, authState);
    }

    serverMode = null;
    authState = {
      isCloud: false,
      authRequired: false,
      googleConfigured: false,
      googleOwnerConfigured: false,
      pinConfigured: false,
      unlocked: true,
      authMethod: null,
      user: null
    };
    return Object.assign({}, authState);
  }

  async function detectMode() {
    await refreshAuthState();
    return isDiskMode();
  }

  function isDiskMode() { return serverMode === 'disk' || serverMode === 'cloud'; }
  function isCloudMode() { return serverMode === 'cloud'; }
  function isRemoteMode() { return isDiskMode(); }
  function getAuthState() { return Object.assign({}, authState); }
  function getServerMeta() { return Object.assign({}, serverMeta); }
  function getGoogleLoginUrl() { return 'api/auth/google/login'; }

  function handleUnauthorizedPayload(data) {
    authState.unlocked = false;
    authState.authMethod = null;
    authState.user = null;
    if (data && typeof data.pinConfigured === 'boolean') {
      authState.pinConfigured = data.pinConfigured;
    }
    if (data && typeof data.googleConfigured === 'boolean') {
      authState.googleConfigured = data.googleConfigured;
    }
    if (data && typeof data.googleOwnerConfigured === 'boolean') {
      authState.googleOwnerConfigured = data.googleOwnerConfigured;
    }
    return makeAuthError(data && data.error ? data.error : null);
  }

  async function remoteGet(url, asText, failMsg) {
    var res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: authHeaders()
    });
    if (res.status === 401) {
      var data = null;
      try { data = await res.json(); } catch (e) { /* abaikan */ }
      throw handleUnauthorizedPayload(data);
    }
    if (!res.ok) {
      var errData = null;
      try { errData = await res.json(); } catch (e) { /* abaikan */ }
      throw new Error((errData && errData.error) || failMsg);
    }
    return asText ? await res.text() : await res.json();
  }

  async function remotePut(url, body, contentType, failMsg) {
    var res = await fetch(url, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: authHeaders({ 'Content-Type': contentType }, true),
      body: body
    });
    if (res.status === 401) {
      var data = null;
      try { data = await res.json(); } catch (e) { /* abaikan */ }
      throw handleUnauthorizedPayload(data);
    }
    if (!res.ok) {
      var errData = null;
      try { errData = await res.json(); } catch (e) { /* abaikan */ }
      throw new Error((errData && errData.error) || failMsg);
    }
    return await res.json();
  }

  async function postAuthJson(url, payload, useAuthHeader) {
    var headers = useAuthHeader
      ? authHeaders({ 'Content-Type': 'application/json; charset=utf-8' }, true)
      : { 'Content-Type': 'application/json; charset=utf-8', 'X-Requested-With': 'TWStudio' };
    var res = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: headers,
      body: JSON.stringify(payload || {})
    });
    var data = null;
    try { data = await res.json(); } catch (e) { /* abaikan */ }
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && data.error) || 'Permintaan autentikasi gagal.');
    }
    return data;
  }

  async function logoutGoogle() {
    setWriterKey('');
    await postAuthJson('api/auth/logout', {}, false);
    return await refreshAuthState();
  }

  async function getAuthOwners() {
    return await remoteGet('api/auth/owners', false, 'Gagal memuat daftar email penulis.');
  }

  async function addAuthOwner(email) {
    var data = await postAuthJson('api/auth/owners', { action: 'add', email: String(email || '') }, true);
    await refreshAuthState();
    return data;
  }

  async function removeAuthOwner(email) {
    var data = await postAuthJson('api/auth/owners', { action: 'remove', email: String(email || '') }, true);
    await refreshAuthState();
    return data;
  }

  async function setupPin(pin) {
    var data = await postAuthJson('api/auth/setup', { pin: String(pin || '') }, true);
    setWriterKey(String(pin || ''));
    await refreshAuthState();
    return data;
  }

  async function verifyPin(pin) {
    var data = await postAuthJson('api/auth/verify', { pin: String(pin || '') }, false);
    setWriterKey(String(pin || ''));
    await refreshAuthState();
    return data;
  }

  async function changePin(oldPin, newPin) {
    var data = await postAuthJson('api/auth/change', {
      oldPin: String(oldPin || ''),
      newPin: String(newPin || '')
    }, true);
    setWriterKey(String(newPin || ''));
    await refreshAuthState();
    return data;
  }

  async function clearPin() {
    setWriterKey('');
    return await refreshAuthState();
  }

  async function loadBible() {
    if (isDiskMode() || authState.authRequired) {
      return await remoteGet('api/bible', true, 'Gagal memuat berkas Story Bible dari server.');
    }
    try {
      var idbCached = await idbGet(LS_BIBLE);
      if (typeof idbCached === 'string' && idbCached.length > 50) return idbCached;
    } catch (e) { /* fallback ke localStorage */ }
    try {
      var cached = localStorage.getItem(LS_BIBLE);
      if (cached && cached.length > 50) return cached;
    } catch (e) { /* abaikan */ }
    var fallback = await fetch('data/bible.md', { cache: 'no-store' });
    if (!fallback.ok) throw new Error('Gagal memuat berkas Story Bible.');
    return await fallback.text();
  }

  async function saveBible(md) {
    if (isDiskMode() || authState.authRequired) {
      return await remotePut('api/bible', md, 'text/markdown; charset=utf-8', 'Gagal menyimpan Story Bible ke server');
    }
    try {
      await idbSet(LS_BIBLE, md);
    } catch (e) {
      try { localStorage.setItem(LS_BIBLE, md); } catch (e2) { /* abaikan jika kuota penuh */ }
    }
    return { ok: true, mode: 'local', savedAt: new Date().toISOString() };
  }

  async function resetLocalBibleCache() {
    try { await idbDel(LS_BIBLE); } catch (e) { /* abaikan */ }
    try { localStorage.removeItem(LS_BIBLE); } catch (e) { /* abaikan */ }
  }

  async function loadWorkspace() {
    if (isDiskMode() || authState.authRequired) {
      return await remoteGet('api/workspace', false, 'Gagal memuat ruang kerja dari server.');
    }
    try {
      var raw = localStorage.getItem(LS_WS);
      if (raw) {
        var parsed = JSON.parse(raw);
        return Object.assign({}, DEFAULT_WS, parsed, {
          settings: Object.assign({}, DEFAULT_WS.settings, parsed.settings || {})
        });
      }
    } catch (e) { /* abaikan */ }
    return JSON.parse(JSON.stringify(DEFAULT_WS));
  }

  async function saveWorkspace(ws) {
    if (isDiskMode() || authState.authRequired) {
      return await remotePut('api/workspace', JSON.stringify(ws), 'application/json; charset=utf-8', 'Gagal menyimpan ruang kerja ke server');
    }
    try { localStorage.setItem(LS_WS, JSON.stringify(ws)); } catch (e) { /* abaikan */ }
    return { ok: true, mode: 'local', savedAt: new Date().toISOString() };
  }

  async function loadChapter(id) {
    if (isDiskMode() || authState.authRequired) {
      return await remoteGet('api/chapters/' + encodeURIComponent(id), false, 'Gagal memuat bab ' + id + '.');
    }
    try {
      var raw = localStorage.getItem(LS_CH_PREFIX + id);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* abaikan */ }
    return {
      id: id,
      title: '',
      timelineNote: '',
      content: '',
      handoverNote: '',
      authorNote: '',
      snapshots: [],
      updatedAt: null
    };
  }

  async function saveChapter(id, data) {
    if (isDiskMode() || authState.authRequired) {
      return await remotePut('api/chapters/' + encodeURIComponent(id), JSON.stringify(data), 'application/json; charset=utf-8', 'Gagal menyimpan bab ' + id);
    }
    var payload = Object.assign({}, data, { id: id, updatedAt: new Date().toISOString() });
    try { localStorage.setItem(LS_CH_PREFIX + id, JSON.stringify(payload)); } catch (e) { /* abaikan */ }
    return { ok: true, id: id, mode: 'local', savedAt: payload.updatedAt };
  }

  function downloadFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  }

  function readUploadedFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(new Error('Gagal membaca berkas unggahan')); };
      reader.readAsText(file, 'utf-8');
    });
  }

  /* ---------- Phase 4: AI Knowledge Engine & Control Center API ---------- */

  async function getAiConfig() {
    return await remoteGet('api/ai-agent/config', false, 'Gagal memuat konfigurasi AI Control Center.');
  }

  async function saveAiConfig(cfg) {
    return await remotePut(
      'api/ai-agent/config',
      JSON.stringify(cfg || {}),
      'application/json; charset=utf-8',
      'Gagal menyimpan konfigurasi AI.'
    );
  }

  async function getAiHistory() {
    return await remoteGet('api/ai-agent/history', false, 'Gagal memuat riwayat aktivitas AI.');
  }

  async function getAiAuditReport() {
    return await remoteGet('api/ai-agent/audit-report', false, 'Gagal memuat laporan integritas kanon.');
  }

  async function inspectIntelligence(options) {
    return remoteGet('api/ai-agent/intelligence?' + new URLSearchParams(options), false, 'Context Inspector tidak tersedia.');
  }

  async function mutateIntelligence(route, options) {
    var headers = authHeaders({ 'Content-Type': 'application/json' }, true);
    if (route === 'run' && root.crypto && typeof root.crypto.randomUUID === 'function') {
      headers['Idempotency-Key'] = root.crypto.randomUUID();
    }
    var response = await fetch('api/ai-agent/intelligence/' + route, {
      method: 'POST', credentials: 'same-origin', headers: headers, body: JSON.stringify(options)
    });
    var data = await response.json();
    if (response.status === 401) throw handleUnauthorizedPayload(data);
    if (!response.ok && data.status !== 'BLOCKED') throw new Error(data.error || 'Operasi workflow gagal.');
    return data;
  }

  async function getIntelligenceWorkflow(id) {
    return remoteGet('api/ai-agent/intelligence/detail?' + new URLSearchParams({ runId: id }), false, 'Workflow tidak ditemukan.');
  }

  async function getChapterWritingProgress(id) {
    return remoteGet('api/ai-agent/intelligence/chapter-progress?' + new URLSearchParams({ runId: id }), false, 'Progres penulisan tidak tersedia.');
  }

  async function getIntelligenceHistory() {
    return remoteGet('api/ai-agent/intelligence/history', false, 'Riwayat penulisan tidak tersedia.');
  }

  async function getIntelligenceArtifact(id, ref) {
    return remoteGet('api/ai-agent/intelligence/artifact?' + new URLSearchParams({ runId: id, ref: ref }), false, 'Usulan draf tidak tersedia.');
  }

  async function runAiAgent(payload, signal) {
    var res = await fetch('api/ai-agent', {
      method: 'POST',
      credentials: 'same-origin',
      headers: authHeaders({ 'Content-Type': 'application/json; charset=utf-8' }, true),
      body: JSON.stringify(payload || {}),
      signal: signal
    });
    if (res.status === 401) {
      var unauthData = null;
      try { unauthData = await res.json(); } catch (e) { /* abaikan */ }
      throw handleUnauthorizedPayload(unauthData);
    }
    var data = null;
    try { data = await res.json(); } catch (e) { /* abaikan */ }
    return {
      ok: res.ok,
      status: res.status,
      data: data || { ok: false, code: 'INVALID_RESPONSE', error: 'Respons server AI tidak valid.' }
    };
  }

  async function setAiEmergencyStop(active) {
    var res = await fetch('api/ai-agent/emergency-stop', {
      method: 'POST',
      credentials: 'same-origin',
      headers: authHeaders({ 'Content-Type': 'application/json; charset=utf-8' }, true),
      body: JSON.stringify({ active: Boolean(active) })
    });
    if (res.status === 401) {
      var unauthData = null;
      try { unauthData = await res.json(); } catch (e) { /* abaikan */ }
      throw handleUnauthorizedPayload(unauthData);
    }
    var data = await res.json();
    if (!res.ok) throw new Error((data && data.error) || 'Gagal mengubah status Emergency Stop.');
    return data;
  }

  async function testAiConnection(providerId, explicitConsent) {
    var res = await fetch('api/ai-agent/test-connection', {
      method: 'POST',
      credentials: 'same-origin',
      headers: authHeaders({ 'Content-Type': 'application/json; charset=utf-8' }, true),
      body: JSON.stringify({ providerId: providerId, explicitConsent: explicitConsent === true })
    });
    if (res.status === 401) {
      var unauthData = null;
      try { unauthData = await res.json(); } catch (e) { /* abaikan */ }
      throw handleUnauthorizedPayload(unauthData);
    }
    var data = null;
    try { data = await res.json(); } catch (e) { /* abaikan */ }
    return { ok: res.ok, status: res.status, data: data || { ok: false, error: 'Respons uji koneksi tidak valid.' } };
  }

  async function discoverAiModels(providerId) {
    var url = 'api/ai-agent/models' + (providerId ? ('?provider=' + encodeURIComponent(providerId)) : '');
    var res = await fetch(url, {
      method: 'GET',
      credentials: 'same-origin',
      headers: authHeaders({}, false)
    });
    if (res.status === 401) {
      var unauthData = null;
      try { unauthData = await res.json(); } catch (e) { /* abaikan */ }
      throw handleUnauthorizedPayload(unauthData);
    }
    var data = null;
    try { data = await res.json(); } catch (e) { /* abaikan */ }
    return { ok: res.ok, status: res.status, data: data || { ok: false, models: [] } };
  }

  async function offlineBenchmark(options) {
    var request = { credentials: 'same-origin', headers: authHeaders({}, !!options) };
    if (options) {
      request.method = 'POST';
      request.headers = authHeaders({ 'Content-Type': 'application/json' }, true);
      request.body = JSON.stringify(options);
    }
    var response = await fetch('api/ai-agent/benchmark/offline', request);
    var data = await response.json();
    if (response.status === 401) throw handleUnauthorizedPayload(data);
    if (!response.ok) throw new Error(data.error || data.code || 'Benchmark offline gagal.');
    return data;
  }

  async function runAiBenchmark(candidatesOrOptions) {
    var payload = {};
    if (Array.isArray(candidatesOrOptions)) {
      payload = { candidates: candidatesOrOptions };
    } else if (candidatesOrOptions && typeof candidatesOrOptions === 'object') {
      if (Array.isArray(candidatesOrOptions.candidates)) payload.candidates = candidatesOrOptions.candidates;
      if (typeof candidatesOrOptions.suite === 'string') payload.suite = candidatesOrOptions.suite;
      if (typeof candidatesOrOptions.includeNegativeControls === 'boolean') {
        payload.includeNegativeControls = candidatesOrOptions.includeNegativeControls;
      }
      if (Array.isArray(candidatesOrOptions.caseIds)) payload.caseIds = candidatesOrOptions.caseIds;
      if (typeof candidatesOrOptions.idempotencyKey === 'string') payload.idempotencyKey = candidatesOrOptions.idempotencyKey;
    }
    var res = await fetch('api/ai-agent/benchmark', {
      method: 'POST',
      credentials: 'same-origin',
      headers: authHeaders({ 'Content-Type': 'application/json; charset=utf-8' }, true),
      body: JSON.stringify(payload)
    });
    if (res.status === 401) {
      var unauthData = null;
      try { unauthData = await res.json(); } catch (e) { /* abaikan */ }
      throw handleUnauthorizedPayload(unauthData);
    }
    var data = await res.json();
    if (!res.ok) {
      var bErr = new Error((data && data.error) || 'Gagal menjalankan benchmark sintetis.');
      bErr.code = data && data.code ? data.code : undefined;
      bErr.status = res.status;
      throw bErr;
    }
    return data;
  }

  async function runAiSmoke(payload) {
    var res = await fetch('api/ai-agent/smoke', {
      method: 'POST',
      credentials: 'same-origin',
      headers: authHeaders({ 'Content-Type': 'application/json; charset=utf-8' }, true),
      body: JSON.stringify(payload || {})
    });
    if (res.status === 401) {
      var unauthData = null;
      try { unauthData = await res.json(); } catch (e) { /* abaikan */ }
      throw handleUnauthorizedPayload(unauthData);
    }
    var data = await res.json();
    if (!res.ok) {
      var sErr = new Error((data && data.error) || 'Gagal menjalankan smoke test.');
      sErr.code = data && data.code ? data.code : undefined;
      sErr.status = res.status;
      throw sErr;
    }
    return data;
  }

  async function getAiReconciliations(limit) {
    var qs = limit ? ('?limit=' + encodeURIComponent(String(limit))) : '';
    var res = await fetch('api/ai-agent/reconcile' + qs, {
      method: 'GET',
      credentials: 'same-origin',
      headers: authHeaders({}, false)
    });
    if (res.status === 401) {
      var unauthData = null;
      try { unauthData = await res.json(); } catch (e) { /* abaikan */ }
      throw handleUnauthorizedPayload(unauthData);
    }
    var data = null;
    try { data = await res.json(); } catch (e) { /* abaikan */ }
    if (!res.ok) {
      var err = new Error((data && data.error) || 'Gagal memuat antrean rekonsiliasi anggaran.');
      err.code = data && data.code ? data.code : undefined;
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function reconcileAiReservation(payload) {
    var res = await fetch('api/ai-agent/reconcile', {
      method: 'POST',
      credentials: 'same-origin',
      headers: authHeaders({ 'Content-Type': 'application/json; charset=utf-8' }, true),
      body: JSON.stringify(payload || {})
    });
    if (res.status === 401) {
      var unauthData = null;
      try { unauthData = await res.json(); } catch (e) { /* abaikan */ }
      throw handleUnauthorizedPayload(unauthData);
    }
    var data = null;
    try { data = await res.json(); } catch (e) { /* abaikan */ }
    if (!res.ok) {
      var err = new Error((data && data.error) || 'Gagal merekonsiliasi reservasi.');
      err.code = data && data.code ? data.code : undefined;
      err.status = res.status;
      throw err;
    }
    return data;
  }

  root.TWStorage = {
    detectMode: detectMode,
    refreshAuthState: refreshAuthState,
    isDiskMode: isDiskMode,
    isCloudMode: isCloudMode,
    isRemoteMode: isRemoteMode,
    getAuthState: getAuthState,
    getServerMeta: getServerMeta,
    loadUiPrefs: loadUiPrefs,
    saveUiPrefs: saveUiPrefs,
    resetUiPrefs: resetUiPrefs,
    buildPrefsSyncContractPayload: buildPrefsSyncContractPayload,
    importUiPrefsJson: importUiPrefsJson,
    getGoogleLoginUrl: getGoogleLoginUrl,
    logoutGoogle: logoutGoogle,
    getAuthOwners: getAuthOwners,
    addAuthOwner: addAuthOwner,
    removeAuthOwner: removeAuthOwner,
    setupPin: setupPin,
    verifyPin: verifyPin,
    changePin: changePin,
    clearPin: clearPin,
    loadBible: loadBible,
    saveBible: saveBible,
    resetLocalBibleCache: resetLocalBibleCache,
    loadWorkspace: loadWorkspace,
    saveWorkspace: saveWorkspace,
    loadChapter: loadChapter,
    saveChapter: saveChapter,
    getAiConfig: getAiConfig,
    saveAiConfig: saveAiConfig,
    getAiHistory: getAiHistory,
    getAiAuditReport: getAiAuditReport,
    runAiAgent: runAiAgent,
    inspectIntelligence: inspectIntelligence,
    runIntelligenceSimulation: function (options) { return mutateIntelligence('run', options); },
    controlIntelligence: function (options) { return mutateIntelligence('control', options); },
    reviewIntelligence: function (options) { return mutateIntelligence('review', options); },
    getIntelligenceWorkflow: getIntelligenceWorkflow,
    getChapterWritingProgress: getChapterWritingProgress,
    getIntelligenceHistory: getIntelligenceHistory,
    getIntelligenceArtifact: getIntelligenceArtifact,
    setAiEmergencyStop: setAiEmergencyStop,
    testAiConnection: testAiConnection,
    discoverAiModels: discoverAiModels,
    runAiBenchmark: runAiBenchmark,
    offlineBenchmark: offlineBenchmark,
    runAiSmoke: runAiSmoke,
    getAiReconciliations: getAiReconciliations,
    reconcileAiReservation: reconcileAiReservation,
    downloadFile: downloadFile,
    readUploadedFile: readUploadedFile
  };
})(typeof self !== 'undefined' ? self : this);
