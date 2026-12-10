/*
 * THE WORLD STUDIO — Design System Tokens, Presets, Localization (i18n),
 * Preference Schema & Telemetry (Browser + Node CommonJS).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TWStudioMeta = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var APP_VERSION = '1.36.0';
  var UI_RELEASE_ID = 'TW-UX-002';

  var NAV_ITEMS = [
    {
      id: 'dashboard',
      label: 'Beranda Studio',
      labelKey: 'nav.dashboard',
      shortLabel: 'Beranda',
      shortKey: 'nav.dashboardShort',
      color: '#0E7490',
      colorRgb: '14, 116, 144',
      icon: 'radar'
    },
    {
      id: 'bible',
      label: 'Story Bible',
      labelKey: 'nav.bible',
      shortLabel: 'Bible',
      shortKey: 'nav.bibleShort',
      color: '#6D28D9',
      colorRgb: '109, 40, 217',
      icon: 'book'
    },
    {
      id: 'cards',
      label: 'Kartu & Linimasa',
      labelKey: 'nav.cards',
      shortLabel: 'Kartu',
      shortKey: 'nav.cardsShort',
      color: '#B45309',
      colorRgb: '180, 83, 9',
      icon: 'layers'
    },
    {
      id: 'audit',
      label: 'Perapian & Audit',
      labelKey: 'nav.audit',
      shortLabel: 'Audit',
      shortKey: 'nav.auditShort',
      color: '#BE123C',
      colorRgb: '190, 18, 60',
      icon: 'shield'
    },
    {
      id: 'writer',
      label: 'Ruang Tulis',
      labelKey: 'nav.writer',
      shortLabel: 'Tulis',
      shortKey: 'nav.writerShort',
      color: '#047857',
      colorRgb: '4, 120, 87',
      icon: 'pen-sparkles'
    }
  ];

  /* Legacy Phase-1 list kept for compatibility */
  var THEMES = [
    { id: 'cyber-hud', label: 'Cyber HUD', desc: 'Pusat kendali futuristik Cyber-Glassmorphism' },
    { id: 'dark-focus', label: 'Dark Focus', desc: 'Tema gelap minimalis untuk membaca dan menulis' },
    { id: 'light-paper', label: 'Light Paper', desc: 'Tema terang menyerupai halaman naskah cetak' }
  ];

  /* Modern Editorial Workspace Theme Presets (each provides balanced Light & Dark tokens) */
  var THEME_PRESETS = {
    ivory: {
      id: 'ivory',
      name: { id: 'Ivory', en: 'Ivory' },
      desc: {
        id: 'Kertas arsip hangat untuk membaca & menulis panjang',
        en: 'Warm archival paper crafted for long writing sessions'
      },
      light: {
        bg: '#F8F6F1',
        surface: '#FFFFFF',
        card: '#FFFFFF',
        elevated: '#F1EDE4',
        text: '#1C1917',
        textSecondary: '#57534E',
        textMuted: '#78716C',
        border: '#E4DFD5',
        accent: '#1D4ED8',
        accentText: '#FFFFFF',
        success: '#15803D',
        warning: '#B45309',
        danger: '#B91C1C',
        info: '#0369A1',
        violet: '#6D28D9'
      },
      dark: {
        bg: '#161412',
        surface: '#1D1A17',
        card: '#231F1C',
        elevated: '#2C2723',
        text: '#F2EDE4',
        textSecondary: '#BDB4A7',
        textMuted: '#8F8679',
        border: '#352F2A',
        accent: '#D99B52',
        accentText: '#161412',
        success: '#4ADE80',
        warning: '#FBBF24',
        danger: '#FB7185',
        info: '#60A5FA',
        violet: '#C4B5FD'
      }
    },
    midnight: {
      id: 'midnight',
      name: { id: 'Midnight', en: 'Midnight' },
      desc: {
        id: 'Obsidian malam tenang dengan aksen tinta biru jernih',
        en: 'Deep quiet obsidian with crisp sky-ink accent'
      },
      light: {
        bg: '#F4F6FA',
        surface: '#FFFFFF',
        card: '#FFFFFF',
        elevated: '#EAEFF6',
        text: '#0F172A',
        textSecondary: '#475569',
        textMuted: '#64748B',
        border: '#DCE3EE',
        accent: '#0284C7',
        accentText: '#FFFFFF',
        success: '#047857',
        warning: '#B45309',
        danger: '#BE123C',
        info: '#0369A1',
        violet: '#6D28D9'
      },
      dark: {
        bg: '#0B0D12',
        surface: '#11141B',
        card: '#161A23',
        elevated: '#1E2430',
        text: '#ECEFF4',
        textSecondary: '#9CA4B5',
        textMuted: '#6E7789',
        border: '#252C3A',
        accent: '#38BDF8',
        accentText: '#08121E',
        success: '#34D399',
        warning: '#F59E0B',
        danger: '#FB7185',
        info: '#38BDF8',
        violet: '#A78BFA'
      }
    },
    graphite: {
      id: 'graphite',
      name: { id: 'Graphite', en: 'Graphite' },
      desc: {
        id: 'Abu arang netral ala Ulysses & Linear untuk fokus penuh',
        en: 'Neutral charcoal studio inspired by Ulysses & Linear'
      },
      light: {
        bg: '#F5F5F4',
        surface: '#FAFAF9',
        card: '#FFFFFF',
        elevated: '#EBEAE7',
        text: '#18181B',
        textSecondary: '#52525B',
        textMuted: '#71717A',
        border: '#E4E4E0',
        accent: '#2563EB',
        accentText: '#FFFFFF',
        success: '#15803D',
        warning: '#B45309',
        danger: '#BE123C',
        info: '#0284C7',
        violet: '#6D28D9'
      },
      dark: {
        bg: '#131416',
        surface: '#1A1B1E',
        card: '#202226',
        elevated: '#282B31',
        text: '#F4F4F5',
        textSecondary: '#A1A1AA',
        textMuted: '#767680',
        border: '#2D3038',
        accent: '#60A5FA',
        accentText: '#0B1220',
        success: '#34D399',
        warning: '#FBBF24',
        danger: '#FB7185',
        info: '#60A5FA',
        violet: '#A78BFA'
      }
    },
    ocean: {
      id: 'ocean',
      name: { id: 'Ocean', en: 'Ocean' },
      desc: {
        id: 'Nuansa biru pesisir yang sejuk dan menenangkan mata',
        en: 'Calm coastal slate and seafoam tones'
      },
      light: {
        bg: '#F1F7F9',
        surface: '#FFFFFF',
        card: '#FFFFFF',
        elevated: '#E3EFF3',
        text: '#0F2937',
        textSecondary: '#3E5E70',
        textMuted: '#5E7C8D',
        border: '#D0E2E9',
        accent: '#0D9488',
        accentText: '#FFFFFF',
        success: '#047857',
        warning: '#B45309',
        danger: '#BE123C',
        info: '#0284C7',
        violet: '#5B21B6'
      },
      dark: {
        bg: '#09131A',
        surface: '#0F1C26',
        card: '#142532',
        elevated: '#1B3141',
        text: '#EAF2F8',
        textSecondary: '#98B4C7',
        textMuted: '#6A879C',
        border: '#22394A',
        accent: '#2DD4BF',
        accentText: '#06201E',
        success: '#34D399',
        warning: '#FBBF24',
        danger: '#FB7185',
        info: '#38BDF8',
        violet: '#A78BFA'
      }
    },
    forest: {
      id: 'forest',
      name: { id: 'Forest', en: 'Forest' },
      desc: {
        id: 'Hijau botani redup dengan kontras lembut bebas silau',
        en: 'Botanical sage palette designed for glare-free comfort'
      },
      light: {
        bg: '#F3F7F4',
        surface: '#FFFFFF',
        card: '#FFFFFF',
        elevated: '#E5EFE8',
        text: '#13261A',
        textSecondary: '#43604D',
        textMuted: '#627E6B',
        border: '#D4E3D8',
        accent: '#15803D',
        accentText: '#FFFFFF',
        success: '#15803D',
        warning: '#B45309',
        danger: '#B91C1C',
        info: '#0369A1',
        violet: '#6D28D9'
      },
      dark: {
        bg: '#0D1410',
        surface: '#131D17',
        card: '#19261E',
        elevated: '#213127',
        text: '#ECF3EE',
        textSecondary: '#9FB7A7',
        textMuted: '#6F8978',
        border: '#26382D',
        accent: '#4ADE80',
        accentText: '#081B0F',
        success: '#4ADE80',
        warning: '#FBBF24',
        danger: '#FB7185',
        info: '#38BDF8',
        violet: '#A78BFA'
      }
    },
    lavender: {
      id: 'lavender',
      name: { id: 'Lavender', en: 'Lavender' },
      desc: {
        id: 'Senja lembut ungu pucat dengan tipografi tinta kontras',
        en: 'Soft twilight lavender paper and muted dusk ink'
      },
      light: {
        bg: '#F7F5FA',
        surface: '#FFFFFF',
        card: '#FFFFFF',
        elevated: '#ECE7F4',
        text: '#1F1A2E',
        textSecondary: '#584F70',
        textMuted: '#756C8E',
        border: '#DED7EB',
        accent: '#6D28D9',
        accentText: '#FFFFFF',
        success: '#047857',
        warning: '#B45309',
        danger: '#BE123C',
        info: '#0369A1',
        violet: '#6D28D9'
      },
      dark: {
        bg: '#13111A',
        surface: '#1A1724',
        card: '#211E2D',
        elevated: '#2A2639',
        text: '#F3F1F8',
        textSecondary: '#B0A9C4',
        textMuted: '#7E7694',
        border: '#312C42',
        accent: '#B79CED',
        accentText: '#140F24',
        success: '#34D399',
        warning: '#FBBF24',
        danger: '#FB7185',
        info: '#60A5FA',
        violet: '#C4B5FD'
      }
    }
  };

  var PRESET_ORDER = ['ivory', 'midnight', 'graphite', 'ocean', 'forest', 'lavender'];

  var UI_FONTS = [
    {
      id: 'jakarta',
      label: 'Plus Jakarta Sans',
      stack: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    },
    {
      id: 'inter',
      label: 'Inter',
      stack: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    },
    {
      id: 'system',
      label: 'System Sans (Aman Offline)',
      stack: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif"
    },
    {
      id: 'mono',
      label: 'JetBrains Mono',
      stack: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    }
  ];

  var MANUSCRIPT_FONTS = [
    {
      id: 'serif',
      label: 'Literata (Serif Novel)',
      stack: "'Literata', Georgia, Cambria, 'Times New Roman', Times, serif"
    },
    {
      id: 'newsreader',
      label: 'Newsreader (Editorial Klasik)',
      stack: "'Newsreader', Georgia, Cambria, 'Times New Roman', Times, serif"
    },
    {
      id: 'sans',
      label: 'Plus Jakarta Sans (Modern)',
      stack: "'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    },
    {
      id: 'mono',
      label: 'JetBrains Mono (Draf Teknis)',
      stack: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    },
    {
      id: 'system-serif',
      label: 'Georgia / Serif Sistem (Offline)',
      stack: "Georgia, Cambria, 'Times New Roman', Times, serif"
    }
  ];

  var FORBIDDEN_PREF_KEYS = {
    token: true,
    accessToken: true,
    refreshToken: true,
    idToken: true,
    writerKey: true,
    pin: true,
    password: true,
    secret: true,
    credential: true,
    credentials: true,
    cookie: true,
    session: true,
    canon: true,
    bible: true,
    bibleMd: true,
    manuscript: true,
    chapterContent: true,
    content: true
  };

  var DEFAULT_CUSTOM_THEME = {
    enabled: false,
    accent: '#1D4ED8',
    bg: '#F8F6F1',
    surface: '#FFFFFF',
    text: '#1C1917',
    border: '#E4DFD5'
  };

  var DEFAULT_PROFILE = {
    displayName: 'Penulis The World',
    bio: 'Studio penulisan novel pribadi berlandaskan kanon aktif.',
    picture: '' // Only safe https:// or resized data:image/*; never credentials
  };

  var DEFAULT_UI_PREFS = {
    schemaVersion: 2,
    /* Legacy/compat fields */
    theme: 'light-paper',
    uiFont: 'jakarta',
    editorFont: 'serif',
    fontSize: 18,
    lineHeight: 1.85,
    radialSide: 'right',
    mobileNavMode: 'radial',
    reducedGlass: false,
    hideRadialInZen: true,

    /* B. Language */
    uiLanguage: 'id',
    manuscriptLanguage: 'id',

    /* C. Appearance */
    colorMode: 'system', // 'light' | 'dark' | 'system'
    themePreset: 'ivory', // 'ivory' | 'midnight' | 'graphite' | 'ocean' | 'forest' | 'lavender'
    customTheme: Object.assign({}, DEFAULT_CUSTOM_THEME),

    /* D. Typography */
    paragraphSpacing: 1.0, // em (0.4 - 1.8)
    letterSpacing: 0, // em (-0.02 - 0.08)
    manuscriptWidth: 720, // px (580 - 960)

    /* E. Writing Preferences */
    focusMode: false,
    distractionFree: false,
    manuscriptAlign: 'left', // 'left' | 'justify'
    paragraphIndent: 'none', // 'none' | 'subtle' | 'classic'
    toolbarVisibility: 'contextual', // 'contextual' | 'always' | 'hidden'
    showSceneOutline: true,
    showCopilotSidebar: true,
    showWordTargetMeter: true,
    spellcheckEnabled: true,
    typewriterScrolling: false,

    /* F. Layout */
    layoutDensity: 'comfortable', // 'compact' | 'comfortable' | 'spacious'
    sidebarCollapsed: false,
    contextualToolbars: true,
    expandableFilters: true,
    onDemandAiPanel: true,

    /* G. Accessibility */
    highContrast: false,
    reducedMotion: false,
    uiScale: 100, // 90..115
    keyboardHints: true,
    comfortableTouchTargets: true,

    /* H. AI Assistant Preferences (UI presentation only) */
    aiPanelPosition: 'right', // 'right' | 'left'
    aiPanelSize: 'medium', // 'compact' | 'medium' | 'wide'
    aiPanelDefaultOpen: false,
    aiResponseStyle: 'concise', // 'concise' | 'detailed'
    aiAutoExpandDiff: true,
    aiShowContextTags: true,

    /* A. Profile (local author display metadata, non-auth) */
    profile: Object.assign({}, DEFAULT_PROFILE)
  };

  /* -------------------- Localization Engine (Extensible) -------------------- */
  var LOCALES = {
    id: {
      _meta: { code: 'id', name: 'Bahasa Indonesia', nativeName: 'Bahasa Indonesia' },
      'app.subtitle': 'Studio Penulisan Novel',
      'app.loadingCanon': 'MEMUAT KANON…',
      'topbar.toggleNav': 'Lipat / Buka Navigasi',
      'topbar.searchPlaceholder': 'Cari kanon, tokoh, rujukan V1–V10, bab N001–N550…',
      'topbar.importMd': 'Impor .md',
      'topbar.exportMd': 'Ekspor Bible',
      'topbar.appearanceBtn': 'Personalisasi & Pengaturan Tampilan',
      'topbar.profileBtn': 'Menu Profil & Pengaturan',
      'topbar.moreBtn': 'Menu Berkas',
      'status.checking': 'Memeriksa sesi…',
      'status.cloudSynced': 'Cloud Sinkron',
      'status.locked': 'Terkunci · Wajib Masuk',
      'status.diskSaved': 'Tersimpan di Disk',
      'status.localSaved': 'Penyimpanan Lokal',
      'status.saving': 'Menyimpan…',

      'nav.dashboard': 'Beranda Studio',
      'nav.dashboardShort': 'Beranda',
      'nav.bible': 'Story Bible',
      'nav.bibleShort': 'Bible',
      'nav.cards': 'Kartu & Linimasa',
      'nav.cardsShort': 'Kartu',
      'nav.audit': 'Perapian & Audit',
      'nav.auditShort': 'Audit',
      'nav.writer': 'Ruang Tulis',
      'nav.writerShort': 'Tulis',
      'nav.settings': 'Pengaturan Studio',
      'nav.progressTitle': 'Progres Naskah',
      'nav.chapters': 'Bab',
      'nav.arcs': 'Arc',

      'profile.menuTitle': 'Profil & Preferensi',
      'profile.quickTheme': 'Mode Warna',
      'profile.quickLang': 'Bahasa UI',
      'profile.openSettings': 'Buka Settings Center',
      'profile.appearance': 'Tema & Warna',
      'profile.typography': 'Tipografi Naskah',
      'profile.account': 'Akun & Keamanan',
      'profile.logout': 'Keluar dari Studio',
      'profile.loginGoogle': 'Masuk dengan Google',

      'dash.resumeWriter': 'Lanjutkan Menulis',
      'dash.openAudit': 'Audit Struktur',
      'dash.openBible': 'Story Bible',
      'dash.openCards': 'Kartu & Linimasa',
      'dash.heroSub': 'Ruang kerja penulisan novel pribadi berlandaskan kanon aktif dan progres bab.',
      'dash.statBibleWords': 'Kata Story Bible',
      'dash.statProgress': 'Progres Bab',
      'dash.statCheckpoint': 'Bab Aktif',
      'dash.statAudit': 'Kesehatan Kanon',
      'dash.systemToggle': 'Status Sistem, Sinkronisasi & Integrasi',
      'dash.recentTitle': 'Aktivitas Terakhir',
      'dash.recentSub': 'Riwayat draf dan checkpoint bab terbaru.',
      'dash.recentEmpty': 'Belum ada draf bab yang tersimpan pada ruang kerja aktif ini.',
      'dash.volumesTitle': 'Volume Kanon & Kendali Sumber',
      'dash.volumesSub': 'Pilih volume untuk membuka pembaca dan penyunting Story Bible.',
      'dash.arcsTitle': 'Rangkaian Utama (V8.B)',
      'dash.arcsSub': 'Klik rangkaian untuk menyaring kartu bab N001–N550.',

      'cards.grid': 'Grid Kartu',
      'cards.table': 'Tabel',
      'cards.kanban': 'Kanban',
      'cards.timeline': 'Linimasa 2005–2026',
      'cards.search': 'Cari Nxxx, judul, tokoh, fokus…',
      'cards.filters': 'Filter',
      'cards.clearFilters': 'Reset Filter',
      'cards.allArcs': 'Semua 16 Rangkaian',
      'cards.allYears': 'Semua Tahun',
      'cards.allStatuses': 'Semua Status',
      'cards.empty': 'Tidak ada kartu bab yang cocok dengan filter.',
      'cards.writeBtn': 'Tulis',
      'cards.detailBtn': 'Detail',
      'cards.targetPrefix': 'Target',
      'cards.wordsUnit': 'kata',

      'bible.filterPlaceholder': 'Saring judul bagian…',
      'bible.toggleTree': 'Daftar Isi',
      'bible.toggleInspector': 'Inspektur',
      'bible.showAudit': 'Tampilkan Log Audit',
      'bible.hideAudit': 'Sembunyikan Log Audit',
      'bible.prevSec': '← Sebelumnya',
      'bible.nextSec': 'Berikutnya →',
      'bible.editSection': 'Edit Bagian',
      'bible.addSub': '+ Subbagian',
      'bible.openWriter': 'Tulis Bab →',
      'bible.actionsMore': 'Aksi',

      'writer.prevCh': 'Bab sebelumnya',
      'writer.nextCh': 'Bab berikutnya',
      'writer.modeEdit': 'Tulis',
      'writer.modePreview': 'Pratinjau',
      'writer.modeDiff': 'Diff',
      'writer.focusEnter': 'Mode Fokus',
      'writer.focusExit': 'Keluar Fokus',
      'writer.outlineToggle': 'Outline',
      'writer.copilotToggle': 'Co-Pilot',
      'writer.aiToggle': 'AI Agent',
      'writer.toolsMenu': 'Alat',
      'writer.snapshot': 'Simpan Snapshot',
      'writer.exportMd': 'Ekspor .md',
      'writer.fontLabel': 'Font Naskah',
      'writer.sizeLabel': 'Ukuran Teks',
      'writer.lineHeightLabel': 'Spasi Baris',
      'writer.alignLabel': 'Perataan',
      'writer.indentLabel': 'Indentasi Paragraf',
      'writer.distractionFree': 'Bebas Gangguan',
      'writer.settingsShortcut': 'Pengaturan Tipografi & Menulis…',
      'writer.titlePlaceholder': 'Judul Bab…',
      'writer.timelinePlaceholder': 'Penanda linimasa & tempat pembuka (tidak dihitung ke kata naskah)…',
      'writer.bodyPlaceholder': 'Mulai menulis naskah di sini… Fokus pada satu pengalaman sentral, dialog konkret, dan POV terbatas.',
      'writer.sceneStructure': 'Struktur Adegan',
      'writer.continuityFrom': 'Kesinambungan dari',
      'writer.continuityTo': 'Kesinambungan ke',
      'writer.authorNotes': 'Catatan Pengarang (Non-Kata Naskah)',
      'writer.tabCard': 'Kartu Bab',
      'writer.tabResearch': 'Rujukan',
      'writer.tabAudit': 'Audit V9',
      'writer.tabHistory': 'Riwayat',

      'ai.title': 'AI Writing Agent',
      'ai.demoBadge': 'SIMULASI',
      'ai.send': 'Kirim',
      'ai.collapse': 'Ciutkan',
      'ai.snapClose': 'Tutup',
      'ai.snapHalf': '65%',
      'ai.snapFull': 'Penuh',

      'cmd.placeholder': 'Ketik kata kunci, kode bagian (misal V5.D), atau nomor bab (misal N063)…',
      'cmd.all': 'Semua',
      'cmd.cards': 'Kartu Bab',
      'cmd.sections': 'Bagian Bible',
      'cmd.content': 'Isi Paragraf',

      'settings.title': 'Pengaturan & Personalisasi Studio',
      'settings.subtitle': 'Sesuaikan tampilan, tipografi, tata letak, bahasa, dan preferensi ruang tulis sesuai kenyamanan Anda.',
      'settings.backBtn': '← Kembali ke Studio',
      'settings.cat.profile': 'Profil',
      'settings.cat.language': 'Bahasa',
      'settings.cat.appearance': 'Tampilan & Tema',
      'settings.cat.typography': 'Tipografi',
      'settings.cat.writing': 'Preferensi Menulis',
      'settings.cat.layout': 'Tata Letak',
      'settings.cat.accessibility': 'Aksesibilitas',
      'settings.cat.ai': 'Asisten AI',
      'settings.cat.account': 'Akun & Keamanan',
      'settings.cat.about': 'Tentang Aplikasi',

      'settings.resetSuccess': 'Preferensi tampilan dikembalikan ke default aman.',
      'settings.savedLocal': 'Preferensi tersimpan otomatis di peramban ini.'
    },
    en: {
      _meta: { code: 'en', name: 'English', nativeName: 'English' },
      'app.subtitle': 'Novel Writing Studio',
      'app.loadingCanon': 'LOADING CANON…',
      'topbar.toggleNav': 'Toggle Sidebar',
      'topbar.searchPlaceholder': 'Search canon, characters, V1–V10 refs, chapters N001–N550…',
      'topbar.importMd': 'Import .md',
      'topbar.exportMd': 'Export Bible',
      'topbar.appearanceBtn': 'Personalization & Display Settings',
      'topbar.profileBtn': 'Profile Menu & Settings',
      'topbar.moreBtn': 'File Menu',
      'status.checking': 'Checking session…',
      'status.cloudSynced': 'Cloud Synced',
      'status.locked': 'Locked · Sign In Required',
      'status.diskSaved': 'Saved to Disk',
      'status.localSaved': 'Local Browser',
      'status.saving': 'Saving…',

      'nav.dashboard': 'Studio Home',
      'nav.dashboardShort': 'Home',
      'nav.bible': 'Story Bible',
      'nav.bibleShort': 'Bible',
      'nav.cards': 'Cards & Timeline',
      'nav.cardsShort': 'Cards',
      'nav.audit': 'Cleanup & Audit',
      'nav.auditShort': 'Audit',
      'nav.writer': 'Writing Space',
      'nav.writerShort': 'Write',
      'nav.settings': 'Studio Settings',
      'nav.progressTitle': 'Manuscript Progress',
      'nav.chapters': 'Chapters',
      'nav.arcs': 'Arcs',

      'profile.menuTitle': 'Profile & Preferences',
      'profile.quickTheme': 'Color Mode',
      'profile.quickLang': 'UI Language',
      'profile.openSettings': 'Open Settings Center',
      'profile.appearance': 'Themes & Colors',
      'profile.typography': 'Manuscript Typography',
      'profile.account': 'Account & Security',
      'profile.logout': 'Sign Out of Studio',
      'profile.loginGoogle': 'Sign in with Google',

      'dash.resumeWriter': 'Continue Writing',
      'dash.openAudit': 'Structure Audit',
      'dash.openBible': 'Story Bible',
      'dash.openCards': 'Cards & Timeline',
      'dash.heroSub': 'Personal novel writing workspace grounded in your active canon and chapter progress.',
      'dash.statBibleWords': 'Story Bible Words',
      'dash.statProgress': 'Chapter Progress',
      'dash.statCheckpoint': 'Active Chapter',
      'dash.statAudit': 'Canon Health',
      'dash.systemToggle': 'System Status, Sync & Integrations',
      'dash.recentTitle': 'Recent Activity',
      'dash.recentSub': 'Latest chapter drafts and workspace checkpoints.',
      'dash.recentEmpty': 'No saved chapter drafts in this active workspace yet.',
      'dash.volumesTitle': 'Canon Volumes & Source Control',
      'dash.volumesSub': 'Select a volume to open the Story Bible reader and editor.',
      'dash.arcsTitle': 'Narrative Arcs (V8.B)',
      'dash.arcsSub': 'Click an arc to filter chapter cards N001–N550.',

      'cards.grid': 'Card Grid',
      'cards.table': 'Table',
      'cards.kanban': 'Kanban',
      'cards.timeline': 'Timeline 2005–2026',
      'cards.search': 'Search Nxxx, title, character, focus…',
      'cards.filters': 'Filters',
      'cards.clearFilters': 'Reset Filters',
      'cards.allArcs': 'All 16 Arcs',
      'cards.allYears': 'All Years',
      'cards.allStatuses': 'All Statuses',
      'cards.empty': 'No chapter cards match the current filters.',
      'cards.writeBtn': 'Write',
      'cards.detailBtn': 'Details',
      'cards.targetPrefix': 'Target',
      'cards.wordsUnit': 'words',

      'bible.filterPlaceholder': 'Filter section titles…',
      'bible.toggleTree': 'Contents',
      'bible.toggleInspector': 'Inspector',
      'bible.showAudit': 'Show Audit Logs',
      'bible.hideAudit': 'Hide Audit Logs',
      'bible.prevSec': '← Previous',
      'bible.nextSec': 'Next →',
      'bible.editSection': 'Edit Section',
      'bible.addSub': '+ Subsection',
      'bible.openWriter': 'Open in Writer →',
      'bible.actionsMore': 'Actions',

      'writer.prevCh': 'Previous chapter',
      'writer.nextCh': 'Next chapter',
      'writer.modeEdit': 'Write',
      'writer.modePreview': 'Preview',
      'writer.modeDiff': 'Diff',
      'writer.focusEnter': 'Focus Mode',
      'writer.focusExit': 'Exit Focus',
      'writer.outlineToggle': 'Outline',
      'writer.copilotToggle': 'Co-Pilot',
      'writer.aiToggle': 'AI Agent',
      'writer.toolsMenu': 'Tools',
      'writer.snapshot': 'Save Snapshot',
      'writer.exportMd': 'Export .md',
      'writer.fontLabel': 'Manuscript Font',
      'writer.sizeLabel': 'Text Size',
      'writer.lineHeightLabel': 'Line Height',
      'writer.alignLabel': 'Alignment',
      'writer.indentLabel': 'Paragraph Indent',
      'writer.distractionFree': 'Distraction-Free',
      'writer.settingsShortcut': 'Typography & Writing Settings…',
      'writer.titlePlaceholder': 'Chapter Title…',
      'writer.timelinePlaceholder': 'Opening timeline & setting marker (excluded from manuscript word count)…',
      'writer.bodyPlaceholder': 'Start writing the chapter here… Focus on one central experience, concrete dialogue, and limited POV.',
      'writer.sceneStructure': 'Scene Outline',
      'writer.continuityFrom': 'Continuity from',
      'writer.continuityTo': 'Handover to',
      'writer.authorNotes': 'Author Notes (Excluded from Word Count)',
      'writer.tabCard': 'Chapter Card',
      'writer.tabResearch': 'References',
      'writer.tabAudit': 'Audit V9',
      'writer.tabHistory': 'History',

      'ai.title': 'AI Writing Agent',
      'ai.demoBadge': 'SIMULATION',
      'ai.send': 'Send',
      'ai.collapse': 'Collapse',
      'ai.snapClose': 'Close',
      'ai.snapHalf': '65%',
      'ai.snapFull': 'Full',

      'cmd.placeholder': 'Type a keyword, section code (e.g. V5.D), or chapter ID (e.g. N063)…',
      'cmd.all': 'All',
      'cmd.cards': 'Chapter Cards',
      'cmd.sections': 'Bible Sections',
      'cmd.content': 'Paragraphs',

      'settings.title': 'Studio Personalization & Settings',
      'settings.subtitle': 'Tailor colors, typography, layout density, language, and writing canvas to fit your workflow.',
      'settings.backBtn': '← Back to Studio',
      'settings.cat.profile': 'Profile',
      'settings.cat.language': 'Language',
      'settings.cat.appearance': 'Appearance',
      'settings.cat.typography': 'Typography',
      'settings.cat.writing': 'Writing Preferences',
      'settings.cat.layout': 'Layout',
      'settings.cat.accessibility': 'Accessibility',
      'settings.cat.ai': 'AI Assistant',
      'settings.cat.account': 'Account & Security',
      'settings.cat.about': 'About',

      'settings.resetSuccess': 'Display preferences restored to safe defaults.',
      'settings.savedLocal': 'Preferences saved locally in this browser.'
    }
  };

  function normalizeLanguage(raw) {
    var v = String(raw || '').trim().toLowerCase();
    if (LOCALES[v]) return v;
    return 'id';
  }

  function normalizeManuscriptLanguage(raw) {
    var v = String(raw || '').trim().toLowerCase();
    if (v === 'en' || v === 'id-en') return v;
    return 'id';
  }

  function registerLocale(code, meta, strings) {
    var c = String(code || '').trim().toLowerCase();
    if (!c || !strings || typeof strings !== 'object') return false;
    LOCALES[c] = Object.assign({ _meta: meta || { code: c, name: c, nativeName: c } }, strings);
    return true;
  }

  function getAvailableLocales() {
    return Object.keys(LOCALES).map(function (code) {
      return LOCALES[code]._meta || { code: code, name: code, nativeName: code };
    });
  }

  function t(key, vars, lang) {
    var code = normalizeLanguage(lang);
    var dict = LOCALES[code] || LOCALES.id;
    var val = dict[key];
    if (val === undefined) val = LOCALES.id[key];
    if (val === undefined) return String(key || '');
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (vk) {
        val = val.replace(new RegExp('\\{' + vk + '\\}', 'g'), String(vars[vk]));
      });
    }
    return val;
  }

  /* -------------------- Color & Contrast Utilities -------------------- */
  function sanitizeHexColor(raw, fallback) {
    var s = String(raw || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
    }
    return fallback || '#1D4ED8';
  }

  function hexToRgbTuple(hex) {
    var clean = sanitizeHexColor(hex, '#000000').slice(1);
    var r = parseInt(clean.slice(0, 2), 16);
    var g = parseInt(clean.slice(2, 4), 16);
    var b = parseInt(clean.slice(4, 6), 16);
    return [r, g, b];
  }

  function relativeLuminance(hex) {
    var rgb = hexToRgbTuple(hex).map(function (c) {
      var s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }

  function getContrastRatio(fgHex, bgHex) {
    var l1 = relativeLuminance(fgHex);
    var l2 = relativeLuminance(bgHex);
    var lighter = Math.max(l1, l2);
    var darker = Math.min(l1, l2);
    return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
  }

  function mixHex(hexA, hexB, weightB) {
    var a = hexToRgbTuple(hexA);
    var b = hexToRgbTuple(hexB);
    var w = Math.max(0, Math.min(1, Number(weightB) || 0));
    var r = Math.round(a[0] * (1 - w) + b[0] * w);
    var g = Math.round(a[1] * (1 - w) + b[1] * w);
    var bl = Math.round(a[2] * (1 - w) + b[2] * w);
    return '#' + [r, g, bl].map(function (v) { return v.toString(16).padStart(2, '0'); }).join('').toUpperCase();
  }

  /* -------------------- Normalizers -------------------- */
  function normalizeTheme(raw) {
    var val = String(raw || '').trim().toLowerCase();
    if (val === 'cyber-hud' || val === 'dark' || val === 'hud') return 'cyber-hud';
    if (val === 'dark-focus' || val === 'focus') return 'dark-focus';
    if (val === 'light-paper' || val === 'light' || val === 'paper') return 'light-paper';
    return 'cyber-hud';
  }

  function normalizeColorMode(raw) {
    var val = String(raw || '').trim().toLowerCase();
    if (val === 'light' || val === 'dark' || val === 'system') return val;
    return 'system';
  }

  function normalizeThemePreset(raw) {
    var val = String(raw || '').trim().toLowerCase();
    if (THEME_PRESETS[val]) return val;
    if (val === 'cyber-hud' || val === 'dark') return 'midnight';
    if (val === 'dark-focus') return 'graphite';
    if (val === 'light-paper' || val === 'light') return 'ivory';
    return 'ivory';
  }

  function normalizeUiFont(raw) {
    var val = String(raw || '').trim().toLowerCase();
    for (var i = 0; i < UI_FONTS.length; i++) {
      if (UI_FONTS[i].id === val) return val;
    }
    return 'jakarta';
  }

  function normalizeEditorFont(raw) {
    var val = String(raw || '').trim().toLowerCase();
    for (var i = 0; i < MANUSCRIPT_FONTS.length; i++) {
      if (MANUSCRIPT_FONTS[i].id === val) return val;
    }
    return 'serif';
  }

  function normalizeLineHeight(raw) {
    var lh = Number(raw);
    if (!Number.isFinite(lh) || lh < 1.35 || lh > 2.3) return 1.85;
    return Math.round(lh * 100) / 100;
  }

  function normalizeParagraphSpacing(raw) {
    var ps = Number(raw);
    if (!Number.isFinite(ps) || ps < 0.3 || ps > 2.0) return 1.0;
    return Math.round(ps * 100) / 100;
  }

  function normalizeLetterSpacing(raw) {
    var ls = Number(raw);
    if (!Number.isFinite(ls) || ls < -0.03 || ls > 0.1) return 0;
    return Math.round(ls * 1000) / 1000;
  }

  function normalizeManuscriptWidth(raw) {
    var w = Number(raw);
    if (!Number.isFinite(w) || w < 560 || w > 980) return 720;
    return Math.round(w);
  }

  function normalizeUiScale(raw) {
    var sc = Number(raw);
    if (!Number.isFinite(sc) || sc < 85 || sc > 120) return 100;
    return Math.round(sc);
  }

  function normalizeDensity(raw) {
    var v = String(raw || '').trim().toLowerCase();
    if (v === 'compact' || v === 'spacious' || v === 'comfortable') return v;
    return 'comfortable';
  }

  function normalizeToolbarVisibility(raw) {
    var v = String(raw || '').trim().toLowerCase();
    if (v === 'always' || v === 'hidden' || v === 'contextual') return v;
    return 'contextual';
  }

  function normalizeCustomTheme(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    return {
      enabled: Boolean(src.enabled),
      accent: sanitizeHexColor(src.accent, DEFAULT_CUSTOM_THEME.accent),
      bg: sanitizeHexColor(src.bg, DEFAULT_CUSTOM_THEME.bg),
      surface: sanitizeHexColor(src.surface, DEFAULT_CUSTOM_THEME.surface),
      text: sanitizeHexColor(src.text, DEFAULT_CUSTOM_THEME.text),
      border: sanitizeHexColor(src.border, DEFAULT_CUSTOM_THEME.border)
    };
  }

  function sanitizeProfilePicture(raw) {
    var s = String(raw || '').trim();
    if (!s) return '';
    if (s.indexOf('https://') === 0 && s.length <= 1024) return s;
    if (/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(s) && s.length <= 180000) {
      return s;
    }
    return '';
  }

  function normalizeProfile(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var name = String(src.displayName || '').trim().slice(0, 64);
    var bio = String(src.bio || '').trim().slice(0, 280);
    return {
      displayName: name || DEFAULT_PROFILE.displayName,
      bio: bio || DEFAULT_PROFILE.bio,
      picture: sanitizeProfilePicture(src.picture)
    };
  }

  function stripForbiddenPrefKeys(obj) {
    if (!obj || typeof obj !== 'object') return {};
    var clean = {};
    Object.keys(obj).forEach(function (k) {
      var lk = k.toLowerCase();
      if (FORBIDDEN_PREF_KEYS[k] || FORBIDDEN_PREF_KEYS[lk]) return;
      if (/token|secret|password|credential|canon|manuscript|biblemd/i.test(k)) return;
      clean[k] = obj[k];
    });
    return clean;
  }

  function normalizeUiPrefs(raw) {
    var src = stripForbiddenPrefKeys(raw && typeof raw === 'object' ? raw : {});
    var fs = Number(src.fontSize);
    if (!Number.isFinite(fs) || fs < 13 || fs > 26) fs = 18;

    /* Migrate legacy v1 theme when v2 colorMode/themePreset are absent */
    var colorMode = src.colorMode ? normalizeColorMode(src.colorMode) : DEFAULT_UI_PREFS.colorMode;
    var themePreset = src.themePreset ? normalizeThemePreset(src.themePreset) : DEFAULT_UI_PREFS.themePreset;
    if (!src.colorMode && !src.themePreset && src.theme) {
      var leg = String(src.theme).toLowerCase();
      if (leg === 'light-paper' || leg === 'light') {
        colorMode = 'light';
        themePreset = 'ivory';
      } else if (leg === 'dark-focus') {
        colorMode = 'dark';
        themePreset = 'graphite';
      } else if (leg === 'cyber-hud' || leg === 'dark') {
        colorMode = 'dark';
        themePreset = 'midnight';
      }
    }

    var aiSize = String(src.aiPanelSize || '').toLowerCase();
    if (aiSize !== 'compact' && aiSize !== 'wide') aiSize = 'medium';

    return {
      schemaVersion: 2,
      theme: src.theme ? normalizeTheme(src.theme) : (colorMode === 'light' ? 'light-paper' : 'dark-focus'),
      uiFont: normalizeUiFont(src.uiFont),
      editorFont: normalizeEditorFont(src.editorFont),
      fontSize: Math.round(fs),
      lineHeight: normalizeLineHeight(src.lineHeight),
      radialSide: src.radialSide === 'left' ? 'left' : 'right',
      mobileNavMode: src.mobileNavMode === 'bar' ? 'bar' : 'radial',
      reducedGlass: Boolean(src.reducedGlass),
      hideRadialInZen: src.hideRadialInZen === undefined ? true : Boolean(src.hideRadialInZen),

      uiLanguage: normalizeLanguage(src.uiLanguage),
      manuscriptLanguage: normalizeManuscriptLanguage(src.manuscriptLanguage),

      colorMode: colorMode,
      themePreset: themePreset,
      customTheme: normalizeCustomTheme(src.customTheme),

      paragraphSpacing: normalizeParagraphSpacing(src.paragraphSpacing),
      letterSpacing: normalizeLetterSpacing(src.letterSpacing),
      manuscriptWidth: normalizeManuscriptWidth(src.manuscriptWidth),

      focusMode: Boolean(src.focusMode),
      distractionFree: Boolean(src.distractionFree),
      manuscriptAlign: src.manuscriptAlign === 'justify' ? 'justify' : 'left',
      paragraphIndent: (src.paragraphIndent === 'subtle' || src.paragraphIndent === 'classic') ? src.paragraphIndent : 'none',
      toolbarVisibility: normalizeToolbarVisibility(src.toolbarVisibility),
      showSceneOutline: src.showSceneOutline === undefined ? true : Boolean(src.showSceneOutline),
      showCopilotSidebar: src.showCopilotSidebar === undefined ? true : Boolean(src.showCopilotSidebar),
      showWordTargetMeter: src.showWordTargetMeter === undefined ? true : Boolean(src.showWordTargetMeter),
      spellcheckEnabled: src.spellcheckEnabled === undefined ? true : Boolean(src.spellcheckEnabled),
      typewriterScrolling: Boolean(src.typewriterScrolling),

      layoutDensity: normalizeDensity(src.layoutDensity),
      sidebarCollapsed: Boolean(src.sidebarCollapsed),
      contextualToolbars: src.contextualToolbars === undefined ? true : Boolean(src.contextualToolbars),
      expandableFilters: src.expandableFilters === undefined ? true : Boolean(src.expandableFilters),
      onDemandAiPanel: src.onDemandAiPanel === undefined ? true : Boolean(src.onDemandAiPanel),

      highContrast: Boolean(src.highContrast),
      reducedMotion: Boolean(src.reducedMotion),
      uiScale: normalizeUiScale(src.uiScale),
      keyboardHints: src.keyboardHints === undefined ? true : Boolean(src.keyboardHints),
      comfortableTouchTargets: src.comfortableTouchTargets === undefined ? true : Boolean(src.comfortableTouchTargets),

      aiPanelPosition: src.aiPanelPosition === 'left' ? 'left' : 'right',
      aiPanelSize: aiSize,
      aiPanelDefaultOpen: Boolean(src.aiPanelDefaultOpen),
      aiResponseStyle: src.aiResponseStyle === 'detailed' ? 'detailed' : 'concise',
      aiAutoExpandDiff: src.aiAutoExpandDiff === undefined ? true : Boolean(src.aiAutoExpandDiff),
      aiShowContextTags: src.aiShowContextTags === undefined ? true : Boolean(src.aiShowContextTags),

      profile: normalizeProfile(src.profile)
    };
  }

  function resolveEffectiveThemeMode(colorMode, systemPrefersDark) {
    if (colorMode === 'dark') return 'dark';
    if (colorMode === 'light') return 'light';
    return systemPrefersDark ? 'dark' : 'light';
  }

  function resolveAppearanceTokens(prefs, systemPrefersDark) {
    var p = normalizeUiPrefs(prefs);
    var preset = THEME_PRESETS[p.themePreset] || THEME_PRESETS.ivory;
    var effectiveMode = resolveEffectiveThemeMode(p.colorMode, Boolean(systemPrefersDark));
    var base = Object.assign({}, preset[effectiveMode] || preset.light);

    if (p.customTheme && p.customTheme.enabled) {
      base.bg = p.customTheme.bg;
      base.surface = p.customTheme.surface;
      base.card = p.customTheme.surface;
      base.elevated = mixHex(p.customTheme.surface, p.customTheme.text, 0.06);
      base.text = p.customTheme.text;
      base.textSecondary = mixHex(p.customTheme.text, p.customTheme.bg, 0.34);
      base.textMuted = mixHex(p.customTheme.text, p.customTheme.bg, 0.52);
      base.border = p.customTheme.border;
      base.accent = p.customTheme.accent;
      /* Pick accessible foreground on accent automatically */
      var onWhite = getContrastRatio('#FFFFFF', base.accent);
      var onDark = getContrastRatio('#0B0D12', base.accent);
      base.accentText = onWhite >= onDark ? '#FFFFFF' : '#0B0D12';
      effectiveMode = relativeLuminance(base.bg) < 0.25 ? 'dark' : 'light';
    }

    if (p.highContrast) {
      if (effectiveMode === 'dark') {
        base.bg = '#050608';
        base.surface = '#0B0D12';
        base.card = '#10131A';
        base.text = '#FFFFFF';
        base.textSecondary = '#E2E8F0';
        base.textMuted = '#CBD5E1';
        base.border = '#64748B';
      } else {
        base.bg = '#FFFFFF';
        base.surface = '#FFFFFF';
        base.card = '#FFFFFF';
        base.text = '#000000';
        base.textSecondary = '#1E293B';
        base.textMuted = '#334155';
        base.border = '#475569';
      }
    }

    var accentRgb = hexToRgbTuple(base.accent).join(', ');
    var textRgb = hexToRgbTuple(base.text).join(', ');
    var bgRgb = hexToRgbTuple(base.bg).join(', ');
    var surfaceRgb = hexToRgbTuple(base.surface).join(', ');
    var borderRgb = hexToRgbTuple(base.border).join(', ');

    return {
      presetId: preset.id,
      effectiveMode: effectiveMode,
      isCustom: Boolean(p.customTheme && p.customTheme.enabled),
      palette: base,
      contrastBg: getContrastRatio(base.text, base.bg),
      contrastSurface: getContrastRatio(base.text, base.surface),
      cssVars: {
        '--bg-app': base.bg,
        '--bg-abyss': base.bg,
        '--bg-surface': base.surface,
        '--bg-panel': base.surface,
        '--bg-card': (p.reducedGlass || p.highContrast) ? base.card : base.card,
        '--bg-card-solid': base.card,
        '--bg-elevated': base.elevated,
        '--bg-elevated-solid': base.elevated,
        '--bg-hover': 'rgba(' + accentRgb + ', ' + (effectiveMode === 'dark' ? '0.12' : '0.07') + ')',
        '--bg-active': 'rgba(' + accentRgb + ', ' + (effectiveMode === 'dark' ? '0.18' : '0.11') + ')',
        '--bg-glass': (p.reducedGlass || p.highContrast)
          ? base.surface
          : ('rgba(' + surfaceRgb + ', ' + (effectiveMode === 'dark' ? '0.88' : '0.92') + ')'),
        '--glass-blur': (p.reducedGlass || p.highContrast) ? '0px' : '12px',

        '--border-subtle': (p.customTheme && p.customTheme.enabled) || p.highContrast
          ? base.border
          : ('rgba(' + borderRgb + ', 1)'),
        '--border-default': base.border,
        '--border-accent': 'rgba(' + accentRgb + ', ' + (p.highContrast ? '0.85' : '0.35') + ')',
        '--border-strong': 'rgba(' + accentRgb + ', ' + (p.highContrast ? '1' : '0.58') + ')',

        '--text-primary': base.text,
        '--text-secondary': base.textSecondary,
        '--text-muted': base.textMuted,
        '--text-on-accent': base.accentText,

        '--accent-primary': base.accent,
        '--accent-primary-rgb': accentRgb,
        '--accent-soft': 'rgba(' + accentRgb + ', ' + (effectiveMode === 'dark' ? '0.16' : '0.10') + ')',
        '--accent-cyan': base.accent,
        '--accent-blue': base.info,
        '--accent-gold': base.warning,
        '--accent-emerald': base.success,
        '--accent-rose': base.danger,
        '--accent-violet': base.violet,

        '--semantic-success': base.success,
        '--semantic-warning': base.warning,
        '--semantic-danger': base.danger,
        '--semantic-info': base.info,

        '--shadow-sm': effectiveMode === 'dark'
          ? '0 2px 8px rgba(0, 0, 0, 0.28)'
          : '0 1px 3px rgba(' + textRgb + ', 0.06), 0 1px 2px rgba(' + textRgb + ', 0.04)',
        '--shadow-lg': effectiveMode === 'dark'
          ? '0 20px 44px rgba(0, 0, 0, 0.56)'
          : '0 18px 40px rgba(' + textRgb + ', 0.12)',
        '--shadow-glow': effectiveMode === 'dark'
          ? '0 4px 18px rgba(0, 0, 0, 0.34)'
          : '0 2px 10px rgba(' + textRgb + ', 0.05)',
        '--backdrop-scrim': effectiveMode === 'dark'
          ? 'rgba(0, 0, 0, 0.65)'
          : 'rgba(' + textRgb + ', 0.32)',
        '--bg-rgb': bgRgb
      }
    };
  }

  function getUiFontStack(id) {
    var norm = normalizeUiFont(id);
    for (var i = 0; i < UI_FONTS.length; i++) {
      if (UI_FONTS[i].id === norm) return UI_FONTS[i].stack;
    }
    return UI_FONTS[0].stack;
  }

  function getManuscriptFontStack(id) {
    var norm = normalizeEditorFont(id);
    for (var i = 0; i < MANUSCRIPT_FONTS.length; i++) {
      if (MANUSCRIPT_FONTS[i].id === norm) return MANUSCRIPT_FONTS[i].stack;
    }
    return MANUSCRIPT_FONTS[0].stack;
  }

  function extractCanonVersion(doc) {
    if (!doc || typeof doc !== 'object') {
      return {
        isAvailable: false,
        version: null,
        label: 'Belum Tersedia',
        status: 'DATA BELUM TERSEDIA',
        checkpointCode: null,
        rawSubtitle: ''
      };
    }

    var subtitle = String(doc.subtitle || '').trim();
    var introText = Array.isArray(doc.intro) ? doc.intro.join('\n') : '';
    var kendaliText = '';
    if (Array.isArray(doc.roots) && doc.roots.length && doc.nodes) {
      var firstRoot = doc.nodes[doc.roots[0]];
      if (firstRoot && !firstRoot.vol) {
        var collected = (firstRoot.lines || []).slice();
        (firstRoot.children || []).forEach(function (cid) {
          var cn = doc.nodes[cid];
          if (cn) {
            collected.push(cn.title || '');
            if (Array.isArray(cn.lines)) collected = collected.concat(cn.lines);
          }
        });
        kendaliText = collected.join('\n');
      }
    }

    var searchSpace = [subtitle, introText, kendaliText].filter(Boolean).join('\n');
    var verMatch = /(?:Edisi\s+Konsolidasi\s+|Final\s+Master\s+v?|v)(\d+\.\d+(?:\.\d+)?)/i.exec(searchSpace);
    var version = verMatch ? ('v' + verMatch[1]) : null;

    var status = 'KANON AKTIF';
    var parts = subtitle.split(/[·|]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length > 1) {
      status = parts[parts.length - 1];
    } else if (!version) {
      status = 'VERSI TIDAK TERDETEKSI';
    }

    var cpMatches = searchSpace.match(/\bTW-(?:AUD|DEV|MCP-AUD)-\d+\b/g);
    var checkpointCode = cpMatches && cpMatches.length ? cpMatches[cpMatches.length - 1] : null;

    return {
      isAvailable: Boolean(version),
      version: version,
      label: version || 'Versi Belum Terdeteksi',
      status: status,
      checkpointCode: checkpointCode,
      rawSubtitle: subtitle
    };
  }

  function computeRadialArcPositions(opts) {
    var cfg = opts || {};
    var count = Math.max(1, Number(cfg.count) || NAV_ITEMS.length);
    var side = cfg.side === 'left' ? 'left' : 'right';
    var vw = Math.max(280, Number(cfg.viewportWidth) || 390);
    var vh = Math.max(420, Number(cfg.viewportHeight) || 844);
    var safeTop = Math.max(0, Number(cfg.safeTop) || 0);
    var safeBottom = Math.max(0, Number(cfg.safeBottom) || 0);
    var safeLeft = Math.max(0, Number(cfg.safeLeft) || 0);
    var safeRight = Math.max(0, Number(cfg.safeRight) || 0);
    var triggerSize = Math.max(44, Number(cfg.triggerSize) || 52);
    var itemSize = Math.max(44, Number(cfg.itemSize) || 46);
    var edgeMargin = Math.max(10, Number(cfg.edgeMargin) || 12);
    var reducedMotion = Boolean(cfg.reducedMotion);

    var triggerHalf = triggerSize / 2;
    var itemHalf = itemSize / 2;

    var triggerX = side === 'right'
      ? vw - safeRight - edgeMargin - triggerHalf
      : safeLeft + edgeMargin + triggerHalf;

    var topbarGuard = 64 + safeTop;
    var bottomGuard = 86 + safeBottom;
    var usableHeight = Math.max(230, vh - topbarGuard - bottomGuard);
    var triggerY = Math.round(topbarGuard + usableHeight / 2);

    var labelReserve = vw <= 340 ? 114 : (vw <= 380 ? 128 : 144);
    var maxRadiusVertical = Math.floor((usableHeight / 2) - itemHalf - 16);
    var maxRadiusHorizontal = side === 'right'
      ? Math.floor(triggerX - safeLeft - itemHalf - labelReserve)
      : Math.floor((vw - safeRight) - triggerX - itemHalf - labelReserve);

    var viewportScaled = Math.round(Math.min(vw * 0.285, usableHeight * 0.24));
    var boundedIdeal = Math.max(82, Math.min(124, viewportScaled));
    var radius = Math.max(76, Math.min(boundedIdeal, maxRadiusVertical, Math.max(76, maxRadiusHorizontal)));

    var startDeg = side === 'right' ? 270 : -90;
    var endDeg = 90;
    var stepDeg = count > 1 ? (endDeg - startDeg) / (count - 1) : 0;

    var items = [];
    for (var i = 0; i < count; i++) {
      var angleDeg = startDeg + stepDeg * i;
      var rad = (angleDeg * Math.PI) / 180;
      var dx = Math.round(Math.cos(rad) * radius);
      var dy = Math.round(Math.sin(rad) * radius);

      var absX = triggerX + dx;
      var absY = triggerY + dy;

      var minX = safeLeft + itemHalf + 8;
      var maxX = vw - safeRight - itemHalf - 8;
      var minY = topbarGuard + itemHalf + 8;
      var maxY = vh - bottomGuard - itemHalf - 8;

      if (absX < minX) { dx += (minX - absX); absX = minX; }
      if (absX > maxX) { dx -= (absX - maxX); absX = maxX; }
      if (absY < minY) { dy += (minY - absY); absY = minY; }
      if (absY > maxY) { dy -= (absY - maxY); absY = maxY; }

      var labelGap = 10;
      var availLabelW = side === 'right'
        ? Math.floor((absX - itemHalf - labelGap) - (safeLeft + 8))
        : Math.floor((vw - safeRight - 8) - (absX + itemHalf + labelGap));
      var maxLabelWidth = Math.max(92, Math.min(168, availLabelW));

      items.push({
        index: i,
        angleDeg: angleDeg,
        dx: Math.round(dx),
        dy: Math.round(dy),
        absX: Math.round(absX),
        absY: Math.round(absY),
        maxLabelWidth: maxLabelWidth,
        delayMs: reducedMotion ? 0 : i * 36
      });
    }

    return {
      side: side,
      radius: radius,
      triggerSize: triggerSize,
      itemSize: itemSize,
      triggerX: Math.round(triggerX),
      triggerY: Math.round(triggerY),
      items: items
    };
  }

  function buildDashboardTelemetry(doc, workspace, statusPayload) {
    var ws = (workspace && typeof workspace === 'object') ? workspace : {};
    var meta = (ws.chapterMeta && typeof ws.chapterMeta === 'object') ? ws.chapterMeta : {};
    var st = (statusPayload && typeof statusPayload === 'object') ? statusPayload : {};
    var canon = extractCanonVersion(doc);

    var counts = { belum: 0, kerangka: 0, draf: 0, revisi: 0, lulus: 0 };
    var totalManuscriptWords = 0;
    var writtenCount = 0;
    var recentUpdated = [];

    var cards = (doc && Array.isArray(doc.cards)) ? doc.cards : [];
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      var m = meta[c.id];
      var sKey = (m && m.status) || 'belum';
      if (counts[sKey] !== undefined) counts[sKey]++;
      else counts.belum++;
      if (m && m.wordCount) totalManuscriptWords += Number(m.wordCount) || 0;
      if (sKey === 'draf' || sKey === 'revisi' || sKey === 'lulus') writtenCount++;
      if (m && m.updatedAt) {
        recentUpdated.push({
          id: c.id,
          title: c.title,
          status: sKey,
          wordCount: Number(m.wordCount) || 0,
          updatedAt: m.updatedAt
        });
      }
    }

    recentUpdated.sort(function (a, b) {
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });

    var issues = (doc && Array.isArray(doc.issues)) ? doc.issues : [];
    var errs = 0;
    var warns = 0;
    var infos = 0;
    var byType = {};
    for (var j = 0; j < issues.length; j++) {
      var iss = issues[j];
      if (iss.sev === 'error') errs++;
      else if (iss.sev === 'warn') warns++;
      else infos++;
      byType[iss.type] = (byType[iss.type] || 0) + 1;
    }
    var healthScore = Math.max(0, Math.round(100 - (errs * 5 + warns * 1.5 + infos * 0.25)));

    var mode = st.mode || 'local';
    var syncInfo;
    if (mode === 'cloud') {
      syncInfo = {
        state: 'synced',
        badge: 'AKTUAL · CLOUD KV',
        label: 'Cloudflare KV (TW_KV) Sinkron',
        detail: st.updatedAt ? ('Pembaruan terakhir: ' + st.updatedAt) : 'Terhubung ke penyimpanan cloud aktif.'
      };
    } else if (mode === 'disk') {
      syncInfo = {
        state: 'unsynced',
        badge: 'BELUM SINKRON CLOUD',
        label: 'Mode Disk Lokal (Preview)',
        detail: 'Membaca data/bible.md lokal (' + canon.label + '). Sinkronisasi Cloud KV terpisah dari preview lokal.'
      };
    } else {
      syncInfo = {
        state: 'local',
        badge: 'LOKAL BROWSER',
        label: 'IndexedDB / LocalStorage',
        detail: 'Perubahan tersimpan di browser ini dan belum tersinkron ke Cloud KV.'
      };
    }

    var mcpEnabled = Boolean(st.mcpEnabled);
    var mcpToolsCount = Number(st.mcpToolsCount) || 10;
    var mcpInfo = mcpEnabled
      ? {
          state: 'active',
          badge: 'EXTERNAL MCP AKTIF',
          label: 'Remote MCP (/mcp · ' + mcpToolsCount + ' Read-Only Tools)',
          detail: 'Endpoint OAuth 2.1 Streamable HTTP siap untuk ChatGPT & Google Gemini.'
        }
      : {
          state: 'standby',
          badge: 'WORKER ONLY',
          label: 'Remote MCP (/mcp · ' + mcpToolsCount + ' Read-Only Tools)',
          detail: 'Berjalan pada runtime Cloudflare Workers (production); tidak aktif pada dev server disk lokal.'
        };

    var aiStatusRaw = String(st.aiProviderStatus || 'NOT_CONFIGURED').toUpperCase();
    var aiInfo = aiStatusRaw === 'CONFIGURED'
      ? {
          state: 'active',
          badge: 'INTERNAL AI AKTIF',
          label: 'Internal AI Provider Terkonfigurasi',
          detail: 'Provider adapter aktif melalui backend server.'
        }
      : {
          state: 'not_configured',
          badge: 'NOT CONFIGURED',
          label: 'AI Provider: Mode Simulasi Lokal',
          detail: 'API key provider AI belum diaktifkan. Panel AI tetap tersedia dalam mode simulasi offline.'
        };

    var totalChapters = cards.length;
    var completionPct = totalChapters ? Number(((writtenCount / totalChapters) * 100).toFixed(1)) : 0;

    return {
      appVersion: st.appVersion || APP_VERSION,
      canon: canon,
      stats: {
        words: (doc && doc.stats && doc.stats.words) || 0,
        volumes: (doc && doc.stats && doc.stats.volumes) || 0,
        sections: (doc && doc.stats && doc.stats.sections) || 0,
        cards: totalChapters,
        arcs: (doc && Array.isArray(doc.arcs)) ? doc.arcs.length : 0
      },
      progress: {
        writtenCount: writtenCount,
        totalChapters: totalChapters,
        percent: completionPct,
        totalManuscriptWords: totalManuscriptWords,
        counts: counts
      },
      checkpoint: {
        activeChapter: ws.lastChapter || (cards[0] ? cards[0].id : 'N001'),
        recentChapters: Array.isArray(ws.recentChapters) ? ws.recentChapters.slice(0, 6) : [],
        canonCheckpoint: canon.checkpointCode || 'Belum Tersedia'
      },
      audit: {
        score: healthScore,
        errors: errs,
        warnings: warns,
        infos: infos,
        totalIssues: issues.length,
        byType: byType
      },
      sync: syncInfo,
      mcp: mcpInfo,
      aiProvider: aiInfo,
      recentActivity: recentUpdated.slice(0, 5),
      bibleUpdatedAt: st.updatedAt || null
    };
  }

  var RELEASE_NOTES = [
    {
      version: '1.20.0 · TW-UX-002',
      date: '2026-12-01',
      title: {
        id: 'Modern Editorial Workspace & Personalization Center',
        en: 'Modern Editorial Workspace & Personalization Center'
      },
      items: {
        id: [
          'Settings Center 10 kategori (Profil, Bahasa, Tampilan, Tipografi, Menulis, Tata Letak, Aksesibilitas, Asisten AI, Akun & Keamanan, Tentang) melalui Menu Profil.',
          'Mode Warna Light / Dark / System, 6 preset kurasi (Ivory, Midnight, Graphite, Ocean, Forest, Lavender), dan Custom Theme Editor dengan pengecekan rasio kontras WCAG.',
          'Lokalisasi Bahasa Indonesia (default) & English dengan arsitektur i18n yang dapat diperluas serta pemisahan bahasa UI dan bahasa naskah.',
          'Tipografi lengkap: font UI dan font naskah terpisah, ukuran, line-height, jarak paragraf, letter spacing, lebar naskah, dan fallback sistem aman.',
          'Penyederhanaan Ruang Tulis (single header, menu kontekstual, fokus bebas gangguan, panel kolapsibel) dan Kartu & Linimasa (filter ekspansif bebas overflow mobile).'
        ],
        en: [
          '10-category Settings Center (Profile, Language, Appearance, Typography, Writing, Layout, Accessibility, AI Assistant, Account & Security, About) accessible from the Profile Menu.',
          'Light / Dark / System color modes, 6 curated presets (Ivory, Midnight, Graphite, Ocean, Forest, Lavender), and a Custom Theme Editor with live WCAG contrast ratio checks.',
          'Extensible localization architecture supporting Bahasa Indonesia (default) and English, keeping UI language separate from manuscript language.',
          'Full typography controls: separate UI & manuscript fonts, size, line height, paragraph spacing, letter spacing, manuscript width, and safe system fallbacks.',
          'Streamlined Writing Space (single header, contextual overflow tools, distraction-free writing, collapsible panes) and mobile-safe Cards & Timeline.'
        ]
      }
    },
    {
      version: '1.20.0 · TW-UI-AI-001',
      date: '2026-11-28',
      title: {
        id: 'Ruang Tulis Profesional, Navigasi Radial & Simulasi AI Agent',
        en: 'Professional Writing Canvas, Radial Nav & AI Agent Simulation'
      },
      items: {
        id: [
          'Riwayat versi, snapshot, line diff, pemulihan draf lokal, dan pemindai diksi V9.M / 5 gerbang V9.K.',
          'Navigasi radial mobile 180° dan panel simulasi 5 peran AI Agent.'
        ],
        en: [
          'Version history, snapshots, line diff, local draft recovery, and V9.M diction scanner / V9.K 5-gate checklist.',
          '180° mobile radial navigation and 5-role AI Agent simulation panel.'
        ]
      }
    }
  ];

  return {
    APP_VERSION: APP_VERSION,
    UI_RELEASE_ID: UI_RELEASE_ID,
    NAV_ITEMS: NAV_ITEMS,
    THEMES: THEMES,
    THEME_PRESETS: THEME_PRESETS,
    PRESET_ORDER: PRESET_ORDER,
    UI_FONTS: UI_FONTS,
    MANUSCRIPT_FONTS: MANUSCRIPT_FONTS,
    DEFAULT_CUSTOM_THEME: DEFAULT_CUSTOM_THEME,
    DEFAULT_PROFILE: DEFAULT_PROFILE,
    DEFAULT_UI_PREFS: DEFAULT_UI_PREFS,
    LOCALES: LOCALES,
    RELEASE_NOTES: RELEASE_NOTES,
    registerLocale: registerLocale,
    getAvailableLocales: getAvailableLocales,
    t: t,
    normalizeLanguage: normalizeLanguage,
    normalizeManuscriptLanguage: normalizeManuscriptLanguage,
    normalizeTheme: normalizeTheme,
    normalizeColorMode: normalizeColorMode,
    normalizeThemePreset: normalizeThemePreset,
    normalizeUiFont: normalizeUiFont,
    normalizeEditorFont: normalizeEditorFont,
    normalizeLineHeight: normalizeLineHeight,
    normalizeParagraphSpacing: normalizeParagraphSpacing,
    normalizeLetterSpacing: normalizeLetterSpacing,
    normalizeManuscriptWidth: normalizeManuscriptWidth,
    normalizeUiScale: normalizeUiScale,
    normalizeDensity: normalizeDensity,
    normalizeToolbarVisibility: normalizeToolbarVisibility,
    normalizeCustomTheme: normalizeCustomTheme,
    normalizeProfile: normalizeProfile,
    stripForbiddenPrefKeys: stripForbiddenPrefKeys,
    normalizeUiPrefs: normalizeUiPrefs,
    sanitizeHexColor: sanitizeHexColor,
    hexToRgbTuple: hexToRgbTuple,
    getContrastRatio: getContrastRatio,
    resolveEffectiveThemeMode: resolveEffectiveThemeMode,
    resolveAppearanceTokens: resolveAppearanceTokens,
    getUiFontStack: getUiFontStack,
    getManuscriptFontStack: getManuscriptFontStack,
    extractCanonVersion: extractCanonVersion,
    computeRadialArcPositions: computeRadialArcPositions,
    buildDashboardTelemetry: buildDashboardTelemetry
  };
});
