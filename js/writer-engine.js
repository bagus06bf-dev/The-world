/*
 * THE WORLD STUDIO — Pure Writing Engine (Undo/Redo, Line Diff, Version History, Draft Recovery)
 * Kompatibel di browser (window.TWWriterEngine) maupun Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TWWriterEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var RECOVERY_PREFIX = 'tw_studio_recovery_v2_';

  function countWordsSimple(text) {
    var s = String(text || '').trim();
    if (!s) return 0;
    return s.split(/\s+/).filter(Boolean).length;
  }

  function createHistoryStack(initialText, maxEntries) {
    var limit = Math.max(10, Number(maxEntries) || 80);
    var entries = [String(initialText || '')];
    var cursor = 0;

    return {
      reset: function (text) {
        entries = [String(text || '')];
        cursor = 0;
      },
      push: function (text) {
        var next = String(text || '');
        if (entries[cursor] === next) return false;
        if (cursor < entries.length - 1) {
          entries = entries.slice(0, cursor + 1);
        }
        entries.push(next);
        if (entries.length > limit) {
          entries.shift();
        }
        cursor = entries.length - 1;
        return true;
      },
      undo: function () {
        if (cursor <= 0) return null;
        cursor -= 1;
        return entries[cursor];
      },
      redo: function () {
        if (cursor >= entries.length - 1) return null;
        cursor += 1;
        return entries[cursor];
      },
      canUndo: function () {
        return cursor > 0;
      },
      canRedo: function () {
        return cursor < entries.length - 1;
      },
      current: function () {
        return entries[cursor];
      },
      stats: function () {
        return { index: cursor, total: entries.length };
      }
    };
  }

  /* LCS-based deterministic line diff (bounded for huge chapters to keep UI smooth) */
  function computeLineDiff(beforeText, afterText) {
    var aLines = String(beforeText || '').replace(/\r\n/g, '\n').split('\n');
    var bLines = String(afterText || '').replace(/\r\n/g, '\n').split('\n');

    if (aLines.length === 1 && aLines[0] === '') aLines = [];
    if (bLines.length === 1 && bLines[0] === '') bLines = [];

    var chunks = [];
    var added = 0;
    var removed = 0;
    var unchanged = 0;

    /* Fast path when total matrix size is moderate; linear fallback if enormous */
    var m = aLines.length;
    var n = bLines.length;

    if (m * n <= 160000) {
      var dp = new Array(m + 1);
      for (var i = 0; i <= m; i++) {
        dp[i] = new Int32Array(n + 1);
      }
      for (var r = m - 1; r >= 0; r--) {
        for (var c = n - 1; c >= 0; c--) {
          if (aLines[r] === bLines[c]) dp[r][c] = dp[r + 1][c + 1] + 1;
          else dp[r][c] = dp[r + 1][c] >= dp[r][c + 1] ? dp[r + 1][c] : dp[r][c + 1];
        }
      }
      var x = 0;
      var y = 0;
      while (x < m && y < n) {
        if (aLines[x] === bLines[y]) {
          chunks.push({ type: 'same', text: aLines[x] });
          unchanged++;
          x++;
          y++;
        } else if (dp[x + 1][y] >= dp[x][y + 1]) {
          chunks.push({ type: 'del', text: aLines[x] });
          removed++;
          x++;
        } else {
          chunks.push({ type: 'add', text: bLines[y] });
          added++;
          y++;
        }
      }
      while (x < m) {
        chunks.push({ type: 'del', text: aLines[x++] });
        removed++;
      }
      while (y < n) {
        chunks.push({ type: 'add', text: bLines[y++] });
        added++;
      }
    } else {
      var maxLen = Math.max(m, n);
      for (var k = 0; k < maxLen; k++) {
        if (k < m && k < n && aLines[k] === bLines[k]) {
          chunks.push({ type: 'same', text: aLines[k] });
          unchanged++;
        } else {
          if (k < m) { chunks.push({ type: 'del', text: aLines[k] }); removed++; }
          if (k < n) { chunks.push({ type: 'add', text: bLines[k] }); added++; }
        }
      }
    }

    var beforeWords = countWordsSimple(beforeText);
    var afterWords = countWordsSimple(afterText);

    return {
      chunks: chunks,
      addedLines: added,
      removedLines: removed,
      unchangedLines: unchanged,
      beforeWords: beforeWords,
      afterWords: afterWords,
      deltaWords: afterWords - beforeWords,
      hasChanges: added > 0 || removed > 0
    };
  }

  function addRevisionEntry(list, entry, maxEntries) {
    var limit = Math.max(5, Number(maxEntries) || 20);
    var arr = Array.isArray(list) ? list.slice() : [];
    var nowIso = (entry && entry.createdAt) || new Date().toISOString();
    var content = String((entry && entry.content) || '');
    var item = {
      id: (entry && entry.id) || ('rev_' + Date.now() + '_' + Math.floor(Math.random() * 1000)),
      label: String((entry && entry.label) || 'Revisi Otomatis'),
      kind: (entry && entry.kind) || 'snapshot', // 'snapshot' | 'auto' | 'ai-sim'
      words: countWordsSimple(content),
      content: content,
      createdAt: nowIso
    };
    arr.unshift(item);
    return arr.slice(0, limit);
  }

  function buildRecoveryRecord(chapterId, chapter) {
    var ch = chapter || {};
    var content = String(ch.content || '');
    return {
      chapterId: String(chapterId || 'N001'),
      title: String(ch.title || ''),
      timelineNote: String(ch.timelineNote || ''),
      handoverNote: String(ch.handoverNote || ''),
      authorNote: String(ch.authorNote || ''),
      content: content,
      words: countWordsSimple(content),
      savedAt: new Date().toISOString()
    };
  }

  function hasRecoverableDraft(persistedChapter, recoveryRecord) {
    if (!recoveryRecord || typeof recoveryRecord !== 'object') return false;
    var recContent = String(recoveryRecord.content || '');
    if (!recContent.trim()) return false;
    var persContent = String((persistedChapter && persistedChapter.content) || '');
    if (recContent === persContent) return false;
    var persTs = persistedChapter && persistedChapter.updatedAt ? Date.parse(persistedChapter.updatedAt) : 0;
    var recTs = recoveryRecord.savedAt ? Date.parse(recoveryRecord.savedAt) : 0;
    if (persTs && recTs && recTs <= persTs) return false;
    return true;
  }

  function saveLocalRecovery(chapterId, chapter) {
    if (typeof localStorage === 'undefined') return null;
    var rec = buildRecoveryRecord(chapterId, chapter);
    try {
      localStorage.setItem(RECOVERY_PREFIX + chapterId, JSON.stringify(rec));
    } catch (e) { /* abaikan kuota */ }
    return rec;
  }

  function loadLocalRecovery(chapterId) {
    if (typeof localStorage === 'undefined') return null;
    try {
      var raw = localStorage.getItem(RECOVERY_PREFIX + chapterId);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function clearLocalRecovery(chapterId) {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(RECOVERY_PREFIX + chapterId);
    } catch (e) { /* abaikan */ }
  }

  function formatChapterExportMarkdown(chapterId, chapter, card) {
    var ch = chapter || {};
    var title = ch.title || (card && card.title) || '';
    var timeline = ch.timelineNote ? ('_' + ch.timelineNote + '_\n\n') : '';
    return '# ' + String(chapterId || 'N001') + ' — ' + title + '\n\n' + timeline + String(ch.content || '') + '\n';
  }

  return {
    countWordsSimple: countWordsSimple,
    createHistoryStack: createHistoryStack,
    computeLineDiff: computeLineDiff,
    addRevisionEntry: addRevisionEntry,
    buildRecoveryRecord: buildRecoveryRecord,
    hasRecoverableDraft: hasRecoverableDraft,
    saveLocalRecovery: saveLocalRecovery,
    loadLocalRecovery: loadLocalRecovery,
    clearLocalRecovery: clearLocalRecovery,
    formatChapterExportMarkdown: formatChapterExportMarkdown
  };
});
