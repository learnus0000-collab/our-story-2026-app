(function () {
  'use strict';

  var THEME_KEY = 'wrap_2026_theme';
  var INTRO_KEY = 'wrap_2026_intro_seen';
  var STORY_DURATION_MS = 7000;

  var state = {
    data: null,
    activeChapterIdx: 0,
    activeMemoryTag: 'All',
    activeEditorTab: 'basics',
    lightboxIdx: -1,
    filteredMemories: [],
    storyActive: false,
    storyIdx: 0,
    storyPaused: false,
    storyProgressMs: 0,
    storyRafId: null,
    storyLastTs: 0,
    letterOpen: false,
    pendingWishCoords: null,
    audioTrackIdx: 0,
    audioPlaying: false,
    audioVolume: 0.55,
    audioProgressTimer: null,
    confirmResetArmed: false,
    confirmDeleteMap: {},
    toastTimer: null,
    anniversaryTimer: null,
    pills: { mode: null, chapters: null, filters: null },
    editingEntryId: null,
    entryPhotoDataUrl: null,
    entryPhotoCleared: false,
    entrySaving: false,
    confirmPolaroidDeleteId: null,
    lightboxDeleteArmed: false,
    sync: { available: false, user: null, status: 'offline', error: null, needsExternalBrowser: false },
    syncUnsub: null,
    syncListenersStartedForUid: null,
    syncSeededForUid: null,
    profileSyncTimer: null,
    suppressProfileSync: false,
    memorySyncTimers: {}
  };

  /* -------------------- Utilities -------------------- */

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeImgSrc(src, fallback) {
    var s = String(src || '').trim();
    if (!s) return fallback || 'assets/memory_coffee.png';
    if (/^\s*(javascript|vbscript):/i.test(s)) {
      return fallback || 'assets/memory_coffee.png';
    }
    return s;
  }

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  function clamp(num, min, max) {
    return Math.min(max, Math.max(min, num));
  }

  function parseDurationSeconds(durStr) {
    var parts = String(durStr || '2:48').split(':');
    var mins = parseInt(parts[0], 10);
    var secs = parseInt(parts[1], 10);
    if (!Number.isFinite(mins)) mins = 2;
    if (!Number.isFinite(secs)) secs = 48;
    return Math.max(30, mins * 60 + secs);
  }

  function formatTime(totalSeconds) {
    var s = Math.max(0, Math.floor(totalSeconds || 0));
    var mins = Math.floor(s / 60);
    var rem = s % 60;
    return mins + ':' + (rem < 10 ? '0' : '') + rem;
  }

  function setHidden(el, shouldHide) {
    if (!el) return;
    el.hidden = !!shouldHide;
    el.style.display = shouldHide ? 'none' : '';
  }

  function showToast(message) {
    var el = $('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-visible');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      el.classList.remove('is-visible');
    }, 3200);
  }

  function getEffects() {
    return window.WrapEffects || null;
  }

  function getDataApi() {
    return window.WrapData || null;
  }

  function saveData(silent) {
    var api = getDataApi();
    var statusEl = $('drawer-save-status');
    if (!api || typeof api.save !== 'function') {
      if (statusEl) statusEl.textContent = 'Memory only';
      return { ok: true };
    }
    var result = api.save(state.data);
    if (result && result.ok) {
      if (statusEl) statusEl.textContent = 'Saved locally';
      return result;
    }
    if (statusEl) statusEl.textContent = 'Storage full';
    if (!silent) {
      showToast((result && result.error) || 'Browser storage is full. Try a smaller photo or export a backup.');
    }
    return result || { ok: false };
  }

  /* -------------------- Real-Time Cloud Sync (DiarySync) -------------------- */

  function getDiarySync() {
    return window.DiarySync || null;
  }

  function isSyncSignedIn() {
    var ds = getDiarySync();
    return !!(ds && typeof ds.getUser === 'function' && ds.getUser());
  }

  function syncProfileDebounced() {
    if (state.suppressProfileSync || !isSyncSignedIn()) return;
    if (state.profileSyncTimer) clearTimeout(state.profileSyncTimer);
    state.profileSyncTimer = setTimeout(function () {
      state.profileSyncTimer = null;
      var ds = getDiarySync();
      if (!ds || typeof ds.saveProfile !== 'function' || !ds.getUser()) return;
      Promise.resolve(ds.saveProfile(state.data)).catch(function () {
        // Error state is surfaced via onStateChange
      });
    }, 400);
  }

  function syncEntryIfSignedIn(entry) {
    if (!entry || !isSyncSignedIn()) return Promise.resolve({ skipped: true });
    var ds = getDiarySync();
    if (!ds || typeof ds.upsertEntry !== 'function') return Promise.resolve({ skipped: true });
    return Promise.resolve(ds.upsertEntry(entry)).catch(function () {
      return { ok: false };
    });
  }

  function syncEntryDebounced(entry) {
    if (!entry || !entry.id || !isSyncSignedIn()) return;
    var key = String(entry.id);
    if (state.memorySyncTimers[key]) clearTimeout(state.memorySyncTimers[key]);
    state.memorySyncTimers[key] = setTimeout(function () {
      delete state.memorySyncTimers[key];
      syncEntryIfSignedIn(entry);
    }, 500);
  }

  function deleteEntryRemoteIfSignedIn(entryId) {
    if (!entryId || !isSyncSignedIn()) return Promise.resolve({ skipped: true });
    var ds = getDiarySync();
    if (!ds || typeof ds.deleteEntry !== 'function') return Promise.resolve({ skipped: true });
    return Promise.resolve(ds.deleteEntry(entryId)).catch(function () {
      return { ok: false };
    });
  }

  function updateSyncUI() {
    var s = state.sync || {};
    var status = s.status || 'offline';
    var user = s.user || null;

    var headerBtn = $('header-sync-btn');
    var headerLabel = $('header-sync-label');
    if (headerBtn) {
      headerBtn.setAttribute('data-status', status);
      headerBtn.classList.toggle('is-synced', status === 'synced');
      headerBtn.classList.toggle('is-syncing', status === 'syncing');
      headerBtn.classList.toggle('is-error', status === 'error');
      var btnTitle = user
        ? ('Synced as ' + (user.email || 'Google account'))
        : (status === 'syncing' ? 'Syncing…' : 'Sign in to sync across both phones');
      headerBtn.setAttribute('aria-label', btnTitle);
      headerBtn.setAttribute('title', btnTitle);
    }
    if (headerLabel) {
      if (status === 'syncing') headerLabel.textContent = 'Syncing';
      else if (status === 'synced' && user) headerLabel.textContent = 'Synced';
      else if (status === 'error') headerLabel.textContent = 'Retry';
      else headerLabel.textContent = 'Sync';
    }

    var noteEl = $('diary-sync-note');
    if (noteEl) {
      if (user && status === 'synced') {
        noteEl.textContent = 'Synced live with ' + (user.email || 'your Gmail');
        noteEl.setAttribute('data-status', 'synced');
      } else if (user && status === 'syncing') {
        noteEl.textContent = 'Syncing diary across devices…';
        noteEl.setAttribute('data-status', 'syncing');
      } else if (status === 'error') {
        noteEl.textContent = s.error || 'Sync paused — saved safely on this device.';
        noteEl.setAttribute('data-status', 'error');
      } else if (s.available) {
        noteEl.textContent = 'Sign in with the same Gmail to sync across both phones.';
        noteEl.setAttribute('data-status', 'signed-out');
      } else {
        noteEl.textContent = 'Saving on this device · Open Cloud Sync to connect Gmail.';
        noteEl.setAttribute('data-status', 'offline');
      }
    }

    var drawerStatus = $('drawer-save-status');
    if (drawerStatus && user) {
      drawerStatus.textContent = status === 'syncing' ? 'Syncing…' : (status === 'synced' ? 'Synced live' : 'Saved locally');
    }

    if (isDrawerOpen() && state.activeEditorTab === 'sync') {
      renderEditorBody();
    }
  }

  function mergeCloudProfile(profile) {
    if (!profile || typeof profile !== 'object') return;
    state.suppressProfileSync = true;
    try {
      var keys = ['meta', 'stats', 'chapters', 'traits', 'soundtrack', 'letter', 'wishes', 'deckHighlights'];
      keys.forEach(function (k) {
        if (profile[k] === undefined || profile[k] === null) return;
        if (k === 'meta' && typeof profile.meta === 'object') {
          state.data.meta = Object.assign({}, state.data.meta || {}, profile.meta);
        } else {
          state.data[k] = profile[k];
        }
      });
      saveData(true);

      var activeEl = document.activeElement;
      var typingInDrawer = !!(activeEl && isDrawerOpen() && $('drawer-body') && $('drawer-body').contains(activeEl));
      if (!typingInDrawer) {
        renderMeta();
        renderStats();
        renderChapters();
        renderSoundtrack();
        renderTraits();
        renderLetter();
        renderWishes();
        if (isDrawerOpen() && state.activeEditorTab !== 'sync') {
          renderEditorBody();
        }
      }
    } finally {
      state.suppressProfileSync = false;
    }
  }

  function sortDiaryEntries(entries) {
    return entries.slice().sort(function (a, b) {
      var aSort = Number.isFinite(Number(a && a.sortOrder)) ? Number(a.sortOrder) : null;
      var bSort = Number.isFinite(Number(b && b.sortOrder)) ? Number(b.sortOrder) : null;
      if (aSort !== null && bSort !== null && aSort !== bSort) return aSort - bSort;
      var aCreated = Number(a && a.createdAt) || 0;
      var bCreated = Number(b && b.createdAt) || 0;
      return bCreated - aCreated;
    });
  }

  function mergeCloudEntries(entries) {
    if (!Array.isArray(entries)) return;
    state.data.memories = sortDiaryEntries(entries);
    saveData(true);

    var openMemId = null;
    if (state.lightboxIdx !== -1 && state.filteredMemories[state.lightboxIdx]) {
      openMemId = state.filteredMemories[state.lightboxIdx].id;
    }

    renderMemories(false);
    if (state.storyActive) renderStoryDeck();

    if (openMemId) {
      var nextIdx = -1;
      for (var i = 0; i < state.filteredMemories.length; i++) {
        if (state.filteredMemories[i].id === openMemId) {
          nextIdx = i;
          break;
        }
      }
      if (nextIdx !== -1) {
        state.lightboxIdx = nextIdx;
        updateLightboxContent();
      } else {
        closeLightbox();
      }
    }
  }

  function handleSyncStateChange(next) {
    if (!next || typeof next !== 'object') return;
    var prevUid = state.sync && state.sync.user ? state.sync.user.uid : null;
    state.sync = {
      available: !!next.available,
      user: next.user || null,
      status: next.status || 'offline',
      error: next.error || null,
      needsExternalBrowser: !!next.needsExternalBrowser
    };
    updateSyncUI();

    var ds = getDiarySync();
    var user = state.sync.user;
    if (user && user.uid && ds) {
      if (state.syncSeededForUid !== user.uid && typeof ds.seedIfEmpty === 'function') {
        state.syncSeededForUid = user.uid;
        Promise.resolve(ds.seedIfEmpty(state.data)).catch(function () {
          // Handled inside DiarySync
        });
      }
      if (state.syncListenersStartedForUid !== user.uid && typeof ds.startListeners === 'function') {
        state.syncListenersStartedForUid = user.uid;
        ds.startListeners({
          onProfile: mergeCloudProfile,
          onEntries: mergeCloudEntries
        });
      }
    } else if (!user && prevUid) {
      state.syncListenersStartedForUid = null;
      state.syncSeededForUid = null;
    }
  }

  function bindDiarySync() {
    var ds = getDiarySync();
    if (!ds || typeof ds.onStateChange !== 'function') return;
    if (state.syncUnsub) return;

    state.syncUnsub = ds.onStateChange(handleSyncStateChange);
    handleSyncStateChange({
      available: typeof ds.isAvailable === 'function' ? ds.isAvailable() : false,
      user: typeof ds.getUser === 'function' ? ds.getUser() : null,
      status: typeof ds.getStatus === 'function' ? ds.getStatus() : 'offline',
      error: typeof ds.getLastError === 'function' ? ds.getLastError() : null,
      needsExternalBrowser: window.self !== window.top
    });
  }

  function todayIsoLocal() {
    var now = new Date();
    var y = now.getFullYear();
    var m = String(now.getMonth() + 1).padStart(2, '0');
    var d = String(now.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function triggerCelebrationAt(el) {
    var fx = getEffects();
    if (!fx || typeof fx.triggerCelebration !== 'function') return;
    var x = window.innerWidth / 2;
    var y = window.innerHeight / 2;
    if (el && el.getBoundingClientRect) {
      var rect = el.getBoundingClientRect();
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    }
    try {
      fx.triggerCelebration(x, y);
    } catch (_) {
      // Optional visual flourish
    }
  }

  /* -------------------- Theme -------------------- */

  function applyTheme(theme, persist) {
    var next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    var metaTheme = $('meta-theme-color');
    if (metaTheme) {
      metaTheme.setAttribute('content', next === 'dark' ? '#140F0E' : '#FBF7F2');
    }
    var btn = $('theme-toggle-btn');
    if (btn) {
      btn.setAttribute(
        'aria-label',
        next === 'dark' ? 'Switch to light linen theme' : 'Switch to candlelit dark theme'
      );
      btn.setAttribute('aria-pressed', String(next === 'dark'));
    }

    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (_) {
        // Ignore storage restrictions
      }
    }
  }

  function initTheme() {
    var saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch (_) {
      saved = null;
    }
    applyTheme(saved === 'dark' ? 'dark' : 'light', false);
  }

  function toggleTheme() {
    var current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    var next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next, true);
    showToast(next === 'dark' ? 'Candlelit twilight' : 'Linen & blush');
  }

  /* -------------------- Opening Wax-Seal Envelope -------------------- */

  function hideIntroImmediately() {
    var curtain = $('intro-curtain');
    if (!curtain) return;
    curtain.classList.remove('is-opening');
    curtain.classList.add('is-hidden');
    curtain.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('is-locked');
  }

  function showIntroEnvelope() {
    var curtain = $('intro-curtain');
    if (!curtain) return;
    curtain.classList.remove('is-hidden', 'is-opening');
    curtain.setAttribute('aria-hidden', 'false');
    document.body.classList.add('is-locked');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openEnvelope() {
    var curtain = $('intro-curtain');
    var sealBtn = $('wax-seal-btn');
    if (!curtain || curtain.classList.contains('is-opening')) return;

    curtain.classList.add('is-opening');
    triggerCelebrationAt(sealBtn);

    try {
      sessionStorage.setItem(INTRO_KEY, '1');
    } catch (_) {
      // Ignore sessionStorage restrictions
    }

    // Unlock ambient music on explicit seal click
    var fx = getEffects();
    if (fx && fx.audio && !fx.audio.isPlaying()) {
      try {
        fx.audio.playTrack(state.audioTrackIdx);
      } catch (_) {
        // Audio optional
      }
    }

    setTimeout(function () {
      curtain.classList.add('is-hidden');
      curtain.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('is-locked');
    }, 1050);
  }

  function skipIntro() {
    try {
      sessionStorage.setItem(INTRO_KEY, '1');
    } catch (_) {
      // Ignore
    }
    hideIntroImmediately();
  }

  function initIntro() {
    var seen = false;
    try {
      seen = sessionStorage.getItem(INTRO_KEY) === '1';
    } catch (_) {
      seen = false;
    }
    if (seen) {
      hideIntroImmediately();
    } else {
      document.body.classList.add('is-locked');
    }
  }

  /* -------------------- Render Editorial View -------------------- */

  function parseIsoDateLocal(str, fallback) {
    var raw = String(str || fallback || '').trim();
    var m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    // Use IST midnight (+05:30) for their dates to match WrapData
    var dt = new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T00:00:00+05:30');
    return isNaN(dt.getTime()) ? null : dt;
  }

  function formatShortDate(str) {
    var raw = String(str || '').trim();
    var m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    if (m) {
      var monthIdx = parseInt(m[2], 10) - 1;
      var dayNum = parseInt(m[3], 10);
      if (monthIdx >= 0 && monthIdx < 12) {
        return dayNum + ' ' + months[monthIdx] + ' ' + m[1];
      }
    }
    var dt = parseIsoDateLocal(str);
    if (!dt) return raw;
    return dt.getDate() + ' ' + months[dt.getMonth()] + ' ' + dt.getFullYear();
  }

  function computeDaysTogether(startDateStr) {
    var start = parseIsoDateLocal(startDateStr, '2022-05-04');
    if (!start) return 0;
    return Math.max(0, Math.floor((Date.now() - start.getTime()) / 86400000));
  }

  function renderAnniversaryBar() {
    var meta = state.data.meta || {};
    var startStr = meta.startDate || '2022-05-04';
    var targetStr = meta.anniversaryDate || '2027-05-04';

    var daysEl = $('ann-days-together');
    var daysLabelEl = $('ann-days-label');
    var daysCount = computeDaysTogether(startStr);
    if (daysEl) daysEl.textContent = daysCount.toLocaleString('en-US');
    if (daysLabelEl) daysLabelEl.textContent = 'Days since ' + formatShortDate(startStr);

    var cdValEl = $('ann-countdown-value');
    var cdLabelEl = $('ann-countdown-label');
    var targetDt = parseIsoDateLocal(targetStr, '2027-05-04');
    if (cdValEl && targetDt) {
      var diffMs = targetDt.getTime() - Date.now();
      if (diffMs <= 0) {
        cdValEl.textContent = 'Happy Anniversary!';
        if (cdLabelEl) cdLabelEl.textContent = formatShortDate(targetStr);
      } else {
        var totalMins = Math.floor(diffMs / 60000);
        var d = Math.floor(totalMins / (60 * 24));
        var h = Math.floor((totalMins % (60 * 24)) / 60);
        var m = totalMins % 60;
        cdValEl.textContent = d + 'd · ' + String(h).padStart(2, '0') + 'h · ' + String(m).padStart(2, '0') + 'm';
        if (cdLabelEl) cdLabelEl.textContent = 'Until ' + formatShortDate(targetStr);
      }
    }
  }

  function startAnniversaryTicker() {
    if (state.anniversaryTimer) return;
    state.anniversaryTimer = setInterval(renderAnniversaryBar, 30000);
  }

  function renderMeta() {
    var meta = state.data.meta || {};
    var year = meta.year || '2022 — 2027';
    var partNote = meta.partNote || 'Happy New Year 2027 · Both of us can write here';
    document.title = meta.heroTitle
      ? (meta.heroTitle + ' — Our Shared Diary')
      : 'Our Shared Diary — Written Together';

    var brandTitle = $('brand-title');
    if (brandTitle) brandTitle.textContent = 'Our Shared Diary';
    var brandYear = $('brand-year');
    if (brandYear) brandYear.textContent = year;

    var introKicker = $('intro-kicker');
    if (introKicker) introKicker.textContent = meta.anniversaryLabel || 'Happy New Year 2027 · Our Shared Diary';
    var envNote = $('envelope-note');
    if (envNote) envNote.textContent = meta.envelopeNote || 'Happy New Year — our shared diary awaits';
    var peekYear = $('envelope-peek-year');
    if (peekYear) peekYear.textContent = year;
    var peekTitle = $('envelope-peek-title');
    if (peekTitle) peekTitle.textContent = meta.partnerName ? ('For ' + meta.partnerName) : 'For you';

    var heroEyebrow = $('hero-eyebrow');
    if (heroEyebrow) heroEyebrow.textContent = meta.heroEyebrow || 'Happy New Year 2027 · Our Shared Diary';
    var heroTitle = $('hero-title');
    if (heroTitle) heroTitle.textContent = meta.heroTitle || 'Our Little World, Written Together';
    var heroSubtitle = $('hero-subtitle');
    if (heroSubtitle) heroSubtitle.textContent = meta.heroSubtitle || '';

    ['hero-part-note', 'chapters-part-note', 'footer-part-note'].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.textContent = partNote;
        el.hidden = !partNote;
      }
    });

    var closingAnn = $('closing-anniversary');
    if (closingAnn) closingAnn.textContent = meta.anniversaryLabel || '';
    var closingTitle = $('closing-title');
    if (closingTitle) closingTitle.textContent = meta.closingTitle || '';
    var closingSub = $('closing-subtitle');
    if (closingSub) closingSub.textContent = meta.closingSubtitle || '';

    var closingCredit = $('closing-credit');
    if (closingCredit) {
      closingCredit.textContent =
        'Made for ' + (meta.partnerName || 'you') + ' · ' + (meta.senderName || 'Always Yours');
    }

    renderAnniversaryBar();
  }

  function syncPill(name) {
    var pill = state.pills && state.pills[name];
    if (pill && typeof pill.update === 'function') {
      requestAnimationFrame(function () {
        pill.update();
      });
    }
  }

  function ensurePill(name, container, itemSelector) {
    var fx = getEffects();
    if (!fx || typeof fx.initSlidingPill !== 'function' || !container) return;
    if (state.pills[name] && container.querySelector('.pill-glide')) {
      syncPill(name);
      return;
    }
    if (state.pills[name] && typeof state.pills[name].destroy === 'function') {
      try { state.pills[name].destroy(); } catch (_) {}
    }
    state.pills[name] = fx.initSlidingPill(container, itemSelector, 'is-active');
    syncPill(name);
  }

  function renderStats() {
    var container = $('stats-strip');
    if (!container) return;
    var alreadyVisible = !!container.querySelector('.is-visible');
    var stats = state.data.stats || [];
    container.innerHTML = stats
      .map(function (st, idx) {
        var val = Math.round(Number(st.value) || 0);
        var suffix = escapeHtml(st.suffix || '');
        var delay = (idx * 0.06).toFixed(2) + 's';
        return (
          '<div class="stat-item' + (alreadyVisible ? ' is-visible' : '') + '"' +
          (alreadyVisible ? '' : ' data-reveal style="--reveal-delay:' + delay + ';"') + '>' +
          '  <span class="stat-item__value" data-count="' + val + '" data-suffix="' + suffix + '">' +
          (alreadyVisible ? val.toLocaleString('en-US') + suffix : '0' + suffix) + '</span>' +
          '  <span class="stat-item__label">' + escapeHtml(st.label) + '</span>' +
          '  <span class="stat-item__note">' + escapeHtml(st.note) + '</span>' +
          '</div>'
        );
      })
      .join('');

    if (!alreadyVisible) {
      var fx = getEffects();
      if (fx && typeof fx.initScrollObserver === 'function') fx.initScrollObserver(container);
      if (fx && typeof fx.animateCounters === 'function') fx.animateCounters(container);
    }
  }

  function renderStoryQuoteHtml(quote, reply, note) {
    if (!quote) return '';
    return (
      '<div class="story-quote">' +
      '  <p class="story-quote__text">' + escapeHtml(quote) + '</p>' +
      (reply ? '  <p class="story-quote__reply">' + escapeHtml(reply) + '</p>' : '') +
      (note ? '  <p class="story-quote__note">' + escapeHtml(note) + '</p>' : '') +
      '</div>'
    );
  }

  function renderChapterCard(idx, withFade) {
    var stage = $('season-stage');
    if (!stage) return;
    var chapters = state.data.chapters || [];
    if (!chapters.length) {
      stage.innerHTML = '';
      return;
    }
    var safeIdx = clamp(idx, 0, chapters.length - 1);
    var ch = chapters[safeIdx];
    var meta = state.data.meta || {};
    var replyText = ch.quote && meta.specialQuote && ch.quote.trim() === meta.specialQuote.trim()
      ? (meta.specialQuoteReply || '')
      : '';

    var buildMarkup = function () {
      stage.innerHTML =
        '<article class="season-card" data-glass>' +
        '  <div class="season-card__media">' +
        '    <img src="' + escapeHtml(safeImgSrc(ch.image, 'assets/memory_autumn.png')) + '" alt="' + escapeHtml(ch.title) + '" loading="lazy">' +
        '  </div>' +
        '  <div class="season-card__body">' +
        '    <span class="season-card__season">' + escapeHtml(ch.season) + (ch.months ? ' · ' + escapeHtml(ch.months) : '') + '</span>' +
        '    <h3 class="season-card__title">' + escapeHtml(ch.title) + '</h3>' +
        (ch.mood ? '    <p class="section__kicker" style="margin-bottom:0.75rem;">' + escapeHtml(ch.mood) + '</p>' : '') +
        '    <p class="season-card__summary">' + escapeHtml(ch.summary) + '</p>' +
        (ch.quote ? renderStoryQuoteHtml(ch.quote, replyText, ch.quoteNote) : '') +
        (ch.highlight
          ? '    <blockquote class="season-card__highlight">' + escapeHtml(ch.highlight) + '</blockquote>'
          : '') +
        '  </div>' +
        '</article>';
      var fx = getEffects();
      if (fx && typeof fx.initGlassSheen === 'function') fx.initGlassSheen(stage);
    };

    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (withFade && !reduced) {
      stage.style.transition = 'opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.16, 1, 0.3, 1)';
      stage.style.opacity = '0';
      stage.style.transform = 'translate3d(0, 10px, 0) scale(0.99)';
      setTimeout(function () {
        buildMarkup();
        stage.style.transform = 'translate3d(0, 12px, 0) scale(0.99)';
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            stage.style.transition = 'opacity 420ms cubic-bezier(0.16, 1, 0.3, 1), transform 520ms cubic-bezier(0.16, 1, 0.3, 1)';
            stage.style.opacity = '1';
            stage.style.transform = 'translate3d(0, 0, 0) scale(1)';
          });
        });
      }, 150);
    } else {
      buildMarkup();
    }
  }

  function renderChapters() {
    var tabsEl = $('season-tabs');
    if (!tabsEl) return;
    var chapters = state.data.chapters || [];
    if (state.activeChapterIdx >= chapters.length) state.activeChapterIdx = 0;

    tabsEl.innerHTML = chapters
      .map(function (ch, idx) {
        var active = idx === state.activeChapterIdx;
        return (
          '<button type="button" class="season-tab' + (active ? ' is-active' : '') + '"' +
          ' role="tab" aria-selected="' + active + '" data-chapter-idx="' + idx + '">' +
          escapeHtml(ch.season) +
          '</button>'
        );
      })
      .join('');

    ensurePill('chapters', tabsEl, '.season-tab');
    renderChapterCard(state.activeChapterIdx, false);
  }

  function getUniqueMemoryTags() {
    var memories = state.data.memories || [];
    var seen = {};
    var tags = ['All'];
    memories.forEach(function (mem) {
      var tag = String(mem.tag || '').trim();
      if (tag && !seen[tag.toLowerCase()]) {
        seen[tag.toLowerCase()] = true;
        tags.push(tag);
      }
    });
    return tags;
  }

  function renderMemoryFilters(forceRebuild) {
    var filtersEl = $('memory-filters');
    if (!filtersEl) return;

    var tags = getUniqueMemoryTags();
    if (tags.indexOf(state.activeMemoryTag) === -1) {
      state.activeMemoryTag = 'All';
    }

    var existingChips = filtersEl.querySelectorAll('.filter-chip');
    var existingTags = Array.prototype.map.call(existingChips, function (btn) {
      return btn.getAttribute('data-memory-tag');
    });
    var sameTags = !forceRebuild && existingTags.length === tags.length &&
      existingTags.every(function (t, i) { return t === tags[i]; });

    if (sameTags) {
      existingChips.forEach(function (btn) {
        var active = btn.getAttribute('data-memory-tag') === state.activeMemoryTag;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
      syncPill('filters');
      return;
    }

    filtersEl.innerHTML = tags
      .map(function (tag) {
        var active = tag === state.activeMemoryTag;
        return (
          '<button type="button" class="filter-chip' + (active ? ' is-active' : '') + '"' +
          ' data-memory-tag="' + escapeHtml(tag) + '" aria-pressed="' + active + '">' +
          escapeHtml(tag) +
          '</button>'
        );
      })
      .join('');

    ensurePill('filters', filtersEl, '.filter-chip');
  }

  function renderMemories(isFilterSwitch) {
    var gridEl = $('polaroid-grid');
    if (!gridEl) return;

    renderMemoryFilters(!isFilterSwitch);

    var allMemories = state.data.memories || [];
    var filtered = state.activeMemoryTag === 'All'
      ? allMemories.slice()
      : allMemories.filter(function (mem) {
          return String(mem.tag || '').trim().toLowerCase() === state.activeMemoryTag.toLowerCase();
        });
    state.filteredMemories = filtered;

    var buildGrid = function () {
      if (!filtered.length) {
        gridEl.innerHTML =
          '<p style="grid-column:1/-1; text-align:center; color:var(--ink-muted); padding:2rem 0;">No diary events under this tag yet. Tap <strong>Write an Event</strong> above to add one.</p>';
        return;
      }

      gridEl.innerHTML = filtered
        .map(function (mem, idx) {
          var tilt = Number.isFinite(Number(mem.tilt)) ? clamp(Number(mem.tilt), -6, 6) : (idx % 2 === 0 ? -1.8 : 1.6);
          var delay = (Math.min(idx, 5) * 0.045).toFixed(3) + 's';
          var rawAuthor = String(mem.author || 'Us').trim();
          var authorSlug = /him/i.test(rawAuthor) ? 'him' : (/her/i.test(rawAuthor) ? 'her' : 'us');
          var rawMood = String(mem.mood || '').trim();
          var isConfirming = state.confirmPolaroidDeleteId && state.confirmPolaroidDeleteId === mem.id;
          var safeId = escapeHtml(mem.id || ('idx-' + idx));
          return (
            '<article class="polaroid' + (isFilterSwitch ? ' is-visible' : '') + (isConfirming ? ' is-confirming' : '') + '" tabindex="0" role="button" data-memory-idx="' + idx + '" data-entry-id="' + safeId + '"' +
            (isFilterSwitch ? '' : ' data-reveal') + ' data-tilt style="--tilt:' + tilt + 'deg; --reveal-delay:' + delay + ';"' +
            ' aria-label="Open event: ' + escapeHtml(mem.title) + '">' +
            '  <span class="polaroid__tape" aria-hidden="true"></span>' +
            '  <div class="polaroid__frame">' +
            '    <img src="' + escapeHtml(safeImgSrc(mem.image, 'assets/memory_autumn.png')) + '"' +
            ' alt="' + escapeHtml(mem.title) + '" class="polaroid__img" loading="lazy" decoding="async">' +
            '    <div class="polaroid__actions">' +
            '      <button type="button" class="polaroid__icon-btn" data-polaroid-edit="' + idx + '" aria-label="Edit event: ' + escapeHtml(mem.title) + '" title="Edit event">' +
            '        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '          <path d="M12 20h9"></path>' +
            '          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>' +
            '        </svg>' +
            '      </button>' +
            '      <button type="button" class="polaroid__icon-btn polaroid__icon-btn--delete" data-polaroid-delete="' + safeId + '" aria-label="Delete event: ' + escapeHtml(mem.title) + '" title="Delete event">' +
            '        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '          <polyline points="3 6 5 6 21 6"></polyline>' +
            '          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>' +
            '          <path d="M10 11v6"></path>' +
            '          <path d="M14 11v6"></path>' +
            '          <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>' +
            '        </svg>' +
            '      </button>' +
            '    </div>' +
            (isConfirming
              ? '    <div class="polaroid__confirm" role="alertdialog" aria-label="Confirm delete">' +
                '      <span>Delete?</span>' +
                '      <button type="button" class="btn btn--ghost btn--small" data-confirm-cancel="' + safeId + '">Cancel</button>' +
                '      <button type="button" class="btn btn--primary btn--small" data-confirm-delete="' + safeId + '">Yes</button>' +
                '    </div>'
              : '') +
            '  </div>' +
            '  <p class="polaroid__caption">' + escapeHtml(mem.caption || mem.title) + '</p>' +
            '  <p class="polaroid__meta">' +
            '    <span>' + escapeHtml(mem.date) + '</span>' +
            (mem.location ? ' · <span>' + escapeHtml(mem.location) + '</span>' : '') +
            '  </p>' +
            '  <div class="polaroid__meta" style="margin-top:0.35rem; gap:0.4rem; display:flex; flex-wrap:wrap; align-items:center; justify-content:center;">' +
            '    <span class="polaroid__author" data-author="' + authorSlug + '">' + escapeHtml(rawAuthor) + '</span>' +
            (rawMood ? '    <span class="polaroid__mood">' + escapeHtml(rawMood) + '</span>' : '') +
            '  </div>' +
            '</article>'
          );
        })
        .join('');

      var fx = getEffects();
      if (!isFilterSwitch && fx && typeof fx.initScrollObserver === 'function') fx.initScrollObserver(gridEl);
      if (fx && typeof fx.initTiltCards === 'function') fx.initTiltCards(gridEl);
      if (fx && typeof fx.initGlassSheen === 'function') fx.initGlassSheen(gridEl);
    };

    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isFilterSwitch && !reduced) {
      gridEl.style.transition = 'opacity 160ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.16, 1, 0.3, 1)';
      gridEl.style.opacity = '0';
      gridEl.style.transform = 'translate3d(0, 8px, 0)';
      setTimeout(function () {
        buildGrid();
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            gridEl.style.transition = 'opacity 360ms cubic-bezier(0.16, 1, 0.3, 1), transform 440ms cubic-bezier(0.16, 1, 0.3, 1)';
            gridEl.style.opacity = '1';
            gridEl.style.transform = 'translate3d(0, 0, 0)';
          });
        });
      }, 130);
    } else {
      buildGrid();
    }
  }

  function renderSoundtrack() {
    var listEl = $('tracklist');
    if (!listEl) return;
    var tracks = state.data.soundtrack || [];
    if (!tracks.length) return;
    if (state.audioTrackIdx >= tracks.length) state.audioTrackIdx = 0;

    listEl.innerHTML = tracks
      .map(function (track, idx) {
        var active = idx === state.audioTrackIdx;
        var playing = active && state.audioPlaying;
        return (
          '<button type="button" class="track-item' + (active ? ' is-active' : '') + (playing ? ' is-playing' : '') + '"' +
          ' role="listitem" data-track-idx="' + idx + '" aria-label="Play ' + escapeHtml(track.title) + '">' +
          '  <span class="track-item__num">' +
          '    <span class="track-item__index">' + String(idx + 1).padStart(2, '0') + '</span>' +
          '    <span class="track-eq" aria-hidden="true"><span></span><span></span><span></span></span>' +
          '  </span>' +
          '  <span class="track-item__info">' +
          '    <span class="track-item__title">' + escapeHtml(track.title) + '</span>' +
          '    <span class="track-item__mood">' + escapeHtml(track.mood || track.artist || '') + '</span>' +
          '  </span>' +
          '  <span class="track-item__duration">' + escapeHtml(track.duration || '2:48') + '</span>' +
          '</button>'
        );
      })
      .join('');

    syncAudioUI();
  }

  function syncAudioUI() {
    var tracks = state.data.soundtrack || [];
    var current = tracks[state.audioTrackIdx] || tracks[0] || {};
    var playing = state.audioPlaying;

    var turntable = $('turntable');
    if (turntable) turntable.classList.toggle('is-playing', playing);
    var disc = $('vinyl-disc');
    if (disc) disc.classList.toggle('is-playing', playing);
    var arm = $('tonearm');
    if (arm) arm.classList.toggle('is-playing', playing);

    var cover = $('vinyl-cover');
    if (cover && current.cover) {
      cover.src = safeImgSrc(current.cover, 'assets/memory_rainy.png');
    }
    var titleEl = $('turntable-title');
    if (titleEl) titleEl.textContent = current.title || 'Ambient Loop';
    var moodEl = $('turntable-mood');
    if (moodEl) moodEl.textContent = current.mood || '';
    var totalEl = $('player-time-total');
    if (totalEl) totalEl.textContent = current.duration || '2:48';

    var playBtn = $('player-play-btn');
    if (playBtn) {
      playBtn.classList.toggle('is-playing', playing);
      playBtn.setAttribute('aria-label', playing ? 'Pause soundtrack' : 'Play soundtrack');
    }

    var headerAudioBtn = $('header-audio-btn');
    if (headerAudioBtn) {
      headerAudioBtn.classList.toggle('is-playing', playing);
      headerAudioBtn.setAttribute('aria-pressed', String(playing));
    }
    var headerAudioLabel = $('header-audio-label');
    if (headerAudioLabel) headerAudioLabel.textContent = playing ? 'Playing' : 'Sound';

    var storySoundBtn = $('story-sound-btn');
    if (storySoundBtn) {
      storySoundBtn.classList.toggle('is-playing', playing);
      storySoundBtn.setAttribute('aria-pressed', String(playing));
    }

    document.querySelectorAll('#tracklist .track-item').forEach(function (item) {
      var idx = parseInt(item.getAttribute('data-track-idx'), 10);
      item.classList.toggle('is-active', idx === state.audioTrackIdx);
      item.classList.toggle('is-playing', idx === state.audioTrackIdx && playing);
    });

    updateAudioProgress();
  }

  function updateAudioProgress() {
    var fx = getEffects();
    var tracks = state.data.soundtrack || [];
    var current = tracks[state.audioTrackIdx] || {};
    var durationSec = parseDurationSeconds(current.duration);
    var progress = 0;

    if (fx && fx.audio && typeof fx.audio.getProgress === 'function') {
      progress = clamp(Number(fx.audio.getProgress()) || 0, 0, 1);
    }

    var fill = $('player-progress-fill');
    if (fill) fill.style.transform = 'scaleX(' + progress.toFixed(4) + ')';
    var bar = $('player-progress');
    if (bar) bar.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
    var curEl = $('player-time-current');
    if (curEl) curEl.textContent = formatTime(progress * durationSec);
  }

  function startAudioProgressLoop() {
    if (state.audioProgressTimer) return;
    state.audioProgressTimer = setInterval(updateAudioProgress, 350);
  }

  function stopAudioProgressLoop() {
    if (state.audioProgressTimer) {
      clearInterval(state.audioProgressTimer);
      state.audioProgressTimer = null;
    }
  }

  function initAudio() {
    var fx = getEffects();
    if (!fx || !fx.audio) return;

    var slider = $('volume-slider');
    if (slider) {
      slider.value = String(state.audioVolume);
      if (typeof fx.audio.setVolume === 'function') {
        fx.audio.setVolume(state.audioVolume);
      }
    }

    if (typeof fx.audio.onChange === 'function') {
      fx.audio.onChange(function (status) {
        if (status && typeof status === 'object') {
          state.audioPlaying = !!status.playing;
          if (typeof status.trackIndex === 'number') {
            state.audioTrackIdx = status.trackIndex;
          }
        } else {
          state.audioPlaying = !!fx.audio.isPlaying();
          if (typeof fx.audio.getCurrentTrack === 'function') {
            state.audioTrackIdx = fx.audio.getCurrentTrack();
          }
        }
        syncAudioUI();
        if (state.audioPlaying) {
          startAudioProgressLoop();
        } else {
          stopAudioProgressLoop();
        }
      });
    }
  }

  function toggleAudio() {
    var fx = getEffects();
    if (!fx || !fx.audio) {
      showToast('Ambient audio is unavailable in this browser.');
      return;
    }
    fx.audio.toggle();
  }

  function playTrackAt(idx) {
    var fx = getEffects();
    var tracks = state.data.soundtrack || [];
    if (!tracks.length) return;
    var wrapped = (idx + tracks.length) % tracks.length;
    state.audioTrackIdx = wrapped;
    if (fx && fx.audio && typeof fx.audio.playTrack === 'function') {
      fx.audio.playTrack(wrapped);
    }
    syncAudioUI();
  }

  function renderTraits() {
    var grid = $('traits-grid');
    if (!grid) return;
    var traits = state.data.traits || [];
    grid.innerHTML = traits
      .map(function (trait, idx) {
        var delay = (Math.min(idx, 6) * 0.06).toFixed(2) + 's';
        return (
          '<div class="flip-card" role="button" tabindex="0" data-reveal style="--reveal-delay:' + delay + ';"' +
          ' aria-pressed="false" aria-label="Flip card: ' + escapeHtml(trait.front) + '">' +
          '  <div class="flip-card__inner">' +
          '    <div class="flip-card__face flip-card__face--front">' +
          '      <span class="flip-card__num">' + escapeHtml(trait.number || String(idx + 1).padStart(2, '0')) + '</span>' +
          '      <span class="flip-card__title">' + escapeHtml(trait.front) + '</span>' +
          '      <span class="flip-card__hint">' + escapeHtml(trait.tag || 'tap to turn') + '</span>' +
          '    </div>' +
          '    <div class="flip-card__face flip-card__face--back">' +
          '      <span class="flip-card__num">' + escapeHtml(trait.number || String(idx + 1).padStart(2, '0')) + '</span>' +
          '      <span class="flip-card__text">' + escapeHtml(trait.back) + '</span>' +
          '    </div>' +
          '  </div>' +
          '</div>'
        );
      })
      .join('');

    var fx = getEffects();
    if (fx && typeof fx.initScrollObserver === 'function') fx.initScrollObserver(grid);
  }

  function renderLetter() {
    var letter = state.data.letter || {};
    var paper = $('letter-paper');
    if (paper) paper.classList.toggle('is-opened', state.letterOpen);

    var unfoldBtn = $('letter-unfold-btn');
    if (unfoldBtn) unfoldBtn.setAttribute('aria-expanded', String(state.letterOpen));

    setHidden($('letter-footer-block'), !state.letterOpen);

    var salEl = $('letter-salutation');
    if (salEl) salEl.textContent = letter.salutation || 'Dearest,';
    var dateEl = $('letter-date');
    if (dateEl) dateEl.textContent = letter.date || '';
    var signoffEl = $('letter-signoff');
    if (signoffEl) signoffEl.textContent = letter.signoff || 'With love,';
    var sigEl = $('letter-signature');
    if (sigEl) sigEl.textContent = letter.signature || 'Always yours';
    var psEl = $('letter-ps');
    if (psEl) {
      psEl.textContent = letter.postscript || '';
      setHidden(psEl, !letter.postscript);
    }

    var bodyEl = $('letter-body');
    if (bodyEl) {
      var paragraphs = Array.isArray(letter.paragraphs) ? letter.paragraphs : [];
      bodyEl.innerHTML = paragraphs
        .map(function (text) {
          return '<p class="letter-paper__p">' + escapeHtml(text) + '</p>';
        })
        .join('');
    }
  }

  function findOpenStarSpot(existingWishes) {
    var best = { x: 50, y: 46 };
    var bestDist = -1;
    for (var attempt = 0; attempt < 36; attempt++) {
      var cx = 12 + Math.random() * 76;
      var cy = 16 + Math.random() * 64;
      var minD = 999;
      for (var i = 0; i < existingWishes.length; i++) {
        var dx = cx - (Number(existingWishes[i].x) || 50);
        var dy = cy - (Number(existingWishes[i].y) || 50);
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < minD) minD = d;
      }
      if (minD > bestDist) {
        bestDist = minD;
        best = { x: Math.round(cx), y: Math.round(cy) };
      }
    }
    return best;
  }

  function renderWishes() {
    var starsWrap = $('constellation-stars');
    var linesSvg = $('constellation-lines');
    if (!starsWrap) return;

    var wishes = state.data.wishes || [];

    starsWrap.innerHTML = wishes
      .map(function (wish, idx) {
        var x = clamp(Number(wish.x) || 50, 8, 92);
        var y = clamp(Number(wish.y) || 50, 14, 84);
        var tone = wish.tone === 'rose' || wish.tone === 'pearl' ? wish.tone : 'gold';
        var delay = ((idx * 0.45) % 3.2).toFixed(2) + 's';
        var tooltipAlign = x > 68 ? ' wish-star__tooltip--left' : (x < 28 ? ' wish-star__tooltip--right' : '');
        var tooltipVert = y < 30 ? ' wish-star__tooltip--below' : '';
        return (
          '<button type="button" class="wish-star" data-tone="' + tone + '"' +
          ' style="--x:' + x + '%; --y:' + y + '%; --twinkle-delay:' + delay + ';"' +
          ' data-wish-id="' + escapeHtml(wish.id) + '" aria-label="2027 wish: ' + escapeHtml(wish.text) + '">' +
          '  <span class="wish-star__tooltip' + tooltipAlign + tooltipVert + '" role="tooltip">' + escapeHtml(wish.text) + '</span>' +
          '</button>'
        );
      })
      .join('');

    if (linesSvg) {
      var lines = [];
      for (var i = 0; i < wishes.length; i++) {
        var a = wishes[i];
        var ax = clamp(Number(a.x) || 50, 8, 92);
        var ay = clamp(Number(a.y) || 50, 14, 84);
        var nearestIdx = -1;
        var nearestDist = 999;
        for (var j = 0; j < wishes.length; j++) {
          if (i === j) continue;
          var b = wishes[j];
          var bx = clamp(Number(b.x) || 50, 8, 92);
          var by = clamp(Number(b.y) || 50, 14, 84);
          var dist = Math.hypot(bx - ax, by - ay);
          if (dist < nearestDist) {
            nearestDist = dist;
            nearestIdx = j;
          }
        }
        if (nearestIdx > i && nearestDist < 42) {
          var target = wishes[nearestIdx];
          var tx = clamp(Number(target.x) || 50, 8, 92);
          var ty = clamp(Number(target.y) || 50, 14, 84);
          lines.push(
            '<line x1="' + ax + '%" y1="' + ay + '%" x2="' + tx + '%" y2="' + ty + '%" stroke="#E6C892" stroke-width="1" stroke-dasharray="2 4"></line>'
          );
        }
      }
      linesSvg.innerHTML = lines.join('');
    }
  }

  function renderAll() {
    renderMeta();
    renderStats();
    renderChapters();
    renderMemories();
    renderSoundtrack();
    renderTraits();
    renderLetter();
    renderWishes();
  }

  /* -------------------- Lightbox -------------------- */

  function openLightbox(idx) {
    var list = state.filteredMemories || [];
    if (!list.length) return;
    state.lightboxIdx = (idx + list.length) % list.length;
    updateLightboxContent();

    var lb = $('lightbox');
    if (lb) {
      lb.classList.add('is-open');
      lb.setAttribute('aria-hidden', 'false');
    }
    document.body.classList.add('is-locked');
  }

  function syncLightboxDeleteConfirm() {
    var confirmBar = $('lightbox-delete-confirm');
    var delBtn = $('lightbox-delete-btn');
    var editBtn = $('lightbox-edit-btn');
    if (confirmBar) confirmBar.hidden = !state.lightboxDeleteArmed;
    if (delBtn) delBtn.hidden = !!state.lightboxDeleteArmed;
    if (editBtn) editBtn.hidden = !!state.lightboxDeleteArmed;
  }

  function closeLightbox() {
    var lb = $('lightbox');
    if (lb) {
      lb.classList.remove('is-open');
      lb.setAttribute('aria-hidden', 'true');
    }
    state.lightboxIdx = -1;
    state.lightboxDeleteArmed = false;
    syncLightboxDeleteConfirm();
    if (!state.storyActive && !isDrawerOpen() && !isEntryModalOpen()) {
      document.body.classList.remove('is-locked');
    }
  }

  function stepLightbox(delta) {
    var list = state.filteredMemories || [];
    if (!list.length) return;
    state.lightboxDeleteArmed = false;
    state.lightboxIdx = (state.lightboxIdx + delta + list.length) % list.length;
    updateLightboxContent();
  }

  function updateLightboxContent() {
    var list = state.filteredMemories || [];
    var mem = list[state.lightboxIdx];
    if (!mem) return;

    var img = $('lightbox-img');
    if (img) {
      img.src = safeImgSrc(mem.image, 'assets/memory_autumn.png');
      img.alt = mem.title || '';
    }
    var counter = $('lightbox-counter');
    if (counter) {
      counter.textContent =
        (state.lightboxIdx + 1) + ' / ' + list.length + (mem.tag ? ' · ' + mem.tag : '');
    }
    var title = $('lightbox-title');
    if (title) title.textContent = mem.title || '';
    var metaEl = $('lightbox-meta');
    if (metaEl) {
      var authorPart = mem.author ? ('By ' + mem.author) : '';
      metaEl.textContent = [mem.date, mem.location, authorPart, mem.mood].filter(Boolean).join(' · ');
    }
    var story = $('lightbox-story');
    if (story) story.textContent = mem.story || mem.caption || '';

    var quoteWrap = $('lightbox-quote');
    if (quoteWrap) {
      var m = state.data.meta || {};
      var isShillong =
        mem.id === 'mem-shillong' ||
        /shillong/i.test(String(mem.image || '')) ||
        /shillong/i.test(String(mem.title || ''));
      var quoteText = mem.quote || (isShillong ? m.specialQuote : '');
      if (quoteText) {
        var replyText = mem.quoteReply || (isShillong ? m.specialQuoteReply : '');
        var noteText = mem.quoteNote || (isShillong ? m.specialQuoteNote : '');
        quoteWrap.innerHTML =
          '<p class="story-quote__text">' + escapeHtml(quoteText) + '</p>' +
          (replyText ? '<p class="story-quote__reply">' + escapeHtml(replyText) + '</p>' : '') +
          (noteText ? '<p class="story-quote__note">' + escapeHtml(noteText) + '</p>' : '');
        quoteWrap.hidden = false;
      } else {
        quoteWrap.innerHTML = '';
        quoteWrap.hidden = true;
      }
    }

    syncLightboxDeleteConfirm();
  }

  /* -------------------- Quick Write / Edit Event Modal -------------------- */

  function isEntryModalOpen() {
    var modal = $('entry-modal');
    return !!(modal && modal.classList.contains('is-open'));
  }

  function setEntryAuthor(author) {
    var next = String(author || 'Us').trim();
    if (!/^(Him|Her|Us)$/i.test(next)) next = 'Us';
    var normalized = next.charAt(0).toUpperCase() + next.slice(1).toLowerCase();
    var hiddenInput = $('entry-author');
    if (hiddenInput) hiddenInput.value = normalized;
    document.querySelectorAll('#entry-author-pills .entry-author-pill').forEach(function (btn) {
      var active = btn.getAttribute('data-author-value') === normalized;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function setEntryPhotoPreview(src) {
    var preview = $('entry-photo-preview');
    var clearBtn = $('entry-photo-clear');
    var hasPhoto = !!String(src || '').trim();
    if (preview) {
      if (hasPhoto) {
        preview.src = safeImgSrc(src, 'assets/memory_picnic.png');
        preview.hidden = false;
      } else {
        preview.hidden = true;
      }
    }
    if (clearBtn) clearBtn.hidden = !hasPhoto;
  }

  function setSelectValueOrAdd(selectEl, value, fallback) {
    if (!selectEl) return;
    var target = String(value || fallback || '').trim();
    if (!target) return;
    var exists = Array.prototype.some.call(selectEl.options, function (opt) {
      return opt.value.toLowerCase() === target.toLowerCase();
    });
    if (!exists) {
      var opt = document.createElement('option');
      opt.value = target;
      opt.textContent = target;
      selectEl.appendChild(opt);
    }
    for (var i = 0; i < selectEl.options.length; i++) {
      if (selectEl.options[i].value.toLowerCase() === target.toLowerCase()) {
        selectEl.selectedIndex = i;
        break;
      }
    }
  }

  function openEntryModal(entry) {
    var modal = $('entry-modal');
    if (!modal) return;

    var isEdit = !!(entry && entry.id);
    state.editingEntryId = isEdit ? entry.id : null;
    state.entryPhotoDataUrl = null;
    state.entryPhotoCleared = false;
    state.entrySaving = false;

    var heading = $('entry-modal-title');
    if (heading) heading.textContent = isEdit ? 'Edit Event' : 'Write a New Event';
    var saveBtn = $('entry-save-btn');
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = isEdit ? 'Save Changes' : 'Save Event';
    }

    var titleEl = $('entry-title');
    var dateEl = $('entry-date-input');
    var locEl = $('entry-location');
    var tagEl = $('entry-tag');
    var moodEl = $('entry-mood');
    var capEl = $('entry-caption');
    var storyEl = $('entry-story');
    var fileEl = $('entry-photo-file');

    if (titleEl) titleEl.value = isEdit ? (entry.title || '') : '';
    if (dateEl) dateEl.value = isEdit ? (entry.date || '') : formatShortDate(todayIsoLocal());
    if (locEl) locEl.value = isEdit ? (entry.location || '') : '';
    setEntryAuthor(isEdit ? (entry.author || 'Us') : 'Us');
    setSelectValueOrAdd(tagEl, isEdit ? entry.tag : 'Date', 'Date');
    setSelectValueOrAdd(moodEl, isEdit ? entry.mood : 'Sweet', 'Sweet');
    if (capEl) capEl.value = isEdit ? (entry.caption || '') : '';
    if (storyEl) storyEl.value = isEdit ? (entry.story || '') : '';
    if (fileEl) fileEl.value = '';
    setEntryPhotoPreview(isEdit ? entry.image : '');

    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('is-locked');

    if (titleEl) {
      setTimeout(function () {
        titleEl.focus();
      }, 60);
    }
  }

  function closeEntryModal() {
    var modal = $('entry-modal');
    if (modal) {
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
    }
    state.editingEntryId = null;
    state.entryPhotoDataUrl = null;
    state.entryPhotoCleared = false;
    state.entrySaving = false;
    if (!state.storyActive && !isDrawerOpen() && state.lightboxIdx === -1) {
      document.body.classList.remove('is-locked');
    }
  }

  function handleEntryPhotoChange(file) {
    if (!file) return;
    var api = getDataApi();
    if (!api || typeof api.fileToCompressedDataUrl !== 'function') {
      showToast('Photo compression helper is unavailable.');
      return;
    }
    showToast('Compressing photo…');
    api
      .fileToCompressedDataUrl(file, 960, 0.78)
      .then(function (dataUrl) {
        state.entryPhotoDataUrl = dataUrl;
        state.entryPhotoCleared = false;
        setEntryPhotoPreview(dataUrl);
      })
      .catch(function (err) {
        showToast((err && err.message) || 'Could not process this image.');
      });
  }

  function clearEntryPhoto() {
    state.entryPhotoDataUrl = null;
    state.entryPhotoCleared = true;
    var fileEl = $('entry-photo-file');
    if (fileEl) fileEl.value = '';
    setEntryPhotoPreview('');
  }

  function handleEntryFormSubmit(e) {
    e.preventDefault();
    if (state.entrySaving) return;

    var title = ($('entry-title') && $('entry-title').value || '').trim().slice(0, 160);
    var story = ($('entry-story') && $('entry-story').value || '').trim().slice(0, 4000);
    if (!title) {
      showToast('Please give this event a title.');
      if ($('entry-title')) $('entry-title').focus();
      return;
    }
    if (!story) {
      showToast('Please write a short diary story for this event.');
      if ($('entry-story')) $('entry-story').focus();
      return;
    }

    var dateVal = ($('entry-date-input') && $('entry-date-input').value || '').trim().slice(0, 80) || formatShortDate(todayIsoLocal());
    var locVal = ($('entry-location') && $('entry-location').value || '').trim().slice(0, 120);
    var authorVal = ($('entry-author') && $('entry-author').value || 'Us').trim().slice(0, 40);
    var tagVal = ($('entry-tag') && $('entry-tag').value || 'Date').trim().slice(0, 40);
    var moodVal = ($('entry-mood') && $('entry-mood').value || 'Sweet').trim().slice(0, 40);
    var capVal = ($('entry-caption') && $('entry-caption').value || '').trim().slice(0, 200) || title;

    if (!Array.isArray(state.data.memories)) state.data.memories = [];

    var nowMs = Date.now();
    var isEdit = !!state.editingEntryId;
    var existingIdx = -1;
    if (isEdit) {
      for (var i = 0; i < state.data.memories.length; i++) {
        if (state.data.memories[i].id === state.editingEntryId) {
          existingIdx = i;
          break;
        }
      }
    }

    var fallbackImages = [
      'assets/memory_picnic.png',
      'assets/memory_coffee.png',
      'assets/memory_autumn.png',
      'assets/memory_stargaze.png',
      'assets/memory_december.png'
    ];
    var defaultImg = fallbackImages[Math.floor(Math.random() * fallbackImages.length)];

    var entry;
    if (existingIdx !== -1) {
      var prev = state.data.memories[existingIdx];
      var nextImg = state.entryPhotoDataUrl
        ? state.entryPhotoDataUrl
        : (state.entryPhotoCleared ? defaultImg : (prev.image || defaultImg));
      entry = Object.assign({}, prev, {
        title: title,
        date: dateVal,
        location: locVal,
        author: authorVal,
        tag: tagVal,
        mood: moodVal,
        caption: capVal,
        story: story,
        image: nextImg,
        tilt: Number.isFinite(Number(prev.tilt)) ? clamp(Number(prev.tilt), -6, 6) : 0,
        createdAt: Number(prev.createdAt) || nowMs,
        updatedAt: Math.max(nowMs, Number(prev.createdAt) || nowMs)
      });
      state.data.memories[existingIdx] = entry;
    } else {
      var newId = 'ev_' + nowMs + '_' + Math.random().toString(36).slice(2, 7);
      entry = {
        id: newId,
        title: title,
        date: dateVal,
        location: locVal,
        author: authorVal,
        tag: tagVal,
        mood: moodVal,
        caption: capVal,
        story: story,
        image: state.entryPhotoDataUrl || defaultImg,
        tilt: Number((Math.random() * 4 - 2).toFixed(1)),
        sortOrder: -nowMs,
        createdAt: nowMs,
        updatedAt: nowMs
      };
      state.data.memories.unshift(entry);
      state.activeMemoryTag = 'All';
    }

    var saveBtn = $('entry-save-btn');
    state.entrySaving = true;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
    }

    var saveRes = saveData(false);
    if (!saveRes.ok && state.entryPhotoDataUrl) {
      // Revert if localStorage overflowed on an oversized photo
      if (existingIdx !== -1) {
        state.data.memories[existingIdx] = prev;
      } else {
        state.data.memories.shift();
      }
      state.entrySaving = false;
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = isEdit ? 'Save Changes' : 'Save Event';
      }
      return;
    }

    state.confirmPolaroidDeleteId = null;
    renderMemories(false);
    if (state.storyActive) renderStoryDeck();
    if (state.lightboxIdx !== -1 && isEdit) {
      var newLbIdx = -1;
      for (var j = 0; j < state.filteredMemories.length; j++) {
        if (state.filteredMemories[j].id === entry.id) {
          newLbIdx = j;
          break;
        }
      }
      if (newLbIdx !== -1) {
        state.lightboxIdx = newLbIdx;
        updateLightboxContent();
      }
    }
    if (isDrawerOpen() && state.activeEditorTab === 'memories') {
      renderEditorBody();
    }

    closeEntryModal();

    if (isSyncSignedIn()) {
      syncEntryIfSignedIn(entry).then(function () {
        showToast(isEdit ? 'Event updated & synced.' : 'Event saved & synced to both phones.');
      });
    } else {
      showToast('Saved on this device · Tap Sync to share across both phones');
    }
  }

  function deleteDiaryEntryById(entryId) {
    if (!entryId || !Array.isArray(state.data.memories)) return;
    var idx = -1;
    for (var i = 0; i < state.data.memories.length; i++) {
      if (state.data.memories[i].id === entryId) {
        idx = i;
        break;
      }
    }
    if (idx === -1) return;

    state.data.memories.splice(idx, 1);
    state.confirmPolaroidDeleteId = null;
    state.lightboxDeleteArmed = false;
    saveData(true);
    renderMemories(false);
    if (state.storyActive) renderStoryDeck();
    if (state.lightboxIdx !== -1) closeLightbox();
    if (isDrawerOpen() && state.activeEditorTab === 'memories') {
      renderEditorBody();
    }

    if (isSyncSignedIn()) {
      deleteEntryRemoteIfSignedIn(entryId).then(function () {
        showToast('Event deleted from both phones.');
      });
    } else {
      showToast('Event deleted from this device.');
    }
  }

  /* -------------------- Story Deck (Spotify Wrapped Style) -------------------- */

  function buildStorySlidesHtml() {
    var d = state.data;
    var meta = d.meta || {};
    var stats = (d.stats || []).slice(0, 4);
    var memories = d.memories || [];
    var findMem = function (pattern) {
      for (var i = 0; i < memories.length; i++) {
        var hay = (memories[i].id || '') + ' ' + (memories[i].image || '') + ' ' + (memories[i].title || '');
        if (pattern.test(hay)) return memories[i];
      }
      return null;
    };

    var shillongMem = findMem(/shillong/i);
    var videoMem = findMem(/videocall|blanket|distance/i);
    var treehouseMem = findMem(/treehouse|tree house/i);
    var decemberMem = findMem(/december|preeti/i);
    var letter = d.letter || {};
    var excerpt = (letter.paragraphs && letter.paragraphs[0]) || '';
    var liveDays = computeDaysTogether(meta.startDate || '2022-05-04');

    var displayStats = stats.map(function (st, idx) {
      if (idx === 0 && /days/i.test(String(st.label || '')) && /2022/.test(String(meta.startDate || ''))) {
        return { value: liveDays, suffix: st.suffix || '', label: st.label };
      }
      return st;
    });

    return [
      // 1. Cover
      '<section class="story-slide slide-cover" data-slide-idx="0">' +
      '  <img class="story-slide__bg" src="assets/hero_sunset.png" alt="" aria-hidden="true">' +
      '  <div class="story-slide__scrim" aria-hidden="true"></div>' +
      '  <div class="story-slide__content">' +
      '    <p class="story-slide__kicker">' + escapeHtml(meta.anniversaryLabel || 'Together since 4 May 2022') + '</p>' +
      '    <h2 class="story-slide__title">' + escapeHtml(meta.heroTitle || 'From School Days to Forever') + '</h2>' +
      '    <p class="story-slide__text">' + escapeHtml(meta.heroSubtitle || '') + '</p>' +
      (meta.partNote ? '    <p class="part-note" style="color:rgba(247,240,233,0.78); margin-top:1.1rem;">' + escapeHtml(meta.partNote) + '</p>' : '') +
      '  </div>' +
      '</section>',

      // 2. Real Numbers
      '<section class="story-slide slide-stats" data-slide-idx="1">' +
      '  <div class="story-slide__content">' +
      '    <p class="story-slide__kicker">Since ' + escapeHtml(formatShortDate(meta.startDate || '2022-05-04')) + '</p>' +
      '    <h2 class="story-slide__title">Every day counted</h2>' +
      '    <div class="slide-stats__grid">' +
      displayStats
        .map(function (st) {
          var v = Math.round(Number(st.value) || 0);
          var suf = escapeHtml(st.suffix || '');
          return (
            '<div>' +
            '  <span class="slide-stats__num" data-deck-count="' + v + '" data-deck-suffix="' + suf + '">0' + suf + '</span>' +
            '  <span class="slide-stats__label">' + escapeHtml(st.label) + '</span>' +
            '</div>'
          );
        })
        .join('') +
      '    </div>' +
      '  </div>' +
      '</section>',

      // 3. Shillong Trip — July 2025 Restart + Verbatim Assamese Quote
      '<section class="story-slide slide-chapter" data-slide-idx="2">' +
      '  <img class="story-slide__bg" src="' + escapeHtml(safeImgSrc(shillongMem && shillongMem.image, 'assets/memory_shillong.png')) + '" alt="" aria-hidden="true">' +
      '  <div class="story-slide__scrim" aria-hidden="true"></div>' +
      '  <div class="story-slide__content">' +
      '    <p class="story-slide__kicker">July 2025 · Shillong Trip</p>' +
      '    <h2 class="story-slide__title">Where we started again</h2>' +
      (meta.specialQuote
        ? '    <div class="story-quote" style="text-align:left; margin:1.1rem auto; max-width:34ch;">' +
          '      <p class="story-quote__text">' + escapeHtml(meta.specialQuote) + '</p>' +
          (meta.specialQuoteReply ? '      <p class="story-quote__reply">' + escapeHtml(meta.specialQuoteReply) + '</p>' : '') +
          (meta.specialQuoteNote ? '      <p class="story-quote__note">' + escapeHtml(meta.specialQuoteNote) + '</p>' : '') +
          '    </div>'
        : '    <p class="story-slide__text">' + escapeHtml((shillongMem && shillongMem.story) || '') + '</p>') +
      '  </div>' +
      '</section>',

      // 4. Long Distance Rituals (Class 11–12)
      '<section class="story-slide slide-memory" data-slide-idx="3">' +
      '  <img class="story-slide__bg" src="' + escapeHtml(safeImgSrc(videoMem && videoMem.image, 'assets/memory_videocall.png')) + '" alt="" aria-hidden="true">' +
      '  <div class="story-slide__scrim" aria-hidden="true"></div>' +
      '  <div class="story-slide__content">' +
      '    <p class="story-slide__kicker">Class 11 &amp; 12 · Long Distance</p>' +
      '    <h2 class="story-slide__title">Calls under the blanket</h2>' +
      '    <p class="story-slide__text" style="font-family:var(--font-hand); font-size:1.38rem; color:#E6C892; margin-bottom:0.6rem;">The struggle was real — and worth every night.</p>' +
      '    <p class="story-slide__text">Messages when we missed each other most, late-night video calls under the blanket, songs we sang for each other, and the edits you made that I still replay.</p>' +
      '  </div>' +
      '</section>',

      // 5. 2026 Reunions — Tree House Resort & Preeti Resort
      '<section class="story-slide slide-aura" data-slide-idx="4">' +
      '  <img class="story-slide__bg" src="' + escapeHtml(safeImgSrc(decemberMem && decemberMem.image, 'assets/memory_december.png')) + '" alt="" aria-hidden="true">' +
      '  <div class="story-slide__scrim" aria-hidden="true"></div>' +
      '  <div class="story-slide__content">' +
      '    <p class="story-slide__kicker">2026 Reunions</p>' +
      '    <h2 class="story-slide__title">Worth the 10½-month wait</h2>' +
      '    <div style="display:flex; flex-direction:column; gap:0.75rem; margin-top:1.1rem; text-align:left;">' +
      '      <div style="display:flex; align-items:center; gap:0.75rem; padding:0.65rem; border-radius:10px; background:rgba(20,15,14,0.48); border:1px solid rgba(255,250,244,0.16);">' +
      '        <img src="' + escapeHtml(safeImgSrc(treehouseMem && treehouseMem.image, 'assets/memory_treehouse.png')) + '" alt="" style="width:54px; height:54px; object-fit:cover; border-radius:6px; flex-shrink:0;">' +
      '        <div><p style="font-size:0.68rem; letter-spacing:0.14em; text-transform:uppercase; color:#E6C892;">8 February 2026</p><p style="font-family:var(--font-serif); font-size:1.05rem;">Tree House Resort date</p></div>' +
      '      </div>' +
      '      <div style="display:flex; align-items:center; gap:0.75rem; padding:0.65rem; border-radius:10px; background:rgba(20,15,14,0.48); border:1px solid rgba(255,250,244,0.16);">' +
      '        <img src="' + escapeHtml(safeImgSrc(decemberMem && decemberMem.image, 'assets/memory_december.png')) + '" alt="" style="width:54px; height:54px; object-fit:cover; border-radius:6px; flex-shrink:0;">' +
      '        <div><p style="font-size:0.68rem; letter-spacing:0.14em; text-transform:uppercase; color:#E6C892;">25 December 2026 · 320 days later</p><p style="font-family:var(--font-serif); font-size:1.05rem;">Preeti Resort reunion</p></div>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '</section>',

      // 6. Love Letter Excerpt
      '<section class="story-slide slide-letter" data-slide-idx="5">' +
      '  <div class="story-slide__content">' +
      '    <p class="story-slide__kicker">From the letter</p>' +
      '    <h2 class="story-slide__title" style="font-style:italic; font-size:clamp(1.65rem,4vw,2.2rem);">' + escapeHtml(letter.salutation || 'My love,') + '</h2>' +
      '    <p class="story-slide__text" style="font-family:var(--font-serif); font-size:1.06rem; line-height:1.65; margin:0.85rem 0 1.2rem;">' + escapeHtml(excerpt) + '</p>' +
      '    <p style="font-family:var(--font-hand); font-size:1.65rem; color:#E6C892;">' + escapeHtml(letter.signature || 'Always yours') + '</p>' +
      '  </div>' +
      '</section>',

      // 7. Finale
      '<section class="story-slide slide-finale" data-slide-idx="6">' +
      '  <img class="story-slide__bg" src="' + escapeHtml(safeImgSrc(decemberMem && decemberMem.image, 'assets/memory_stargaze.png')) + '" alt="" aria-hidden="true">' +
      '  <div class="story-slide__scrim" aria-hidden="true"></div>' +
      '  <div class="story-slide__content">' +
      '    <p class="story-slide__kicker">5 years · ' + escapeHtml(formatShortDate(meta.anniversaryDate || '2027-05-04')) + '</p>' +
      '    <h2 class="story-slide__title">' + escapeHtml(meta.closingTitle || 'See you on 4 May 2027') + '</h2>' +
      '    <p class="story-slide__text">' + escapeHtml(meta.closingSubtitle || '') + '</p>' +
      '    <div class="story-finale-actions" style="display:flex; flex-wrap:wrap; justify-content:center; gap:0.75rem; margin-top:1.4rem; position:relative; z-index:30; pointer-events:auto;">' +
      '      <button type="button" class="btn btn--primary" id="story-toast-sparkle-btn">Celebrate Us</button>' +
      '      <button type="button" class="btn btn--ghost" id="story-back-letter-btn" style="color:#FBF5EE; border-color:rgba(255,250,244,0.35);">Read full letter</button>' +
      '    </div>' +
      '  </div>' +
      '</section>'
    ];
  }

  function renderStoryDeck() {
    var slidesEl = $('story-slides');
    var progEl = $('story-progress');
    if (!slidesEl || !progEl) return;

    var slides = buildStorySlidesHtml();
    slidesEl.innerHTML = slides.join('');

    progEl.innerHTML = slides
      .map(function (_, idx) {
        return (
          '<span class="story-progress__seg" data-seg-idx="' + idx + '">' +
          '  <span class="story-progress__fill"></span>' +
          '</span>'
        );
      })
      .join('');

    updateStorySlideClasses();

    var sparkleBtn = $('story-toast-sparkle-btn');
    if (sparkleBtn) {
      sparkleBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        triggerCelebrationAt(sparkleBtn);
        showToast('Here is to every day of 2027.');
      });
    }
    var backLetterBtn = $('story-back-letter-btn');
    if (backLetterBtn) {
      backLetterBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        closeStoryDeck();
        state.letterOpen = true;
        renderLetter();
        var el = $('letter');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  function setModeButtons(deckActive) {
    var scrollBtn = $('mode-scroll-btn');
    var deckBtn = $('mode-deck-btn');
    if (scrollBtn) {
      scrollBtn.classList.toggle('is-active', !deckActive);
      scrollBtn.setAttribute('aria-pressed', String(!deckActive));
    }
    if (deckBtn) {
      deckBtn.classList.toggle('is-active', deckActive);
      deckBtn.setAttribute('aria-pressed', String(deckActive));
    }
    syncPill('mode');
  }

  function openStoryDeck(startIdx) {
    renderStoryDeck();
    state.storyActive = true;
    state.storyPaused = false;
    state.storyIdx = Number.isFinite(startIdx) ? startIdx : 0;
    state.storyProgressMs = 0;

    var deck = $('story-deck');
    if (deck) {
      deck.classList.add('is-active');
      deck.setAttribute('aria-hidden', 'false');
    }
    document.body.classList.add('is-locked');
    setModeButtons(true);
    syncPauseButton();
    updateStorySlideClasses();
    onStorySlideEntered(state.storyIdx);
    startStoryTimer();
  }

  function closeStoryDeck() {
    state.storyActive = false;
    stopStoryTimer();
    var deck = $('story-deck');
    if (deck) {
      deck.classList.remove('is-active');
      deck.setAttribute('aria-hidden', 'true');
    }
    if (!isDrawerOpen() && state.lightboxIdx === -1) {
      document.body.classList.remove('is-locked');
    }
    setModeButtons(false);
  }

  function updateStorySlideClasses() {
    var slideEls = document.querySelectorAll('#story-slides .story-slide');
    var total = slideEls.length;
    slideEls.forEach(function (el, idx) {
      el.classList.toggle('is-active', idx === state.storyIdx);
      el.classList.toggle('is-prev', idx < state.storyIdx);
      el.classList.toggle('is-next', idx > state.storyIdx);
    });

    var counter = $('story-counter');
    if (counter) counter.textContent = (state.storyIdx + 1) + ' / ' + total;

    document.querySelectorAll('#story-progress .story-progress__fill').forEach(function (fill, idx) {
      if (idx < state.storyIdx) {
        fill.style.transform = 'scaleX(1)';
      } else if (idx > state.storyIdx) {
        fill.style.transform = 'scaleX(0)';
      } else {
        var frac = clamp(state.storyProgressMs / STORY_DURATION_MS, 0, 1);
        fill.style.transform = 'scaleX(' + frac.toFixed(4) + ')';
      }
    });
  }

  function onStorySlideEntered(idx) {
    if (idx === 1) {
      var fx = getEffects();
      document.querySelectorAll('#story-slides [data-deck-count]').forEach(function (el) {
        var target = parseFloat(el.getAttribute('data-deck-count')) || 0;
        var suffix = el.getAttribute('data-deck-suffix') || '';
        if (fx && typeof fx.runCounter === 'function') {
          fx.runCounter(el, target, suffix);
        } else {
          el.textContent = target.toLocaleString() + suffix;
        }
      });
    }
    if (idx === 6) {
      setTimeout(function () {
        if (state.storyActive && state.storyIdx === 6) {
          triggerCelebrationAt($('story-deck-frame'));
        }
      }, 320);
    }
  }

  function goToStorySlide(idx) {
    var total = document.querySelectorAll('#story-slides .story-slide').length || 7;
    if (idx < 0) idx = 0;
    if (idx >= total) {
      state.storyPaused = true;
      state.storyProgressMs = STORY_DURATION_MS;
      syncPauseButton();
      updateStorySlideClasses();
      return;
    }
    state.storyIdx = idx;
    state.storyProgressMs = 0;
    state.storyLastTs = performance.now();
    updateStorySlideClasses();
    onStorySlideEntered(idx);
  }

  function syncPauseButton() {
    var btn = $('story-pause-btn');
    if (btn) {
      btn.setAttribute('aria-pressed', String(state.storyPaused));
      btn.setAttribute('aria-label', state.storyPaused ? 'Resume auto-advance' : 'Pause auto-advance');
    }
  }

  function toggleStoryPause() {
    state.storyPaused = !state.storyPaused;
    state.storyLastTs = performance.now();
    syncPauseButton();
  }

  function startStoryTimer() {
    stopStoryTimer();
    state.storyLastTs = performance.now();

    function tick(now) {
      if (!state.storyActive) return;
      var dt = Math.min(200, Math.max(0, now - state.storyLastTs));
      state.storyLastTs = now;

      if (!state.storyPaused) {
        state.storyProgressMs += dt;
        if (state.storyProgressMs >= STORY_DURATION_MS) {
          var total = document.querySelectorAll('#story-slides .story-slide').length || 7;
          if (state.storyIdx < total - 1) {
            goToStorySlide(state.storyIdx + 1);
          } else {
            state.storyProgressMs = STORY_DURATION_MS;
            state.storyPaused = true;
            syncPauseButton();
          }
        }
        var activeFill = document.querySelector(
          '#story-progress .story-progress__seg[data-seg-idx="' + state.storyIdx + '"] .story-progress__fill'
        );
        if (activeFill) {
          activeFill.style.transform =
            'scaleX(' + clamp(state.storyProgressMs / STORY_DURATION_MS, 0, 1).toFixed(4) + ')';
        }
      }

      state.storyRafId = requestAnimationFrame(tick);
    }

    state.storyRafId = requestAnimationFrame(tick);
  }

  function stopStoryTimer() {
    if (state.storyRafId !== null) {
      cancelAnimationFrame(state.storyRafId);
      state.storyRafId = null;
    }
  }

  /* -------------------- Personalize Studio Drawer -------------------- */

  function isDrawerOpen() {
    var drawer = $('editor-drawer');
    return !!(drawer && drawer.classList.contains('is-open'));
  }

  function openEditorDrawer(tabName) {
    if (tabName) state.activeEditorTab = tabName;
    if (state.storyActive) closeStoryDeck();
    var drawer = $('editor-drawer');
    if (drawer) {
      drawer.classList.add('is-open');
      drawer.setAttribute('aria-hidden', 'false');
    }
    document.body.classList.add('is-locked');
    updateEditorTabButtons();
    renderEditorBody();
  }

  function closeEditorDrawer() {
    var drawer = $('editor-drawer');
    if (drawer) {
      drawer.classList.remove('is-open');
      drawer.setAttribute('aria-hidden', 'true');
    }
    state.confirmResetArmed = false;
    state.confirmDeleteMap = {};
    if (!state.storyActive && state.lightboxIdx === -1) {
      document.body.classList.remove('is-locked');
    }
  }

  function updateEditorTabButtons() {
    document.querySelectorAll('.drawer__tab').forEach(function (tab) {
      var active = tab.getAttribute('data-editor-tab') === state.activeEditorTab;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
  }

  function renderEditorBasics() {
    var m = state.data.meta || {};
    var field = function (key, label, value, typeOrTextarea) {
      var id = 'ed-meta-' + key;
      var ctrl = typeOrTextarea === true
        ? '<textarea id="' + id + '" class="editor-textarea" rows="3" data-meta-key="' + key + '">' + escapeHtml(value) + '</textarea>'
        : '<input id="' + id + '" type="' + (typeof typeOrTextarea === 'string' ? typeOrTextarea : 'text') + '" class="editor-input" data-meta-key="' + key + '" value="' + escapeHtml(value) + '">';
      return (
        '<div class="editor-group">' +
        '  <label class="editor-label" for="' + id + '">' + label + '</label>' +
        ctrl +
        '</div>'
      );
    };

    return (
      field('partnerName', 'Partner name', m.partnerName || '') +
      field('senderName', 'Your name / sign-off', m.senderName || '') +
      '<div class="editor-row-2">' +
      field('startDate', 'Together since', m.startDate || '2022-05-04', 'date') +
      field('anniversaryDate', 'Next anniversary', m.anniversaryDate || '2027-05-04', 'date') +
      '</div>' +
      field('year', 'Span label (e.g. 2022 — 2027)', m.year || '2022 — 2027') +
      field('anniversaryLabel', 'Anniversary subtitle', m.anniversaryLabel || '') +
      field('partNote', 'Part note (e.g. Part 1 · More chapters coming soon)', m.partNote || '') +
      field('envelopeNote', 'Opening envelope note', m.envelopeNote || '') +
      field('heroEyebrow', 'Hero eyebrow line', m.heroEyebrow || '') +
      field('heroTitle', 'Hero headline', m.heroTitle || '') +
      field('heroSubtitle', 'Hero subtitle', m.heroSubtitle || '', true) +
      '<div class="editor-card" style="margin:1rem 0;">' +
      '  <div class="editor-card__head"><strong>Special Quote (Assamese / Highlight)</strong></div>' +
      field('specialQuote', 'Quote line (exact script)', m.specialQuote || '', true) +
      field('specialQuoteReply', 'Reply line', m.specialQuoteReply || '') +
      field('specialQuoteNote', 'Meaning / moment note', m.specialQuoteNote || '', true) +
      '</div>' +
      field('closingTitle', 'Closing headline', m.closingTitle || '') +
      field('closingSubtitle', 'Closing subtitle', m.closingSubtitle || '', true)
    );
  }

  function renderEditorChapters() {
    var statsHtml = (state.data.stats || [])
      .map(function (st, idx) {
        return (
          '<div class="editor-card">' +
          '  <div class="editor-card__head"><strong>Stat ' + (idx + 1) + '</strong></div>' +
          '  <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;">' +
          '    <div class="editor-group"><label class="editor-label">Number</label>' +
          '      <input type="number" class="editor-input" data-stat-idx="' + idx + '" data-stat-key="value" value="' + escapeHtml(st.value) + '"></div>' +
          '    <div class="editor-group"><label class="editor-label">Suffix (e.g. +)</label>' +
          '      <input type="text" class="editor-input" data-stat-idx="' + idx + '" data-stat-key="suffix" value="' + escapeHtml(st.suffix || '') + '"></div>' +
          '  </div>' +
          '  <div class="editor-group"><label class="editor-label">Label</label>' +
          '    <input type="text" class="editor-input" data-stat-idx="' + idx + '" data-stat-key="label" value="' + escapeHtml(st.label || '') + '"></div>' +
          '  <div class="editor-group"><label class="editor-label">Quiet note</label>' +
          '    <input type="text" class="editor-input" data-stat-idx="' + idx + '" data-stat-key="note" value="' + escapeHtml(st.note || '') + '"></div>' +
          '</div>'
        );
      })
      .join('');

    var chaptersHtml = (state.data.chapters || [])
      .map(function (ch, idx) {
        var delKey = 'ch-' + (ch.id || idx);
        var armed = !!state.confirmDeleteMap[delKey];
        return (
          '<div class="editor-card">' +
          '  <div class="editor-card__head">' +
          '    <strong>' + escapeHtml(ch.season || ('Chapter ' + (idx + 1))) + '</strong>' +
          '    <button type="button" class="btn btn--ghost btn--small" data-del-ch="' + idx + '"' +
          (armed ? ' style="border-color:var(--accent); color:var(--accent);"' : '') + '>' +
          (armed ? 'Confirm delete' : 'Delete') +
          '    </button>' +
          '  </div>' +
          '  <div class="editor-photo-row">' +
          '    <img src="' + escapeHtml(safeImgSrc(ch.image, 'assets/memory_autumn.png')) + '" alt="" class="editor-photo-preview">' +
          '    <label class="editor-upload-btn">Replace photo' +
          '      <input type="file" accept="image/*" class="sr-only" data-upload-chapter="' + idx + '">' +
          '    </label>' +
          '  </div>' +
          '  <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;">' +
          '    <div class="editor-group"><label class="editor-label">Chapter label</label>' +
          '      <input type="text" class="editor-input" data-ch-idx="' + idx + '" data-ch-key="season" value="' + escapeHtml(ch.season) + '"></div>' +
          '    <div class="editor-group"><label class="editor-label">Date / Period</label>' +
          '      <input type="text" class="editor-input" data-ch-idx="' + idx + '" data-ch-key="months" value="' + escapeHtml(ch.months) + '"></div>' +
          '  </div>' +
          '  <div class="editor-group"><label class="editor-label">Title</label>' +
          '    <input type="text" class="editor-input" data-ch-idx="' + idx + '" data-ch-key="title" value="' + escapeHtml(ch.title) + '"></div>' +
          '  <div class="editor-group"><label class="editor-label">Mood</label>' +
          '    <input type="text" class="editor-input" data-ch-idx="' + idx + '" data-ch-key="mood" value="' + escapeHtml(ch.mood) + '"></div>' +
          '  <div class="editor-group"><label class="editor-label">Story</label>' +
          '    <textarea class="editor-textarea" rows="3" data-ch-idx="' + idx + '" data-ch-key="summary">' + escapeHtml(ch.summary) + '</textarea></div>' +
          '  <div class="editor-group"><label class="editor-label">Highlight line</label>' +
          '    <textarea class="editor-textarea" rows="2" data-ch-idx="' + idx + '" data-ch-key="highlight">' + escapeHtml(ch.highlight) + '</textarea></div>' +
          '  <div class="editor-group"><label class="editor-label">Special quote (optional, e.g. Assamese)</label>' +
          '    <textarea class="editor-textarea" rows="2" data-ch-idx="' + idx + '" data-ch-key="quote">' + escapeHtml(ch.quote || '') + '</textarea></div>' +
          '  <div class="editor-group"><label class="editor-label">Quote note (optional)</label>' +
          '    <input type="text" class="editor-input" data-ch-idx="' + idx + '" data-ch-key="quoteNote" value="' + escapeHtml(ch.quoteNote || '') + '"></div>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<p class="section__kicker" style="margin-bottom:0.85rem;">Our Numbers</p>' + statsHtml +
      '<div class="editor-card__head" style="margin:1.5rem 0 0.85rem;">' +
      '  <p class="section__kicker" style="margin:0;">Story Chapters / Parts</p>' +
      '  <button type="button" class="btn btn--primary btn--small" id="ed-add-chapter-btn">+ Add story part</button>' +
      '</div>' +
      chaptersHtml
    );
  }

  function renderEditorMemories() {
    var items = (state.data.memories || [])
      .map(function (mem, idx) {
        var delKey = 'mem-' + mem.id;
        var armed = !!state.confirmDeleteMap[delKey];
        return (
          '<div class="editor-card">' +
          '  <div class="editor-card__head">' +
          '    <strong>' + escapeHtml(mem.title || ('Memory ' + (idx + 1))) + '</strong>' +
          '    <button type="button" class="btn btn--ghost btn--small" data-del-mem="' + idx + '"' +
          (armed ? ' style="border-color:var(--accent); color:var(--accent);"' : '') + '>' +
          (armed ? 'Confirm delete' : 'Delete') +
          '    </button>' +
          '  </div>' +
          '  <div class="editor-photo-row">' +
          '    <img src="' + escapeHtml(safeImgSrc(mem.image, 'assets/memory_coffee.png')) + '" alt="" class="editor-photo-preview">' +
          '    <label class="editor-upload-btn">Upload photo' +
          '      <input type="file" accept="image/*" class="sr-only" data-upload-mem="' + idx + '">' +
          '    </label>' +
          '  </div>' +
          '  <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;">' +
          '    <div class="editor-group"><label class="editor-label">Title</label>' +
          '      <input type="text" class="editor-input" data-mem-idx="' + idx + '" data-mem-key="title" value="' + escapeHtml(mem.title) + '"></div>' +
          '    <div class="editor-group"><label class="editor-label">Tag</label>' +
          '      <input type="text" class="editor-input" data-mem-idx="' + idx + '" data-mem-key="tag" value="' + escapeHtml(mem.tag) + '"></div>' +
          '  </div>' +
          '  <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;">' +
          '    <div class="editor-group"><label class="editor-label">Date</label>' +
          '      <input type="text" class="editor-input" data-mem-idx="' + idx + '" data-mem-key="date" value="' + escapeHtml(mem.date) + '"></div>' +
          '    <div class="editor-group"><label class="editor-label">Location</label>' +
          '      <input type="text" class="editor-input" data-mem-idx="' + idx + '" data-mem-key="location" value="' + escapeHtml(mem.location) + '"></div>' +
          '  </div>' +
          '  <div class="editor-group"><label class="editor-label">Polaroid caption</label>' +
          '    <input type="text" class="editor-input" data-mem-idx="' + idx + '" data-mem-key="caption" value="' + escapeHtml(mem.caption) + '"></div>' +
          '  <div class="editor-group"><label class="editor-label">Full story</label>' +
          '    <textarea class="editor-textarea" rows="3" data-mem-idx="' + idx + '" data-mem-key="story">' + escapeHtml(mem.story) + '</textarea></div>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<div style="margin-bottom:1.1rem;">' +
      '  <button type="button" class="btn btn--primary btn--small" id="ed-add-memory-btn">+ Add memory</button>' +
      '</div>' +
      items
    );
  }

  function renderEditorLetterAndTraits() {
    var l = state.data.letter || {};
    var paras = (l.paragraphs || [])
      .map(function (text, idx) {
        return (
          '<div class="editor-group">' +
          '  <div class="editor-card__head" style="margin-bottom:0.35rem;">' +
          '    <label class="editor-label" style="margin:0;">Paragraph ' + (idx + 1) + '</label>' +
          '    <button type="button" class="btn btn--ghost btn--small" data-del-para="' + idx + '">Remove</button>' +
          '  </div>' +
          '  <textarea class="editor-textarea" rows="4" data-letter-para="' + idx + '">' + escapeHtml(text) + '</textarea>' +
          '</div>'
        );
      })
      .join('');

    var traitsHtml = (state.data.traits || [])
      .map(function (tr, idx) {
        var delKey = 'tr-' + tr.id;
        var armed = !!state.confirmDeleteMap[delKey];
        return (
          '<div class="editor-card">' +
          '  <div class="editor-card__head">' +
          '    <strong>Card ' + escapeHtml(tr.number || String(idx + 1).padStart(2, '0')) + '</strong>' +
          '    <button type="button" class="btn btn--ghost btn--small" data-del-trait="' + idx + '"' +
          (armed ? ' style="border-color:var(--accent); color:var(--accent);"' : '') + '>' +
          (armed ? 'Confirm' : 'Delete') +
          '    </button>' +
          '  </div>' +
          '  <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;">' +
          '    <div class="editor-group"><label class="editor-label">Front title</label>' +
          '      <input type="text" class="editor-input" data-trait-idx="' + idx + '" data-trait-key="front" value="' + escapeHtml(tr.front) + '"></div>' +
          '    <div class="editor-group"><label class="editor-label">Hint label</label>' +
          '      <input type="text" class="editor-input" data-trait-idx="' + idx + '" data-trait-key="tag" value="' + escapeHtml(tr.tag) + '"></div>' +
          '  </div>' +
          '  <div class="editor-group"><label class="editor-label">Back note</label>' +
          '    <textarea class="editor-textarea" rows="2" data-trait-idx="' + idx + '" data-trait-key="back">' + escapeHtml(tr.back) + '</textarea></div>' +
          '</div>'
        );
      })
      .join('');

    var wishesHtml = (state.data.wishes || [])
      .map(function (w, idx) {
        return (
          '<div style="display:flex; gap:0.5rem; align-items:center; margin-bottom:0.6rem;">' +
          '  <input type="text" class="editor-input" data-wish-edit-idx="' + idx + '" value="' + escapeHtml(w.text) + '" aria-label="Edit wish ' + (idx + 1) + '">' +
          '  <button type="button" class="btn btn--ghost btn--small" data-del-wish="' + idx + '">Remove</button>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<p class="section__kicker" style="margin-bottom:0.85rem;">Love Letter</p>' +
      '<div class="editor-card">' +
      '  <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;">' +
      '    <div class="editor-group"><label class="editor-label">Salutation</label>' +
      '      <input type="text" class="editor-input" data-letter-key="salutation" value="' + escapeHtml(l.salutation || '') + '"></div>' +
      '    <div class="editor-group"><label class="editor-label">Date</label>' +
      '      <input type="text" class="editor-input" data-letter-key="date" value="' + escapeHtml(l.date || '') + '"></div>' +
      '  </div>' +
      paras +
      '  <button type="button" class="btn btn--ghost btn--small" id="ed-add-para-btn">+ Add paragraph</button>' +
      '  <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-top:1rem;">' +
      '    <div class="editor-group"><label class="editor-label">Sign-off</label>' +
      '      <input type="text" class="editor-input" data-letter-key="signoff" value="' + escapeHtml(l.signoff || '') + '"></div>' +
      '    <div class="editor-group"><label class="editor-label">Signature</label>' +
      '      <input type="text" class="editor-input" data-letter-key="signature" value="' + escapeHtml(l.signature || '') + '"></div>' +
      '  </div>' +
      '  <div class="editor-group"><label class="editor-label">Postscript (P.S.)</label>' +
      '    <textarea class="editor-textarea" rows="2" data-letter-key="postscript">' + escapeHtml(l.postscript || '') + '</textarea></div>' +
      '</div>' +
      '<div class="editor-card__head" style="margin:1.4rem 0 0.85rem;">' +
      '  <p class="section__kicker" style="margin:0;">Little Things Cards</p>' +
      '  <button type="button" class="btn btn--ghost btn--small" id="ed-add-trait-btn">+ Add card</button>' +
      '</div>' +
      traitsHtml +
      '<p class="section__kicker" style="margin:1.4rem 0 0.85rem;">2027 Wishes</p>' +
      '<div class="editor-card">' + (wishesHtml || '<p style="font-size:0.85rem; color:var(--ink-muted);">No wishes yet.</p>') + '</div>'
    );
  }

  function renderEditorSync() {
    var s = state.sync || {};
    var user = s.user || null;
    var status = s.status || 'offline';
    var showFallback = !!(s.needsExternalBrowser || (status === 'error' && s.error));
    var currentUrl = escapeHtml(window.location.href || '#');
    var statusText = user
      ? (status === 'syncing' ? 'Syncing your diary across devices…' : (status === 'synced' ? 'Live sync active across both phones' : (s.error || 'Connected — waiting to sync')))
      : (s.error || (s.available ? 'Not signed in yet — everything is saved locally on this device.' : 'Cloud sync is warming up or unavailable offline.'));

    return (
      '<div class="sync-card" data-glass>' +
      '  <div class="editor-card__head">' +
      '    <strong>Free Gmail Cloud Sync</strong>' +
      '    <span class="sync-dot" data-status="' + escapeHtml(status) + '" aria-hidden="true"></span>' +
      '  </div>' +
      '  <p style="font-size:0.88rem; color:var(--ink-soft); line-height:1.55; margin-bottom:0.9rem;">' +
      '    Sign in with the same Gmail on both phones — every event, photo, chapter, letter &amp; wish syncs free in real time.' +
      '  </p>' +
      '  <ol class="sync-card__steps">' +
      '    <li>Tap <strong>Sign in with Google</strong> on this phone.</li>' +
      '    <li>Open the same link on the second phone and sign in with the <strong>same Gmail</strong>.</li>' +
      '  </ol>' +
      (user
        ? '  <div class="sync-card__email">' + escapeHtml(user.email || user.displayName || 'Signed in') + '</div>'
        : '') +
      '  <p style="font-size:0.8rem; color:' + (status === 'error' ? 'var(--accent)' : 'var(--ink-muted)') + '; margin:0.75rem 0 1rem;">' +
      escapeHtml(statusText) +
      '  </p>' +
      '  <div style="display:flex; flex-wrap:wrap; gap:0.6rem;">' +
      (!user
        ? '    <button type="button" class="btn btn--primary btn--small" id="sync-signin-btn">Sign in with Google</button>'
        : '    <button type="button" class="btn btn--primary btn--small" id="sync-now-btn">Sync Now</button>' +
          '    <button type="button" class="btn btn--ghost btn--small" id="sync-signout-btn">Sign Out</button>') +
      '  </div>' +
      '  <a href="' + currentUrl + '" target="_blank" rel="noopener" class="btn btn--ghost btn--small" id="sync-open-browser"' +
      (showFallback ? ' style="margin-top:0.85rem; display:inline-flex;"' : ' hidden') + '>' +
      'Open in Browser to Sign In</a>' +
      '</div>'
    );
  }

  function renderEditorBackup() {
    var armed = state.confirmResetArmed;
    return (
      '<div class="editor-card">' +
      '  <div class="editor-card__head"><strong>Export &amp; Import</strong></div>' +
      '  <p style="font-size:0.85rem; color:var(--ink-soft); margin-bottom:1rem;">Download a JSON backup of every edit, memory, and uploaded photo, or restore one later on any device.</p>' +
      '  <div style="display:flex; flex-wrap:wrap; gap:0.6rem;">' +
      '    <button type="button" class="btn btn--primary btn--small" id="ed-export-btn">Export JSON backup</button>' +
      '    <label class="editor-upload-btn">Import JSON backup' +
      '      <input type="file" accept="application/json,.json" class="sr-only" id="ed-import-input">' +
      '    </label>' +
      '  </div>' +
      '</div>' +
      '<div class="editor-card">' +
      '  <div class="editor-card__head"><strong>Opening Experience</strong></div>' +
      '  <p style="font-size:0.85rem; color:var(--ink-soft); margin-bottom:1rem;">Close the studio and re-open the wax-sealed envelope reveal.</p>' +
      '  <button type="button" class="btn btn--ghost btn--small" id="ed-replay-intro-btn">Replay Opening Envelope</button>' +
      '</div>' +
      '<div class="editor-card">' +
      '  <div class="editor-card__head"><strong>Restore Defaults</strong></div>' +
      '  <p style="font-size:0.85rem; color:var(--ink-soft); margin-bottom:1rem;">Clears your saved customizations in this browser and restores the original 2026 Wrapped copy.</p>' +
      '  <button type="button" class="btn btn--ghost btn--small" id="ed-reset-btn"' +
      (armed ? ' style="border-color:var(--accent); color:var(--accent);"' : '') + '>' +
      (armed ? 'Click again to reset everything' : 'Reset to defaults') +
      '  </button>' +
      '</div>'
    );
  }

  function renderEditorBody() {
    var body = $('drawer-body');
    if (!body) return;
    if (state.activeEditorTab === 'basics') {
      body.innerHTML = renderEditorBasics();
    } else if (state.activeEditorTab === 'chapters') {
      body.innerHTML = renderEditorChapters();
    } else if (state.activeEditorTab === 'memories') {
      body.innerHTML = renderEditorMemories();
    } else if (state.activeEditorTab === 'letter') {
      body.innerHTML = renderEditorLetterAndTraits();
    } else if (state.activeEditorTab === 'sync') {
      body.innerHTML = renderEditorSync();
    } else {
      body.innerHTML = renderEditorBackup();
    }
  }

  function handlePhotoUpload(file, onSuccess) {
    var api = getDataApi();
    if (!file) return;
    if (!api || typeof api.fileToCompressedDataUrl !== 'function') {
      showToast('Photo compression helper is unavailable.');
      return;
    }
    showToast('Compressing photo…');
    api
      .fileToCompressedDataUrl(file, 1200, 0.82)
      .then(function (dataUrl) {
        onSuccess(dataUrl);
      })
      .catch(function (err) {
        showToast((err && err.message) || 'Could not process this image.');
      });
  }

  /* -------------------- Scroll Spy -------------------- */

  function initScrollSpy() {
    var ids = ['chapters', 'memories', 'soundtrack', 'letter', 'wishes'];
    var sections = ids.map($).filter(Boolean);
    if (!sections.length) return;

    var navLinks = document.querySelectorAll('[data-nav]');
    var ticking = false;

    function updateSpy() {
      ticking = false;
      var triggerY = Math.round(window.innerHeight * 0.36);
      var firstTop = sections[0].getBoundingClientRect().top;
      var activeId = '';

      if (firstTop <= triggerY) {
        for (var i = 0; i < sections.length; i++) {
          var rect = sections[i].getBoundingClientRect();
          if (rect.top <= triggerY && rect.bottom > 100) {
            activeId = sections[i].id;
          }
        }
      }

      navLinks.forEach(function (link) {
        link.classList.toggle('is-active', activeId !== '' && link.getAttribute('data-nav') === activeId);
      });
    }

    function onScroll() {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(updateSpy);
      }
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    updateSpy();

    var homeLink = document.querySelector('.brand-mark[href="#top"]');
    if (homeLink) {
      homeLink.addEventListener('click', function () {
        navLinks.forEach(function (link) { link.classList.remove('is-active'); });
      });
    }
  }

  /* -------------------- Event Binding -------------------- */

  function bindEvents() {
    var themeBtn = $('theme-toggle-btn');
    if (themeBtn) themeBtn.addEventListener('click', toggleTheme);

    var headerAudioBtn = $('header-audio-btn');
    if (headerAudioBtn) headerAudioBtn.addEventListener('click', toggleAudio);
    var storySoundBtn = $('story-sound-btn');
    if (storySoundBtn) storySoundBtn.addEventListener('click', toggleAudio);

    var modeScrollBtn = $('mode-scroll-btn');
    if (modeScrollBtn) modeScrollBtn.addEventListener('click', closeStoryDeck);
    ['mode-deck-btn', 'hero-play-deck-btn', 'footer-play-deck-btn', 'mobile-deck-btn'].forEach(function (id) {
      var btn = $(id);
      if (btn) btn.addEventListener('click', function () { openStoryDeck(0); });
    });

    var sealBtn = $('wax-seal-btn');
    if (sealBtn) sealBtn.addEventListener('click', openEnvelope);
    var skipBtn = $('intro-skip-btn');
    if (skipBtn) skipBtn.addEventListener('click', skipIntro);
    var replayBtn = $('footer-replay-btn');
    if (replayBtn) replayBtn.addEventListener('click', showIntroEnvelope);

    var seasonTabs = $('season-tabs');
    if (seasonTabs) {
      seasonTabs.addEventListener('click', function (e) {
        var btn = e.target.closest('.season-tab');
        if (!btn) return;
        var idx = parseInt(btn.getAttribute('data-chapter-idx'), 10);
        if (!Number.isFinite(idx) || idx === state.activeChapterIdx) return;
        state.activeChapterIdx = idx;
        seasonTabs.querySelectorAll('.season-tab').forEach(function (t, i) {
          var active = i === idx;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', String(active));
        });
        syncPill('chapters');
        renderChapterCard(idx, true);
      });
    }

    var filterBar = $('memory-filters');
    if (filterBar) {
      filterBar.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-memory-tag]');
        if (!btn) return;
        var nextTag = btn.getAttribute('data-memory-tag') || 'All';
        if (nextTag === state.activeMemoryTag) return;
        state.activeMemoryTag = nextTag;
        renderMemories(true);
      });
    }

    var writeEventBtn = $('write-event-btn');
    if (writeEventBtn) {
      writeEventBtn.addEventListener('click', function () {
        openEntryModal(null);
      });
    }

    ['header-sync-btn', 'mobile-sync-btn'].forEach(function (id) {
      var btn = $(id);
      if (btn) {
        btn.addEventListener('click', function () {
          openEditorDrawer('sync');
        });
      }
    });

    var entryClose = $('entry-modal-close');
    if (entryClose) entryClose.addEventListener('click', closeEntryModal);
    var entryCancel = $('entry-cancel-btn');
    if (entryCancel) entryCancel.addEventListener('click', closeEntryModal);
    var entryBackdrop = $('entry-modal-backdrop');
    if (entryBackdrop) entryBackdrop.addEventListener('click', closeEntryModal);

    var entryForm = $('entry-form');
    if (entryForm) entryForm.addEventListener('submit', handleEntryFormSubmit);

    var entryAuthorPills = $('entry-author-pills');
    if (entryAuthorPills) {
      entryAuthorPills.addEventListener('click', function (e) {
        var pill = e.target.closest('[data-author-value]');
        if (!pill) return;
        setEntryAuthor(pill.getAttribute('data-author-value'));
      });
    }

    var entryPhotoFile = $('entry-photo-file');
    if (entryPhotoFile) {
      entryPhotoFile.addEventListener('change', function () {
        var file = entryPhotoFile.files && entryPhotoFile.files[0];
        if (file) handleEntryPhotoChange(file);
      });
    }
    var entryPhotoClear = $('entry-photo-clear');
    if (entryPhotoClear) entryPhotoClear.addEventListener('click', clearEntryPhoto);

    var polaroidGrid = $('polaroid-grid');
    if (polaroidGrid) {
      polaroidGrid.addEventListener('click', function (e) {
        var editBtn = e.target.closest('[data-polaroid-edit]');
        if (editBtn) {
          e.stopPropagation();
          var editIdx = parseInt(editBtn.getAttribute('data-polaroid-edit'), 10);
          var entry = state.filteredMemories[editIdx];
          if (entry) openEntryModal(entry);
          return;
        }
        var delBtn = e.target.closest('[data-polaroid-delete]');
        if (delBtn) {
          e.stopPropagation();
          state.confirmPolaroidDeleteId = delBtn.getAttribute('data-polaroid-delete');
          renderMemories(true);
          return;
        }
        var cancelConfirm = e.target.closest('[data-confirm-cancel]');
        if (cancelConfirm) {
          e.stopPropagation();
          state.confirmPolaroidDeleteId = null;
          renderMemories(true);
          return;
        }
        var confirmDel = e.target.closest('[data-confirm-delete]');
        if (confirmDel) {
          e.stopPropagation();
          deleteDiaryEntryById(confirmDel.getAttribute('data-confirm-delete'));
          return;
        }
        if (e.target.closest('.polaroid__confirm, .polaroid__actions')) {
          e.stopPropagation();
          return;
        }
        var card = e.target.closest('[data-memory-idx]');
        if (!card) return;
        openLightbox(parseInt(card.getAttribute('data-memory-idx'), 10));
      });
      polaroidGrid.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (e.target.closest('button')) return;
        var card = e.target.closest('[data-memory-idx]');
        if (!card) return;
        e.preventDefault();
        openLightbox(parseInt(card.getAttribute('data-memory-idx'), 10));
      });
    }

    var lbClose = $('lightbox-close-btn');
    if (lbClose) lbClose.addEventListener('click', closeLightbox);
    var lbBackdrop = $('lightbox-backdrop');
    if (lbBackdrop) lbBackdrop.addEventListener('click', closeLightbox);
    var lbPrev = $('lightbox-prev-btn');
    if (lbPrev) lbPrev.addEventListener('click', function () { stepLightbox(-1); });
    var lbNext = $('lightbox-next-btn');
    if (lbNext) lbNext.addEventListener('click', function () { stepLightbox(1); });

    var lbEditBtn = $('lightbox-edit-btn');
    if (lbEditBtn) {
      lbEditBtn.addEventListener('click', function () {
        var mem = state.filteredMemories[state.lightboxIdx];
        if (!mem) return;
        closeLightbox();
        openEntryModal(mem);
      });
    }
    var lbDeleteBtn = $('lightbox-delete-btn');
    if (lbDeleteBtn) {
      lbDeleteBtn.addEventListener('click', function () {
        state.lightboxDeleteArmed = true;
        syncLightboxDeleteConfirm();
      });
    }
    var lbDeleteCancel = $('lightbox-delete-cancel');
    if (lbDeleteCancel) {
      lbDeleteCancel.addEventListener('click', function () {
        state.lightboxDeleteArmed = false;
        syncLightboxDeleteConfirm();
      });
    }
    var lbDeleteYes = $('lightbox-delete-yes');
    if (lbDeleteYes) {
      lbDeleteYes.addEventListener('click', function () {
        var mem = state.filteredMemories[state.lightboxIdx];
        if (mem && mem.id) {
          deleteDiaryEntryById(mem.id);
        }
      });
    }

    var lb = $('lightbox');
    if (lb) {
      var lbTouchX = null;
      lb.addEventListener('touchstart', function (e) {
        lbTouchX = e.touches && e.touches[0] ? e.touches[0].clientX : null;
      }, { passive: true });
      lb.addEventListener('touchend', function (e) {
        if (lbTouchX === null) return;
        var endX = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : lbTouchX;
        var dx = endX - lbTouchX;
        if (Math.abs(dx) > 48) stepLightbox(dx < 0 ? 1 : -1);
        lbTouchX = null;
      }, { passive: true });
    }

    var tracklist = $('tracklist');
    if (tracklist) {
      tracklist.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-track-idx]');
        if (!btn) return;
        var idx = parseInt(btn.getAttribute('data-track-idx'), 10);
        if (idx === state.audioTrackIdx && state.audioPlaying) {
          toggleAudio();
        } else {
          playTrackAt(idx);
        }
      });
    }
    var playBtn = $('player-play-btn');
    if (playBtn) playBtn.addEventListener('click', toggleAudio);
    var prevTrackBtn = $('player-prev-btn');
    if (prevTrackBtn) prevTrackBtn.addEventListener('click', function () { playTrackAt(state.audioTrackIdx - 1); });
    var nextTrackBtn = $('player-next-btn');
    if (nextTrackBtn) nextTrackBtn.addEventListener('click', function () { playTrackAt(state.audioTrackIdx + 1); });

    var volSlider = $('volume-slider');
    if (volSlider) {
      volSlider.addEventListener('input', function () {
        var v = clamp(parseFloat(volSlider.value) || 0, 0, 1);
        state.audioVolume = v;
        var fx = getEffects();
        if (fx && fx.audio && typeof fx.audio.setVolume === 'function') {
          fx.audio.setVolume(v);
        }
      });
    }

    var traitsGrid = $('traits-grid');
    if (traitsGrid) {
      traitsGrid.addEventListener('click', function (e) {
        var card = e.target.closest('.flip-card');
        if (!card) return;
        var flipped = card.classList.toggle('is-flipped');
        card.setAttribute('aria-pressed', String(flipped));
      });
      traitsGrid.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var card = e.target.closest('.flip-card');
        if (!card) return;
        e.preventDefault();
        var flipped = card.classList.toggle('is-flipped');
        card.setAttribute('aria-pressed', String(flipped));
      });
    }

    var unfoldBtn = $('letter-unfold-btn');
    if (unfoldBtn) {
      unfoldBtn.addEventListener('click', function () {
        state.letterOpen = true;
        renderLetter();
        triggerCelebrationAt(unfoldBtn);
      });
    }
    var refoldBtn = $('letter-refold-btn');
    if (refoldBtn) {
      refoldBtn.addEventListener('click', function () {
        state.letterOpen = false;
        renderLetter();
      });
    }

    var sky = $('constellation-sky');
    var wishInput = $('wish-input');
    if (sky) {
      sky.addEventListener('click', function (e) {
        var star = e.target.closest('.wish-star');
        sky.querySelectorAll('.wish-star.is-active').forEach(function (el) {
          if (el !== star) el.classList.remove('is-active');
        });
        if (star) star.classList.toggle('is-active');
      });
      sky.addEventListener('dblclick', function (e) {
        if (e.target.closest('.wish-star')) return;
        var rect = sky.getBoundingClientRect();
        var x = clamp(Math.round(((e.clientX - rect.left) / rect.width) * 100), 10, 90);
        var y = clamp(Math.round(((e.clientY - rect.top) / rect.height) * 100), 15, 82);
        state.pendingWishCoords = { x: x, y: y };
        showToast('Star spot chosen — write your wish below.');
        if (wishInput) wishInput.focus();
      });
    }

    var wishForm = $('wish-form');
    if (wishForm) {
      wishForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var text = wishInput ? wishInput.value.trim() : '';
        if (!text) return;
        var toneEl = $('wish-tone-select');
        var tone = toneEl ? toneEl.value : 'gold';
        var coords = state.pendingWishCoords || findOpenStarSpot(state.data.wishes || []);
        state.pendingWishCoords = null;

        if (!Array.isArray(state.data.wishes)) state.data.wishes = [];
        state.data.wishes.push({
          id: uid('wish'),
          text: text,
          x: coords.x,
          y: coords.y,
          tone: tone
        });
        if (wishInput) wishInput.value = '';
        saveData(false);
        syncProfileDebounced();
        renderWishes();
        showToast('A new star was planted for 2027.');
      });
    }

    var storyClose = $('story-close-btn');
    if (storyClose) storyClose.addEventListener('click', closeStoryDeck);
    var storyBackdrop = $('story-deck-backdrop');
    if (storyBackdrop) storyBackdrop.addEventListener('click', closeStoryDeck);
    var storyPause = $('story-pause-btn');
    if (storyPause) storyPause.addEventListener('click', toggleStoryPause);
    var storyPrev = $('story-prev-btn');
    if (storyPrev) storyPrev.addEventListener('click', function () { goToStorySlide(state.storyIdx - 1); });
    var storyNext = $('story-next-btn');
    if (storyNext) storyNext.addEventListener('click', function () { goToStorySlide(state.storyIdx + 1); });
    var tapPrev = $('story-tap-prev');
    if (tapPrev) {
      tapPrev.addEventListener('click', function (e) {
        e.stopPropagation();
        goToStorySlide(state.storyIdx - 1);
      });
    }
    var tapNext = $('story-tap-next');
    if (tapNext) {
      tapNext.addEventListener('click', function (e) {
        e.stopPropagation();
        goToStorySlide(state.storyIdx + 1);
      });
    }

    var deckFrame = $('story-deck-frame');
    if (deckFrame) {
      deckFrame.addEventListener('click', function (e) {
        if (e.target.closest('button, a, input, select, textarea, .story-deck__top, .story-finale-actions')) {
          return;
        }
        var rect = deckFrame.getBoundingClientRect();
        var relX = (e.clientX - rect.left) / rect.width;
        if (relX < 0.34) {
          goToStorySlide(state.storyIdx - 1);
        } else if (relX > 0.66) {
          goToStorySlide(state.storyIdx + 1);
        }
      });

      var sx = null;
      deckFrame.addEventListener('touchstart', function (e) {
        sx = e.touches && e.touches[0] ? e.touches[0].clientX : null;
      }, { passive: true });
      deckFrame.addEventListener('touchend', function (e) {
        if (sx === null) return;
        var ex = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : sx;
        var dx = ex - sx;
        if (Math.abs(dx) > 52) goToStorySlide(state.storyIdx + (dx < 0 ? 1 : -1));
        sx = null;
      }, { passive: true });
    }

    ['open-editor-btn', 'footer-edit-btn', 'mobile-edit-btn'].forEach(function (id) {
      var btn = $(id);
      if (btn) btn.addEventListener('click', function () { openEditorDrawer(); });
    });
    ['drawer-close-btn', 'drawer-backdrop', 'drawer-done-btn'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('click', closeEditorDrawer);
    });

    document.querySelectorAll('.drawer__tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        state.activeEditorTab = tab.getAttribute('data-editor-tab') || 'basics';
        state.confirmResetArmed = false;
        state.confirmDeleteMap = {};
        updateEditorTabButtons();
        renderEditorBody();
      });
    });

    var drawerBody = $('drawer-body');
    if (drawerBody) {
      drawerBody.addEventListener('input', function (e) {
        var el = e.target;
        if (el.hasAttribute('data-meta-key')) {
          state.data.meta[el.getAttribute('data-meta-key')] = el.value;
          renderMeta();
          saveData(true);
          syncProfileDebounced();
        } else if (el.hasAttribute('data-stat-idx')) {
          var sIdx = parseInt(el.getAttribute('data-stat-idx'), 10);
          var sKey = el.getAttribute('data-stat-key');
          if (state.data.stats[sIdx]) {
            state.data.stats[sIdx][sKey] = sKey === 'value' ? Math.max(0, Number(el.value) || 0) : el.value;
            renderStats();
            saveData(true);
            syncProfileDebounced();
          }
        } else if (el.hasAttribute('data-ch-idx')) {
          var cIdx = parseInt(el.getAttribute('data-ch-idx'), 10);
          var cKey = el.getAttribute('data-ch-key');
          if (state.data.chapters[cIdx]) {
            state.data.chapters[cIdx][cKey] = el.value;
            renderChapters();
            saveData(true);
            syncProfileDebounced();
          }
        } else if (el.hasAttribute('data-mem-idx')) {
          var mIdx = parseInt(el.getAttribute('data-mem-idx'), 10);
          var mKey = el.getAttribute('data-mem-key');
          if (state.data.memories[mIdx]) {
            state.data.memories[mIdx][mKey] = el.value;
            state.data.memories[mIdx].updatedAt = Date.now();
            renderMemories();
            saveData(true);
            syncEntryDebounced(state.data.memories[mIdx]);
          }
        } else if (el.hasAttribute('data-letter-key')) {
          state.data.letter[el.getAttribute('data-letter-key')] = el.value;
          renderLetter();
          saveData(true);
          syncProfileDebounced();
        } else if (el.hasAttribute('data-letter-para')) {
          var pIdx = parseInt(el.getAttribute('data-letter-para'), 10);
          state.data.letter.paragraphs[pIdx] = el.value;
          renderLetter();
          saveData(true);
          syncProfileDebounced();
        } else if (el.hasAttribute('data-trait-idx')) {
          var tIdx = parseInt(el.getAttribute('data-trait-idx'), 10);
          var tKey = el.getAttribute('data-trait-key');
          if (state.data.traits[tIdx]) {
            state.data.traits[tIdx][tKey] = el.value;
            renderTraits();
            saveData(true);
            syncProfileDebounced();
          }
        } else if (el.hasAttribute('data-wish-edit-idx')) {
          var wIdx = parseInt(el.getAttribute('data-wish-edit-idx'), 10);
          if (state.data.wishes[wIdx]) {
            state.data.wishes[wIdx].text = el.value;
            renderWishes();
            saveData(true);
            syncProfileDebounced();
          }
        }
      });

      drawerBody.addEventListener('change', function (e) {
        var el = e.target;
        if (el.hasAttribute('data-meta-key')) {
          state.data.meta[el.getAttribute('data-meta-key')] = el.value;
          renderMeta();
          saveData(true);
          syncProfileDebounced();
        } else if (el.hasAttribute('data-upload-mem')) {
          var mIdx = parseInt(el.getAttribute('data-upload-mem'), 10);
          var file = el.files && el.files[0];
          handlePhotoUpload(file, function (dataUrl) {
            if (!state.data.memories[mIdx]) return;
            var prev = state.data.memories[mIdx].image;
            state.data.memories[mIdx].image = dataUrl;
            state.data.memories[mIdx].updatedAt = Date.now();
            var res = saveData(false);
            if (!res.ok) {
              state.data.memories[mIdx].image = prev;
            } else {
              renderMemories();
              renderEditorBody();
              syncEntryIfSignedIn(state.data.memories[mIdx]);
              showToast('Photo updated.');
            }
          });
        } else if (el.hasAttribute('data-upload-chapter')) {
          var cIdx = parseInt(el.getAttribute('data-upload-chapter'), 10);
          var cFile = el.files && el.files[0];
          handlePhotoUpload(cFile, function (dataUrl) {
            if (!state.data.chapters[cIdx]) return;
            var prev = state.data.chapters[cIdx].image;
            state.data.chapters[cIdx].image = dataUrl;
            var res = saveData(false);
            if (!res.ok) {
              state.data.chapters[cIdx].image = prev;
            } else {
              renderChapters();
              renderEditorBody();
              syncProfileDebounced();
              showToast('Chapter photo updated.');
            }
          });
        } else if (el.id === 'ed-import-input') {
          var jFile = el.files && el.files[0];
          if (!jFile) return;
          var reader = new FileReader();
          reader.onload = function () {
            var api = getDataApi();
            if (!api || typeof api.importJson !== 'function') return;
            var res = api.importJson(String(reader.result || ''));
            if (res && res.ok && res.data) {
              state.data = res.data;
              renderAll();
              renderEditorBody();
              showToast('Backup imported successfully.');
            } else {
              showToast((res && res.error) || 'Could not read that backup file.');
            }
          };
          reader.readAsText(jFile);
        }
      });

      drawerBody.addEventListener('click', function (e) {
        var target = e.target;
        if (target.id === 'sync-signin-btn') {
          var dsSignIn = getDiarySync();
          if (!dsSignIn || typeof dsSignIn.signIn !== 'function') {
            showToast('Cloud sync is still loading — try again in a moment.');
            return;
          }
          dsSignIn.signIn().catch(function () {
            updateSyncUI();
          });
        } else if (target.id === 'sync-now-btn') {
          var dsNow = getDiarySync();
          if (!dsNow || !dsNow.getUser || !dsNow.getUser()) return;
          showToast('Syncing diary…');
          Promise.resolve(dsNow.saveProfile && dsNow.saveProfile(state.data))
            .then(function () {
              var mems = state.data.memories || [];
              return Promise.all(mems.map(function (m) {
                return dsNow.upsertEntry ? dsNow.upsertEntry(m) : null;
              }));
            })
            .then(function () {
              showToast('Everything is synced.');
            })
            .catch(function () {
              showToast('Could not finish syncing — check your connection.');
            });
        } else if (target.id === 'sync-signout-btn') {
          var dsOut = getDiarySync();
          if (dsOut && typeof dsOut.signOut === 'function') {
            dsOut.signOut();
            showToast('Signed out — local edits stay safe on this device.');
          }
        } else if (target.id === 'ed-add-chapter-btn') {
          if (!Array.isArray(state.data.chapters)) state.data.chapters = [];
          var nextPart = state.data.chapters.length + 1;
          state.data.chapters.push({
            id: uid('chapter'),
            season: 'Chapter ' + String(nextPart).padStart(2, '0'),
            months: 'Part ' + nextPart,
            title: 'A new chapter of us',
            mood: 'Still writing',
            summary: 'Write this part of our story here.',
            image: 'assets/memory_december.png',
            highlight: '',
            quote: '',
            quoteNote: ''
          });
          state.activeChapterIdx = state.data.chapters.length - 1;
          saveData(false);
          syncProfileDebounced();
          renderChapters();
          renderEditorBody();
          showToast('New story part added.');
        } else if (target.hasAttribute('data-del-ch')) {
          var chIdx = parseInt(target.getAttribute('data-del-ch'), 10);
          var chItem = state.data.chapters[chIdx];
          if (!chItem) return;
          if ((state.data.chapters || []).length <= 1) {
            showToast('Keep at least one chapter in your story.');
            return;
          }
          var chKey = 'ch-' + (chItem.id || chIdx);
          if (!state.confirmDeleteMap[chKey]) {
            state.confirmDeleteMap[chKey] = true;
            renderEditorBody();
            return;
          }
          state.data.chapters.splice(chIdx, 1);
          delete state.confirmDeleteMap[chKey];
          if (state.activeChapterIdx >= state.data.chapters.length) {
            state.activeChapterIdx = Math.max(0, state.data.chapters.length - 1);
          }
          saveData(true);
          syncProfileDebounced();
          renderChapters();
          renderEditorBody();
          showToast('Chapter removed.');
        } else if (target.id === 'ed-add-memory-btn') {
          var newMemNow = Date.now();
          var newMem = {
            id: 'ev_' + newMemNow + '_' + Math.random().toString(36).slice(2, 7),
            title: 'A new favorite moment',
            date: formatShortDate(todayIsoLocal()),
            location: 'Somewhere warm',
            author: 'Us',
            mood: 'Sweet',
            caption: 'One more frame to keep',
            story: 'Write the story behind this moment here.',
            image: 'assets/memory_picnic.png',
            tag: 'Daily',
            tilt: Number((Math.random() * 4 - 2).toFixed(1)),
            sortOrder: -newMemNow,
            createdAt: newMemNow,
            updatedAt: newMemNow
          };
          state.data.memories.unshift(newMem);
          state.activeMemoryTag = 'All';
          saveData(false);
          syncEntryIfSignedIn(newMem);
          renderMemories();
          renderEditorBody();
          showToast('New diary event added.');
        } else if (target.hasAttribute('data-del-mem')) {
          var idx = parseInt(target.getAttribute('data-del-mem'), 10);
          var mem = state.data.memories[idx];
          if (!mem) return;
          var key = 'mem-' + mem.id;
          if (!state.confirmDeleteMap[key]) {
            state.confirmDeleteMap[key] = true;
            renderEditorBody();
            return;
          }
          var deletedMemId = mem.id;
          state.data.memories.splice(idx, 1);
          delete state.confirmDeleteMap[key];
          saveData(true);
          deleteEntryRemoteIfSignedIn(deletedMemId);
          renderMemories();
          renderEditorBody();
          showToast('Event removed.');
        } else if (target.id === 'ed-add-para-btn') {
          if (!Array.isArray(state.data.letter.paragraphs)) state.data.letter.paragraphs = [];
          state.data.letter.paragraphs.push('');
          saveData(true);
          syncProfileDebounced();
          renderLetter();
          renderEditorBody();
        } else if (target.hasAttribute('data-del-para')) {
          var pIdx = parseInt(target.getAttribute('data-del-para'), 10);
          if (state.data.letter.paragraphs.length > 1) {
            state.data.letter.paragraphs.splice(pIdx, 1);
            saveData(true);
            syncProfileDebounced();
            renderLetter();
            renderEditorBody();
          } else {
            showToast('Keep at least one paragraph in your letter.');
          }
        } else if (target.id === 'ed-add-trait-btn') {
          var nextNum = String((state.data.traits || []).length + 1).padStart(2, '0');
          state.data.traits.push({
            id: uid('trait'),
            number: nextNum,
            front: 'Another little thing',
            back: 'Add what makes this moment unforgettable.',
            tag: 'tiny magic'
          });
          saveData(true);
          syncProfileDebounced();
          renderTraits();
          renderEditorBody();
        } else if (target.hasAttribute('data-del-trait')) {
          var tIdx = parseInt(target.getAttribute('data-del-trait'), 10);
          var tr = state.data.traits[tIdx];
          if (!tr) return;
          var tKey = 'tr-' + tr.id;
          if (!state.confirmDeleteMap[tKey]) {
            state.confirmDeleteMap[tKey] = true;
            renderEditorBody();
            return;
          }
          state.data.traits.splice(tIdx, 1);
          delete state.confirmDeleteMap[tKey];
          saveData(true);
          syncProfileDebounced();
          renderTraits();
          renderEditorBody();
        } else if (target.hasAttribute('data-del-wish')) {
          var wIdx = parseInt(target.getAttribute('data-del-wish'), 10);
          state.data.wishes.splice(wIdx, 1);
          saveData(true);
          syncProfileDebounced();
          renderWishes();
          renderEditorBody();
        } else if (target.id === 'ed-export-btn') {
          var api = getDataApi();
          if (api && typeof api.exportJson === 'function') {
            api.exportJson(state.data);
            showToast('Downloaded our-story-2022-2027.json');
          }
        } else if (target.id === 'ed-replay-intro-btn') {
          closeEditorDrawer();
          showIntroEnvelope();
        } else if (target.id === 'ed-reset-btn') {
          if (!state.confirmResetArmed) {
            state.confirmResetArmed = true;
            renderEditorBody();
            return;
          }
          var resetApi = getDataApi();
          if (resetApi && typeof resetApi.reset === 'function') {
            state.data = resetApi.reset();
          }
          state.confirmResetArmed = false;
          state.activeChapterIdx = 0;
          state.activeMemoryTag = 'All';
          renderAll();
          renderEditorBody();
          showToast('Restored our original story.');
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      var isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);

      if (e.key === 'Escape') {
        if (isEntryModalOpen()) {
          closeEntryModal();
        } else if (state.lightboxIdx !== -1) {
          closeLightbox();
        } else if (isDrawerOpen()) {
          closeEditorDrawer();
        } else if (state.storyActive) {
          closeStoryDeck();
        }
        return;
      }

      if (state.lightboxIdx !== -1) {
        if (e.key === 'ArrowLeft') stepLightbox(-1);
        if (e.key === 'ArrowRight') stepLightbox(1);
        return;
      }

      if (state.storyActive && !isTyping) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          goToStorySlide(state.storyIdx - 1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          goToStorySlide(state.storyIdx + 1);
        } else if (e.key === ' ') {
          e.preventDefault();
          toggleStoryPause();
        }
      }
    });
  }

  /* -------------------- Bootstrap -------------------- */

  function syncAllPills() {
    syncPill('mode');
    syncPill('chapters');
    syncPill('filters');
  }

  function initSmoothAnchors() {
    document.addEventListener('click', function (e) {
      var link = e.target.closest('a[href^="#"]');
      if (!link) return;
      var href = link.getAttribute('href');
      if (!href || href === '#') return;
      var target = document.getElementById(href.slice(1));
      if (!target) return;
      e.preventDefault();
      var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    });
  }

  function initEffects() {
    var fx = getEffects();
    if (!fx) return;
    if (typeof fx.initAmbientCanvas === 'function') fx.initAmbientCanvas($('ambient-canvas'));
    if (typeof fx.initScrollProgress === 'function') fx.initScrollProgress($('reading-progress-bar'));
    if (typeof fx.initScrollObserver === 'function') fx.initScrollObserver(document);
    if (typeof fx.initParallax === 'function') fx.initParallax(document);
    if (typeof fx.initTiltCards === 'function') fx.initTiltCards(document);
    if (typeof fx.initGlassSheen === 'function') fx.initGlassSheen(document);

    ensurePill('mode', document.querySelector('.mode-switch'), '.mode-switch__btn');
    ensurePill('chapters', $('season-tabs'), '.season-tab');
    ensurePill('filters', $('memory-filters'), '.filter-chip');

    var pillResizeTick = false;
    window.addEventListener('resize', function () {
      if (pillResizeTick) return;
      pillResizeTick = true;
      requestAnimationFrame(function () {
        pillResizeTick = false;
        syncAllPills();
      });
    }, { passive: true });

    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      document.fonts.ready.then(function () {
        syncAllPills();
      });
    }
  }

  function init() {
    initTheme();
    initIntro();

    var api = getDataApi();
    state.data = api && typeof api.load === 'function' ? api.load() : {};

    renderAll();
    startAnniversaryTicker();
    initEffects();
    initAudio();
    initScrollSpy();
    initSmoothAnchors();
    bindEvents();
    updateSyncUI();
    window.addEventListener('diary-sync-ready', bindDiarySync);
    bindDiarySync();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
