(function (root) {
  'use strict';

  var RECORDS_KEY = 'godhelpme_records_v1';
  var SETTINGS_KEY = 'godhelpme_settings_v1';

  var DEFAULT_TEMPLES = ['黃大仙祠', '車公廟', '文武廟', '觀音廟', '天后廟'];
  var CATEGORIES = ['流年', '事業', '財運', '姻緣', '健康', '家宅', '學業', '其他'];

  var DEFAULT_SETTINGS = {
    temple: '黃大仙祠',
    customTemples: [],
    confirmMode: 'single',
    muted: true,
    shakeEnabled: false
  };

  function getLocalStorage() {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch (err) {
      return null;
    }
  }

  function cloneSettings(s) {
    return {
      temple: typeof s.temple === 'string' && s.temple.trim() ? s.temple.trim() : DEFAULT_SETTINGS.temple,
      customTemples: Array.isArray(s.customTemples) ? s.customTemples.filter(Boolean).slice(0, 30) : [],
      confirmMode: s.confirmMode === 'triple' ? 'triple' : 'single',
      muted: typeof s.muted === 'boolean' ? s.muted : true,
      shakeEnabled: Boolean(s.shakeEnabled)
    };
  }

  function loadSettings() {
    var ls = getLocalStorage();
    if (!ls) return cloneSettings(DEFAULT_SETTINGS);
    try {
      var raw = ls.getItem(SETTINGS_KEY);
      if (!raw) return cloneSettings(DEFAULT_SETTINGS);
      var parsed = JSON.parse(raw);
      return cloneSettings(Object.assign({}, DEFAULT_SETTINGS, parsed));
    } catch (err) {
      return cloneSettings(DEFAULT_SETTINGS);
    }
  }

  function saveSettings(settings) {
    var ls = getLocalStorage();
    var clean = cloneSettings(settings);
    if (!ls) return clean;
    try {
      ls.setItem(SETTINGS_KEY, JSON.stringify(clean));
    } catch (err) {
      // Ignore quota / privacy errors safely
    }
    return clean;
  }

  function normalizeRecord(item) {
    if (!item || typeof item !== 'object') return null;
    return {
      id: String(item.id || ''),
      createdAt: String(item.createdAt || new Date().toISOString()),
      solarDate: String(item.solarDate || ''),
      solarDateTime: String(item.solarDateTime || ''),
      lunarDate: String(item.lunarDate || ''),
      temple: String(item.temple || DEFAULT_TEMPLES[0]),
      stickNumber: String(item.stickNumber || ''),
      category: String(item.category || '其他'),
      question: String(item.question || ''),
      confirmMode: item.confirmMode === 'triple' ? 'triple' : 'single',
      notes: String(item.notes || '')
    };
  }

  function loadRecords() {
    var ls = getLocalStorage();
    if (!ls) return [];
    try {
      var raw = ls.getItem(RECORDS_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      var list = [];
      for (var i = 0; i < parsed.length; i += 1) {
        var norm = normalizeRecord(parsed[i]);
        if (norm && norm.id) list.push(norm);
      }
      list.sort(function (a, b) {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      return list;
    } catch (err) {
      return [];
    }
  }

  function saveRecords(records) {
    var ls = getLocalStorage();
    if (!ls) return;
    try {
      ls.setItem(RECORDS_KEY, JSON.stringify(records));
    } catch (err) {
      // Ignore quota errors safely
    }
  }

  function addRecord(record) {
    var records = loadRecords();
    var item = normalizeRecord(record);
    if (!item.id) {
      item.id = 'rec_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    }
    records.unshift(item);
    saveRecords(records);
    return item;
  }

  function updateRecordNotes(id, notes) {
    var records = loadRecords();
    var updated = null;
    for (var i = 0; i < records.length; i += 1) {
      if (records[i].id === id) {
        records[i].notes = String(notes || '');
        updated = records[i];
        break;
      }
    }
    if (updated) {
      saveRecords(records);
    }
    return updated;
  }

  function deleteRecord(id) {
    var records = loadRecords();
    var next = records.filter(function (r) {
      return r.id !== id;
    });
    saveRecords(next);
    return next;
  }

  function formatConfirmLabel(mode) {
    return mode === 'triple' ? '三連聖杯' : '一聖杯';
  }

  function formatSingleRecordText(record) {
    var lines = [];
    var stickText = record.stickNumber ? '第 ' + record.stickNumber + ' 籤' : '純問杯（未填籤號）';
    lines.push('【' + record.temple + '｜' + stickText + '】');
    lines.push('日期：' + record.solarDateTime + (record.lunarDate ? '（' + record.lunarDate + '）' : ''));
    lines.push('事項：' + (record.category || '其他') + '｜確認：' + formatConfirmLabel(record.confirmMode));
    if (record.question) {
      lines.push('問題：' + record.question);
    }
    if (record.notes && record.notes.trim()) {
      lines.push('解籤筆記：' + record.notes.trim());
    }
    return lines.join('\n');
  }

  function formatDayRecordsText(dateHeader, lunarDisplay, records) {
    var lines = [];
    lines.push('══ ' + dateHeader + (lunarDisplay ? '（' + lunarDisplay + '）' : '') + ' 求籤紀錄（共 ' + records.length + ' 筆）══');
    lines.push('');
    for (var i = 0; i < records.length; i += 1) {
      var r = records[i];
      var stickText = r.stickNumber ? '第 ' + r.stickNumber + ' 籤' : '純問杯（未填籤號）';
      lines.push((i + 1) + '. ' + r.temple + '｜' + stickText + '（' + (r.category || '其他') + '・' + formatConfirmLabel(r.confirmMode) + '）');
      if (r.solarDateTime) {
        lines.push('   時間：' + r.solarDateTime);
      }
      if (r.question) {
        lines.push('   問題：' + r.question);
      }
      if (r.notes && r.notes.trim()) {
        lines.push('   解籤筆記：' + r.notes.trim().replace(/\n/g, '\n   '));
      }
      if (i < records.length - 1) {
        lines.push('');
      }
    }
    return lines.join('\n');
  }

  function copyToClipboard(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }).catch(function () {
        return fallbackCopy(text);
      });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    if (typeof document === 'undefined') return false;
    try {
      var textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return Boolean(ok);
    } catch (err) {
      return false;
    }
  }

  var api = {
    RECORDS_KEY: RECORDS_KEY,
    SETTINGS_KEY: SETTINGS_KEY,
    DEFAULT_TEMPLES: DEFAULT_TEMPLES,
    CATEGORIES: CATEGORIES,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    loadRecords: loadRecords,
    addRecord: addRecord,
    updateRecordNotes: updateRecordNotes,
    deleteRecord: deleteRecord,
    formatConfirmLabel: formatConfirmLabel,
    formatSingleRecordText: formatSingleRecordText,
    formatDayRecordsText: formatDayRecordsText,
    copyToClipboard: copyToClipboard
  };

  root.KauCim = root.KauCim || {};
  root.KauCim.Storage = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
