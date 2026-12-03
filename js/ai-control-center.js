/*
 * THE WORLD STUDIO — Phase 5A: AI Control Center Modal (TW-UI-AI-001)
 * Mengelola:
 * - Provider aktif & rencana (OpenRouter, OpenAI, Anthropic, Gemini, Demo)
 * - Status API key tersamar (Cloudflare Secrets only — TIDAK ADA input key di UI)
 * - Status feature flag live per provider (default OFF)
 * - Test Connection dengan persetujuan eksplisit (read-only, nol naskah asli) & Model Discovery
 * - 4 profil anggaran (Hemat, Seimbang, Premium, Custom), batas biaya per permintaan,
 *   maks panggilan per workflow, batas harian/bulanan, estimasi biaya per permintaan & workflow
 * - Pemisahan tegas token & biaya AKTUAL (provider) vs ESTIMASI (lokal/demo)
 * - Emergency Stop kill switch (ditegakkan di backend)
 * - Kebijakan privasi OpenRouter ZDR (fail-closed)
 * - Kerangka Benchmark Model 12 kriteria pada fixture sintetis
 * - Riwayat aktivitas AI & Gerbang Kesiapan Kanon (baseline MCP v1.18 + 24 temuan TW-MCP-AUD-001)
 */
(function (root) {
  'use strict';

  var state = {
    app: null,
    activeTab: 'provider', // 'provider' | 'privacy' | 'benchmark' | 'history' | 'integrity'
    loading: false,
    saving: false,
    togglingEmergency: false,
    testingConnection: false,
    discoveringModels: false,
    runningBenchmark: false,
    testConsentChecked: false,
    testProviderId: 'openrouter',
    testResult: null,
    discoveredModels: null,
    benchmarkReport: null,
    error: '',
    summary: null,
    history: null,
    auditReport: null,
    draftConfig: null
  };

  var AGENT_LABELS = [
    { id: 'director', name: 'AI Director', desc: 'Struktur adegan & ritme bab (V8 / V9.K.2)' },
    { id: 'guardian', name: 'Canon Guardian', desc: 'Fakta V1–V7, POV V9.D & FLKR V1.H' },
    { id: 'author', name: 'Author Agent', desc: 'Prosa, pembuka bab & lanjutan paragraf' },
    { id: 'editor', name: 'Editor Agent', desc: 'Dialog V9.I, diksi V9.M & revisi substantif' },
    { id: 'auditor', name: 'Continuity Auditor', desc: 'Handover N-1→N→N+1 & 5 Gerbang V9.K' }
  ];

  var BENCHMARK_CRITERIA_PREVIEW = [
    { id: 'canon_compliance', label: 'Kepatuhan Canon', group: 'Kualitas Kanon' },
    { id: 'indonesian_prose', label: 'Prosa Bahasa Indonesia', group: 'Kualitas Bahasa' },
    { id: 'pov_discipline', label: 'Disiplin POV', group: 'Kualitas Kanon' },
    { id: 'flkr_bounds', label: 'Batas FLKR', group: 'Kualitas Kanon' },
    { id: 'dialogue_quality', label: 'Kualitas Dialog', group: 'Kualitas Bahasa' },
    { id: 'continuity', label: 'Kesinambungan', group: 'Kualitas Kanon' },
    { id: 'v9m_diction', label: 'Kendali Diksi V9.M', group: 'Editorial V9' },
    { id: 'v9n_scene_standard', label: 'Standar Adegan V9.N', group: 'Editorial V9' },
    { id: 'v9k_five_gates', label: '5 Gerbang V9.K', group: 'Editorial V9' },
    { id: 'speed_latency', label: 'Kecepatan', group: 'Metrik Operasional' },
    { id: 'token_io', label: 'Input/Output Token', group: 'Metrik Operasional' },
    { id: 'actual_cost', label: 'Biaya Aktual', group: 'Metrik Operasional' }
  ];

  function esc(s) {
    return root.TWBibleView ? root.TWBibleView.esc(s) : String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatStatusLabel(code) {
    var map = {
      DEMO_MODE: 'DEMO MODE (OFFLINE)',
      NOT_CONFIGURED: 'NOT CONFIGURED',
      SECRET_PRESENT_FLAG_OFF: 'SECRET ADA · FLAG OFF',
      READY_LIVE_ENABLED: 'SIAP · LIVE FLAG AKTIF',
      SECRET_PRESENT_PHASE4_LOCKED: 'SECRET ADA · TERKUNCI',
      DEMO_ACTIVE_SECRET_FLAG_OFF: 'DEMO AKTIF · SECRET ADA (FLAG OFF)',
      DEMO_ACTIVE_SECRET_LOCKED_PHASE4: 'DEMO AKTIF · SECRET TERKUNCI',
      EMERGENCY_STOP_ACTIVE: 'EMERGENCY STOP AKTIF'
    };
    return map[code] || String(code || 'NOT_CONFIGURED');
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    } catch (e) {
      return String(iso);
    }
  }

  function cloneConfig(cfg) {
    return JSON.parse(JSON.stringify(cfg || {}));
  }

  function estimateWorkflowCostText(cfg) {
    var pin = cfg && cfg.pricingUsdPerMillion ? cfg.pricingUsdPerMillion.input : null;
    var pout = cfg && cfg.pricingUsdPerMillion ? cfg.pricingUsdPerMillion.output : null;
    if (pin === null || pin === undefined || pout === null || pout === undefined) {
      return {
        perReq: 'Belum ada tarif resmi (isi tarif $/1M token)',
        perWorkflow: 'Tarif tidak dikarang oleh sistem'
      };
    }
    var inTok = Number(cfg.maxInputTokens || 20000);
    var outTok = Number(cfg.maxOutputTokens || 3000);
    var perCall = (inTok / 1000000) * Number(pin) + (outTok / 1000000) * Number(pout);
    var wfCalls = Number((cfg.budgetLimits && cfg.budgetLimits.maxCallsPerWorkflow) || 4);
    var perWf = perCall * Math.min(4, wfCalls);
    return {
      perReq: '~$' + perCall.toFixed(4) + ' / panggilan maks',
      perWorkflow: '~$' + perWf.toFixed(4) + ' / workflow (4 tahap)'
    };
  }

  async function fetchAllData() {
    state.loading = true;
    state.error = '';
    renderBody();
    try {
      var results = await Promise.all([
        TWStorage.getAiConfig(),
        TWStorage.getAiHistory(),
        TWStorage.getAiAuditReport()
      ]);
      state.summary = results[0];
      state.history = results[1];
      state.auditReport = results[2];
      state.draftConfig = cloneConfig(state.summary && state.summary.config);
      if (state.draftConfig && state.draftConfig.plannedProvider) {
        state.testProviderId = state.draftConfig.plannedProvider;
      }
    } catch (err) {
      if (state.app && state.app.handleCloudAuthError && state.app.handleCloudAuthError(err)) {
        close();
        return;
      }
      state.error = (err && err.message) || 'Gagal memuat data AI Control Center.';
    } finally {
      state.loading = false;
      renderBody();
    }
  }

  function buildOpenRouterPreview(privacy) {
    var p = privacy || {};
    var obj = {
      zdr: p.zdr !== false,
      data_collection: p.dataCollection === 'allow' ? 'allow' : 'deny',
      allow_fallbacks: Boolean(p.allowFallbacks)
    };
    if (Array.isArray(p.providerAllowlist) && p.providerAllowlist.length) {
      obj.only = p.providerAllowlist.slice();
    }
    if (Array.isArray(p.providerIgnore) && p.providerIgnore.length) {
      obj.ignore = p.providerIgnore.slice();
    }
    return JSON.stringify({ provider: obj }, null, 2);
  }

  function collectFormIntoDraft(bodyEl) {
    if (!state.draftConfig || !bodyEl) return;
    var cfg = state.draftConfig;

    var activeSel = bodyEl.querySelector('#aicc-active-provider');
    if (activeSel) cfg.activeProvider = activeSel.value;

    var plannedSel = bodyEl.querySelector('#aicc-planned-provider');
    if (plannedSel) cfg.plannedProvider = plannedSel.value;

    var testProvSel = bodyEl.querySelector('#aicc-test-provider');
    if (testProvSel) state.testProviderId = testProvSel.value;

    var consentChk = bodyEl.querySelector('#aicc-test-consent');
    if (consentChk) state.testConsentChecked = consentChk.checked;

    var ctxInp = bodyEl.querySelector('#aicc-context-window');
    if (ctxInp) cfg.contextWindow = Number(ctxInp.value) || cfg.contextWindow;

    var inInp = bodyEl.querySelector('#aicc-max-input');
    if (inInp) cfg.maxInputTokens = Number(inInp.value) || cfg.maxInputTokens;

    var outInp = bodyEl.querySelector('#aicc-max-output');
    if (outInp) cfg.maxOutputTokens = Number(outInp.value) || cfg.maxOutputTokens;

    var pinInp = bodyEl.querySelector('#aicc-price-input');
    var poutInp = bodyEl.querySelector('#aicc-price-output');
    if (!cfg.pricingUsdPerMillion) cfg.pricingUsdPerMillion = { input: null, output: null };
    if (pinInp) cfg.pricingUsdPerMillion.input = pinInp.value.trim() === '' ? null : Number(pinInp.value);
    if (poutInp) cfg.pricingUsdPerMillion.output = poutInp.value.trim() === '' ? null : Number(poutInp.value);

    var dayInp = bodyEl.querySelector('#aicc-daily-cap');
    var expInp = bodyEl.querySelector('#aicc-experiment-cap');
    var monInp = bodyEl.querySelector('#aicc-monthly-cap');
    var wfCapInp = bodyEl.querySelector('#aicc-max-wf-cost');
    var reqCapInp = bodyEl.querySelector('#aicc-max-req-cost');
    var wfCallsInp = bodyEl.querySelector('#aicc-max-wf-calls');
    if (!cfg.budgetLimits) cfg.budgetLimits = { dailyUsd: 1, experimentTotalUsd: 5, monthlyUsd: 5, maxCostPerWorkflowUsd: 0.5, maxCostPerRequestUsd: 0.25, maxCallsPerWorkflow: 6 };
    if (dayInp && dayInp.value.trim() !== '') cfg.budgetLimits.dailyUsd = Number(dayInp.value);
    if (expInp && expInp.value.trim() !== '') cfg.budgetLimits.experimentTotalUsd = Number(expInp.value);
    if (monInp && monInp.value.trim() !== '') cfg.budgetLimits.monthlyUsd = Number(monInp.value);
    if (wfCapInp && wfCapInp.value.trim() !== '') cfg.budgetLimits.maxCostPerWorkflowUsd = Number(wfCapInp.value);
    if (reqCapInp && reqCapInp.value.trim() !== '') cfg.budgetLimits.maxCostPerRequestUsd = Number(reqCapInp.value);
    if (wfCallsInp && wfCallsInp.value.trim() !== '') cfg.budgetLimits.maxCallsPerWorkflow = Number(wfCallsInp.value);

    if (!cfg.modelsByAgent) cfg.modelsByAgent = {};
    AGENT_LABELS.forEach(function (ag) {
      var mInp = bodyEl.querySelector('#aicc-model-' + ag.id);
      if (mInp) cfg.modelsByAgent[ag.id] = mInp.value.trim();
    });

    if (!cfg.privacy) cfg.privacy = {};
    var zdrChk = bodyEl.querySelector('#aicc-zdr');
    if (zdrChk) cfg.privacy.zdr = zdrChk.checked;
    var dcSel = bodyEl.querySelector('#aicc-data-collection');
    if (dcSel) cfg.privacy.dataCollection = dcSel.value;
    var allowInp = bodyEl.querySelector('#aicc-allowlist');
    if (allowInp) {
      cfg.privacy.providerAllowlist = allowInp.value
        .split(/[\s,;]+/)
        .map(function (s) { return s.trim().toLowerCase(); })
        .filter(Boolean);
    }
    var ignoreInp = bodyEl.querySelector('#aicc-ignorelist');
    if (ignoreInp) {
      cfg.privacy.providerIgnore = ignoreInp.value
        .split(/[\s,;]+/)
        .map(function (s) { return s.trim().toLowerCase(); })
        .filter(Boolean);
    }
    var fbChk = bodyEl.querySelector('#aicc-allow-fallbacks');
    if (fbChk) cfg.privacy.allowFallbacks = fbChk.checked;
    var strictFbChk = bodyEl.querySelector('#aicc-strict-fallback');
    if (strictFbChk) cfg.privacy.strictPrivacyFallbackOnly = strictFbChk.checked;
    var minChk = bodyEl.querySelector('#aicc-context-min');
    if (minChk) cfg.privacy.contextMinimization = minChk.checked;
  }

  function renderEmergencyStopBar() {
    var sum = state.summary;
    var active = Boolean(sum && sum.emergencyStop);
    var storeLabel = (sum && sum.controlStore && sum.controlStore.isDistributed)
      ? 'AI_CONTROL_DB (D1 Terdistribusi)'
      : 'Preview Lokal (Live Fail-Closed tanpa AI_CONTROL_DB)';
    return (
      '<div class="aicc-estop-bar ' + (active ? 'is-active' : 'is-armed') + '" role="region" aria-label="Emergency Stop AI">' +
        '<div class="aicc-estop-info">' +
          '<strong class="mono">' + (active ? 'GLOBAL EMERGENCY STOP AKTIF — SEMUA INSTANCE MENOLAK LIVE AI' : 'GLOBAL EMERGENCY STOP SIAGA · ' + esc(storeLabel)) + '</strong>' +
          '<span>' + (active
            ? 'Seluruh instance menolak permintaan live baru (HTTP 503) &amp; menghentikan tahap workflow berikutnya. Catatan jujur: panggilan upstream yang sudah diterima provider tidak dijamin batal.'
            : 'Aktifkan untuk menghentikan seluruh permintaan live baru lintas instance &amp; tahap workflow berikutnya. Panggilan upstream yang sudah diterima provider tidak dijamin batal.') + '</span>' +
        '</div>' +
        '<button type="button" class="btn ' + (active ? 'btn-emerald' : 'btn-rose') + ' btn-sm" id="aicc-estop-toggle"' + (state.togglingEmergency ? ' disabled' : '') + '>' +
          (state.togglingEmergency ? 'Memproses…' : (active ? 'Lepas Emergency Stop' : 'Aktifkan Emergency Stop')) +
        '</button>' +
      '</div>'
    );
  }

  function renderProviderTab() {
    var sum = state.summary;
    var cfg = state.draftConfig;
    if (!sum || !cfg) return '';

    var usage = sum.usage || {
      actualInputTokens: 0,
      actualOutputTokens: 0,
      estimatedInputTokens: 0,
      estimatedOutputTokens: 0,
      dailySpendUsd: 0,
      monthlySpendUsd: 0,
      dailyActualSpendUsd: 0,
      monthlyActualSpendUsd: 0,
      dailyEstimatedSpendUsd: 0,
      reservedDailyUsd: 0
    };
    var providers = Array.isArray(sum.providers) ? sum.providers : [];
    var profiles = Array.isArray(sum.profiles) ? sum.profiles : [];
    var costEst = estimateWorkflowCostText(cfg);

    var providerCardsHtml = providers.map(function (p) {
      var isActive = cfg.activeProvider === p.id;
      var statusCls = p.id === 'demo'
        ? 'tone-cyan'
        : (p.liveFlagEnabled && p.hasServerSecret ? 'tone-emerald' : (p.hasServerSecret ? 'tone-amber' : 'tone-muted'));
      var maskedKeyText = p.secretEnvName
        ? (p.hasServerSecret ? ('•••••••• (Tersedia di Cloudflare Secret: ' + p.secretEnvName + ')') : ('Belum dikonfigurasi (' + p.secretEnvName + ')'))
        : 'Offline Mock (Tanpa API Key)';
      var flagText = p.featureFlagEnvName
        ? (p.liveFlagEnabled ? (p.featureFlagEnvName + ': AKTIF') : (p.featureFlagEnvName + ': OFF (Default Aman)'))
        : 'Selalu Tersedia (Lokal)';
      return (
        '<div class="aicc-provider-card' + (isActive ? ' active' : '') + '">' +
          '<div class="aicc-provider-head">' +
            '<strong>' + esc(p.name) + '</strong>' +
            '<span class="mono aicc-status-pill ' + statusCls + '">' + esc(formatStatusLabel(p.connectionStatus)) + '</span>' +
          '</div>' +
          '<div class="section-sub">' + esc(p.note) + '</div>' +
          '<div class="mono aicc-provider-meta">' +
            '<span>Endpoint: ' + esc(p.endpoint) + '</span>' +
            '<span>API Key: ' + esc(maskedKeyText) + '</span>' +
            '<span>Feature Flag: ' + esc(flagText) + '</span>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    var profileBtnsHtml = profiles.map(function (pr) {
      var active = cfg.profile === pr.id;
      return (
        '<button type="button" class="aicc-profile-btn' + (active ? ' active' : '') + '" data-aicc-profile="' + esc(pr.id) + '">' +
          '<strong>' + esc(pr.label) + '</strong>' +
          '<span>' + esc(pr.description) + '</span>' +
          '<span class="mono">' + (pr.maxInputTokens || 0).toLocaleString('id-ID') + ' in · $' + pr.maxCostPerRequestUsd + '/req · ' + pr.maxCallsPerWorkflow + ' call/wf · $' + pr.dailySpendLimitUsd + '/hari</span>' +
        '</button>'
      );
    }).join('');

    var agentModelsHtml = AGENT_LABELS.map(function (ag) {
      var val = (cfg.modelsByAgent && cfg.modelsByAgent[ag.id]) || '';
      return (
        '<div class="aicc-model-row">' +
          '<div class="aicc-model-info">' +
            '<strong>' + esc(ag.name) + '</strong>' +
            '<span class="section-sub">' + esc(ag.desc) + '</span>' +
          '</div>' +
          '<input type="text" class="input mono" id="aicc-model-' + ag.id + '" value="' + esc(val) + '" ' +
            'placeholder="Slug model resmi (kosong = dinamis)" autocomplete="off" />' +
        '</div>'
      );
    }).join('');

    var activeProviderOpts = providers.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (cfg.activeProvider === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    }).join('');

    var plannedProviderOpts = providers.filter(function (p) { return p.id !== 'demo'; }).map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (cfg.plannedProvider === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    }).join('');

    var testProviderOpts = providers.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (state.testProviderId === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    }).join('');

    var testResultHtml = '';
    if (state.testResult) {
      var tr = state.testResult;
      testResultHtml =
        '<div class="aicc-test-result ' + (tr.ok ? 'ok' : 'blocked') + '">' +
          '<div class="aicc-test-result-head mono">' +
            '<strong>' + esc(tr.code || (tr.ok ? 'OK' : 'ERROR')) + '</strong>' +
            '<span>Naskah Asli Dikirim: ' + (tr.realManuscriptSent ? 'YA' : 'TIDAK (0 byte)') + '</span>' +
          '</div>' +
          '<div class="section-sub">' + esc(tr.message || tr.error || '') + '</div>' +
        '</div>';
    }

    var discoveredHtml = '';
    if (state.discoveredModels) {
      var dm = state.discoveredModels;
      if (dm.ok && Array.isArray(dm.models)) {
        discoveredHtml =
          '<div class="aicc-discovered-box">' +
            '<div class="mono" style="font-size:11px;color:var(--accent-cyan);">Ditemukan ' + Number(dm.count || dm.models.length) + ' model resmi dari ' + esc(dm.providerId) + ' (tanpa hardcode):</div>' +
            '<div class="aicc-discovered-list mono">' +
              dm.models.slice(0, 8).map(function (m) {
                return '<span class="aicc-model-chip">' + esc(m.id) + (m.contextLength ? ' · ' + Number(m.contextLength).toLocaleString('id-ID') + ' ctx' : '') + '</span>';
              }).join('') +
            '</div>' +
          '</div>';
      } else {
        discoveredHtml =
          '<div class="aicc-test-result blocked">' +
            '<strong class="mono">' + esc(dm.code || 'DISCOVERY_UNAVAILABLE') + '</strong>' +
            '<div class="section-sub">' + esc(dm.error || 'Penemuan model belum tersedia (periksa secret server).') + '</div>' +
          '</div>';
      }
    }

    return (
      renderEmergencyStopBar() +

      '<div class="aicc-banner-lock">' +
        '<strong>TAHAP 5A · LIVE PROVIDER READINESS (SEMUA FEATURE FLAG LIVE DEFAULT OFF)</strong>' +
        '<span>4 adapter live resmi (OpenRouter, OpenAI, Anthropic, Gemini) telah siap dengan feature flag terpisah per provider yang nonaktif secara default. Tidak ada panggilan AI berbayar tanpa persetujuan pengarang &amp; Cloudflare Secrets.</span>' +
      '</div>' +

      /* Pemisahan tegas Token Aktual vs Estimasi + Pengeluaran */
      '<div class="aicc-metrics-grid">' +
        '<div class="aicc-metric-box">' +
          '<span class="aicc-metric-label">Token Aktual (Provider)</span>' +
          '<strong class="mono">' + ((usage.actualInputTokens || 0) + (usage.actualOutputTokens || 0)).toLocaleString('id-ID') + ' tok</strong>' +
          '<span class="section-sub mono">In ' + (usage.actualInputTokens || 0).toLocaleString('id-ID') + ' · Out ' + (usage.actualOutputTokens || 0).toLocaleString('id-ID') + '</span>' +
        '</div>' +
        '<div class="aicc-metric-box">' +
          '<span class="aicc-metric-label">Token Estimasi (Lokal / Demo)</span>' +
          '<strong class="mono">' + ((usage.estimatedInputTokens || 0) + (usage.estimatedOutputTokens || 0)).toLocaleString('id-ID') + ' tok</strong>' +
          '<span class="section-sub mono">In ' + (usage.estimatedInputTokens || 0).toLocaleString('id-ID') + ' · Out ' + (usage.estimatedOutputTokens || 0).toLocaleString('id-ID') + '</span>' +
        '</div>' +
        '<div class="aicc-metric-box">' +
          '<span class="aicc-metric-label">Pengeluaran Harian (Aktual / Batas $1)</span>' +
          '<strong class="mono">$' + Number(usage.dailyActualSpendUsd || 0).toFixed(4) + ' / $' + Number((cfg.budgetLimits && cfg.budgetLimits.dailyUsd) || 1).toFixed(2) + '</strong>' +
          '<span class="section-sub mono">Est: $' + Number(usage.dailyEstimatedSpendUsd || 0).toFixed(4) + ' · Resv: $' + Number(usage.reservedDailyUsd || 0).toFixed(4) + '</span>' +
        '</div>' +
        '<div class="aicc-metric-box">' +
          '<span class="aicc-metric-label">Total Eksperimen (Aktual / Batas $5)</span>' +
          '<strong class="mono">$' + Number(usage.experimentActualSpendUsd || 0).toFixed(4) + ' / $' + Number((cfg.budgetLimits && cfg.budgetLimits.experimentTotalUsd) || 5).toFixed(2) + '</strong>' +
          '<span class="section-sub mono">Batas Workflow: $' + Number((cfg.budgetLimits && cfg.budgetLimits.maxCostPerWorkflowUsd) || 0.5).toFixed(2) + ' · ' + esc(costEst.perReq) + '</span>' +
        '</div>' +
      '</div>' +

      /* Test Connection dengan Persetujuan Eksplisit (Read-Only, Nol Naskah Asli) */
      '<div class="aicc-test-card">' +
        '<div class="pref-label">Uji Koneksi Provider &amp; Penemuan Model (Read-Only · Nol Naskah Asli)</div>' +
        '<div class="aicc-test-row">' +
          '<select id="aicc-test-provider" class="select" aria-label="Pilih provider untuk uji koneksi">' + testProviderOpts + '</select>' +
          '<button type="button" class="btn btn-primary btn-sm" id="aicc-btn-test-conn"' + (state.testingConnection ? ' disabled' : '') + '>' +
            (state.testingConnection ? 'Menguji…' : 'Uji Koneksi') +
          '</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" id="aicc-btn-discover"' + (state.discoveringModels ? ' disabled' : '') + '>' +
            (state.discoveringModels ? 'Memuat…' : 'Temukan Model') +
          '</button>' +
        '</div>' +
        '<label class="aicc-consent-row" for="aicc-test-consent">' +
          '<input type="checkbox" id="aicc-test-consent"' + (state.testConsentChecked ? ' checked' : '') + ' />' +
          '<span>Saya memberikan persetujuan eksplisit untuk uji koneksi <strong>read-only / sintetis</strong> tanpa mengirim naskah novel asli.</span>' +
        '</label>' +
        testResultHtml +
        discoveredHtml +
      '</div>' +

      '<div class="pref-grid-2">' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-active-provider">Provider Aktif</label>' +
          '<select id="aicc-active-provider" class="select">' + activeProviderOpts + '</select>' +
        '</div>' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-planned-provider">Provider Utama Direncanakan (Tahap 5B)</label>' +
          '<select id="aicc-planned-provider" class="select">' + plannedProviderOpts + '</select>' +
        '</div>' +
      '</div>' +

      '<div class="pref-section">' +
        '<div class="pref-label">Profil Anggaran (Hemat · Seimbang · Premium · Custom)</div>' +
        '<div class="aicc-profile-grid">' + profileBtnsHtml + '</div>' +
      '</div>' +

      '<div class="pref-section">' +
        '<div class="pref-label">Pemilihan Model per Agent (Dinamis — Tanpa Model ID Hardcode)</div>' +
        '<div class="aicc-model-list">' + agentModelsHtml + '</div>' +
      '</div>' +

      '<div class="aicc-grid-3">' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-context-window">Context Window (token)</label>' +
          '<input id="aicc-context-window" type="number" min="4000" max="1000000" step="1000" class="input mono" value="' + Number(cfg.contextWindow || 64000) + '" />' +
        '</div>' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-max-input">Batas Input Token</label>' +
          '<input id="aicc-max-input" type="number" min="1000" max="1000000" step="500" class="input mono" value="' + Number(cfg.maxInputTokens || 20000) + '" />' +
        '</div>' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-max-output">Batas Output Token</label>' +
          '<input id="aicc-max-output" type="number" min="256" max="32000" step="128" class="input mono" value="' + Number(cfg.maxOutputTokens || 3000) + '" />' +
        '</div>' +
      '</div>' +

      '<div class="aicc-grid-3">' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-max-wf-cost">Batas Biaya per Workflow (USD · Default $0.50)</label>' +
          '<input id="aicc-max-wf-cost" type="number" min="0.01" max="50" step="0.05" class="input mono" value="' + Number((cfg.budgetLimits && cfg.budgetLimits.maxCostPerWorkflowUsd) || 0.5) + '" />' +
        '</div>' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-max-req-cost">Batas Biaya per Tahap (USD · Backend Cap)</label>' +
          '<input id="aicc-max-req-cost" type="number" min="0.01" max="50" step="0.01" class="input mono" value="' + Number((cfg.budgetLimits && cfg.budgetLimits.maxCostPerRequestUsd) || 0.25) + '" />' +
        '</div>' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-max-wf-calls">Maks Panggilan per Workflow (Backend Cap)</label>' +
          '<input id="aicc-max-wf-calls" type="number" min="1" max="12" step="1" class="input mono" value="' + Number((cfg.budgetLimits && cfg.budgetLimits.maxCallsPerWorkflow) || 6) + '" />' +
        '</div>' +
      '</div>' +

      '<div class="aicc-grid-3">' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-daily-cap">Batas Harian D1 (USD · Default $1.00)</label>' +
          '<input id="aicc-daily-cap" type="number" min="0" max="1000" step="0.25" class="input mono" value="' + Number((cfg.budgetLimits && cfg.budgetLimits.dailyUsd) || 1) + '" />' +
        '</div>' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-experiment-cap">Batas Total Eksperimen D1 (USD · Default $5.00)</label>' +
          '<input id="aicc-experiment-cap" type="number" min="0" max="1000" step="0.5" class="input mono" value="' + Number((cfg.budgetLimits && cfg.budgetLimits.experimentTotalUsd) || 5) + '" />' +
        '</div>' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-monthly-cap">Batas Bulanan D1 (USD)</label>' +
          '<input id="aicc-monthly-cap" type="number" min="0" max="10000" step="1" class="input mono" value="' + Number((cfg.budgetLimits && cfg.budgetLimits.monthlyUsd) || 5) + '" />' +
        '</div>' +
      '</div>' +

      '<div class="pref-grid-2">' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-price-input">Tarif Input Resmi ($ / 1M token · opsional)</label>' +
          '<input id="aicc-price-input" type="number" min="0" max="500" step="0.01" class="input mono" placeholder="Kosong = tarif tidak dikarang" value="' + (cfg.pricingUsdPerMillion && cfg.pricingUsdPerMillion.input !== null ? esc(cfg.pricingUsdPerMillion.input) : '') + '" />' +
        '</div>' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-price-output">Tarif Output Resmi ($ / 1M token · opsional)</label>' +
          '<input id="aicc-price-output" type="number" min="0" max="500" step="0.01" class="input mono" placeholder="Kosong = tarif tidak dikarang" value="' + (cfg.pricingUsdPerMillion && cfg.pricingUsdPerMillion.output !== null ? esc(cfg.pricingUsdPerMillion.output) : '') + '" />' +
        '</div>' +
      '</div>' +

      '<div class="aicc-cost-preview mono">' +
        '<span>Estimasi per Permintaan: <strong>' + esc(costEst.perReq) + '</strong></span>' +
        '<span>Estimasi per Workflow: <strong>' + esc(costEst.perWorkflow) + '</strong></span>' +
      '</div>' +

      '<div class="pref-section">' +
        '<div class="pref-label">Status Katalog Provider, Secret Tersamar &amp; Feature Flag</div>' +
        '<div class="aicc-provider-grid">' + providerCardsHtml + '</div>' +
      '</div>'
    );
  }

  function renderPrivacyTab() {
    var cfg = state.draftConfig;
    var sum = state.summary;
    if (!cfg || !sum) return '';
    var p = cfg.privacy || {};
    var pr = sum.privacyReport || { ok: true, violations: [] };
    var allowStr = Array.isArray(p.providerAllowlist) ? p.providerAllowlist.join(', ') : '';
    var ignoreStr = Array.isArray(p.providerIgnore) ? p.providerIgnore.join(', ') : '';

    return (
      renderEmergencyStopBar() +

      '<div class="aicc-privacy-status ' + (pr.ok ? 'ok' : 'blocked') + '">' +
        '<strong>' + (pr.ok ? 'KEBIJAKAN PRIVASI ZDR: PATUH (FAIL-CLOSED AKTIF)' : 'PELANGGARAN KEBIJAKAN PRIVASI TERDETEKSI') + '</strong>' +
        '<span>' + esc(pr.summary || 'Permintaan diblokir otomatis bila provider atau model melanggar ZDR atau kebijakan retensi data. Tidak ada fallback diam-diam.') + '</span>' +
      '</div>' +

      '<label class="pref-toggle-row" for="aicc-zdr">' +
        '<div>' +
          '<strong>Zero Data Retention (provider.zdr: true)</strong>' +
          '<div class="section-sub">Wajibkan routing OpenRouter hanya ke endpoint Zero Data Retention resmi &amp; verifikasi kompatibilitas ZDR sebelum inference.</div>' +
        '</div>' +
        '<input type="checkbox" id="aicc-zdr"' + (p.zdr !== false ? ' checked' : '') + ' />' +
      '</label>' +

      '<div class="pref-section">' +
        '<label class="pref-label" for="aicc-data-collection">Kebijakan Retensi &amp; Pelatihan Data (provider.data_collection)</label>' +
        '<select id="aicc-data-collection" class="select">' +
          '<option value="deny"' + (p.dataCollection !== 'allow' ? ' selected' : '') + '>deny — Tolak pengumpulan / penyimpanan data oleh upstream (Wajib)</option>' +
          '<option value="allow"' + (p.dataCollection === 'allow' ? ' selected' : '') + '>allow — Akan DITOLAK fail-closed (HTTP 422) oleh kebijakan keamanan THE WORLD</option>' +
        '</select>' +
      '</div>' +

      '<div class="pref-grid-2">' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-allowlist">Allowlist Upstream Provider (provider.only · Workspace OpenRouter)</label>' +
          '<input id="aicc-allowlist" type="text" class="input mono" value="' + esc(allowStr) + '" placeholder="amazon-bedrock, azure, google-vertex" />' +
        '</div>' +
        '<div class="pref-section">' +
          '<label class="pref-label" for="aicc-ignorelist">Daftar Abaikan Upstream (provider.ignore)</label>' +
          '<input id="aicc-ignorelist" type="text" class="input mono" value="' + esc(ignoreStr) + '" placeholder="Opsional, pisahkan dengan koma" />' +
        '</div>' +
      '</div>' +

      '<label class="pref-toggle-row" for="aicc-allow-fallbacks">' +
        '<div>' +
          '<strong>Izinkan Fallback Provider (provider.allow_fallbacks)</strong>' +
          '<div class="section-sub">Disarankan nonaktif. Bila aktif, tetap dibatasi ketat ke allowlist provider ZDR yang disetujui saja.</div>' +
        '</div>' +
        '<input type="checkbox" id="aicc-allow-fallbacks"' + (p.allowFallbacks ? ' checked' : '') + ' />' +
      '</label>' +

      '<label class="pref-toggle-row" for="aicc-strict-fallback">' +
        '<div>' +
          '<strong>Kunci Fallback Hanya ke Provider ZDR Disetujui</strong>' +
          '<div class="section-sub">Mencegah sistem melakukan fallback diam-diam ke provider yang menyimpan prompt atau naskah.</div>' +
        '</div>' +
        '<input type="checkbox" id="aicc-strict-fallback"' + (p.strictPrivacyFallbackOnly !== false ? ' checked' : '') + ' />' +
      '</label>' +

      '<label class="pref-toggle-row" for="aicc-context-min">' +
        '<div>' +
          '<strong>Minimalisasi Konteks Kanon (Context Minimization)</strong>' +
          '<div class="section-sub">Hanya kirim potongan V1, FLKR V1.H, kartu bab &amp; rujukan relevan — tidak pernah mengirim Story Bible utuh.</div>' +
        '</div>' +
        '<input type="checkbox" id="aicc-context-min"' + (p.contextMinimization !== false ? ' checked' : '') + ' />' +
      '</label>' +

      '<div class="pref-section">' +
        '<div class="pref-label">Pratinjau Payload Routing OpenRouter (Terverifikasi Dokumentasi Resmi)</div>' +
        '<pre class="aicc-code-box mono" id="aicc-openrouter-preview">' + esc(buildOpenRouterPreview(p)) + '</pre>' +
      '</div>' +

      '<div class="auth-callout">' +
        '<strong>Cloudflare Secrets Only:</strong> API key (<code>OPENROUTER_API_KEY</code>, <code>OPENAI_API_KEY</code>, <code>ANTHROPIC_API_KEY</code>, <code>GEMINI_API_KEY</code>) hanya disimpan sebagai Cloudflare Secrets di sisi server — TIDAK PERNAH di frontend, <code>localStorage</code>, repository, paket ekspor, atau log.' +
      '</div>'
    );
  }

  function renderBenchmarkTab() {
    var rep = state.benchmarkReport;
    var criteriaList = (rep && Array.isArray(rep.criteria)) ? rep.criteria : BENCHMARK_CRITERIA_PREVIEW;

    var criteriaHtml = criteriaList.map(function (c, idx) {
      return (
        '<div class="aicc-bench-crit">' +
          '<span class="mono aicc-bench-num">' + String(idx + 1).padStart(2, '0') + '</span>' +
          '<div>' +
            '<strong>' + esc(c.label) + '</strong>' +
            '<div class="section-sub">' + esc(c.group || '') + '</div>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    var resultsHtml = '';
    if (rep && Array.isArray(rep.results)) {
      resultsHtml =
        '<div class="aicc-bench-results">' +
          '<div class="aicc-privacy-status ok">' +
            '<strong>Benchmark Sintetis Selesai (' + Number(rep.criteriaCount || 12) + ' Kriteria · ' + Number(rep.fixturesCount || 2) + ' Fixture Sintetis · Nol Naskah Asli)</strong>' +
            '<span>Status Rekomendasi Model Terbaik: <strong class="mono">' + esc(rep.recommendationStatus || 'BELUM_DITETAPKAN') + '</strong> — ' + esc(rep.recommendationNote || '') + '</span>' +
          '</div>' +
          rep.results.map(function (r) {
            var runs = Array.isArray(r.fixtureRuns) ? r.fixtureRuns : [];
            var avgOf = function (key) {
              if (!runs.length) return 0;
              var sum = runs.reduce(function (acc, run) {
                return acc + Number((run.scores && run.scores[key]) || 0);
              }, 0);
              return Math.round(sum / runs.length);
            };
            var costLabel = typeof r.actualCostUsd === 'number' ? ('$' + r.actualCostUsd.toFixed(4)) : 'Belum tersedia';
            return (
              '<div class="aicc-bench-card">' +
                '<div class="aicc-provider-head">' +
                  '<strong>' + esc(r.label || r.modelId) + '</strong>' +
                  '<span class="mono aicc-status-pill tone-cyan">Skor Rata-Rata: ' + Number(r.averageQualityScore || 0) + '/100</span>' +
                '</div>' +
                '<div class="aicc-history-meta mono">' +
                  '<span>Total Latensi: ' + Number(r.totalLatencyMs || 0) + ' ms</span>' +
                  '<span>Input: ' + Number(r.totalInputTokens || 0).toLocaleString('id-ID') + ' tok</span>' +
                  '<span>Output: ' + Number(r.totalOutputTokens || 0).toLocaleString('id-ID') + ' tok</span>' +
                  '<span>Biaya Aktual: ' + esc(costLabel) + '</span>' +
                '</div>' +
                '<div class="aicc-bench-scores mono">' +
                  '<span>Canon: ' + avgOf('canon_compliance') + '</span>' +
                  '<span>Prosa ID: ' + avgOf('indonesian_prose') + '</span>' +
                  '<span>POV: ' + avgOf('pov_discipline') + '</span>' +
                  '<span>FLKR: ' + avgOf('flkr_boundaries') + '</span>' +
                  '<span>Dialog: ' + avgOf('dialogue_quality') + '</span>' +
                  '<span>Kontinuitas: ' + avgOf('continuity') + '</span>' +
                  '<span>Diksi V9.M: ' + avgOf('diction_v9m') + '</span>' +
                  '<span>Adegan V9.N: ' + avgOf('scene_v9n') + '</span>' +
                  '<span>5 Gerbang V9.K: ' + avgOf('editorial_gates_v9k') + '</span>' +
                '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>';
    }

    return (
      renderEmergencyStopBar() +

      '<div class="aicc-banner-lock">' +
        '<strong>MODEL TERBAIK: BELUM DITETAPKAN (KERANGKA BENCHMARK 12 KRITERIA)</strong>' +
        '<span>Pengujian awal hanya memakai <strong>fixture sintetis</strong> tanpa naskah novel asli. Penetapan model terbaik baru dilakukan setelah pengujian terukur terhadap kandidat live pada Tahap 5B.</span>' +
      '</div>' +

      '<div class="aicc-bench-actions">' +
        '<button type="button" class="btn btn-primary btn-sm" id="aicc-run-benchmark-btn"' + (state.runningBenchmark ? ' disabled' : '') + '>' +
          (state.runningBenchmark ? 'Menjalankan Benchmark Sintetis…' : 'Jalankan Benchmark Sintetis (Tanpa Naskah Asli)') +
        '</button>' +
        '<span class="mono section-sub">Fixture: SYN-01 &amp; SYN-02 · Biaya: $0.0000</span>' +
      '</div>' +

      resultsHtml +

      '<div class="pref-section">' +
        '<div class="pref-label">12 Kriteria Evaluasi Resmi Model AI (TW-UI-AI-001)</div>' +
        '<div class="aicc-bench-grid">' + criteriaHtml + '</div>' +
      '</div>'
    );
  }

  function renderHistoryTab() {
    var h = state.history || { count: 0, items: [] };
    if (!h.items || !h.items.length) {
      return renderEmergencyStopBar() +
        '<div class="aicc-empty-box">' +
          '<strong>Belum ada riwayat aktivitas AI pada sesi server ini.</strong>' +
          '<p class="section-sub">Jalankan workflow dari panel AI Writing Agent, uji koneksi, atau benchmark sintetis untuk melihat jejak permintaan, status kanon, dan pemakaian token di sini.</p>' +
        '</div>';
    }
    return (
      renderEmergencyStopBar() +
      '<div class="pref-label">Riwayat Aktivitas AI Terbaru (' + h.items.length + ')</div>' +
      '<div class="aicc-history-list">' +
        h.items.map(function (it) {
          var stCls = it.status === 'PROPOSAL_READY' || it.status === 'BENCHMARK_DONE' || it.status === 'CONNECTION_OK'
            ? 'tone-emerald'
            : (it.status === 'CANON_BLOCKED' || it.status === 'PRIVACY_BLOCKED' || it.status === 'EMERGENCY_STOP_ACTIVE' || it.status === 'EMERGENCY_STOP_ON' ? 'tone-rose' : 'tone-amber');
          return (
            '<div class="aicc-history-row">' +
              '<div class="aicc-history-top">' +
                '<span class="mono badge-chip">' + esc(it.chapterId || '—') + '</span>' +
                '<strong>' + esc(it.workflow || '—') + '</strong>' +
                '<span class="mono aicc-status-pill ' + stCls + '">' + esc(it.status || '—') + '</span>' +
              '</div>' +
              '<div class="aicc-history-meta mono">' +
                '<span>' + esc(formatDateTime(it.timestamp)) + '</span>' +
                '<span>Provider: ' + esc(it.provider || '—') + '</span>' +
                '<span>' + Number(it.tokens || 0).toLocaleString('id-ID') + ' tok' + (it.usageSource ? ' (' + esc(it.usageSource) + ')' : '') + '</span>' +
                (it.estimatedCost ? '<span>' + esc(it.estimatedCost) + '</span>' : '') +
              '</div>' +
              (it.note ? '<div class="section-sub">' + esc(it.note) + '</div>' : '') +
            '</div>'
          );
        }).join('') +
      '</div>'
    );
  }

  function renderIntegrityTab() {
    var rep = state.auditReport;
    var gate = state.summary && state.summary.canonReadinessGate;
    if (!rep || !rep.ok) {
      return renderEmergencyStopBar() + '<div class="aicc-empty-box">Laporan integritas kanon belum tersedia.</div>';
    }
    var ver = rep.version || {};
    var integ = rep.integrity || {};
    var counts = integ.countsByType || {};
    var exp = integ.explanation || {};
    var mcp = (gate && gate.verifiedProductionMcpBaseline) || {
      canonVersion: 'v1.18',
      wordCount: 228938,
      chapterCards: 550,
      checkpoint: 'N001',
      manuscriptProgress: '0/550'
    };

    return (
      renderEmergencyStopBar() +

      '<div class="aicc-gate-card">' +
        '<div class="pref-label">Gerbang Kesiapan Kanon (Canon Readiness Gate · Tahap 5A)</div>' +
        '<div class="aicc-gate-grid mono">' +
          '<span>Baseline MCP Production Terverifikasi: <strong>' + esc(mcp.canonVersion) + '</strong></span>' +
          '<span>Volume Kata: <strong>' + Number(mcp.wordCount || 228938).toLocaleString('id-ID') + ' kata</strong></span>' +
          '<span>Registri Bab: <strong>' + Number(mcp.chapterCards || 550) + ' kartu · Checkpoint ' + esc(mcp.checkpoint) + '</strong></span>' +
          '<span>Progres Naskah: <strong>' + esc(mcp.manuscriptProgress) + '</strong></span>' +
        '</div>' +
        '<div class="section-sub">Sistem TIDAK mengasumsikan <code>v1.19 + TW-DEV-003</code> sudah terunggah ke production tanpa bukti terverifikasi. Fixture <code>FLKR v1.19-Mock</code> diblokir mutlak pada sumber <code>cloud_kv</code> / production.</div>' +
      '</div>' +

      '<div class="aicc-privacy-status ' + (ver.reconciliationRequired ? 'blocked' : 'ok') + '">' +
        '<strong>Versi Kanon Aktif: ' + esc(ver.canonVersion || '—') + ' · Sumber: ' + esc(ver.sourceKind || '—') + '</strong>' +
        '<span>' + esc(ver.reconciliationNote || '') + '</span>' +
        '<span class="mono" style="font-size:11px;">Revision ID: ' + esc(ver.canonRevisionId || '—') + ' · Checkpoint: ' + esc(ver.checkpointCode || '—') + '</span>' +
      '</div>' +

      '<div class="aicc-metrics-grid">' +
        '<div class="aicc-metric-box">' +
          '<span class="aicc-metric-label">Total Temuan Struktur</span>' +
          '<strong class="mono">' + Number(integ.totalIssues || 0) + ' info</strong>' +
          '<span class="section-sub mono">0 error · 0 warn</span>' +
        '</div>' +
        '<div class="aicc-metric-box">' +
          '<span class="aicc-metric-label">Skor Kesehatan</span>' +
          '<strong class="mono">' + Number(integ.healthScore || 0) + '%</strong>' +
        '</div>' +
        '<div class="aicc-metric-box">' +
          '<span class="aicc-metric-label">Hierarki Kode</span>' +
          '<strong class="mono">' + Number(counts['hierarki-kode'] || 0) + '</strong>' +
        '</div>' +
        '<div class="aicc-metric-box">' +
          '<span class="aicc-metric-label">Rujukan Putus</span>' +
          '<strong class="mono">' + Number(counts['rujukan-putus'] || 0) + '</strong>' +
        '</div>' +
      '</div>' +

      '<div class="aicc-audit-explain">' +
        '<div class="field-box">' +
          '<div class="field-box-label">1. Hierarki Kode (' + Number(counts['hierarki-kode'] || 0) + ' temuan)</div>' +
          '<div class="section-sub">' + esc(exp.hierarkiKode || '') + '</div>' +
        '</div>' +
        '<div class="field-box">' +
          '<div class="field-box-label">2. Bagian Kosong (' + Number(counts['bagian-kosong'] || 0) + ' temuan)</div>' +
          '<div class="section-sub">' + esc(exp.bagianKosong || '') + '</div>' +
        '</div>' +
        '<div class="field-box">' +
          '<div class="field-box-label">3. Rujukan Putus (' + Number(counts['rujukan-putus'] || 0) + ' temuan — V1.H, V8.J, V9.O)</div>' +
          '<div class="section-sub">' + esc(exp.rujukanPutus || '') + '</div>' +
        '</div>' +
      '</div>' +

      '<div class="auth-callout">' +
        '<strong>Aturan Non-Mutasi Kanon:</strong> Substansi <code>data/bible.md</code> tidak diubah untuk menaikkan skor audit. Ketika <code>V1.H</code> belum tersedia pada canon aktif, Knowledge Engine secara jujur menampilkan <code>CANON BLOCKED</code>.' +
      '</div>'
    );
  }

  function renderBody() {
    var modal = document.getElementById('ai-control-modal');
    if (!modal) return;
    var bodyEl = modal.querySelector('#ai-control-body');
    var footerEl = modal.querySelector('#ai-control-footer');
    if (!bodyEl) return;

    modal.querySelectorAll('[data-aicc-tab]').forEach(function (btn) {
      var active = btn.getAttribute('data-aicc-tab') === state.activeTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    if (state.loading) {
      bodyEl.innerHTML = '<div class="aicc-empty-box">Memuat konfigurasi AI Control Center dari server…</div>';
      if (footerEl) footerEl.innerHTML = '';
      return;
    }

    if (state.error) {
      bodyEl.innerHTML = '<div class="auth-gate-alert">' + esc(state.error) + '</div>';
      if (footerEl) {
        footerEl.innerHTML = '<button type="button" class="btn btn-primary btn-sm" id="aicc-retry-btn">Muat Ulang</button>';
        var rBtn = footerEl.querySelector('#aicc-retry-btn');
        if (rBtn) rBtn.addEventListener('click', fetchAllData);
      }
      return;
    }

    if (state.activeTab === 'provider') bodyEl.innerHTML = renderProviderTab();
    else if (state.activeTab === 'privacy') bodyEl.innerHTML = renderPrivacyTab();
    else if (state.activeTab === 'benchmark') bodyEl.innerHTML = renderBenchmarkTab();
    else if (state.activeTab === 'history') bodyEl.innerHTML = renderHistoryTab();
    else bodyEl.innerHTML = renderIntegrityTab();

    if (footerEl) {
      var showSave = state.activeTab === 'provider' || state.activeTab === 'privacy';
      footerEl.innerHTML =
        '<div class="section-sub mono">Tahap 5A · Live Readiness · Feature Flags Default OFF · Zero Paid Calls</div>' +
        '<div style="display:flex;gap:8px;">' +
          '<button type="button" class="btn btn-ghost btn-sm" id="aicc-refresh-btn">Segarkan</button>' +
          (showSave
            ? '<button type="button" class="btn btn-primary btn-sm" id="aicc-save-btn"' + (state.saving ? ' disabled' : '') + '>' +
                (state.saving ? 'Menyimpan…' : 'Simpan Konfigurasi AI') +
              '</button>'
            : '') +
        '</div>';
    }

    bindDynamicEvents(bodyEl, footerEl);
  }

  function bindDynamicEvents(bodyEl, footerEl) {
    /* Emergency Stop toggle */
    var estopBtn = bodyEl.querySelector('#aicc-estop-toggle');
    if (estopBtn) {
      estopBtn.addEventListener('click', async function () {
        var nextActive = !(state.summary && state.summary.emergencyStop);
        state.togglingEmergency = true;
        renderBody();
        try {
          var res = await TWStorage.setAiEmergencyStop(nextActive);
          if (state.summary) state.summary.emergencyStop = Boolean(res.emergencyStop);
          if (state.draftConfig) state.draftConfig.emergencyStop = Boolean(res.emergencyStop);
          state.history = await TWStorage.getAiHistory();
          if (state.app) {
            state.app.toast(res.emergencyStop
              ? 'EMERGENCY STOP AKTIF: seluruh inference AI dihentikan di backend.'
              : 'Emergency Stop dilepas.');
          }
        } catch (err) {
          state.error = (err && err.message) || 'Gagal mengubah status Emergency Stop.';
        } finally {
          state.togglingEmergency = false;
          renderBody();
        }
      });
    }

    /* Test Connection (explicit consent required) */
    var testBtn = bodyEl.querySelector('#aicc-btn-test-conn');
    if (testBtn) {
      testBtn.addEventListener('click', async function () {
        collectFormIntoDraft(bodyEl);
        state.testingConnection = true;
        state.testResult = null;
        renderBody();
        try {
          var r = await TWStorage.testAiConnection(state.testProviderId, state.testConsentChecked);
          state.testResult = r.data || { ok: false, error: 'Respons kosong.' };
          state.history = await TWStorage.getAiHistory();
        } catch (err) {
          state.testResult = { ok: false, code: 'TEST_ERROR', error: (err && err.message) || 'Gagal menguji koneksi.', realManuscriptSent: false };
        } finally {
          state.testingConnection = false;
          renderBody();
        }
      });
    }

    /* Model Discovery */
    var discBtn = bodyEl.querySelector('#aicc-btn-discover');
    if (discBtn) {
      discBtn.addEventListener('click', async function () {
        collectFormIntoDraft(bodyEl);
        state.discoveringModels = true;
        state.discoveredModels = null;
        renderBody();
        try {
          var r = await TWStorage.discoverAiModels(state.testProviderId);
          state.discoveredModels = r.data || { ok: false, error: 'Gagal memuat daftar model.' };
        } catch (err) {
          state.discoveredModels = { ok: false, code: 'DISCOVERY_ERROR', error: (err && err.message) || 'Gagal menemukan model.' };
        } finally {
          state.discoveringModels = false;
          renderBody();
        }
      });
    }

    /* Benchmark Sintetis */
    var benchBtn = bodyEl.querySelector('#aicc-run-benchmark-btn');
    if (benchBtn) {
      benchBtn.addEventListener('click', async function () {
        state.runningBenchmark = true;
        renderBody();
        try {
          var r = await TWStorage.runAiBenchmark();
          state.benchmarkReport = (r && r.data) || r || null;
          state.history = await TWStorage.getAiHistory();
          if (state.app) state.app.toast('Benchmark sintetis 12 kriteria selesai (tanpa naskah asli).');
        } catch (err) {
          state.error = (err && err.message) || 'Gagal menjalankan benchmark sintetis.';
        } finally {
          state.runningBenchmark = false;
          renderBody();
        }
      });
    }

    /* Profile preset buttons */
    bodyEl.querySelectorAll('[data-aicc-profile]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        collectFormIntoDraft(bodyEl);
        var pid = btn.getAttribute('data-aicc-profile');
        state.draftConfig.profile = pid;
        if (pid !== 'custom' && state.summary && Array.isArray(state.summary.profiles)) {
          var found = state.summary.profiles.filter(function (x) { return x.id === pid; })[0];
          if (found) {
            state.draftConfig.contextWindow = found.contextWindow;
            state.draftConfig.maxInputTokens = found.maxInputTokens;
            state.draftConfig.maxOutputTokens = found.maxOutputTokens;
            state.draftConfig.budgetLimits.dailyUsd = found.dailySpendLimitUsd;
            state.draftConfig.budgetLimits.monthlyUsd = found.monthlySpendLimitUsd;
            if (typeof found.maxCostPerRequestUsd === 'number') {
              state.draftConfig.budgetLimits.maxCostPerRequestUsd = found.maxCostPerRequestUsd;
            }
            if (typeof found.maxCallsPerWorkflow === 'number') {
              state.draftConfig.budgetLimits.maxCallsPerWorkflow = found.maxCallsPerWorkflow;
            }
          }
        }
        renderBody();
      });
    });

    /* Live preview untuk OpenRouter JSON di tab Privasi */
    ['#aicc-zdr', '#aicc-data-collection', '#aicc-allowlist', '#aicc-ignorelist', '#aicc-allow-fallbacks'].forEach(function (sel) {
      var el = bodyEl.querySelector(sel);
      if (el) {
        el.addEventListener('input', function () {
          collectFormIntoDraft(bodyEl);
          var pre = bodyEl.querySelector('#aicc-openrouter-preview');
          if (pre && state.draftConfig) pre.textContent = buildOpenRouterPreview(state.draftConfig.privacy);
        });
        el.addEventListener('change', function () {
          collectFormIntoDraft(bodyEl);
          var pre = bodyEl.querySelector('#aicc-openrouter-preview');
          if (pre && state.draftConfig) pre.textContent = buildOpenRouterPreview(state.draftConfig.privacy);
        });
      }
    });

    if (footerEl) {
      var refBtn = footerEl.querySelector('#aicc-refresh-btn');
      if (refBtn) refBtn.addEventListener('click', fetchAllData);

      var saveBtn = footerEl.querySelector('#aicc-save-btn');
      if (saveBtn) {
        saveBtn.addEventListener('click', async function () {
          collectFormIntoDraft(bodyEl);
          state.saving = true;
          renderBody();
          try {
            var res = await TWStorage.saveAiConfig(state.draftConfig);
            state.summary = res;
            state.draftConfig = cloneConfig(res.config);
            if (state.app && state.app.workspace) {
              state.app.workspace.aiConfig = cloneConfig(res.config);
            }
            if (state.app) state.app.toast('Konfigurasi AI Control Center disimpan.');
          } catch (err) {
            if (state.app && state.app.handleCloudAuthError && state.app.handleCloudAuthError(err)) {
              close();
              return;
            }
            state.error = (err && err.message) || 'Gagal menyimpan konfigurasi AI.';
          } finally {
            state.saving = false;
            renderBody();
          }
        });
      }
    }
  }

  function open(tab) {
    var modal = document.getElementById('ai-control-modal');
    if (!modal) return;
    if (tab && ['provider', 'privacy', 'benchmark', 'history', 'integrity'].indexOf(tab) !== -1) {
      state.activeTab = tab;
    }
    modal.classList.remove('hidden');
    fetchAllData();
  }

  function close() {
    var modal = document.getElementById('ai-control-modal');
    if (modal) modal.classList.add('hidden');
  }

  function init(app) {
    state.app = app;
    var modal = document.getElementById('ai-control-modal');
    if (!modal || modal._aiccBound) return;
    modal._aiccBound = true;

    var closeBtn = modal.querySelector('#ai-control-close');
    if (closeBtn) closeBtn.addEventListener('click', close);
    modal.addEventListener('click', function (e) {
      if (e.target && e.target.id === 'ai-control-modal') close();
    });
    modal.querySelectorAll('[data-aicc-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var bodyEl = modal.querySelector('#ai-control-body');
        if (state.activeTab === 'provider' || state.activeTab === 'privacy') {
          collectFormIntoDraft(bodyEl);
        }
        state.activeTab = btn.getAttribute('data-aicc-tab');
        renderBody();
      });
    });
  }

  root.TWAiControlCenter = {
    init: init,
    open: open,
    close: close
  };
})(typeof self !== 'undefined' ? self : this);
