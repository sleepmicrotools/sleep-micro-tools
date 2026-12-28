/* Sleep Micro Tools — Sleep Cycle & Bedtime Calculator
 *
 * 100% client-side. Nothing typed here leaves the browser.
 * Pure calculation helpers are exposed on globalThis.SleepCycleCalc for tests.
 *
 * Model
 *   bedtime    = wake-up time − (cycles × cycle length + fall-asleep latency)
 *   wake-up    = bedtime + latency + cycles × cycle length
 *   Defaults: 90-minute cycle, 15-minute latency; 4, 5 and 6 cycles
 *   (plus a 3-cycle option for the wake-time plan). General sleep-hygiene
 *   rules of thumb — an educational calculator, not medical advice.
 */
(function (root) {
  'use strict';

  var DAY = 1440;
  var DEFAULT_CYCLE = 90;
  var DEFAULT_LATENCY = 15;
  var CYCLE_MIN = 80;
  var CYCLE_MAX = 110;
  var LATENCY_MIN = 0;
  var LATENCY_MAX = 60;
  var WAKE_CYCLES = [6, 5, 4, 3];
  var NOW_CYCLES = [4, 5, 6];

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function mod(value, span) {
    return ((value % span) + span) % span;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function toMinutes(text) {
    if (typeof text !== 'string') return NaN;
    var m = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
    if (!m) return NaN;
    var h = parseInt(m[1], 10);
    var mi = parseInt(m[2], 10);
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return NaN;
    return h * 60 + mi;
  }

  function format24(min) {
    var m = mod(Math.round(min), DAY);
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }

  function format12(min) {
    var m = mod(Math.round(min), DAY);
    var h24 = Math.floor(m / 60);
    var mm = m % 60;
    var h12 = h24 % 12 || 12;
    return h12 + ':' + pad2(mm) + (h24 < 12 ? ' AM' : ' PM');
  }

  function formatClock(min, lang) {
    return lang === 'ja' ? format24(min) : format12(min);
  }

  function readOptions(opts) {
    opts = opts || {};
    var cycleMin = Number(opts.cycleMin);
    var latency = Number(opts.latency);
    return {
      cycleMin: clamp(isFinite(cycleMin) && cycleMin > 0 ? cycleMin : DEFAULT_CYCLE, CYCLE_MIN, CYCLE_MAX),
      latency: clamp(isFinite(latency) ? latency : DEFAULT_LATENCY, LATENCY_MIN, LATENCY_MAX)
    };
  }

  /* ---------- Wake-time plan: "I want to wake up at __ → go to bed at __" ---------- */

  function planFromWake(wakeMin, opts) {
    opts = opts || {};
    var p = readOptions(opts);
    var list = opts.cyclesList || WAKE_CYCLES;
    return list.map(function (cycles) {
      var sleepMin = cycles * p.cycleMin;
      var raw = wakeMin - (sleepMin + p.latency);
      return {
        cycles: cycles,
        bedMin: mod(raw, DAY),
        dayOffset: Math.floor(raw / DAY),
        sleepMin: sleepMin,
        totalInBedMin: sleepMin + p.latency
      };
    });
  }

  /* ---------- Sleep-now plan: "If I sleep now → wake up at __" ---------- */

  function planFromNow(nowMin, opts) {
    opts = opts || {};
    var p = readOptions(opts);
    var list = opts.cyclesList || NOW_CYCLES;
    return list.map(function (cycles) {
      var sleepMin = cycles * p.cycleMin;
      var raw = nowMin + p.latency + sleepMin;
      return {
        cycles: cycles,
        wakeMin: mod(raw, DAY),
        dayOffset: Math.floor(raw / DAY),
        sleepMin: sleepMin,
        totalInBedMin: sleepMin + p.latency
      };
    });
  }

  /* ---------- Wake-time plan with each bedtime marked next / upcoming / passed ---------- */

  function scheduleFromWake(wakeMin, nowMin, opts) {
    opts = opts || {};
    var p = readOptions(opts);
    var options = planFromWake(wakeMin, {
      cycleMin: p.cycleMin,
      latency: p.latency,
      cyclesList: opts.cyclesList
    });
    var untilWake = mod(wakeMin - nowMin, DAY);
    if (untilWake === 0) untilWake = DAY;
    var nextIndex = -1;
    var nextUntil = Infinity;
    options.forEach(function (item, idx) {
      item.untilMin = mod(item.bedMin - nowMin, DAY);
      item.state = item.untilMin <= untilWake ? 'upcoming' : 'passed';
      if (item.state === 'upcoming' && item.untilMin < nextUntil) {
        nextUntil = item.untilMin;
        nextIndex = idx;
      }
    });
    if (nextIndex >= 0) options[nextIndex].state = 'next';
    var sleepLeftMin = Math.max(0, untilWake - p.latency);
    return {
      options: options,
      untilWakeMin: untilWake,
      hasNext: nextIndex >= 0,
      nextIndex: nextIndex,
      nextUntilMin: nextIndex >= 0 ? options[nextIndex].untilMin : null,
      cyclesLeft: sleepLeftMin / p.cycleMin,
      sleepLeftMin: sleepLeftMin
    };
  }

  /* ---------- Share link (query string) ---------- */

  function parseQueryString(search) {
    var map = {};
    if (typeof search !== 'string' || !search) return map;
    var s = search.charAt(0) === '?' ? search.slice(1) : search;
    if (!s) return map;
    var pairs = s.split('&');
    for (var i = 0; i < pairs.length; i++) {
      if (!pairs[i]) continue;
      var eq = pairs[i].indexOf('=');
      var k = eq < 0 ? pairs[i] : pairs[i].slice(0, eq);
      var v = eq < 0 ? '' : pairs[i].slice(eq + 1);
      try {
        k = decodeURIComponent(k.replace(/\+/g, ' '));
        v = decodeURIComponent(v.replace(/\+/g, ' '));
      } catch (err) {
        continue;
      }
      if (!Object.prototype.hasOwnProperty.call(map, k)) map[k] = v;
    }
    return map;
  }

  /* ?m=now&now=23:15&wake=07:00&lat=15&cyc=90  (m/now only in "sleep now" mode) */
  function buildShareQuery(state) {
    var st = state || {};
    var parts = [];
    if (st.mode === 'now') {
      parts.push('m=now');
      var nm = toMinutes(st.now);
      if (isFinite(nm)) parts.push('now=' + format24(nm));
    }
    var wm = toMinutes(st.wake);
    if (isFinite(wm)) parts.push('wake=' + format24(wm));
    var lat = Number(st.latency);
    if (!isFinite(lat)) lat = DEFAULT_LATENCY;
    var cyc = Number(st.cycleMin);
    if (!isFinite(cyc)) cyc = DEFAULT_CYCLE;
    parts.push('lat=' + Math.round(lat));
    parts.push('cyc=' + Math.round(cyc));
    return '?' + parts.join('&');
  }

  /* Only values that pass validation are returned; anything invalid is left
   * out so the page keeps its default. */
  function parseShareQuery(search) {
    var out = {};
    var p = parseQueryString(search);
    function has(k) {
      return Object.prototype.hasOwnProperty.call(p, k);
    }
    function num(k) {
      var v = String(p[k]).trim();
      if (!/^-?\d+(\.\d+)?$/.test(v)) return NaN;
      return parseFloat(v);
    }
    if (p.m === 'now') out.mode = 'now';
    else if (p.m === 'wake') out.mode = 'wake';
    if (has('wake')) {
      var w = toMinutes(p.wake);
      if (isFinite(w)) out.wake = format24(w);
    }
    if (has('now')) {
      var n = toMinutes(p.now);
      if (isFinite(n)) out.now = format24(n);
    }
    if (has('lat')) {
      var lat = num('lat');
      if (isFinite(lat) && lat >= LATENCY_MIN && lat <= LATENCY_MAX) out.latency = Math.round(lat);
    }
    if (has('cyc')) {
      var cyc = num('cyc');
      if (isFinite(cyc) && cyc >= CYCLE_MIN && cyc <= CYCLE_MAX) out.cycleMin = Math.round(cyc);
    }
    return out;
  }

  /* ---------- Dynamic UI strings (static labels live in the HTML) ---------- */

  function fmtDurEN(min) {
    var total = Math.max(0, Math.round(min));
    var h = Math.floor(total / 60);
    var m = total % 60;
    if (h && m) return h + ' h ' + m + ' m';
    if (h) return h + ' h';
    return m + ' m';
  }

  function fmtDurJA(min) {
    var total = Math.max(0, Math.round(min));
    var h = Math.floor(total / 60);
    var m = total % 60;
    if (h && m) return h + '時間' + m + '分';
    if (h) return h + '時間';
    return m + '分';
  }

  var STR = {
    en: {
      copied: 'Copied!',
      copyFail: 'Could not copy automatically — copy it from the box below.',
      shareText: function (mode, anchorClock, clocks, latency, cycleMin, url) {
        if (mode === 'now') {
          return (
            'Sleep cycle plan — in bed at ' +
            anchorClock +
            ': wake at ' +
            clocks +
            ' (' +
            latency +
            ' min to fall asleep, ' +
            cycleMin +
            '-min cycles). ' +
            url
          );
        }
        return (
          'Sleep cycle plan — wake up ' +
          anchorClock +
          ': bed at ' +
          clocks +
          ' (' +
          latency +
          ' min to fall asleep, ' +
          cycleMin +
          '-min cycles). ' +
          url
        );
      },
      cycles: function (n) {
        return n + (n === 1 ? ' cycle' : ' cycles');
      },
      dur: fmtDurEN,
      sleep: function (min) {
        return fmtDurEN(min) + ' of sleep';
      },
      labelWake: 'Next bedtime',
      labelNow: 'Best wake-up time',
      badgeNow: 'Bedtime now',
      badgeIn: function (min) {
        return 'In ' + fmtDurEN(min);
      },
      badgeSleepNow: 'Sleep now',
      badgeWakeAt: function (clock) {
        return 'Wake at ' + clock;
      },
      descNext: function (bedClock, cycles, wakeClock, until) {
        return (
          'Get into bed at ' +
          bedClock +
          ' for ' +
          cycles +
          ' full cycles and wake up at ' +
          wakeClock +
          '. ' +
          (until > 0 ? 'That is in ' + fmtDurEN(until) + '.' : 'That is right now.')
        );
      },
      descPassed: function (cycles, dur, wakeClock) {
        return (
          'Every cycle-aligned bedtime today has passed. If you get into bed now, you still get about ' +
          cycles +
          ' cycles (' +
          dur +
          ' of sleep) before your ' +
          wakeClock +
          ' alarm.'
        );
      },
      descNow: function (nowClock, latency, bestClock, cycles) {
        return (
          'Going to bed at ' +
          nowClock +
          ' with a ' +
          latency +
          '-minute fall-asleep buffer, ' +
          cycles +
          ' full cycles put your alarm at ' +
          bestClock +
          '.'
        );
      },
      noteNext: function (min) {
        return min > 0 ? 'in ' + fmtDurEN(min) : 'now';
      },
      notePassed: 'passed',
      noteWake: function (latency, cycleMin) {
        return (
          'Times assume you fall asleep ' +
          latency +
          ' minutes after getting into bed, in ' +
          cycleMin +
          '-minute cycles. Adjust the sliders if your own rhythm differs.'
        );
      },
      noteNow: function (latency, cycleMin) {
        return (
          'Times assume you fall asleep ' +
          latency +
          ' minutes after getting into bed, in ' +
          cycleMin +
          '-minute cycles; the time you get into bed is the starting point.'
        );
      },
      latencyUnit: function (v) {
        return v + ' min';
      },
      cycleUnit: function (v) {
        return v + ' min';
      }
    },
    ja: {
      copied: 'コピーしました',
      copyFail: '自動でコピーできませんでした。下の欄からコピーしてください。',
      shareText: function (mode, anchorClock, clocks, latency, cycleMin, url) {
        if (mode === 'now') {
          return (
            '睡眠周期プラン：' +
            anchorClock +
            'に入床 → 起床時刻 ' +
            clocks +
            '（入眠まで' +
            latency +
            '分・' +
            cycleMin +
            '分周期）。' +
            url
          );
        }
        return (
          '睡眠周期プラン：' +
          anchorClock +
          '起床 → 就寝時刻 ' +
          clocks +
          '（入眠まで' +
          latency +
          '分・' +
          cycleMin +
          '分周期）。' +
          url
        );
      },
      cycles: function (n) {
        return n + '周期';
      },
      dur: fmtDurJA,
      sleep: function (min) {
        return fmtDurJA(min) + 'の睡眠';
      },
      labelWake: '次の就寝タイム',
      labelNow: 'おすすめの起床タイム',
      badgeNow: '就寝時刻です',
      badgeIn: function (min) {
        return 'あと' + fmtDurJA(min);
      },
      badgeSleepNow: '今すぐ寝て',
      badgeWakeAt: function (clock) {
        return clock + ' 起床';
      },
      descNext: function (bedClock, cycles, wakeClock, until) {
        return (
          bedClock +
          'に入床すると' +
          cycles +
          '周期で' +
          wakeClock +
          'に目覚められます。' +
          (until > 0 ? 'あと' + fmtDurJA(until) + 'です。' : 'まさに今です。')
        );
      },
      descPassed: function (cycles, dur, wakeClock) {
        return (
          '今日の周期に合った就寝時刻はすべて過ぎました。今から入床しても、' +
          wakeClock +
          'の目覚ましまでに約' +
          cycles +
          '周期（' +
          dur +
          'の睡眠）は確保できます。'
        );
      },
      descNow: function (nowClock, latency, bestClock, cycles) {
        return (
          nowClock +
          'に入床し、入眠まで' +
          latency +
          '分とすると、' +
          cycles +
          '周期で' +
          bestClock +
          'に目覚められます。'
        );
      },
      noteNext: function (min) {
        return min > 0 ? 'あと' + fmtDurJA(min) : '今';
      },
      notePassed: '過ぎました',
      noteWake: function (latency, cycleMin) {
        return (
          '布団に入ってから' +
          latency +
          '分で眠りに入り、' +
          cycleMin +
          '分周期で眠る想定の時刻です。自分のリズムに合わせてスライダーで調整できます。'
        );
      },
      noteNow: function (latency, cycleMin) {
        return (
          '布団に入ってから' +
          latency +
          '分で眠りに入り、' +
          cycleMin +
          '分周期で眠る想定です。布団に入る時刻をスタートに計算します。'
        );
      },
      latencyUnit: function (v) {
        return v + '分';
      },
      cycleUnit: function (v) {
        return v + '分';
      }
    }
  };

  var api = {
    constants: {
      DAY: DAY,
      DEFAULT_CYCLE: DEFAULT_CYCLE,
      DEFAULT_LATENCY: DEFAULT_LATENCY,
      CYCLE_MIN: CYCLE_MIN,
      CYCLE_MAX: CYCLE_MAX,
      LATENCY_MIN: LATENCY_MIN,
      LATENCY_MAX: LATENCY_MAX,
      WAKE_CYCLES: WAKE_CYCLES,
      NOW_CYCLES: NOW_CYCLES
    },
    clamp: clamp,
    mod: mod,
    toMinutes: toMinutes,
    format24: format24,
    format12: format12,
    formatClock: formatClock,
    planFromWake: planFromWake,
    planFromNow: planFromNow,
    scheduleFromWake: scheduleFromWake,
    buildShareQuery: buildShareQuery,
    parseShareQuery: parseShareQuery,
    STR: STR
  };

  root.SleepCycleCalc = api;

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
      wake: el('wake-time'),
      now: el('now-time'),
      latency: el('latency'),
      cycle: el('cycle-len')
    };
    var out = {
      modeWake: el('mode-wake'),
      modeNow: el('mode-now'),
      panelWake: el('panel-wake'),
      panelNow: el('panel-now'),
      latencyOut: el('latency-out'),
      cycleOut: el('cycle-len-out'),
      statusLabel: el('status-label'),
      statusBadge: el('status-badge'),
      statusDesc: el('status-desc'),
      list: el('cycle-list'),
      note: el('results-note'),
      shareX: el('share-x'),
      copyBtn: el('btn-copy-link'),
      copyFeedback: el('copy-feedback'),
      copyFallback: el('copy-fallback')
    };
    if (!inputs.wake || !inputs.now || !inputs.latency || !inputs.cycle || !out.list) {
      return;
    }

    var mode = 'wake';
    var nowTouched = false;
    var lastShareText = '';

    function currentMinutes() {
      var d = new Date();
      return d.getHours() * 60 + d.getMinutes();
    }

    function setNowValue() {
      inputs.now.value = format24(currentMinutes());
    }

    setNowValue();

    inputs.now.addEventListener('input', function () {
      nowTouched = true;
    });
    inputs.now.addEventListener('change', function () {
      nowTouched = true;
    });

    function readOpts() {
      var latency = parseFloat(inputs.latency.value);
      var cycle = parseFloat(inputs.cycle.value);
      if (!isFinite(latency)) latency = DEFAULT_LATENCY;
      if (!isFinite(cycle)) cycle = DEFAULT_CYCLE;
      return {
        latency: clamp(latency, LATENCY_MIN, LATENCY_MAX),
        cycleMin: clamp(cycle, CYCLE_MIN, CYCLE_MAX)
      };
    }

    function buildRow(cycles, clock, note, state) {
      var li = doc.createElement('li');
      li.className = 'time-option';
      li.setAttribute('data-state', state || 'upcoming');

      var tag = doc.createElement('span');
      tag.className = 'time-cycles';
      tag.textContent = S.cycles(cycles);

      var main = doc.createElement('span');
      main.className = 'time-main';

      var strong = doc.createElement('strong');
      strong.className = 'time-clock';
      strong.textContent = clock;

      var sub = doc.createElement('span');
      sub.className = 'time-note';
      sub.textContent = note;

      main.appendChild(strong);
      main.appendChild(sub);
      li.appendChild(tag);
      li.appendChild(main);
      return li;
    }

    function update() {
      var o = readOpts();
      out.latencyOut.textContent = S.latencyUnit(Math.round(o.latency));
      out.cycleOut.textContent = S.cycleUnit(Math.round(o.cycleMin));

      var wakeMin = toMinutes(inputs.wake.value);
      if (!isFinite(wakeMin)) wakeMin = 7 * 60;

      var frag = doc.createDocumentFragment();
      var shareClocks = [];
      var shareAnchor = '';

      if (mode === 'wake') {
        var nowMin = currentMinutes();
        var sched = scheduleFromWake(wakeMin, nowMin, o);
        var wakeClock = formatClock(wakeMin, lang);
        shareAnchor = wakeClock;
        out.statusLabel.textContent = S.labelWake;

        if (sched.hasNext) {
          var next = sched.options[sched.nextIndex];
          var nextClock = formatClock(next.bedMin, lang);
          var nMin = Math.round(sched.nextUntilMin);
          if (nMin <= 0) {
            out.statusBadge.textContent = S.badgeNow;
            out.statusBadge.setAttribute('data-level', 'moderate');
          } else {
            out.statusBadge.textContent = S.badgeIn(nMin);
            out.statusBadge.setAttribute('data-level', nMin <= 45 ? 'moderate' : 'low');
          }
          out.statusDesc.textContent = S.descNext(nextClock, next.cycles, wakeClock, nMin);
        } else {
          out.statusBadge.textContent = S.badgeSleepNow;
          out.statusBadge.setAttribute('data-level', 'high');
          out.statusDesc.textContent = S.descPassed(
            String(Math.round(sched.cyclesLeft * 10) / 10),
            S.dur(sched.sleepLeftMin),
            wakeClock
          );
        }

        sched.options.forEach(function (item) {
          var st = item.state === 'passed' ? 'passed' : item.state === 'next' ? 'next' : 'upcoming';
          var note = S.sleep(item.sleepMin);
          if (st === 'next') note += ' · ' + S.noteNext(Math.round(item.untilMin));
          else if (st === 'passed') note += ' · ' + S.notePassed;
          shareClocks.push(formatClock(item.bedMin, lang));
          frag.appendChild(buildRow(item.cycles, formatClock(item.bedMin, lang), note, st));
        });
        out.note.textContent = S.noteWake(Math.round(o.latency), Math.round(o.cycleMin));
      } else {
        var bedMin = toMinutes(inputs.now.value);
        if (!isFinite(bedMin)) bedMin = currentMinutes();
        var plan = planFromNow(bedMin, o);
        var best = plan[plan.length - 1];
        var bestClock = formatClock(best.wakeMin, lang);
        shareAnchor = formatClock(bedMin, lang);

        out.statusLabel.textContent = S.labelNow;
        out.statusBadge.textContent = S.badgeWakeAt(bestClock);
        out.statusBadge.setAttribute('data-level', 'low');
        out.statusDesc.textContent = S.descNow(
          formatClock(bedMin, lang),
          Math.round(o.latency),
          bestClock,
          best.cycles
        );

        plan.forEach(function (item) {
          var st = item.cycles === best.cycles ? 'next' : 'upcoming';
          shareClocks.push(formatClock(item.wakeMin, lang));
          frag.appendChild(
            buildRow(item.cycles, formatClock(item.wakeMin, lang), S.sleep(item.sleepMin), st)
          );
        });
        out.note.textContent = S.noteNow(Math.round(o.latency), Math.round(o.cycleMin));
      }

      while (out.list.firstChild) {
        out.list.removeChild(out.list.firstChild);
      }
      out.list.appendChild(frag);

      lastShareText = S.shareText(
        mode,
        shareAnchor,
        shareClocks.join(' / '),
        Math.round(o.latency),
        Math.round(o.cycleMin),
        ''
      ).replace(/\s+$/, '');
      if (out.shareX) {
        out.shareX.setAttribute('href', shareIntentUrl(lastShareText, withShareUtm(currentShareUrl())));
      }
    }

    /* ---------- Share link + copy ---------- */

    function readState() {
      var o = readOpts();
      return {
        mode: mode,
        wake: inputs.wake.value,
        now: inputs.now.value,
        latency: o.latency,
        cycleMin: o.cycleMin
      };
    }

    function currentShareUrl() {
      var base = typeof location !== 'undefined' ? location.origin + location.pathname : '';
      return base + buildShareQuery(readState());
    }

    var feedbackTimer = null;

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
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof window !== 'undefined' && window.isSecureContext) {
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
        var url = currentShareUrl();
        var text = lastShareText ? lastShareText + '\n' + url : url;
        copyText(text).then(function (ok) {
          showCopyResult(ok, text);
        });
      });
    }

    /* ---------- Restore shared inputs from the query string ---------- */

    function applyQuery() {
      if (typeof location === 'undefined' || !location.search) return;
      var q = parseShareQuery(location.search);
      if (q.wake) inputs.wake.value = q.wake;
      if (q.now) {
        inputs.now.value = q.now;
        nowTouched = true;
      }
      if (q.latency !== undefined) inputs.latency.value = String(q.latency);
      if (q.cycleMin !== undefined) inputs.cycle.value = String(q.cycleMin);
      if (q.mode === 'now') {
        nowTouched = true;
        setMode('now');
      }
    }

    function setMode(next) {
      mode = next === 'now' ? 'now' : 'wake';
      out.modeWake.setAttribute('aria-pressed', String(mode === 'wake'));
      out.modeNow.setAttribute('aria-pressed', String(mode === 'now'));
      out.panelWake.hidden = mode !== 'wake';
      out.panelNow.hidden = mode !== 'now';
      if (mode === 'now' && !nowTouched) setNowValue();
      update();
    }

    out.modeWake.addEventListener('click', function () {
      setMode('wake');
    });
    out.modeNow.addEventListener('click', function () {
      setMode('now');
    });

    [inputs.wake, inputs.now, inputs.latency, inputs.cycle].forEach(function (node) {
      node.addEventListener('input', update);
      node.addEventListener('change', update);
    });

    applyQuery();
    setMode(mode);

    if (typeof setInterval === 'function') {
      setInterval(function () {
        if (mode === 'wake') {
          update();
        } else if (!nowTouched) {
          setNowValue();
          update();
        }
      }, 30000);
    }
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initDom);
    } else {
      initDom();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
