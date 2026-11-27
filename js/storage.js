/*
 * The World Studio — Lapisan penyimpanan seragam (Server Disk API / fallback localStorage).
 */
(function (root) {
  'use strict';

  var LS_BIBLE = 'tw_studio_bible_v1';
  var LS_WS = 'tw_studio_workspace_v1';
  var LS_CH_PREFIX = 'tw_studio_chapter_';
  var IDB_NAME = 'tw_studio_idb';
  var IDB_STORE = 'kv';

  var DEFAULT_WS = {
    chapterMeta: {},
    pinnedRefs: ['v1-d', 'v2-a', 'v7-a', 'v8-a', 'v9-m', 'v9-n'],
    recentChapters: [],
    lastChapter: 'N001',
    settings: {
      hideAuditLogs: true,
      theme: 'dark',
      editorFont: 'serif',
      fontSize: 17
    }
  };

  var diskMode = false;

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

  async function detectMode() {
    try {
      var res = await fetch('api/status', { cache: 'no-store' });
      var ctype = res.headers.get('content-type') || '';
      if (res.ok && ctype.indexOf('application/json') !== -1) {
        var json = await res.json();
        diskMode = !!(json && json.ok);
        return diskMode;
      }
    } catch (e) { /* fallback ke penyimpanan browser */ }
    diskMode = false;
    return false;
  }

  function isDiskMode() { return diskMode; }

  async function loadBible() {
    if (diskMode) {
      var res = await fetch('api/bible', { cache: 'no-store' });
      if (res.ok) return await res.text();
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
    if (diskMode) {
      var res = await fetch('api/bible', {
        method: 'PUT',
        headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
        body: md
      });
      if (!res.ok) throw new Error('Gagal menyimpan Story Bible ke disk');
      return await res.json();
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
    if (diskMode) {
      var res = await fetch('api/workspace', { cache: 'no-store' });
      if (res.ok) return await res.json();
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
    if (diskMode) {
      var res = await fetch('api/workspace', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(ws)
      });
      if (!res.ok) throw new Error('Gagal menyimpan ruang kerja ke disk');
      return await res.json();
    }
    try { localStorage.setItem(LS_WS, JSON.stringify(ws)); } catch (e) { /* abaikan */ }
    return { ok: true, mode: 'local', savedAt: new Date().toISOString() };
  }

  async function loadChapter(id) {
    if (diskMode) {
      var res = await fetch('api/chapters/' + encodeURIComponent(id), { cache: 'no-store' });
      if (res.ok) return await res.json();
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
    if (diskMode) {
      var res = await fetch('api/chapters/' + encodeURIComponent(id), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(data)
      });
      if (!res.ok) throw new Error('Gagal menyimpan bab ' + id);
      return await res.json();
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

  root.TWStorage = {
    detectMode: detectMode,
    isDiskMode: isDiskMode,
    loadBible: loadBible,
    saveBible: saveBible,
    resetLocalBibleCache: resetLocalBibleCache,
    loadWorkspace: loadWorkspace,
    saveWorkspace: saveWorkspace,
    loadChapter: loadChapter,
    saveChapter: saveChapter,
    downloadFile: downloadFile,
    readUploadedFile: readUploadedFile
  };
})(typeof self !== 'undefined' ? self : this);
