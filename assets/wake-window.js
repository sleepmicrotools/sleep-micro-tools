/* Sleep Micro Tools — Baby Wake Window & Nap Calculator (Tool #7)
 *
 * 100% client-side. Nothing typed here leaves the browser.
 * Pure calculation helpers are exposed on globalThis.WakeWindowCalc for tests.
 *
 * Model (all arithmetic in minutes since local midnight)
 *   Age band -> wake window range [wakeMin, wakeMax] and a typical mid-range window (wakeTyp);
 *               typical nap length (napTyp, range napMin..napMax); typical naps per day (napsTyp).
 *   Remaining naps   = max(0, napsTyp - naps done today)
 *   Next nap window  = last wake-up + wakeMin  ..  last wake-up + wakeMax   (typical start: + wakeTyp)
 *   Each nap         = previous wake time + wakeTyp, lasting napTyp
 *   Bedtime          = end of the last remaining nap (or the last wake-up) + wakeTyp
 *                      range: + wakeMin .. + wakeMax
 *   Morning wake-up  = last wake-up - naps done x (wakeTyp + napTyp)      (estimate)
 *   Time awake a day = (napsTyp + 1) x wakeTyp
 *   Under 3 months (roundTheClock): sleep is spread over 24 h, so no bedtime is shown;
 *   the next three sleep windows are listed instead.
 *
 * General reference only — not medical advice. Wake-window ranges are conventions
 * published in parenting sleep guides, not a clinical standard.
 */
