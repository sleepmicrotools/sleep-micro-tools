/* Sleep Micro Tools — Jet Lag Planner (Tool #8)
 *
 * 100% client-side. Nothing typed here leaves the browser.
 * Pure calculation helpers are exposed on globalThis.JetLagCalc for tests.
 *
 * Model (all clock times in minutes from local midnight; offsets in minutes from UTC)
 *   diff        = to − from, wrapped into (−720, +720]  (positive = destination clock ahead → eastbound)
 *   direction   = east (advance: sleep/wake earlier) · west (delay: later) · none (same offset)
 *   shift       = |diff|
 *   pace        = east 60 min/day earlier · west 90 min/day later   (common rules of thumb)
 *   daysNeeded  = ceil(shift / pace)                                  (0 when there is no shift)
 *   preDays     = min(daysBefore, 3)   ·   plan days d = −preDays … +3   (d = 0 is departure day)
 *   For the i-th shown day (i = d + preDays + 1):
 *     applied   = min(shift, i × pace)            (signed: + brings sleep earlier, − later)
 *     d < 0 (before departure, home time):      target bed/wake = usual − signed(applied)
 *     d ≥ 0 (departure day and after, local):   target bed/wake = usual + (diff − signed(applied))
 *   Light windows (2 h each, anchored to that day's target sleep times):
 *     east (advance):  seek [wake, wake + 2 h]   ·  avoid [bed − 2 h, bed]
 *     west (delay):    seek [bed − 2 h, bed]     ·  avoid [wake, wake + 2 h]
 *   Direction 'none' → no shift, no light windows.
 *
 * General wellness reference only — not medical advice. No medicines or supplements are covered.
 */
