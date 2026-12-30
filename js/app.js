(function (root) {
  'use strict';

  function pickFace() {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      var buf = new Uint8Array(1);
      crypto.getRandomValues(buf);
      return (buf[0] & 1) === 0 ? 'flat' : 'convex';
    }
    return Math.random() < 0.5 ? 'flat' : 'convex';
  }

  function rollMoonBlocks(facePicker) {
    var pick = typeof facePicker === 'function' ? facePicker : pickFace;
    var left = pick();
    var right = pick();
    var outcome = 'sheng';
    if (left === 'flat' && right === 'flat') outcome = 'xiao';
    else if (left === 'convex' && right === 'convex') outcome = 'yin';
    return {
      left: left,
      right: right,
      outcome: outcome
    };
  }

  // Pure confirmation rule engine (also exported for Node unit testing)
  function evaluateThrow(state, outcome) {
    var mode = state && state.confirmMode === 'triple' ? 'triple' : 'single';
    var prevStreak = state && typeof state.streak === 'number' ? state.streak : 0;
    var nextStreak = prevStreak;
    var confirmed = false;
    var wasReset = false;

    if (outcome === 'sheng') {
      nextStreak = prevStreak + 1;
      confirmed = mode === 'single' ? true : nextStreak >= 3;
    } else if (outcome === 'xiao') {
      // 笑杯不重置進度，可重擲
      nextStreak = prevStreak;
      confirmed = false;
    } else if (outcome === 'yin') {
      // 陰杯重置進度
      wasReset = prevStreak > 0;
      nextStreak = 0;
      confirmed = false;
    }

    return {
      streak: nextStreak,
      confirmed: confirmed,
      wasReset: wasReset,
      mustChangeStick: mode === 'triple' && outcome === 'yin',
      outcome: outcome
    };
  }

  // Extract positive integer stick number from values like "第38籤", "38", or "05"
  function extractStickNumber(raw) {
    var match = String(raw == null ? '' : raw).match(/\d+/);
    if (!match) return null;
    var num = parseInt(match[0], 10);
    return !isNaN(num) && num >= 1 ? num : null;
  }

  // Convert 1-99 integer to Chinese numerals (10-19 start with 十 rather than 一十)
  function toChineseStickNumber(num) {
    var n = parseInt(num, 10);
    if (isNaN(n) || n < 1 || n > 99) return '';
    var digits = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
    if (n < 10) return digits[n];
    var tens = Math.floor(n / 10);
    var ones = n % 10;
    if (tens === 1) return '十' + digits[ones];
    return digits[tens] + '十' + digits[ones];
  }

  // Determine external fortune-stick lookup button text & URL by temple name and stick number
  function getFortuneLookupLink(record) {
    var temple = String((record && record.temple) || '').trim();
    var num = extractStickNumber(record && record.stickNumber);

    if (temple === '黃大仙祠' || temple.indexOf('黃大仙') !== -1) {
      return {
        label: '查看官方籤文',
        isOfficial: true,
        url:
          num !== null && num >= 1 && num <= 100
            ? 'https://taonet.siksikyuen.org.hk/StickEnquiry/' + num + '/zh-TW'
            : 'https://taonet.siksikyuen.org.hk/StickEnquiry'
      };
    }

    if (temple === '車公廟' || temple.indexOf('車公廟') !== -1) {
      var chineseNum = num !== null && num >= 1 && num <= 96 ? toChineseStickNumber(num) : '';
      return {
        label: '查看官方籤文',
        isOfficial: true,
        url: chineseNum
          ? encodeURI('https://www.ctc.org.hk/chim/車公籤-第' + chineseNum + '籤/')
          : 'https://www.ctc.org.hk/chim'
      };
    }

    if (temple === '觀音廟' || temple.indexOf('觀音廟') !== -1) {
      return {
        label: '查看官方籤文',
        isOfficial: true,
        url: 'https://www.ctc.org.hk/chim'
      };
    }

    if (num !== null) {
      var query = (temple ? temple + ' ' : '') + '第' + num + '籤 解籤';
      return {
        label: '網上搜尋此籤',
        isOfficial: false,
        url: 'https://www.google.com/search?q=' + encodeURIComponent(query)
      };
    }

    return null;
  }

  var Logic = {
    rollMoonBlocks: rollMoonBlocks,
    evaluateThrow: evaluateThrow,
    extractStickNumber: extractStickNumber,
    toChineseStickNumber: toChineseStickNumber,
    getFortuneLookupLink: getFortuneLookupLink
  };

  root.KauCim = root.KauCim || {};
  root.KauCim.Logic = Logic;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Logic;
    return;
  }

  // ---- Browser App Controller ----
  var Lunar = root.KauCim.Lunar;
  var AudioFX = root.KauCim.Audio;
  var Storage = root.KauCim.Storage;
  var Blocks = root.KauCim.Blocks;

  var settings = Storage.loadSettings();
  var records = Storage.loadRecords();

  var appState = {
    activeTab: 'divine',
    selectedCategory: '',
    streak: 0,
    throwing: false,
    phase: 'idle', // 'idle' | 'throwing' | 'sheng_progress' | 'confirmed' | 'xiao' | 'yin' | 'saved'
    lastFaces: null,
    lastWasReset: false,
    failedStickNumber: '',
    lastSavedSummary: '',
    filterTemple: '',
    filterCategory: '',
    pendingDeleteId: null
  };

  var stage = null;
  var toastTimer = null;
  var shakeListenerBound = false;
  var lastShakeAt = 0;
  var noteSaveTimers = {};

  var el = {};

  function cacheElements() {
    el.headerLunarToday = document.getElementById('header-lunar-today');
    el.divineQuickSettings = document.getElementById('divine-quick-settings');
    el.templeSelectorBtn = document.getElementById('temple-selector-btn');
    el.currentTempleName = document.getElementById('current-temple-name');
    el.modeSingleBtn = document.getElementById('mode-single-btn');
    el.modeTripleBtn = document.getElementById('mode-triple-btn');
    el.shakeToggleBtn = document.getElementById('shake-toggle-btn');
    el.muteToggleBtn = document.getElementById('mute-toggle-btn');
    el.muteToggleLabel = document.getElementById('mute-toggle-label');

    el.viewDivine = document.getElementById('view-divine');
    el.viewRecords = document.getElementById('view-records');
    el.tabDivine = document.getElementById('tab-divine');
    el.tabRecords = document.getElementById('tab-records');
    el.recordsBadge = document.getElementById('records-badge');

    el.stickNumberInput = document.getElementById('stick-number-input');
    el.clearStickBtn = document.getElementById('clear-stick-btn');
    el.questionInput = document.getElementById('question-input');
    el.categoryChips = document.getElementById('category-chips');

    el.tripleProgress = document.getElementById('triple-progress');
    el.tripleProgressCount = document.getElementById('triple-progress-count');
    el.tripleSlots = [
      document.getElementById('triple-slot-1'),
      document.getElementById('triple-slot-2'),
      document.getElementById('triple-slot-3')
    ];

    el.blocksCanvas = document.getElementById('blocks-canvas');
    el.facesCaption = document.getElementById('faces-caption');
    el.faceLeftText = document.getElementById('face-left-text');
    el.faceRightText = document.getElementById('face-right-text');

    el.resultBanner = document.getElementById('result-banner');
    el.resultSeal = document.getElementById('result-seal');
    el.resultTitle = document.getElementById('result-title');
    el.resultDesc = document.getElementById('result-desc');

    el.actionsDefault = document.getElementById('actions-default');
    el.throwBtn = document.getElementById('throw-btn');
    el.throwBtnText = document.getElementById('throw-btn-text');
    el.actionsYin = document.getElementById('actions-yin');
    el.changeStickBtn = document.getElementById('change-stick-btn');
    el.yinRethrowBtn = document.getElementById('yin-rethrow-btn');
    el.actionsConfirmed = document.getElementById('actions-confirmed');
    el.saveRecordBtn = document.getElementById('save-record-btn');
    el.saveRecordBtnText = document.getElementById('save-record-btn-text');
    el.discardThrowBtn = document.getElementById('discard-throw-btn');
    el.actionsSaved = document.getElementById('actions-saved');
    el.nextStickBtn = document.getElementById('next-stick-btn');
    el.gotoRecordsBtn = document.getElementById('goto-records-btn');

    el.filterTemple = document.getElementById('filter-temple');
    el.filterCategories = document.getElementById('filter-categories');
    el.recordsSummary = document.getElementById('records-summary');
    el.recordsList = document.getElementById('records-list');
    el.recordsEmpty = document.getElementById('records-empty');
    el.recordsEmptyTitle = document.getElementById('records-empty-title');
    el.recordsEmptyDesc = document.getElementById('records-empty-desc');
    el.emptyGotoDivineBtn = document.getElementById('empty-goto-divine-btn');

    el.templeSheet = document.getElementById('temple-sheet');
    el.templeSheetClose = document.getElementById('temple-sheet-close');
    el.templePresetList = document.getElementById('temple-preset-list');
    el.templeCustomSection = document.getElementById('temple-custom-section');
    el.templeCustomList = document.getElementById('temple-custom-list');
    el.customTempleForm = document.getElementById('custom-temple-form');
    el.customTempleInput = document.getElementById('custom-temple-input');

    el.confirmDeleteModal = document.getElementById('confirm-delete-modal');
    el.cancelDeleteBtn = document.getElementById('cancel-delete-btn');
    el.confirmDeleteBtn = document.getElementById('confirm-delete-btn');
    el.deleteModalDesc = document.getElementById('delete-modal-desc');

    el.toast = document.getElementById('toast');
  }

  function showToast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toast.hidden = true;
    }, 2400);
  }

  function faceToChinese(face) {
    return face === 'flat' ? '平面' : '凸面';
  }

  function updateHeader() {
    el.headerLunarToday.textContent = Lunar.formatLunarDate(new Date());
    el.currentTempleName.textContent = settings.temple;

    var isSingle = settings.confirmMode === 'single';
    el.modeSingleBtn.classList.toggle('is-active', isSingle);
    el.modeSingleBtn.setAttribute('aria-pressed', String(isSingle));
    el.modeTripleBtn.classList.toggle('is-active', !isSingle);
    el.modeTripleBtn.setAttribute('aria-pressed', String(!isSingle));

    el.muteToggleBtn.setAttribute('aria-pressed', String(settings.muted));
    el.muteToggleBtn.setAttribute(
      'aria-label',
      settings.muted ? '靜音狀態，點擊開啟木杯聲' : '聲音已開啟，點擊靜音'
    );
    el.muteToggleLabel.textContent = settings.muted ? '靜音' : '聲音';

    el.shakeToggleBtn.setAttribute('aria-pressed', String(settings.shakeEnabled));
  }

  function updateRecordsBadge() {
    var count = records.length;
    el.recordsBadge.textContent = count > 99 ? '99+' : String(count);
    el.recordsBadge.hidden = count === 0;
  }

  function renderCategoryChips() {
    el.categoryChips.innerHTML = '';
    for (var i = 0; i < Storage.CATEGORIES.length; i += 1) {
      var cat = Storage.CATEGORIES[i];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip-btn' + (appState.selectedCategory === cat ? ' is-active' : '');
      btn.textContent = cat;
      btn.setAttribute('aria-pressed', String(appState.selectedCategory === cat));
      btn.dataset.category = cat;
      el.categoryChips.appendChild(btn);
    }
  }

  function renderFilterCategories() {
    el.filterCategories.innerHTML = '';
    var items = [''].concat(Storage.CATEGORIES);
    for (var i = 0; i < items.length; i += 1) {
      var cat = items[i];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip-btn' + (appState.filterCategory === cat ? ' is-active' : '');
      btn.textContent = cat || '全部';
      btn.setAttribute('aria-pressed', String(appState.filterCategory === cat));
      btn.dataset.filterCategory = cat;
      el.filterCategories.appendChild(btn);
    }
  }

  function updateTripleProgressUI(flashReset) {
    var isTriple = settings.confirmMode === 'triple';
    el.tripleProgress.hidden = !isTriple;
    if (!isTriple) return;

    var defaultMarks = ['一', '二', '三'];
    var shownCount = Math.min(3, appState.streak);
    el.tripleProgressCount.textContent = shownCount + '/3';
    for (var i = 0; i < 3; i += 1) {
      var slot = el.tripleSlots[i];
      var filled = i < shownCount;
      slot.classList.toggle('is-filled', filled);
      slot.textContent = filled ? '聖' : defaultMarks[i];
      if (flashReset) {
        slot.classList.remove('is-reset-flash');
        // Force reflow to replay subtle reset animation
        void slot.offsetWidth;
        slot.classList.add('is-reset-flash');
      }
    }
  }

  function updateConfirmButtonLabel() {
    var stick = el.stickNumberInput.value.trim();
    var suffix = stick ? '（第 ' + stick + ' 籤）' : '（未填籤號）';
    el.saveRecordBtnText.textContent = '確認並存入籤簿' + suffix;
  }

  function updateDivineStatusUI(flashReset) {
    updateTripleProgressUI(Boolean(flashReset));

    if (appState.lastFaces) {
      el.facesCaption.hidden = false;
      el.faceLeftText.textContent = '左杯：' + faceToChinese(appState.lastFaces.left);
      el.faceRightText.textContent = '右杯：' + faceToChinese(appState.lastFaces.right);
    } else {
      el.facesCaption.hidden = true;
    }

    el.resultBanner.className = 'result-banner';
    el.actionsDefault.hidden = true;
    el.actionsYin.hidden = true;
    el.actionsConfirmed.hidden = true;
    el.actionsSaved.hidden = true;

    switch (appState.phase) {
      case 'throwing':
        el.resultBanner.classList.add('state-idle');
        el.resultSeal.textContent = '擲';
        el.resultTitle.textContent = '擲杯中…';
        el.resultDesc.textContent = '請靜心等候木杯落定。';
        el.actionsDefault.hidden = false;
        el.throwBtn.disabled = true;
        el.throwBtnText.textContent = '擲杯中…';
        break;

      case 'sheng_progress':
        el.resultBanner.classList.add('state-sheng');
        el.resultSeal.textContent = '聖';
        el.resultTitle.textContent = '第 ' + appState.streak + ' 聖杯（一平一凸）';
        el.resultDesc.textContent = '仲差 ' + (3 - appState.streak) + ' 個聖杯，請保持專心繼續擲杯。';
        el.actionsDefault.hidden = false;
        el.throwBtn.disabled = false;
        el.throwBtnText.textContent = '繼續擲第 ' + (appState.streak + 1) + ' 杯';
        break;

      case 'confirmed':
        el.resultBanner.classList.add('state-sheng');
        el.resultSeal.textContent = '聖';
        el.resultTitle.textContent =
          settings.confirmMode === 'triple' ? '三連聖杯確認！' : '聖杯（一平一凸）';
        el.resultDesc.textContent = '神明應允此籤，可確認並存入籤簿。';
        el.actionsConfirmed.hidden = false;
        updateConfirmButtonLabel();
        break;

      case 'xiao':
        el.resultBanner.classList.add('state-xiao');
        el.resultSeal.textContent = '笑';
        el.resultTitle.textContent = '笑杯（兩平）';
        el.resultDesc.textContent =
          settings.confirmMode === 'triple' && appState.streak > 0
            ? '問題未夠清晰或神明笑而不語，可再問一次（已保留第 ' + appState.streak + ' 聖杯進度）。'
            : '問題未夠清晰或神明笑而不語，可再問一次。';
        el.actionsDefault.hidden = false;
        el.throwBtn.disabled = false;
        el.throwBtnText.textContent = '再擲一次';
        break;

      case 'yin':
        el.resultBanner.classList.add('state-yin');
        el.resultSeal.textContent = '陰';
        el.resultTitle.textContent = '陰杯（兩凸）';
        if (settings.confirmMode === 'triple') {
          el.yinRethrowBtn.hidden = true;
          el.resultDesc.textContent = appState.lastWasReset
            ? '神明示意非此籤，三連進度已重置，請放回重搖並換過支籤號。'
            : '神明示意非此籤，請放回重搖並換過支籤號。';
        } else {
          el.yinRethrowBtn.hidden = false;
          el.resultDesc.textContent = '神明示意非此籤，請放回重搖。';
        }
        el.actionsYin.hidden = false;
        break;

      case 'saved':
        el.resultBanner.classList.add('state-saved');
        el.resultSeal.textContent = '存';
        el.resultTitle.textContent = '已存入籤簿';
        el.resultDesc.textContent = appState.lastSavedSummary;
        el.actionsSaved.hidden = false;
        break;

      default:
        el.resultBanner.classList.add('state-idle');
        el.resultSeal.textContent = '杯';
        el.resultTitle.textContent = '心中默念所求之事及籤號';
        el.resultDesc.textContent =
          settings.confirmMode === 'triple'
            ? '三連聖杯模式：連續擲出三個聖杯即確認，中途陰杯重置。'
            : '準備好就按下方「擲杯」，亦可開啟右上角搖動手機。';
        el.actionsDefault.hidden = false;
        el.throwBtn.disabled = false;
        el.throwBtnText.textContent = '擲杯';
        break;
    }
  }

  function resetCurrentThrow() {
    appState.streak = 0;
    appState.phase = 'idle';
    appState.lastFaces = null;
    appState.lastWasReset = false;
    appState.failedStickNumber = '';
    if (stage) stage.setIdlePose();
    updateDivineStatusUI(false);
  }

  function performThrow() {
    if (appState.throwing || appState.activeTab !== 'divine') return;
    if (appState.phase === 'confirmed') return;
    if (settings.confirmMode === 'triple' && appState.phase === 'yin') return;

    AudioFX.unlock();
    AudioFX.hapticThrow();

    appState.throwing = true;
    appState.phase = 'throwing';
    appState.lastFaces = null;
    updateDivineStatusUI(false);

    var result = rollMoonBlocks();

    if (stage) {
      stage.throwBlocks([result.left, result.right], {
        onBounce: function (blockIndex, strength) {
          AudioFX.playWoodClack(strength, blockIndex === 0 ? 1.0 : 1.13);
          AudioFX.hapticImpact(strength);
        },
        onComplete: function () {
          finishThrow(result);
        }
      });
    } else {
      finishThrow(result);
    }
  }

  function finishThrow(result) {
    appState.throwing = false;
    appState.lastFaces = { left: result.left, right: result.right };

    var next = evaluateThrow(
      { confirmMode: settings.confirmMode, streak: appState.streak },
      result.outcome
    );

    appState.streak = next.streak;
    appState.lastWasReset = next.wasReset;
    appState.failedStickNumber = next.mustChangeStick ? el.stickNumberInput.value.trim() : '';

    if (next.confirmed) {
      appState.phase = 'confirmed';
      AudioFX.playConfirmChime();
      AudioFX.hapticConfirmed();
    } else if (result.outcome === 'sheng') {
      appState.phase = 'sheng_progress';
      AudioFX.hapticImpact(0.7);
    } else if (result.outcome === 'xiao') {
      appState.phase = 'xiao';
    } else {
      appState.phase = 'yin';
      AudioFX.hapticYin();
    }

    updateDivineStatusUI(next.wasReset);
  }

  function handleSaveRecord() {
    if (appState.phase !== 'confirmed') return;

    var now = new Date();
    var stickNumber = el.stickNumberInput.value.trim();
    var question = el.questionInput.value.trim();
    var category = appState.selectedCategory || '其他';

    var record = Storage.addRecord({
      createdAt: now.toISOString(),
      solarDate: Lunar.getLocalDateKey(now),
      solarDateTime: Lunar.formatSolarDateTime(now),
      lunarDate: Lunar.formatLunarDate(now),
      temple: settings.temple,
      stickNumber: stickNumber,
      category: category,
      question: question,
      confirmMode: settings.confirmMode,
      notes: ''
    });

    records = Storage.loadRecords();
    updateRecordsBadge();

    var stickLabel = stickNumber ? '第 ' + stickNumber + ' 籤' : '純問杯';
    appState.lastSavedSummary = record.temple + '・' + stickLabel + '（' + category + '）';
    appState.phase = 'saved';
    appState.streak = 0;

    AudioFX.hapticConfirmed();
    updateDivineStatusUI(false);
    showToast('已存入我的籤簿');
  }

  function handleNextStick() {
    el.stickNumberInput.value = '';
    el.clearStickBtn.hidden = true;
    el.questionInput.value = '';
    resetCurrentThrow();
    el.stickNumberInput.focus();
  }

  function handleChangeStickAfterYin() {
    el.stickNumberInput.value = '';
    el.clearStickBtn.hidden = true;
    resetCurrentThrow();
    el.stickNumberInput.focus();
    showToast('已清空籤號，請放回重搖再問新籤');
  }

  function switchTab(tab) {
    appState.activeTab = tab;
    var isDivine = tab === 'divine';

    el.viewDivine.hidden = !isDivine;
    el.viewDivine.classList.toggle('is-active', isDivine);
    el.viewRecords.hidden = isDivine;
    el.viewRecords.classList.toggle('is-active', !isDivine);

    el.tabDivine.classList.toggle('is-active', isDivine);
    el.tabRecords.classList.toggle('is-active', !isDivine);
    if (isDivine) {
      el.tabDivine.setAttribute('aria-current', 'page');
      el.tabRecords.removeAttribute('aria-current');
      el.divineQuickSettings.hidden = false;
      // Ensure canvas resizes cleanly after returning from hidden tab
      if (stage) {
        requestAnimationFrame(function () {
          stage.resize();
        });
      }
    } else {
      el.tabRecords.setAttribute('aria-current', 'page');
      el.tabDivine.removeAttribute('aria-current');
      el.divineQuickSettings.hidden = true;
      renderRecordsView();
    }
  }

  function renderTempleSheet() {
    el.templePresetList.innerHTML = '';
    for (var i = 0; i < Storage.DEFAULT_TEMPLES.length; i += 1) {
      var name = Storage.DEFAULT_TEMPLES[i];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'temple-option-btn' + (settings.temple === name ? ' is-selected' : '');
      btn.textContent = name;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(settings.temple === name));
      btn.dataset.temple = name;
      el.templePresetList.appendChild(btn);
    }

    var customs = settings.customTemples || [];
    el.templeCustomSection.hidden = customs.length === 0;
    el.templeCustomList.innerHTML = '';
    for (var j = 0; j < customs.length; j += 1) {
      var cname = customs[j];
      var row = document.createElement('div');
      row.className = 'custom-temple-item';

      var selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'temple-option-btn' + (settings.temple === cname ? ' is-selected' : '');
      selectBtn.textContent = cname;
      selectBtn.dataset.temple = cname;

      var removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'temple-remove-btn';
      removeBtn.textContent = '×';
      removeBtn.setAttribute('aria-label', '刪除自訂廟宇「' + cname + '」');
      removeBtn.dataset.removeTemple = cname;

      row.appendChild(selectBtn);
      row.appendChild(removeBtn);
      el.templeCustomList.appendChild(row);
    }
  }

  function openTempleSheet() {
    renderTempleSheet();
    el.templeSheet.hidden = false;
    el.templeSelectorBtn.setAttribute('aria-expanded', 'true');
  }

  function closeTempleSheet() {
    el.templeSheet.hidden = true;
    el.templeSelectorBtn.setAttribute('aria-expanded', 'false');
    el.customTempleInput.value = '';
  }

  function selectTemple(name) {
    settings.temple = name;
    settings = Storage.saveSettings(settings);
    updateHeader();
    closeTempleSheet();
    showToast('已切換為「' + name + '」');
  }

  function toggleMute() {
    settings.muted = !settings.muted;
    AudioFX.setMuted(settings.muted);
    settings = Storage.saveSettings(settings);
    updateHeader();
    if (!settings.muted) {
      AudioFX.playWoodClack(0.55, 1.02);
      showToast('已開啟木杯聲');
    } else {
      showToast('已靜音（保留震動回饋）');
    }
  }

  function bindMotionListener() {
    if (shakeListenerBound) return;
    shakeListenerBound = true;
    window.addEventListener('devicemotion', function (event) {
      if (!settings.shakeEnabled) return;
      if (appState.activeTab !== 'divine') return;
      if (appState.throwing || appState.phase === 'confirmed') return;
      if (settings.confirmMode === 'triple' && appState.phase === 'yin') return;
      if (!el.templeSheet.hidden || !el.confirmDeleteModal.hidden) return;

      var acc = event.accelerationIncludingGravity || event.acceleration;
      if (!acc) return;
      var x = acc.x || 0;
      var y = acc.y || 0;
      var z = acc.z || 0;
      var magnitude = Math.sqrt(x * x + y * y + z * z);

      // Typical rest gravity is ~9.8 m/s^2; firm shake exceeds ~21 m/s^2
      var now = Date.now();
      if (magnitude > 21 && now - lastShakeAt > 1400) {
        lastShakeAt = now;
        performThrow();
      }
    });
  }

  function toggleShake() {
    if (settings.shakeEnabled) {
      settings.shakeEnabled = false;
      settings = Storage.saveSettings(settings);
      updateHeader();
      showToast('已關閉搖動擲杯');
      return;
    }

    if (typeof window.DeviceMotionEvent === 'undefined') {
      showToast('此裝置不支援搖晃偵測');
      return;
    }

    // iOS 13+ requires permission request directly inside user gesture
    if (typeof DeviceMotionEvent.requestPermission === 'function') {
      DeviceMotionEvent.requestPermission()
        .then(function (state) {
          if (state === 'granted') {
            settings.shakeEnabled = true;
            settings = Storage.saveSettings(settings);
            bindMotionListener();
            updateHeader();
            showToast('已開啟搖動擲杯，輕搖手機即可');
          } else {
            showToast('未獲授權使用動態感應器');
          }
        })
        .catch(function () {
          showToast('無法啟用搖晃偵測');
        });
    } else {
      settings.shakeEnabled = true;
      settings = Storage.saveSettings(settings);
      bindMotionListener();
      updateHeader();
      showToast('已開啟搖動擲杯，輕搖手機即可');
    }
  }

  // ---- Records View Rendering ----
  function renderTempleFilterOptions() {
    var seen = {};
    var temples = [];
    for (var i = 0; i < records.length; i += 1) {
      var t = records[i].temple;
      if (t && !seen[t]) {
        seen[t] = true;
        temples.push(t);
      }
    }
    if (appState.filterTemple && !seen[appState.filterTemple]) {
      appState.filterTemple = '';
    }

    el.filterTemple.innerHTML = '';
    var allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = '全部廟宇';
    el.filterTemple.appendChild(allOpt);

    for (var j = 0; j < temples.length; j += 1) {
      var opt = document.createElement('option');
      opt.value = temples[j];
      opt.textContent = temples[j];
      if (temples[j] === appState.filterTemple) opt.selected = true;
      el.filterTemple.appendChild(opt);
    }
  }

  function getFilteredRecords() {
    return records.filter(function (r) {
      if (appState.filterTemple && r.temple !== appState.filterTemple) return false;
      if (appState.filterCategory && r.category !== appState.filterCategory) return false;
      return true;
    });
  }

  function renderRecordsView() {
    records = Storage.loadRecords();
    updateRecordsBadge();
    renderTempleFilterOptions();
    renderFilterCategories();

    var filtered = getFilteredRecords();
    el.recordsSummary.textContent = '共 ' + filtered.length + ' 筆';
    el.recordsList.innerHTML = '';

    if (filtered.length === 0) {
      el.recordsEmpty.hidden = false;
      if (records.length === 0) {
        el.recordsEmptyTitle.textContent = '暫時未有求籤紀錄';
        el.recordsEmptyDesc.textContent = '每次問杯確認聖杯後，紀錄會自動儲存在呢部手機，無需上網亦可查閱。';
        el.emptyGotoDivineBtn.hidden = false;
      } else {
        el.recordsEmptyTitle.textContent = '無符合篩選條件的紀錄';
        el.recordsEmptyDesc.textContent = '試下切換其他廟宇或事項類別。';
        el.emptyGotoDivineBtn.hidden = true;
      }
      return;
    }

    el.recordsEmpty.hidden = true;

    // Group by local solarDate (newest first)
    var groupsMap = {};
    var groupOrder = [];
    for (var i = 0; i < filtered.length; i += 1) {
      var r = filtered[i];
      var key = r.solarDate || Lunar.getLocalDateKey(r.createdAt);
      if (!groupsMap[key]) {
        groupsMap[key] = [];
        groupOrder.push(key);
      }
      groupsMap[key].push(r);
    }
    groupOrder.sort(function (a, b) {
      return a < b ? 1 : (a > b ? -1 : 0);
    });

    for (var g = 0; g < groupOrder.length; g += 1) {
      var dateKey = groupOrder[g];
      var dayRecords = groupsMap[dateKey];
      var dateHeader = Lunar.formatSolarDateHeader(dateKey);
      var lunarDisplay = dayRecords[0].lunarDate || Lunar.formatLunarDate(dayRecords[0].createdAt);

      var groupEl = document.createElement('div');
      groupEl.className = 'day-group';

      var headerEl = document.createElement('div');
      headerEl.className = 'day-group-header';

      var datesWrap = document.createElement('div');
      datesWrap.className = 'day-group-dates';

      var solarSpan = document.createElement('span');
      solarSpan.className = 'day-solar';
      solarSpan.textContent = dateHeader;

      var lunarSpan = document.createElement('span');
      lunarSpan.className = 'day-lunar';
      lunarSpan.textContent = lunarDisplay;

      datesWrap.appendChild(solarSpan);
      datesWrap.appendChild(lunarSpan);

      var copyDayBtn = document.createElement('button');
      copyDayBtn.type = 'button';
      copyDayBtn.className = 'copy-day-btn';
      copyDayBtn.textContent = '複製當日全部';
      copyDayBtn.dataset.copyDay = dateKey;
      (function (dh, ld, dr) {
        copyDayBtn.addEventListener('click', function () {
          var text = Storage.formatDayRecordsText(dh, ld, dr);
          Storage.copyToClipboard(text).then(function (ok) {
            showToast(ok ? '已複製當日 ' + dr.length + ' 筆求籤紀錄' : '複製失敗，請長按手動複製');
          });
        });
      })(dateHeader, lunarDisplay, dayRecords);

      headerEl.appendChild(datesWrap);
      headerEl.appendChild(copyDayBtn);
      groupEl.appendChild(headerEl);

      for (var k = 0; k < dayRecords.length; k += 1) {
        groupEl.appendChild(buildRecordCard(dayRecords[k]));
      }

      el.recordsList.appendChild(groupEl);
    }
  }

  function buildRecordCard(record) {
    var card = document.createElement('article');
    card.className = 'record-card';
    card.dataset.recordId = record.id;

    // Header row
    var head = document.createElement('div');
    head.className = 'record-head';

    var stickBadge = document.createElement('span');
    stickBadge.className = 'record-stick-badge' + (record.stickNumber ? '' : ' is-plain');
    stickBadge.textContent = record.stickNumber ? '第 ' + record.stickNumber + ' 籤' : '純問杯';

    var templeSpan = document.createElement('span');
    templeSpan.className = 'record-temple';
    templeSpan.textContent = record.temple;

    var catPill = document.createElement('span');
    catPill.className = 'record-meta-pill';
    catPill.textContent = record.category || '其他';

    var modePill = document.createElement('span');
    modePill.className = 'record-meta-pill is-gold';
    modePill.textContent = Storage.formatConfirmLabel(record.confirmMode);

    head.appendChild(stickBadge);
    head.appendChild(templeSpan);
    head.appendChild(catPill);
    head.appendChild(modePill);
    card.appendChild(head);

    // Date row
    var timeRow = document.createElement('div');
    timeRow.className = 'record-time-row';
    var solarText = document.createElement('span');
    solarText.textContent = record.solarDateTime || Lunar.formatSolarDateTime(record.createdAt);
    var lunarText = document.createElement('span');
    lunarText.textContent = record.lunarDate || Lunar.formatLunarDate(record.createdAt);
    timeRow.appendChild(solarText);
    timeRow.appendChild(lunarText);
    card.appendChild(timeRow);

    // Question
    if (record.question) {
      var q = document.createElement('p');
      q.className = 'record-question';
      q.textContent = record.question;
      card.appendChild(q);
    }

    // Editable notes
    var notesWrap = document.createElement('div');
    notesWrap.className = 'record-notes-wrap';

    var labelRow = document.createElement('div');
    labelRow.className = 'record-notes-label-row';

    var notesLabel = document.createElement('label');
    notesLabel.className = 'record-notes-label';
    var notesId = 'notes-' + record.id;
    notesLabel.setAttribute('for', notesId);
    notesLabel.textContent = '籤文／解籤筆記';

    var saveStatus = document.createElement('span');
    saveStatus.className = 'record-save-status';
    saveStatus.textContent = '已儲存';

    labelRow.appendChild(notesLabel);
    labelRow.appendChild(saveStatus);

    var textarea = document.createElement('textarea');
    textarea.id = notesId;
    textarea.className = 'record-notes-input';
    textarea.placeholder = '可事後補上籤文吉凶或師傅解籤重點…';
    textarea.value = record.notes || '';

    var flushSave = function () {
      var val = textarea.value;
      if (val !== record.notes) {
        record.notes = val;
        Storage.updateRecordNotes(record.id, val);
        saveStatus.classList.add('is-visible');
        setTimeout(function () {
          saveStatus.classList.remove('is-visible');
        }, 1600);
      }
    };

    textarea.addEventListener('input', function () {
      if (noteSaveTimers[record.id]) clearTimeout(noteSaveTimers[record.id]);
      noteSaveTimers[record.id] = setTimeout(flushSave, 300);
    });
    textarea.addEventListener('blur', function () {
      if (noteSaveTimers[record.id]) {
        clearTimeout(noteSaveTimers[record.id]);
        delete noteSaveTimers[record.id];
      }
      flushSave();
    });

    notesWrap.appendChild(labelRow);
    notesWrap.appendChild(textarea);
    card.appendChild(notesWrap);

    // Card actions
    var actions = document.createElement('div');
    actions.className = 'record-card-actions';

    var lookup = getFortuneLookupLink(record);
    if (lookup) {
      var lookupLink = document.createElement('a');
      lookupLink.className = 'card-action-btn is-lookup' + (lookup.isOfficial ? ' is-official' : ' is-search');
      lookupLink.href = lookup.url;
      lookupLink.target = '_blank';
      lookupLink.rel = 'noopener noreferrer';

      var lookupLabel = document.createElement('span');
      lookupLabel.textContent = lookup.label;
      lookupLink.appendChild(lookupLabel);

      var svgNS = 'http://www.w3.org/2000/svg';
      var icon = document.createElementNS(svgNS, 'svg');
      icon.setAttribute('viewBox', '0 0 16 16');
      icon.setAttribute('width', '13');
      icon.setAttribute('height', '13');
      icon.setAttribute('fill', 'none');
      icon.setAttribute('stroke', 'currentColor');
      icon.setAttribute('stroke-width', '1.6');
      icon.setAttribute('stroke-linecap', 'round');
      icon.setAttribute('stroke-linejoin', 'round');
      icon.setAttribute('aria-hidden', 'true');

      var p1 = document.createElementNS(svgNS, 'path');
      p1.setAttribute('d', 'M9.5 2.5h4v4');
      var p2 = document.createElementNS(svgNS, 'path');
      p2.setAttribute('d', 'M13.5 2.5L7 9');
      var p3 = document.createElementNS(svgNS, 'path');
      p3.setAttribute('d', 'M12 8.5v4a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h4');

      icon.appendChild(p1);
      icon.appendChild(p2);
      icon.appendChild(p3);
      lookupLink.appendChild(icon);

      actions.appendChild(lookupLink);
    }

    var copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'card-action-btn';
    copyBtn.textContent = '複製此籤';
    copyBtn.addEventListener('click', function () {
      var text = Storage.formatSingleRecordText(record);
      Storage.copyToClipboard(text).then(function (ok) {
        showToast(ok ? '已複製此籤文字' : '複製失敗，請長按手動複製');
      });
    });

    var deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'card-action-btn is-danger';
    deleteBtn.textContent = '刪除';
    deleteBtn.addEventListener('click', function () {
      openDeleteModal(record);
    });

    actions.appendChild(copyBtn);
    actions.appendChild(deleteBtn);
    card.appendChild(actions);

    return card;
  }

  function openDeleteModal(record) {
    appState.pendingDeleteId = record.id;
    var label = record.stickNumber ? '「' + record.temple + '・第 ' + record.stickNumber + ' 籤」' : '「' + record.temple + '・純問杯」';
    el.deleteModalDesc.textContent = '即將刪除 ' + label + '，刪除後無法還原。';
    el.confirmDeleteModal.hidden = false;
  }

  function closeDeleteModal() {
    appState.pendingDeleteId = null;
    el.confirmDeleteModal.hidden = true;
  }

  function confirmDelete() {
    if (!appState.pendingDeleteId) return;
    Storage.deleteRecord(appState.pendingDeleteId);
    closeDeleteModal();
    renderRecordsView();
    showToast('已刪除紀錄');
  }

  function bindEvents() {
    // Tabs
    el.tabDivine.addEventListener('click', function () { switchTab('divine'); });
    el.tabRecords.addEventListener('click', function () { switchTab('records'); });
    el.gotoRecordsBtn.addEventListener('click', function () { switchTab('records'); });
    el.emptyGotoDivineBtn.addEventListener('click', function () { switchTab('divine'); });

    // Top controls
    el.templeSelectorBtn.addEventListener('click', openTempleSheet);
    el.templeSheetClose.addEventListener('click', closeTempleSheet);
    el.muteToggleBtn.addEventListener('click', toggleMute);
    el.shakeToggleBtn.addEventListener('click', toggleShake);

    var modeHandler = function (mode) {
      if (settings.confirmMode === mode || appState.throwing) return;
      settings.confirmMode = mode;
      settings = Storage.saveSettings(settings);
      updateHeader();
      resetCurrentThrow();
      showToast(mode === 'triple' ? '已切換為「三連聖杯確認」' : '已切換為「一聖杯確認」');
    };
    el.modeSingleBtn.addEventListener('click', function () { modeHandler('single'); });
    el.modeTripleBtn.addEventListener('click', function () { modeHandler('triple'); });

    // Stick input (numeric-only)
    el.stickNumberInput.addEventListener('input', function () {
      var digits = el.stickNumberInput.value.replace(/\D/g, '').slice(0, 4);
      if (el.stickNumberInput.value !== digits) {
        el.stickNumberInput.value = digits;
      }
      el.clearStickBtn.hidden = !digits;
      if (
        settings.confirmMode === 'triple' &&
        appState.phase === 'yin' &&
        digits !== '' &&
        digits !== appState.failedStickNumber
      ) {
        resetCurrentThrow();
        showToast('已換新籤號，可以重新擲杯');
        return;
      }
      if (appState.phase === 'confirmed') {
        updateConfirmButtonLabel();
      }
    });
    el.clearStickBtn.addEventListener('click', function () {
      el.stickNumberInput.value = '';
      el.clearStickBtn.hidden = true;
      if (appState.phase === 'confirmed') {
        updateConfirmButtonLabel();
      }
      el.stickNumberInput.focus();
    });

    // Category chips
    el.categoryChips.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-category]');
      if (!btn) return;
      var cat = btn.dataset.category;
      appState.selectedCategory = appState.selectedCategory === cat ? '' : cat;
      renderCategoryChips();
    });

    // Throw & result actions
    el.throwBtn.addEventListener('click', performThrow);
    el.yinRethrowBtn.addEventListener('click', performThrow);
    el.changeStickBtn.addEventListener('click', handleChangeStickAfterYin);
    el.saveRecordBtn.addEventListener('click', handleSaveRecord);
    el.discardThrowBtn.addEventListener('click', function () {
      resetCurrentThrow();
      showToast('已重置，可重新擲杯');
    });
    el.nextStickBtn.addEventListener('click', handleNextStick);

    // Records filters
    el.filterTemple.addEventListener('change', function () {
      appState.filterTemple = el.filterTemple.value;
      renderRecordsView();
    });
    el.filterCategories.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-filter-category]');
      if (!btn) return;
      appState.filterCategory = btn.dataset.filterCategory;
      renderRecordsView();
    });

    // Temple bottom sheet interactions
    el.templePresetList.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-temple]');
      if (btn) selectTemple(btn.dataset.temple);
    });
    el.templeCustomList.addEventListener('click', function (e) {
      var rem = e.target.closest('button[data-remove-temple]');
      if (rem) {
        var targetName = rem.dataset.removeTemple;
        settings.customTemples = settings.customTemples.filter(function (t) { return t !== targetName; });
        if (settings.temple === targetName) {
          settings.temple = Storage.DEFAULT_TEMPLES[0];
        }
        settings = Storage.saveSettings(settings);
        updateHeader();
        renderTempleSheet();
        return;
      }
      var sel = e.target.closest('button[data-temple]');
      if (sel) selectTemple(sel.dataset.temple);
    });
    el.customTempleForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = el.customTempleInput.value.trim();
      if (!name) {
        showToast('請輸入廟宇名稱');
        el.customTempleInput.focus();
        return;
      }
      var existsPreset = Storage.DEFAULT_TEMPLES.indexOf(name) !== -1;
      var existsCustom = settings.customTemples.indexOf(name) !== -1;
      if (!existsPreset && !existsCustom) {
        settings.customTemples.unshift(name);
      }
      selectTemple(name);
    });

    // Delete modal
    el.cancelDeleteBtn.addEventListener('click', closeDeleteModal);
    el.confirmDeleteBtn.addEventListener('click', confirmDelete);

    // Close modals on backdrop click
    document.addEventListener('click', function (e) {
      var target = e.target;
      if (target && target.dataset && target.dataset.closeModal) {
        if (target.dataset.closeModal === 'temple-sheet') closeTempleSheet();
        if (target.dataset.closeModal === 'confirm-delete-modal') closeDeleteModal();
      }
    });

    // Close modals with Escape
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!el.templeSheet.hidden) closeTempleSheet();
        if (!el.confirmDeleteModal.hidden) closeDeleteModal();
      }
    });
  }

  function registerServiceWorker() {
    if (
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.protocol === 'http:')
    ) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  function init() {
    cacheElements();
    AudioFX.setMuted(settings.muted);
    if (settings.shakeEnabled) {
      bindMotionListener();
    }

    stage = new Blocks.BlocksStage(el.blocksCanvas);

    updateHeader();
    updateRecordsBadge();
    renderCategoryChips();
    updateDivineStatusUI(false);
    bindEvents();
    registerServiceWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