(function (root) {
  'use strict';

  var DEFAULT_BAND = '4-6m';
  var DEFAULT_WAKE = 7 * 60; /* 07:00 */
  var DEFAULT_NAPS_DONE = 0;
  var NAPS_DONE_MIN = 0;
  var NAPS_DONE_MAX = 6;
  var RTC_CYCLES = 3; /* sleep windows listed for round-the-clock babies (under 3 months) */

  /* Age bands.
   * roundTheClock = true for under 3 months: sleep is spread around the clock,
   * not split into naps and one night, so no bedtime is estimated. */
  var BANDS = [
    { id: '0-1m', wakeMin: 35, wakeMax: 60, wakeTyp: 45, napMin: 30, napMax: 60, napTyp: 45, napsMin: 4, napsMax: 6, napsTyp: 5, roundTheClock: true },
    { id: '1-2m', wakeMin: 45, wakeMax: 75, wakeTyp: 60, napMin: 30, napMax: 60, napTyp: 45, napsMin: 4, napsMax: 5, napsTyp: 4, roundTheClock: true },
    { id: '2-3m', wakeMin: 60, wakeMax: 90, wakeTyp: 75, napMin: 30, napMax: 60, napTyp: 45, napsMin: 4, napsMax: 5, napsTyp: 4, roundTheClock: true },
    { id: '3-4m', wakeMin: 75, wakeMax: 120, wakeTyp: 95, napMin: 30, napMax: 75, napTyp: 50, napsMin: 3, napsMax: 4, napsTyp: 4, roundTheClock: false },
    { id: '4-6m', wakeMin: 105, wakeMax: 150, wakeTyp: 125, napMin: 45, napMax: 90, napTyp: 60, napsMin: 3, napsMax: 4, napsTyp: 3, roundTheClock: false },
    { id: '6-8m', wakeMin: 150, wakeMax: 180, wakeTyp: 150, napMin: 45, napMax: 90, napTyp: 50, napsMin: 2, napsMax: 3, napsTyp: 3, roundTheClock: false },
    { id: '8-10m', wakeMin: 180, wakeMax: 210, wakeTyp: 195, napMin: 45, napMax: 90, napTyp: 60, napsMin: 2, napsMax: 3, napsTyp: 2, roundTheClock: false },
    { id: '10-12m', wakeMin: 180, wakeMax: 240, wakeTyp: 210, napMin: 45, napMax: 75, napTyp: 60, napsMin: 2, napsMax: 2, napsTyp: 2, roundTheClock: false },
    { id: '12-18m', wakeMin: 240, wakeMax: 360, wakeTyp: 300, napMin: 60, napMax: 120, napTyp: 90, napsMin: 1, napsMax: 2, napsTyp: 1, roundTheClock: false },
    { id: '18-24m', wakeMin: 270, wakeMax: 360, wakeTyp: 315, napMin: 60, napMax: 120, napTyp: 90, napsMin: 1, napsMax: 1, napsTyp: 1, roundTheClock: false }
  ];

  var BAND_LABELS = {
    en: {
      '0-1m': '0–1 month',
      '1-2m': '1–2 months',
      '2-3m': '2–3 months',
      '3-4m': '3–4 months',
      '4-6m': '4–6 months',
      '6-8m': '6–8 months',
      '8-10m': '8–10 months',
      '10-12m': '10–12 months',
      '12-18m': '12–18 months',
      '18-24m': '18–24 months'
    },
    ja: {
      '0-1m': '0〜1か月',
      '1-2m': '1〜2か月',
      '2-3m': '2〜3か月',
      '3-4m': '3〜4か月',
      '4-6m': '4〜6か月',
      '6-8m': '6〜8か月',
      '8-10m': '8〜10か月',
      '10-12m': '10〜12か月',
      '12-18m': '12〜18か月',
      '18-24m': '18〜24か月'
    }
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function findBand(id) {
    for (var i = 0; i < BANDS.length; i++) {
      if (BANDS[i].id === id) return BANDS[i];
    }
    for (var j = 0; j < BANDS.length; j++) {
      if (BANDS[j].id === DEFAULT_BAND) return BANDS[j];
    }
    return BANDS[0];
  }

  function parseTime(value, fallback) {
    var fb = typeof fallback === 'number' && isFinite(fallback) ? fallback : DEFAULT_WAKE;
    if (typeof value === 'number' && isFinite(value)) return clamp(Math.round(value), 0, 1439);
    var s = String(value === undefined || value === null ? '' : value).trim();
    var m = /^(\d{1,2}):(\d{1,2})$/.exec(s);
    if (!m) return fb;
    var h = parseInt(m[1], 10);
    var mi = parseInt(m[2], 10);
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return fb;
    return h * 60 + mi;
  }

  function formatTime(min) {
    var n = Math.round(Number(min));
    if (!isFinite(n)) n = 0;
    n = ((n % 1440) + 1440) % 1440;
    var h = Math.floor(n / 60);
    var m = n % 60;
    return (h < 10 ? '0' + h : String(h)) + ':' + (m < 10 ? '0' + m : String(m));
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

  /* Ranges of up to two hours read better in minutes: "35 – 60 min". */
  function formatRangeEN(a, b) {
    if (b <= 120) return a + ' – ' + b + ' min';
    return formatDurEN(a) + ' – ' + formatDurEN(b);
  }

  function formatRangeJA(a, b) {
    if (b <= 120) return a + '〜' + b + '分';
    return formatDurJA(a) + '〜' + formatDurJA(b);
  }

  function formatRange(a, b, lang) {
    return lang === 'ja' ? formatRangeJA(a, b) : formatRangeEN(a, b);
  }

  function timeRange(a, b, lang) {
    return formatTime(a) + (lang === 'ja' ? '〜' : ' – ') + formatTime(b);
  }

  function rangeNumEN(a, b) {
    return a === b ? String(a) : a + '–' + b;
  }

  function rangeNumJA(a, b) {
    return a === b ? String(a) : a + '〜' + b;
  }

  /* Full evaluation ------------------------------------------------------ */

  function evaluate(inputs) {
    var inp = inputs || {};
    var band = findBand(inp.bandId);
    var wake = parseTime(inp.wakeTime === undefined || inp.wakeTime === null ? '07:00' : inp.wakeTime, DEFAULT_WAKE);
    var napsDoneRaw = Number(inp.napsDone);
    if (!isFinite(napsDoneRaw)) napsDoneRaw = DEFAULT_NAPS_DONE;
    var napsDone = clamp(Math.round(napsDoneRaw), NAPS_DONE_MIN, NAPS_DONE_MAX);
    var round = band.roundTheClock === true;
    var doneEff = round ? 0 : Math.min(napsDone, band.napsTyp);

    var nextEarliest = wake + band.wakeMin;
    var nextLatest = wake + band.wakeMax;
    var nextTypical = wake + band.wakeTyp;

    var remaining = 0;
    var allNapsDone = false;
    var bedtime = null;
    var bedEarliest = null;
    var bedLatest = null;
    var morningWake = null;
    var awakeTypical = null;
    var naps = [];

    if (round) {
      var cursor = wake;
      for (var i = 0; i < RTC_CYCLES; i++) {
        var s0 = cursor + band.wakeTyp;
        var e0 = s0 + band.napTyp;
        naps.push({ index: i + 1, start: s0, end: e0, status: i === 0 ? 'next' : 'later' });
        cursor = e0;
      }
    } else {
      morningWake = wake - doneEff * (band.wakeTyp + band.napTyp);
      remaining = Math.max(0, band.napsTyp - doneEff);
      allNapsDone = remaining === 0;
      var cur = wake;
      for (var j = 0; j < remaining; j++) {
        var s1 = cur + band.wakeTyp;
        var e1 = s1 + band.napTyp;
        naps.push({ index: doneEff + j + 1, start: s1, end: e1, status: j === 0 ? 'next' : 'later' });
        cur = e1;
      }
      bedtime = cur + band.wakeTyp;
      bedEarliest = cur + band.wakeMin;
      bedLatest = cur + band.wakeMax;
      awakeTypical = (band.napsTyp + 1) * band.wakeTyp;
    }

    return {
      bandId: band.id,
      wakeMin: band.wakeMin,
      wakeMax: band.wakeMax,
      wakeTyp: band.wakeTyp,
      napMin: band.napMin,
      napMax: band.napMax,
      napTyp: band.napTyp,
      napsMin: band.napsMin,
      napsMax: band.napsMax,
      napsTyp: band.napsTyp,
      roundTheClock: round,
      wakeTime: wake,
      napsDone: napsDone,
      napsDoneEffective: doneEff,
      remaining: round ? null : remaining,
      allNapsDone: allNapsDone,
      morningWake: morningWake,
      awakeTypical: awakeTypical,
      nextEarliest: nextEarliest,
      nextLatest: nextLatest,
      nextTypical: nextTypical,
      bedtime: bedtime,
      bedEarliest: bedEarliest,
      bedLatest: bedLatest,
      naps: naps
    };
  }

  /* Copy / share text ---------------------------------------------------- */

  function formatResultText(st, url, lang) {
    var L = lang === 'ja' ? 'ja' : 'en';
    var age = BAND_LABELS[L][st.bandId] || st.bandId;
    var lines = [];
    var wake = formatTime(st.wakeTime);
    if (L === 'en') {
      lines.push('Baby wake window — ' + age + ': ' + formatRangeEN(st.wakeMin, st.wakeMax) + '.');
      if (st.roundTheClock) {
        lines.push(
          'Next sleep window: ' +
            formatTime(st.nextEarliest) +
            ' – ' +
            formatTime(st.nextLatest) +
            ' (typical start ' +
            formatTime(st.nextTypical) +
            '), after a ' +
            wake +
            ' wake-up.'
        );
        lines.push("Under 3 months sleep is spread around the clock — follow your baby's cues.");
      } else if (st.allNapsDone) {
        lines.push(
          'Naps done for today — bedtime window: ' +
            formatTime(st.nextEarliest) +
            ' – ' +
            formatTime(st.nextLatest) +
            ' (typical ' +
            formatTime(st.nextTypical) +
            '), after a ' +
            wake +
            ' wake-up.'
        );
      } else {
        lines.push(
          'Next nap window: ' +
            formatTime(st.nextEarliest) +
            ' – ' +
            formatTime(st.nextLatest) +
            ' (typical start ' +
            formatTime(st.nextTypical) +
            '), after a ' +
            wake +
            ' wake-up, ' +
            st.napsDone +
            ' naps done.'
        );
        lines.push(
          'Estimated bedtime: ~' +
            formatTime(st.bedtime) +
            ' (' +
            formatTime(st.bedEarliest) +
            ' – ' +
            formatTime(st.bedLatest) +
            ').'
        );
      }
      lines.push('General reference only — not medical advice.');
    } else {
      lines.push('赤ちゃんの覚醒時間（' + age + '）：' + formatRangeJA(st.wakeMin, st.wakeMax) + '。');
      if (st.roundTheClock) {
        lines.push(
          '次の睡眠の目安：' +
            formatTime(st.nextEarliest) +
            '〜' +
            formatTime(st.nextLatest) +
            '（目安の開始 ' +
            formatTime(st.nextTypical) +
            '）・' +
            wake +
            'に起きた場合。'
        );
        lines.push('3か月未満は1日中こま切れに眠る時期です。眠気サインに合わせてください。');
      } else if (st.allNapsDone) {
        lines.push(
          '今日の昼寝は終わり — 就寝の時間帯：' +
            formatTime(st.nextEarliest) +
            '〜' +
            formatTime(st.nextLatest) +
            '（目安 ' +
            formatTime(st.nextTypical) +
            '）・' +
            wake +
            'に起きた場合。'
        );
      } else {
        lines.push(
          '次の昼寝の目安：' +
            formatTime(st.nextEarliest) +
            '〜' +
            formatTime(st.nextLatest) +
            '（目安の開始 ' +
            formatTime(st.nextTypical) +
            '）・' +
            wake +
            'に起きた場合・今日の昼寝' +
            st.napsDone +
            '回。'
        );
        lines.push(
          '就寝目安：約' +
            formatTime(st.bedtime) +
            '（' +
            formatTime(st.bedEarliest) +
            '〜' +
            formatTime(st.bedLatest) +
            '）。'
        );
      }
      lines.push('一般的な目安であり、医療アドバイスではありません。');
    }
    if (url) lines.push(url);
    return lines.join('\n');
  }

  /* Dynamic UI strings (static labels live in the HTML) ------------------- */

  var STR = {
    en: {
      wwLabel: function (age) {
        return 'Wake window · ' + age;
      },
      wwSub: function (age, a, b, na, nb) {
        return age + ' · ' + rangeNumEN(a, b) + ' naps a day · nap length ' + na + '–' + nb + ' min';
      },
      wwSubRtc: function (age, a, b, na, nb) {
        return age + ' · ' + rangeNumEN(a, b) + ' sleeps a day · sleep length ' + na + '–' + nb + ' min';
      },
      nextLabelNap: function (n) {
        return 'Next nap window · Nap ' + n;
      },
      nextLabelBed: 'Bedtime window · no naps left',
      nextLabelRtc: 'Next sleep window',
      nextSub: function (typical, wake) {
        return 'Typical start about ' + typical + ' · from your ' + wake + ' wake-up';
      },
      nextSubMorning: function (mw) {
        return ' · morning wake-up ≈ ' + mw;
      },
      nextSubBed: function (typical, wake) {
        return 'Typical bedtime about ' + typical + ' · from your ' + wake + ' wake-up';
      },
      nextHintNap: function (n, total, bed) {
        return 'Nap ' + n + ' of about ' + total + ' today · then bedtime around ' + bed + '.';
      },
      nextHintDone: 'All done with naps today — the next sleep is bedtime.',
      nextHintRtc:
        "Under 3 months sleep is still spread around the clock — use this window and follow your baby's cues.",
      napsSubNap: 'naps a day at this age',
      napsSubRtc: 'sleeps a day at this age',
      naplenValue: function (a, b) {
        return a + '–' + b + ' min';
      },
      naplenSub: 'typical length of one nap',
      bedValue: function (t) {
        return '~' + t;
      },
      bedSub: function (a, b) {
        return 'range ' + a + ' – ' + b;
      },
      bedValueRtc: '—',
      bedSubRtc: 'not fixed yet under 3 months',
      awakeValue: function (min) {
        return formatDurEN(min);
      },
      awakeSub: 'typical awake time in the day',
      awakeValueRtc: '—',
      awakeSubRtc: 'sleep is spread over 24 hours',
      tlWake: 'Wake up',
      tlWakeMorning: 'morning wake-up',
      tlWakeAfterNap: function (n) {
        return 'after nap ' + n;
      },
      tlNap: function (n) {
        return 'Nap ' + n;
      },
      tlNextTag: 'next',
      tlNextSleep: 'Next sleep',
      tlThenSleep: 'Then',
      tlWindow: function (a, b) {
        return 'window ' + a + ' – ' + b;
      },
      tlNapLen: function (d) {
        return 'about ' + d + ' nap';
      },
      tlBed: 'Bedtime',
      tlBedNext: 'Bedtime · next sleep',
      copied: 'Copied!',
      copyFail: 'Copy failed — select the text below and copy it.',
      shareTitle: 'Share on X'
    },
    ja: {
      wwLabel: function (age) {
        return '覚醒時間（ウェイクウィンドウ）・' + age;
      },
      wwSub: function (age, a, b, na, nb) {
        return age + '・昼寝' + rangeNumJA(a, b) + '回/日・昼寝の長さ' + na + '〜' + nb + '分';
      },
      wwSubRtc: function (age, a, b, na, nb) {
        return age + '・1日の睡眠' + rangeNumJA(a, b) + '回・睡眠の長さ' + na + '〜' + nb + '分';
      },
      nextLabelNap: function (n) {
        return '次の昼寝の目安・' + n + '回目の昼寝';
      },
      nextLabelBed: '就寝の時間帯・今日の昼寝は終わり',
      nextLabelRtc: '次の睡眠の目安',
      nextSub: function (typical, wake) {
        return '目安の開始 約' + typical + '・' + wake + 'に起きた場合';
      },
      nextSubMorning: function (mw) {
        return '・朝の起床 約' + mw;
      },
      nextSubBed: function (typical, wake) {
        return '就寝目安 約' + typical + '・' + wake + 'に起きた場合';
      },
      nextHintNap: function (n, total, bed) {
        return '今日は昼寝が約' + total + '回・このあと' + Math.max(0, total - n) + '回、就寝は約' + bed + 'の見込みです。';
      },
      nextHintDone: '今日の昼寝は終わりです。この時間帯が就寝の目安になります。',
      nextHintRtc: '3か月未満は昼夜の区別がまだ曖昧で、1日中こま切れに眠ります。この時間帯を目安に、眠気サインに合わせてください。',
      napsSubNap: '回/日（この月齢の目安）',
      napsSubRtc: '回/日（この月齢の目安）',
      naplenValue: function (a, b) {
        return a + '〜' + b + '分';
      },
      naplenSub: '1回あたりの目安',
      bedValue: function (t) {
        return '約' + t;
      },
      bedSub: function (a, b) {
        return '範囲 ' + a + '〜' + b;
      },
      bedValueRtc: '—',
      bedSubRtc: '3か月未満はまだ決まりません',
      awakeValue: function (min) {
        return formatDurJA(min);
      },
      awakeSub: '1日に起きている合計（目安）',
      awakeValueRtc: '—',
      awakeSubRtc: '1日中こま切れに眠る時期です',
      tlWake: '起きた',
      tlWakeMorning: '朝の起床',
      tlWakeAfterNap: function (n) {
        return n + '回目の昼寝のあと';
      },
      tlNap: function (n) {
        return '昼寝 ' + n;
      },
      tlNextTag: '次',
      tlNextSleep: '次の睡眠',
      tlThenSleep: 'そのあと',
      tlWindow: function (a, b) {
        return '時間帯 ' + a + '〜' + b;
      },
      tlNapLen: function (d) {
        return '約' + d + 'の昼寝';
      },
      tlBed: '就寝',
      tlBedNext: '就寝（次の睡眠）',
      copied: 'コピーしました',
      copyFail: 'コピーできませんでした。下のテキストを選んでコピーしてください。',
      shareTitle: 'Xでシェア'
    }
  };

  var api = {
    constants: {
      DEFAULT_BAND: DEFAULT_BAND,
      DEFAULT_WAKE: DEFAULT_WAKE,
      DEFAULT_NAPS_DONE: DEFAULT_NAPS_DONE,
      NAPS_DONE_MIN: NAPS_DONE_MIN,
      NAPS_DONE_MAX: NAPS_DONE_MAX,
      RTC_CYCLES: RTC_CYCLES
    },
    BANDS: BANDS,
    BAND_LABELS: BAND_LABELS,
    clamp: clamp,
    findBand: findBand,
    parseTime: parseTime,
    formatTime: formatTime,
    formatDurEN: formatDurEN,
    formatDurJA: formatDurJA,
    formatDur: formatDur,
    formatRangeEN: formatRangeEN,
    formatRangeJA: formatRangeJA,
    formatRange: formatRange,
    timeRange: timeRange,
    evaluate: evaluate,
    formatResultText: formatResultText,
    STR: STR
  };

  root.WakeWindowCalc = api;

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
    var L = BAND_LABELS[lang];

    function el(id) {
      return doc.getElementById(id);
    }

    var inputs = {
      age: el('age'),
      wake: el('wake-time'),
      napsDone: el('naps-done')
    };
    var out = {
      wwLabel: el('ww-label'),
      wwValue: el('ww-value'),
      wwSub: el('ww-sub'),
      nextLabel: el('next-label'),
      nextValue: el('next-value'),
      nextSub: el('next-sub'),
      nextHint: el('next-hint'),
      napsValue: el('naps-value'),
      napsSub: el('naps-sub'),
      naplenValue: el('naplen-value'),
      naplenSub: el('naplen-sub'),
      bedtimeValue: el('bedtime-value'),
      bedtimeSub: el('bedtime-sub'),
      awakeValue: el('awake-value'),
      awakeSub: el('awake-sub'),
      timeline: el('timeline'),
      copyBtn: el('btn-copy'),
      copyFeedback: el('copy-feedback'),
      copyFallback: el('copy-fallback'),
      shareX: el('share-x')
    };
    if (!inputs.age || !inputs.wake || !inputs.napsDone || !out.wwValue) {
      return;
    }

    var lastSt = evaluate({});
    var feedbackTimer = null;

    function readState() {
      return {
        bandId: inputs.age.value,
        wakeTime: inputs.wake.value,
        napsDone: inputs.napsDone.value
      };
    }

    function buildQuery(st) {
      return (
        '?age=' +
        encodeURIComponent(st.bandId) +
        '&wake=' +
        formatTime(st.wakeTime) +
        '&naps=' +
        st.napsDone
      );
    }

    function shareUrl(st) {
      var base = typeof location !== 'undefined' ? location.origin + location.pathname : '';
      return base + buildQuery(st);
    }

    function addRow(cls, time, title, note) {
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
      if (note) {
        var noteSpan = doc.createElement('span');
        noteSpan.className = 'tl-note';
        noteSpan.textContent = note;
        mainSpan.appendChild(noteSpan);
      }
      li.appendChild(timeSpan);
      li.appendChild(mainSpan);
      return li;
    }

    function renderTimeline(st) {
      if (!out.timeline) return;
      while (out.timeline.firstChild) out.timeline.removeChild(out.timeline.firstChild);

      var wakeNote = st.roundTheClock
        ? S.tlWakeMorning
        : st.napsDone > 0
        ? S.tlWakeAfterNap(st.napsDone)
        : S.tlWakeMorning;
      out.timeline.appendChild(addRow('tl-row tl-row--wake', formatTime(st.wakeTime), S.tlWake, wakeNote));

      for (var i = 0; i < st.naps.length; i++) {
        var n = st.naps[i];
        var isNext = n.status === 'next';
        var title;
        if (st.roundTheClock) {
          title = isNext ? S.tlNextSleep : S.tlThenSleep;
        } else {
          title = S.tlNap(n.index) + (isNext ? ' · ' + S.tlNextTag : '');
        }
        var note = isNext
          ? S.tlWindow(formatTime(st.nextEarliest), formatTime(st.nextLatest))
          : S.tlNapLen(formatDur(st.napTyp, lang));
        out.timeline.appendChild(
          addRow(
            'tl-row tl-row--nap' + (isNext ? ' is-next' : ''),
            timeRange(n.start, n.end, lang),
            title,
            note
          )
        );
      }

      if (!st.roundTheClock) {
        out.timeline.appendChild(
          addRow(
            'tl-row tl-row--bed' + (st.allNapsDone ? ' is-next' : ''),
            formatTime(st.bedtime),
            st.allNapsDone ? S.tlBedNext : S.tlBed,
            S.tlWindow(formatTime(st.bedEarliest), formatTime(st.bedLatest))
          )
        );
      }
    }

    function update() {
      var st = evaluate(readState());
      lastSt = st;
      var ageLabel = L[st.bandId] || st.bandId;
      var nums = lang === 'ja' ? rangeNumJA : rangeNumEN;

      if (out.wwLabel) out.wwLabel.textContent = S.wwLabel(ageLabel);
      if (out.wwValue) out.wwValue.textContent = formatRange(st.wakeMin, st.wakeMax, lang);
      if (out.wwSub) {
        out.wwSub.textContent = st.roundTheClock
          ? S.wwSubRtc(ageLabel, st.napsMin, st.napsMax, st.napMin, st.napMax)
          : S.wwSub(ageLabel, st.napsMin, st.napsMax, st.napMin, st.napMax);
      }

      if (out.nextLabel) {
        out.nextLabel.textContent = st.roundTheClock
          ? S.nextLabelRtc
          : st.allNapsDone
          ? S.nextLabelBed
          : S.nextLabelNap(st.napsDone + 1);
      }
      if (out.nextValue) {
        out.nextValue.textContent = timeRange(st.nextEarliest, st.nextLatest, lang);
      }
      if (out.nextSub) {
        var sub;
        if (st.roundTheClock) {
          sub = S.nextSub(formatTime(st.nextTypical), formatTime(st.wakeTime));
        } else if (st.allNapsDone) {
          sub = S.nextSubBed(formatTime(st.nextTypical), formatTime(st.wakeTime));
        } else {
          sub = S.nextSub(formatTime(st.nextTypical), formatTime(st.wakeTime));
          if (st.napsDone > 0) sub += S.nextSubMorning(formatTime(st.morningWake));
        }
        out.nextSub.textContent = sub;
      }
      if (out.nextHint) {
        if (st.roundTheClock) {
          out.nextHint.textContent = S.nextHintRtc;
        } else if (st.allNapsDone) {
          out.nextHint.textContent = S.nextHintDone;
        } else {
          out.nextHint.textContent = S.nextHintNap(st.napsDone + 1, st.napsTyp, formatTime(st.bedtime));
        }
      }

      if (out.napsValue) out.napsValue.textContent = nums(st.napsMin, st.napsMax);
      if (out.napsSub) out.napsSub.textContent = st.roundTheClock ? S.napsSubRtc : S.napsSubNap;
      if (out.naplenValue) out.naplenValue.textContent = S.naplenValue(st.napMin, st.napMax);
      if (out.naplenSub) out.naplenSub.textContent = S.naplenSub;
      if (out.bedtimeValue) {
        out.bedtimeValue.textContent = st.roundTheClock ? S.bedValueRtc : S.bedValue(formatTime(st.bedtime));
      }
      if (out.bedtimeSub) {
        out.bedtimeSub.textContent = st.roundTheClock
          ? S.bedSubRtc
          : S.bedSub(formatTime(st.bedEarliest), formatTime(st.bedLatest));
      }
      if (out.awakeValue) {
        out.awakeValue.textContent = st.roundTheClock ? S.awakeValueRtc : S.awakeValue(st.awakeTypical);
      }
      if (out.awakeSub) out.awakeSub.textContent = st.roundTheClock ? S.awakeSubRtc : S.awakeSub;

      renderTimeline(st);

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

    [inputs.age, inputs.wake, inputs.napsDone].forEach(function (node) {
      node.addEventListener('input', update);
      node.addEventListener('change', update);
    });

    /* ---------- Restore shared inputs from the query string ---------- */

    function applyQuery() {
      if (typeof location === 'undefined' || !location.search) return;
      var p;
      try {
        p = new URLSearchParams(location.search);
      } catch (err) {
        return;
      }
      var a = p.get('age');
      if (a) {
        for (var i = 0; i < BANDS.length; i++) {
          if (BANDS[i].id === a) {
            inputs.age.value = a;
            break;
          }
        }
      }
      var w = p.get('wake');
      if (w && /^\d{1,2}:\d{1,2}$/.test(w)) {
        var t = parseTime(w, DEFAULT_WAKE);
        inputs.wake.value = formatTime(t);
      }
      var n = p.get('naps');
      if (n !== null && n !== '') {
        var nv = parseInt(n, 10);
        if (isFinite(nv)) inputs.napsDone.value = String(clamp(nv, NAPS_DONE_MIN, NAPS_DONE_MAX));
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