(function (root) {
  'use strict';

  var DEFAULT_FROM = -300; /* UTC−5 (New York) */
  var DEFAULT_TO = 0; /* UTC+0 (London) */
  var DEFAULT_BED = 23 * 60; /* 23:00 */
  var DEFAULT_WAKE = 7 * 60; /* 07:00 */
  var DEFAULT_DAYS_BEFORE = 3;

  var EAST_PACE = 60; /* minutes of phase advance per day */
  var WEST_PACE = 90; /* minutes of phase delay per day */
  var PRE_DAYS_MAX = 3;
  var POST_DAYS = 3;
  var LIGHT_WINDOW_MIN = 120; /* 2-hour seek / avoid window */
  var DAYS_BEFORE_MIN = 0;
  var DAYS_BEFORE_MAX = 7;
  var OFFSET_MIN = -720; /* UTC−12 */
  var OFFSET_MAX = 840; /* UTC+14 */

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function wrap(min) {
    var n = Math.round(Number(min) || 0);
    return ((n % 1440) + 1440) % 1440;
  }

  function parseTime(value, fallback) {
    var fb = typeof fallback === 'number' && isFinite(fallback) ? wrap(fallback) : DEFAULT_WAKE;
    if (typeof value === 'number' && isFinite(value)) return wrap(value);
    var s = String(value === undefined || value === null ? '' : value).trim();
    var m = /^(\d{1,2}):(\d{1,2})$/.exec(s);
    if (!m) return fb;
    var h = parseInt(m[1], 10);
    var mi = parseInt(m[2], 10);
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return fb;
    return h * 60 + mi;
  }

  function formatTime(min) {
    var n = wrap(min);
    var h = Math.floor(n / 60);
    var m = n % 60;
    return (h < 10 ? '0' + h : String(h)) + ':' + (m < 10 ? '0' + m : String(m));
  }

  function parseOffset(value, fallback) {
    var fb = typeof fallback === 'number' && isFinite(fallback) ? fallback : DEFAULT_TO;
    if (value === undefined || value === null || value === '') return fb;
    var n = typeof value === 'number' ? value : Number(String(value).trim());
    if (!isFinite(n)) return fb;
    n = Math.round(n);
    if (n < OFFSET_MIN || n > OFFSET_MAX) return fb;
    return n;
  }

  function formatOffset(min) {
    var n = Math.round(Number(min) || 0);
    var sign = n < 0 ? '\u2212' : '+';
    var a = Math.abs(n);
    var h = Math.floor(a / 60);
    var m = a % 60;
    return 'UTC' + sign + h + (m ? ':' + (m < 10 ? '0' + m : String(m)) : '');
  }

  /* Durations ------------------------------------------------------------ */

  function formatDurEN(minutes) {
    var n = Math.max(0, Math.round(Number(minutes) || 0));
    var h = Math.floor(n / 60);
    var m = n % 60;
    if (h === 0) return m + ' min';
    if (m === 0) return h + ' h';
    return h + ' h ' + m + ' m';
  }

  function formatDurJA(minutes) {
    var n = Math.max(0, Math.round(Number(minutes) || 0));
    var h = Math.floor(n / 60);
    var m = n % 60;
    if (h === 0) return m + '分';
    if (m === 0) return h + '時間';
    return h + '時間' + m + '分';
  }

  function formatDur(minutes, lang) {
    return lang === 'ja' ? formatDurJA(minutes) : formatDurEN(minutes);
  }

  /* Normalise a raw clock difference (to − from) to the shorter way round. */

  function normaliseDiff(min) {
    var d = Math.round(Number(min) || 0);
    while (d > 720) d -= 1440;
    while (d <= -720) d += 1440;
    return d;
  }

  /* Full evaluation ------------------------------------------------------ */

  function evaluate(inputs) {
    var inp = inputs || {};
    var from = parseOffset(inp.from, DEFAULT_FROM);
    var to = parseOffset(inp.to, DEFAULT_TO);
    var bedMin = parseTime(inp.bed === undefined || inp.bed === null ? '23:00' : inp.bed, DEFAULT_BED);
    var wakeMin = parseTime(inp.wake === undefined || inp.wake === null ? '07:00' : inp.wake, DEFAULT_WAKE);

    var daysRaw = Number(inp.daysBefore);
    if (!isFinite(daysRaw)) daysRaw = DEFAULT_DAYS_BEFORE;
    var daysBefore = clamp(Math.round(daysRaw), DAYS_BEFORE_MIN, DAYS_BEFORE_MAX);
    var preDays = Math.min(daysBefore, PRE_DAYS_MAX);

    var rawDiffMin = to - from;
    var diffMin = normaliseDiff(rawDiffMin);
    var direction = diffMin > 0 ? 'east' : diffMin < 0 ? 'west' : 'none';
    var shiftMin = Math.abs(diffMin);
    var paceMin = direction === 'east' ? EAST_PACE : direction === 'west' ? WEST_PACE : 0;
    var daysNeeded = direction === 'none' ? 0 : Math.ceil(shiftMin / paceMin);
    var sign = direction === 'east' ? 1 : direction === 'west' ? -1 : 0;

    var totalDays = preDays + 1 + POST_DAYS;
    var days = [];
    for (var idx = 1; idx <= totalDays; idx++) {
      var d = idx - 1 - preDays;
      var appliedMin = direction === 'none' ? 0 : Math.min(shiftMin, idx * paceMin);
      var appliedSigned = sign * appliedMin;
      var bed;
      var wake;
      if (d < 0) {
        bed = wrap(bedMin - appliedSigned);
        wake = wrap(wakeMin - appliedSigned);
      } else {
        bed = wrap(bedMin + (diffMin - appliedSigned));
        wake = wrap(wakeMin + (diffMin - appliedSigned));
      }
      var lightSeek = null;
      var lightAvoid = null;
      if (direction === 'east') {
        lightSeek = { start: wrap(wake), end: wrap(wake + LIGHT_WINDOW_MIN) };
        lightAvoid = { start: wrap(bed - LIGHT_WINDOW_MIN), end: wrap(bed) };
      } else if (direction === 'west') {
        lightSeek = { start: wrap(bed - LIGHT_WINDOW_MIN), end: wrap(bed) };
        lightAvoid = { start: wrap(wake), end: wrap(wake + LIGHT_WINDOW_MIN) };
      }
      var remainingMin = direction === 'none' ? 0 : shiftMin - appliedMin;
      days.push({
        d: d,
        index: idx,
        phase: d < 0 ? 'pre' : d === 0 ? 'departure' : 'post',
        isToday: d === -daysBefore,
        appliedMin: appliedMin,
        appliedSignedMin: appliedSigned,
        remainingMin: remainingMin,
        adapted: remainingMin === 0,
        bedMin: bed,
        wakeMin: wake,
        lightSeek: lightSeek,
        lightAvoid: lightAvoid
      });
    }

    var departureDay = null;
    for (var j = 0; j < days.length; j++) {
      if (days[j].d === 0) {
        departureDay = days[j];
        break;
      }
    }

    return {
      fromOffset: from,
      toOffset: to,
      rawDiffMin: rawDiffMin,
      diffMin: diffMin,
      direction: direction,
      shiftMin: shiftMin,
      paceMin: paceMin,
      daysNeeded: daysNeeded,
      daysBefore: daysBefore,
      preDays: preDays,
      bedMin: bedMin,
      wakeMin: wakeMin,
      totalDays: totalDays,
      days: days,
      departureDay: departureDay,
      wrapped: rawDiffMin !== diffMin
    };
  }

  /* Dynamic UI strings (static labels live in the HTML) ------------------- */

  var STR = {
    en: {
      mainEast: function (dur) {
        return 'Eastbound · ' + dur + ' earlier';
      },
      mainWest: function (dur) {
        return 'Westbound · ' + dur + ' later';
      },
      mainNone: 'No time-zone change',
      clockAhead: function (dur) {
        return 'Destination clock ' + dur + ' ahead of home';
      },
      clockBehind: function (dur) {
        return 'Destination clock ' + dur + ' behind home';
      },
      clockSame: 'Destination clock matches home',
      shortWayEast: function (dur) {
        return 'body clock shifts ' + dur + ' earlier the short way';
      },
      shortWayWest: function (dur) {
        return 'body clock shifts ' + dur + ' later the short way';
      },
      paceEast: '1 h / day earlier',
      paceWest: '1.5 h / day later',
      paceNone: '—',
      paceSub: 'typical pace of the body clock',
      paceSubNone: 'no shift to make',
      daysValue: function (n) {
        return n + (n === 1 ? ' day' : ' days');
      },
      daysSub: 'to fully match local time',
      daysSubNone: 'same clock — nothing to adjust',
      dayPre: function (n) {
        return n + (n === 1 ? ' day' : ' days') + ' before';
      },
      dayDeparture: 'Departure day',
      dayPost: function (n) {
        return 'Day +' + n;
      },
      today: 'Today',
      shiftNote: function (dur) {
        return 'Shift ' + dur;
      },
      adaptedNote: 'Fully adjusted',
      seekNote: function (a, b) {
        return 'Seek light ' + a + ' – ' + b;
      },
      avoidNote: function (a, b) {
        return 'Avoid bright light ' + a + ' – ' + b;
      },
      noneNote: 'No light changes needed — keep your usual routine.',
      planTitleText: function (n) {
        return 'Light & sleep schedule · ' + n + ' days';
      },
      daysBeforeText: function (n) {
        return n === 0 ? 'leaving today' : 'leaving in ' + n + (n === 1 ? ' day' : ' days');
      },
      headerEast: function (from, to, dur) {
        return 'Jet lag plan — ' + from + ' → ' + to + ': Eastbound · ' + dur + ' earlier';
      },
      headerWest: function (from, to, dur) {
        return 'Jet lag plan — ' + from + ' → ' + to + ': Westbound · ' + dur + ' later';
      },
      headerNone: function (from, to) {
        return 'Jet lag plan — ' + from + ' → ' + to + ': No time-zone change';
      },
      usualLine: function (bed, wake, when) {
        return 'Usual bedtime ' + bed + ' · wake-up ' + wake + ' · ' + when;
      },
      dayLine: function (label, bed, wake, state, seek, avoid) {
        var out = '• ' + label + ': sleep ' + bed + ' – ' + wake + ' · ' + state;
        if (seek) out += ' · ' + seek;
        if (avoid) out += ' · ' + avoid;
        return out;
      },
      disclaimer: 'General reference only — not medical advice.',
      copied: 'Copied!',
      copyFail: 'Copy failed — select the text below and copy it.',
      seekShort: function (a, b) {
        return 'seek light ' + a + ' – ' + b;
      },
      avoidShort: function (a, b) {
        return 'avoid bright light ' + a + ' – ' + b;
      }
    },
    ja: {
      mainEast: function (dur) {
        return '東行き・' + dur + '早める';
      },
      mainWest: function (dur) {
        return '西行き・' + dur + '遅らせる';
      },
      mainNone: '時差なし',
      clockAhead: function (dur) {
        return '現地の時計は出発地より' + dur + '進んでいる';
      },
      clockBehind: function (dur) {
        return '現地の時計は出発地より' + dur + '遅れている';
      },
      clockSame: '現地の時計は出発地と同じ時刻',
      shortWayEast: function (dur) {
        return '体内時計は短い方向へ' + dur + '早める';
      },
      shortWayWest: function (dur) {
        return '体内時計は短い方向へ' + dur + '遅らせる';
      },
      paceEast: '1日1時間 早める',
      paceWest: '1日1.5時間 遅らせる',
      paceNone: '—',
      paceSub: '体内時計の目安のペース',
      paceSubNone: 'ずれはありません',
      daysValue: function (n) {
        return n + '日';
      },
      daysSub: '現地時間に完全に合わせるまで',
      daysSubNone: '同じ時刻なので調整は不要です',
      dayPre: function (n) {
        return n + '日前';
      },
      dayDeparture: '出発日',
      dayPost: function (n) {
        return n + '日後';
      },
      today: '今日',
      shiftNote: function (dur) {
        return 'ずれ ' + dur;
      },
      adaptedNote: '完了（現地時間に一致）',
      seekNote: function (a, b) {
        return '光を浴びる ' + a + '〜' + b;
      },
      avoidNote: function (a, b) {
        return '光を避ける ' + a + '〜' + b;
      },
      noneNote: '光の工夫は不要です。いつもどおりの生活で大丈夫。',
      planTitleText: function (n) {
        return '光と睡眠のスケジュール・' + n + '日間';
      },
      daysBeforeText: function (n) {
        return n === 0 ? '今日が出発日' : '出発まで' + n + '日';
      },
      headerEast: function (from, to, dur) {
        return '時差ぼけプラン — ' + from + ' → ' + to + '：東行き・' + dur + '早める';
      },
      headerWest: function (from, to, dur) {
        return '時差ぼけプラン — ' + from + ' → ' + to + '：西行き・' + dur + '遅らせる';
      },
      headerNone: function (from, to) {
        return '時差ぼけプラン — ' + from + ' → ' + to + '：時差なし';
      },
      usualLine: function (bed, wake, when) {
        return '普段の就寝 ' + bed + '・起床 ' + wake + '・' + when;
      },
      dayLine: function (label, bed, wake, state, seek, avoid) {
        var out = '・' + label + '：就寝 ' + bed + '〜' + wake + '・' + state;
        if (seek) out += '・' + seek;
        if (avoid) out += '・' + avoid;
        return out;
      },
      disclaimer: '一般的な目安であり、医療アドバイスではありません。',
      copied: 'コピーしました',
      copyFail: 'コピーできませんでした。下のテキストを選んでコピーしてください。',
      seekShort: function (a, b) {
        return '光を浴びる ' + a + '〜' + b;
      },
      avoidShort: function (a, b) {
        return '光を避ける ' + a + '〜' + b;
      }
    }
  };

  function dayLabel(d, lang) {
    var S = STR[lang === 'ja' ? 'ja' : 'en'];
    if (d < 0) return S.dayPre(-d);
    if (d === 0) return S.dayDeparture;
    return S.dayPost(d);
  }

  function mainValue(st, lang) {
    var S = STR[lang === 'ja' ? 'ja' : 'en'];
    var dur = formatDur(st.shiftMin, lang);
    if (st.direction === 'east') return S.mainEast(dur);
    if (st.direction === 'west') return S.mainWest(dur);
    return S.mainNone;
  }

  function mainSub(st, lang) {
    var S = STR[lang === 'ja' ? 'ja' : 'en'];
    var L = lang === 'ja' ? 'ja' : 'en';
    var rawAbs = Math.abs(st.rawDiffMin);
    var rawDur = formatDur(rawAbs, L);
    var line;
    if (st.rawDiffMin > 0) line = S.clockAhead(rawDur);
    else if (st.rawDiffMin < 0) line = S.clockBehind(rawDur);
    else line = S.clockSame;
    if (st.wrapped) {
      var shiftDur = formatDur(st.shiftMin, L);
      line += ' · ' + (st.direction === 'west' ? S.shortWayWest(shiftDur) : S.shortWayEast(shiftDur));
    }
    return line;
  }

  /* Copy / share text ---------------------------------------------------- */

  function formatResultText(st, url, lang) {
    var L = lang === 'ja' ? 'ja' : 'en';
    var S = STR[L];
    var lines = [];
    var from = formatOffset(st.fromOffset);
    var to = formatOffset(st.toOffset);
    var dur = formatDur(st.shiftMin, L);
    var stop = L === 'ja' ? '。' : '.';

    if (st.direction === 'east') lines.push(S.headerEast(from, to, dur) + stop);
    else if (st.direction === 'west') lines.push(S.headerWest(from, to, dur) + stop);
    else lines.push(S.headerNone(from, to) + stop);

    lines.push(S.usualLine(formatTime(st.bedMin), formatTime(st.wakeMin), S.daysBeforeText(st.daysBefore)) + stop);

    for (var i = 0; i < st.days.length; i++) {
      var day = st.days[i];
      var label = dayLabel(day.d, L);
      var state = st.direction === 'none' ? S.noneNote : day.adapted ? S.adaptedNote : S.shiftNote(formatDur(day.appliedMin, L));
      var seek = null;
      var avoid = null;
      if (day.lightSeek && day.lightAvoid) {
        seek = S.seekShort(formatTime(day.lightSeek.start), formatTime(day.lightSeek.end));
        avoid = S.avoidShort(formatTime(day.lightAvoid.start), formatTime(day.lightAvoid.end));
      }
      lines.push(S.dayLine(label, formatTime(day.bedMin), formatTime(day.wakeMin), state, seek, avoid));
    }

    lines.push(S.disclaimer);
    if (url) lines.push(url);
    return lines.join('\n');
  }

  var api = {
    constants: {
      DEFAULT_FROM: DEFAULT_FROM,
      DEFAULT_TO: DEFAULT_TO,
      DEFAULT_BED: DEFAULT_BED,
      DEFAULT_WAKE: DEFAULT_WAKE,
      DEFAULT_DAYS_BEFORE: DEFAULT_DAYS_BEFORE,
      EAST_PACE: EAST_PACE,
      WEST_PACE: WEST_PACE,
      PRE_DAYS_MAX: PRE_DAYS_MAX,
      POST_DAYS: POST_DAYS,
      LIGHT_WINDOW_MIN: LIGHT_WINDOW_MIN,
      DAYS_BEFORE_MIN: DAYS_BEFORE_MIN,
      DAYS_BEFORE_MAX: DAYS_BEFORE_MAX,
      OFFSET_MIN: OFFSET_MIN,
      OFFSET_MAX: OFFSET_MAX
    },
    clamp: clamp,
    wrap: wrap,
    parseTime: parseTime,
    formatTime: formatTime,
    parseOffset: parseOffset,
    formatOffset: formatOffset,
    formatDurEN: formatDurEN,
    formatDurJA: formatDurJA,
    formatDur: formatDur,
    normaliseDiff: normaliseDiff,
    evaluate: evaluate,
    dayLabel: dayLabel,
    mainValue: mainValue,
    mainSub: mainSub,
    formatResultText: formatResultText,
    STR: STR
  };

  root.JetLagCalc = api;

  /* One-tap share loop (2026-12-28): X intent = result text + attributed tool URL */
  function withShareUtm(url) {
    return url + (url.indexOf('?') === -1 ? '?' : '&') + 'utm_source=x_share&utm_medium=tool_share';
  }
  function shareIntentUrl(text, url) {
    return 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url);
  }

  /* ---------- DOM glue (skipped when the file is loaded outside a browser) ---------- */

  function initDom() {
    var doc = document;
    var htmlLang = (doc.documentElement.getAttribute('lang') || 'en').toLowerCase();
    var lang = htmlLang.indexOf('ja') === 0 ? 'ja' : 'en';
    var S = STR[lang];

    function el(id) {
      return doc.getElementById(id);
    }

    var inputs = {
      from: el('from-tz'),
      to: el('to-tz'),
      bed: el('bed-time'),
      wake: el('wake-time'),
      days: el('days-before')
    };
    var out = {
      dirLabel: el('dir-label'),
      dirValue: el('dir-value'),
      dirSub: el('dir-sub'),
      paceValue: el('pace-value'),
      paceSub: el('pace-sub'),
      daysValue: el('days-value'),
      daysSub: el('days-sub'),
      bedValue: el('firstbed-value'),
      bedSub: el('firstbed-sub'),
      wakeValue: el('firstwake-value'),
      wakeSub: el('firstwake-sub'),
      planTitle: el('plan-title'),
      plan: el('plan'),
      copyBtn: el('btn-copy'),
      copyFeedback: el('copy-feedback'),
      copyFallback: el('copy-fallback'),
      shareX: el('share-x')
    };
    if (!inputs.from || !inputs.to || !inputs.bed || !inputs.wake || !inputs.days || !out.dirValue) {
      return;
    }

    var lastSt = evaluate({});
    var feedbackTimer = null;

    function readState() {
      return {
        from: inputs.from.value,
        to: inputs.to.value,
        bed: inputs.bed.value,
        wake: inputs.wake.value,
        daysBefore: inputs.days.value
      };
    }

    function buildQuery(st) {
      return (
        '?from=' +
        encodeURIComponent(String(st.fromOffset)) +
        '&to=' +
        encodeURIComponent(String(st.toOffset)) +
        '&bed=' +
        encodeURIComponent(formatTime(st.bedMin)) +
        '&wake=' +
        encodeURIComponent(formatTime(st.wakeMin)) +
        '&days=' +
        st.daysBefore
      );
    }

    function shareUrl(st) {
      var base = typeof location !== 'undefined' ? location.origin + location.pathname : '';
      return base + buildQuery(st);
    }

    function addRow(cls, time, title, notes) {
      var li = doc.createElement('li');
      li.className = cls;
      var timeSpan = doc.createElement('span');
      timeSpan.className = 'tl-time';
      timeSpan.textContent = time;
      var mainSpan = doc.createElement('span');
      mainSpan.className = 'tl-main';
      var strong = doc.createElement('strong');
      strong.textContent = title;
      mainSpan.appendChild(strong);
      for (var n = 0; n < notes.length; n++) {
        if (!notes[n]) continue;
        var noteSpan = doc.createElement('span');
        noteSpan.className = 'tl-note';
        noteSpan.textContent = notes[n];
        mainSpan.appendChild(noteSpan);
      }
      li.appendChild(timeSpan);
      li.appendChild(mainSpan);
      return li;
    }

    function renderPlan(st) {
      if (!out.plan) return;
      while (out.plan.firstChild) out.plan.removeChild(out.plan.firstChild);
      var sep = ' – ';
      for (var i = 0; i < st.days.length; i++) {
        var day = st.days[i];
        var title = dayLabel(day.d, lang) + (day.isToday ? ' · ' + S.today : '');
        var notes = [];
        if (st.direction === 'none') {
          notes.push(S.noneNote);
        } else {
          notes.push(day.adapted ? S.adaptedNote : S.shiftNote(formatDur(day.appliedMin, lang)));
          notes.push(
            S.seekNote(formatTime(day.lightSeek.start), formatTime(day.lightSeek.end)) +
              ' · ' +
              S.avoidNote(formatTime(day.lightAvoid.start), formatTime(day.lightAvoid.end))
          );
        }
        var cls = 'tl-row tl-row--jl' + (day.isToday ? ' is-next' : '') + (day.phase === 'departure' ? ' tl-row--bed' : '');
        out.plan.appendChild(
          addRow(cls, formatTime(day.bedMin) + sep + formatTime(day.wakeMin), title, notes)
        );
      }
    }

    function update() {
      var st = evaluate(readState());
      lastSt = st;

      if (out.dirValue) out.dirValue.textContent = mainValue(st, lang);
      if (out.dirSub) out.dirSub.textContent = mainSub(st, lang);

      if (out.paceValue) {
        out.paceValue.textContent =
          st.direction === 'east' ? S.paceEast : st.direction === 'west' ? S.paceWest : S.paceNone;
      }
      if (out.paceSub) out.paceSub.textContent = st.direction === 'none' ? S.paceSubNone : S.paceSub;

      if (out.daysValue) out.daysValue.textContent = st.direction === 'none' ? S.paceNone : S.daysValue(st.daysNeeded);
      if (out.daysSub) out.daysSub.textContent = st.direction === 'none' ? S.daysSubNone : S.daysSub;

      var first = st.departureDay || { bedMin: st.bedMin, wakeMin: st.wakeMin };
      if (out.bedValue) out.bedValue.textContent = formatTime(first.bedMin);
      if (out.wakeValue) out.wakeValue.textContent = formatTime(first.wakeMin);

      if (out.planTitle) out.planTitle.textContent = S.planTitleText(st.totalDays);

      renderPlan(st);

      if (out.shareX) {
        out.shareX.setAttribute(
          'href',
          shareIntentUrl(formatResultText(st, '', lang).replace(/\s+$/, ''), withShareUtm(shareUrl(st)))
        );
      }
    }

    /* ---------- Copy ---------- */

    function legacyCopy(text) {
      var ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      doc.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        ta.setSelectionRange(0, text.length);
      } catch (err) {
        /* ignore */
      }
      var ok = false;
      try {
        ok = doc.execCommand('copy');
      } catch (err2) {
        ok = false;
      }
      doc.body.removeChild(ta);
      return ok;
    }

    function copyText(text) {
      if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text).then(
          function () {
            return true;
          },
          function () {
            return legacyCopy(text);
          }
        );
      }
      return Promise.resolve(legacyCopy(text));
    }

    function showCopyResult(ok, text) {
      if (!out.copyFeedback) return;
      if (feedbackTimer) {
        clearTimeout(feedbackTimer);
        feedbackTimer = null;
      }
      if (ok) {
        out.copyFeedback.textContent = S.copied;
        out.copyFeedback.classList.remove('is-error');
        if (out.copyFallback) out.copyFallback.hidden = true;
        feedbackTimer = setTimeout(function () {
          out.copyFeedback.textContent = '';
        }, 2500);
      } else {
        out.copyFeedback.textContent = S.copyFail;
        out.copyFeedback.classList.add('is-error');
        if (out.copyFallback) {
          out.copyFallback.hidden = false;
          out.copyFallback.value = text;
          try {
            out.copyFallback.focus();
            out.copyFallback.select();
          } catch (err) {
            /* ignore */
          }
        }
      }
    }

    if (out.copyBtn) {
      out.copyBtn.addEventListener('click', function () {
        var text = formatResultText(lastSt, shareUrl(lastSt), lang);
        copyText(text).then(function (ok) {
          showCopyResult(ok, text);
        });
      });
    }

    /* ---------- Events ---------- */

    [inputs.from, inputs.to, inputs.bed, inputs.wake, inputs.days].forEach(function (node) {
      node.addEventListener('input', update);
      node.addEventListener('change', update);
    });

    /* ---------- Restore shared inputs from the query string ---------- */

    function selectValue(node, value) {
      if (!node) return;
      for (var i = 0; i < node.options.length; i++) {
        if (node.options[i].value === String(value)) {
          node.selectedIndex = i;
          return true;
        }
      }
      return false;
    }

    function applyQuery() {
      if (typeof location === 'undefined' || !location.search) return;
      var p;
      try {
        p = new URLSearchParams(location.search);
      } catch (err) {
        return;
      }
      var f = p.get('from');
      if (f !== null && f !== '') selectValue(inputs.from, parseOffset(f, NaN));
      var t = p.get('to');
      if (t !== null && t !== '') selectValue(inputs.to, parseOffset(t, NaN));
      var b = p.get('bed');
      if (b && /^\d{1,2}:\d{1,2}$/.test(b)) inputs.bed.value = formatTime(parseTime(b, DEFAULT_BED));
      var w = p.get('wake');
      if (w && /^\d{1,2}:\d{1,2}$/.test(w)) inputs.wake.value = formatTime(parseTime(w, DEFAULT_WAKE));
      var d = p.get('days');
      if (d !== null && d !== '') {
        var dv = parseInt(d, 10);
        if (isFinite(dv)) selectValue(inputs.days, clamp(dv, DAYS_BEFORE_MIN, DAYS_BEFORE_MAX));
      }
    }

    applyQuery();
    update();
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initDom);
    } else {
      initDom();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
