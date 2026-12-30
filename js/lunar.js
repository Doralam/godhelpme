(function (root) {
  'use strict';

  var HEAVENLY_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  var EARTHLY_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  var CHINESE_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  var MONTH_NAMES = {
    1: '正月',
    2: '二月',
    3: '三月',
    4: '四月',
    5: '五月',
    6: '六月',
    7: '七月',
    8: '八月',
    9: '九月',
    10: '十月',
    11: '十一月',
    12: '十二月'
  };

  function pad2(num) {
    return num < 10 ? '0' + num : String(num);
  }

  function getGanZhiFromRelatedYear(relatedYear) {
    var year = parseInt(relatedYear, 10);
    if (isNaN(year)) return '';
    var offset = ((year - 4) % 60 + 60) % 60;
    return HEAVENLY_STEMS[offset % 10] + EARTHLY_BRANCHES[offset % 12];
  }

  function normalizeMonthName(rawMonth) {
    if (!rawMonth) return '';
    var text = String(rawMonth).trim();
    var isLeap = text.indexOf('閏') === 0 || text.indexOf('闰') === 0;
    var core = isLeap ? text.slice(1) : text;

    var numMatch = core.match(/^(\d{1,2})\s*月?$/);
    if (numMatch) {
      var m = parseInt(numMatch[1], 10);
      core = MONTH_NAMES[m] || core;
    } else if (core === '冬月') {
      core = '十一月';
    } else if (core === '臘月' || core === '腊月') {
      core = '十二月';
    } else if (core === '一月') {
      core = '正月';
    }

    return (isLeap ? '閏' : '') + core;
  }

  function formatLunarDay(rawDay) {
    var day = parseInt(String(rawDay).replace(/\D/g, ''), 10);
    if (isNaN(day) || day < 1 || day > 30) {
      return String(rawDay || '');
    }
    if (day === 10) return '初十';
    if (day < 10) return '初' + CHINESE_DIGITS[day];
    if (day < 20) return '十' + CHINESE_DIGITS[day - 10];
    if (day === 20) return '二十';
    if (day < 30) return '廿' + CHINESE_DIGITS[day - 20];
    return '三十';
  }

  function formatLunarDate(dateInput) {
    var date = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(date.getTime())) return '';

    try {
      var formatter = new Intl.DateTimeFormat('zh-HK-u-ca-chinese', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
      var parts = formatter.formatToParts(date);
      var yearName = '';
      var relatedYear = '';
      var month = '';
      var day = '';

      for (var i = 0; i < parts.length; i += 1) {
        var part = parts[i];
        if (part.type === 'yearName') yearName = part.value;
        else if (part.type === 'relatedYear') relatedYear = part.value;
        else if (part.type === 'month') month = part.value;
        else if (part.type === 'day') day = part.value;
      }

      if (!yearName && relatedYear) {
        yearName = getGanZhiFromRelatedYear(relatedYear);
      }
      var monthStr = normalizeMonthName(month);
      var dayStr = formatLunarDay(day);

      if (yearName && monthStr && dayStr) {
        return '農曆' + yearName + '年' + monthStr + dayStr;
      }
      return '農曆' + formatter.format(date);
    } catch (err) {
      return '';
    }
  }

  function getLocalDateKey(dateInput) {
    var date = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(date.getTime())) return '';
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function formatSolarDateHeader(dateKey) {
    var parts = String(dateKey || '').split('-');
    if (parts.length !== 3) return String(dateKey || '');
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    var d = parseInt(parts[2], 10);
    if (isNaN(y) || isNaN(m) || isNaN(d)) return String(dateKey || '');
    return y + '年' + m + '月' + d + '日';
  }

  function formatTimeOnly(dateInput) {
    var date = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(date.getTime())) return '';
    return pad2(date.getHours()) + ':' + pad2(date.getMinutes());
  }

  function formatSolarDateTime(dateInput) {
    var date = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(date.getTime())) return '';
    return (
      date.getFullYear() + '年' +
      (date.getMonth() + 1) + '月' +
      date.getDate() + '日 ' +
      formatTimeOnly(date)
    );
  }

  var api = {
    formatLunarDate: formatLunarDate,
    formatLunarDay: formatLunarDay,
    normalizeMonthName: normalizeMonthName,
    getGanZhiFromRelatedYear: getGanZhiFromRelatedYear,
    getLocalDateKey: getLocalDateKey,
    formatSolarDateHeader: formatSolarDateHeader,
    formatTimeOnly: formatTimeOnly,
    formatSolarDateTime: formatSolarDateTime
  };

  root.KauCim = root.KauCim || {};
  root.KauCim.Lunar = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
