/* Sleep Micro Tools — Caffeine Half-Life & Bedtime Cutoff Calculator
 *
 * 100% client-side. Nothing typed here leaves the browser.
 * Pure calculation helpers are exposed on globalThis.CaffeineCalc for tests.
 *
 * Model
 *   C(t) = C0 × 0.5^(t / t½)   (first-order elimination, one-compartment)
 *   Half-life t½ is adjustable 3–7 h, default 5 h (common literature range).
 *   "Mostly cleared" line: less than 30 mg left at bedtime.
 *   Cutoff: finish your total caffeine at least t½ × log2(total / 30) hours
 *   before bedtime so that under 30 mg remains.
 *   Educational wellness calculator — not medical advice.
 */
(function (root) {
  'use strict';

  var DAY = 1440;
  var DEFAULT_HALF_LIFE = 5;
  var HALF_LIFE_MIN = 3;
  var HALF_LIFE_MAX = 7;
  var THRESHOLD_MG = 30;
  var MODERATE_MG = 30;
  var HIGH_MG = 60;
  var PRESET_MG = {
    coffee: 95,
    espresso: 75,
    'green-tea': 30,
    'black-tea': 50,
    energy: 80,
    cola: 35,
    decaf: 5
  };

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

  function hoursBetween(fromMin, toMin) {
    return mod(toMin - fromMin, DAY) / 60;
  }

  function readHalfLife(value) {
    var hl = Number(value);
    return clamp(isFinite(hl) && hl > 0 ? hl : DEFAULT_HALF_LIFE, HALF_LIFE_MIN, HALF_LIFE_MAX);
  }

  function remainingMg(c0, hours, halfLife) {
    var mg = Number(c0);
    var hl = readHalfLife(halfLife);
    if (!(mg > 0) || !isFinite(mg)) return 0;
    var h = Number(hours);
    if (!isFinite(h) || h < 0) h = 0;
    return mg * Math.pow(0.5, h / hl);
  }

  function levelFor(mg) {
    if (!(mg >= MODERATE_MG)) return 'low';
    if (mg < HIGH_MG) return 'moderate';
    return 'high';
  }

  function normalizeIntakes(intakes) {
    var list = [];
    if (!intakes || !intakes.length) return list;
    for (var i = 0; i < intakes.length; i++) {
      var d = intakes[i] || {};
      var mg = Number(d.mg);
      var t = Number(d.timeMin);
      if (mg > 0 && isFinite(mg) && isFinite(t)) {
        list.push({ mg: mg, timeMin: mod(t, DAY) });
      }
    }
    return list;
  }

  function evaluate(intakes, bedtimeMin, halfLife, thresholdMg) {
    var hl = readHalfLife(halfLife);
    var threshold = Number(thresholdMg);
    if (!isFinite(threshold) || threshold <= 0) threshold = THRESHOLD_MG;
    var bed = mod(Number(bedtimeMin) || 0, DAY);
    var active = normalizeIntakes(intakes);
    var totalMg = 0;
    var remaining = 0;
    var rows = active.map(function (d) {
      var elapsedHours = hoursBetween(d.timeMin, bed);
      var left = remainingMg(d.mg, elapsedHours, hl);
      totalMg += d.mg;
      remaining += left;
      return {
        mg: d.mg,
        timeMin: d.timeMin,
        elapsedHours: elapsedHours,
        remainingMg: left
      };
    });

    var latestTime = null;
    var latestElapsed = Infinity;
    rows.forEach(function (r) {
      if (r.elapsedHours < latestElapsed) {
        latestElapsed = r.elapsedHours;
        latestTime = r.timeMin;
      }
    });
    var atLatest = 0;
    if (latestTime != null) {
      rows.forEach(function (r) {
        atLatest += remainingMg(r.mg, hoursBetween(r.timeMin, latestTime), hl);
      });
    }

    var cutoffHoursBefore = totalMg > threshold ? (hl * Math.log(totalMg / threshold)) / Math.LN2 : 0;
    var cutoffMin = mod(Math.round(bed - cutoffHoursBefore * 60), DAY);

    return {
      halfLife: hl,
      thresholdMg: threshold,
      bedtimeMin: bed,
      totalMg: totalMg,
      rows: rows,
      remainingMg: remaining,
      level: levelFor(remaining),
      cutoffMin: cutoffMin,
      cutoffHoursBefore: cutoffHoursBefore,
      latestTime: latestTime,
      atLatest: atLatest
    };
  }

  /* ---------- Curve + step-down helpers ---------- */

  function mgAtOffset(offsets, e, halfLife) {
    var total = 0;
    for (var i = 0; i < offsets.length; i++) {
      var d = offsets[i];
      if (e <= d.e + 1e-9) {
        var since = Math.max(0, d.e - e);
        total += d.mg * Math.pow(0.5, since / halfLife);
      }
    }
    return total;
  }

  function offsetList(intakes, bedtimeMin) {
    var bed = mod(Number(bedtimeMin) || 0, DAY);
    return normalizeIntakes(intakes).map(function (d) {
      return { mg: d.mg, timeMin: d.timeMin, e: hoursBetween(d.timeMin, bed) };
    });
  }

  function curveSeries(intakes, bedtimeMin, halfLife, samples) {
    var hl = readHalfLife(halfLife);
    var offsets = offsetList(intakes, bedtimeMin);
    var maxE = 0;
    offsets.forEach(function (d) {
      if (d.e > maxE) maxE = d.e;
    });
    var spanE = Math.max(maxE, 1);
    var n = Math.max(8, samples || 96);
    var points = [];
    var maxMg = 0;
    for (var i = 0; i <= n; i++) {
      var e = spanE - (spanE * i) / n;
      var mg = mgAtOffset(offsets, e, hl);
      if (mg > maxMg) maxMg = mg;
      points.push({ e: e, mg: mg });
    }
    return {
      halfLife: hl,
      points: points,
      maxE: spanE,
      maxMg: maxMg,
      totalMg: offsets.reduce(function (s, d) {
        return s + d.mg;
      }, 0)
    };
  }

  function intakeDots(intakes, bedtimeMin, halfLife) {
    var hl = readHalfLife(halfLife);
    var offsets = offsetList(intakes, bedtimeMin);
    offsets.sort(function (a, b) {
      return b.e - a.e;
    });
    return offsets.map(function (d) {
      return { timeMin: d.timeMin, e: d.e, mg: mgAtOffset(offsets, d.e, hl) };
    });
  }

  function decaySteps(ev, steps) {
    var out = [];
    if (!ev || ev.latestTime == null || !(ev.atLatest > 0)) return out;
    var n = steps || 5;
    for (var k = 0; k < n; k++) {
      out.push({
        step: k,
        timeMin: mod(ev.latestTime + k * ev.halfLife * 60, DAY),
        mg: ev.atLatest * Math.pow(0.5, k)
      });
    }
    return out;
  }

  function niceMax(value) {
    var v = Number(value);
    if (!(v > 0)) return THRESHOLD_MG;
    var step;
    if (v <= 40) step = 10;
    else if (v <= 100) step = 20;
    else if (v <= 200) step = 25;
    else if (v <= 500) step = 50;
    else step = 100;
    return Math.max(THRESHOLD_MG, Math.ceil(v / step) * step);
  }

  /* ---------- Share link (query string) ---------- */

  var DRINK_TYPES = ['none', 'coffee', 'espresso', 'green-tea', 'black-tea', 'energy', 'cola', 'decaf', 'custom'];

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

  function fmtShareMg(mg) {
    return String(Math.round(Number(mg) * 10) / 10);
  }

  /* ?bed=23:00&hl=5&d1=coffee,95,15:00&d2=green-tea,30,18:00&d3=none */
  function buildShareQuery(state) {
    var st = state || {};
    var parts = [];
    var bedMin = toMinutes(st.bed);
    parts.push('bed=' + (isFinite(bedMin) ? format24(bedMin) : '23:00'));
    var hl = Number(st.halfLife);
    if (!isFinite(hl)) hl = DEFAULT_HALF_LIFE;
    parts.push('hl=' + String(Math.round(hl * 10) / 10));
    var drinks = st.drinks || [];
    for (var i = 0; i < 3; i++) {
      var d = drinks[i];
      var val = 'none';
      if (d && d.type && d.type !== 'none' && DRINK_TYPES.indexOf(d.type) >= 0) {
        var mg = Number(d.mg);
        var tm = toMinutes(d.time);
        if (isFinite(mg) && mg > 0 && isFinite(tm)) {
          val = d.type + ',' + fmtShareMg(mg) + ',' + format24(tm);
        }
      }
      parts.push('d' + (i + 1) + '=' + val);
    }
    return '?' + parts.join('&');
  }

  /* Only valid values are returned; an invalid drink row or number is left out
   * so the page keeps its default for that row. */
  function parseShareQuery(search) {
    var out = {};
    var p = parseQueryString(search);
    function has(k) {
      return Object.prototype.hasOwnProperty.call(p, k);
    }
    if (has('bed')) {
      var b = toMinutes(p.bed);
      if (isFinite(b)) out.bed = format24(b);
    }
    if (has('hl')) {
      var hlRaw = String(p.hl).trim();
      if (/^\d+(\.\d+)?$/.test(hlRaw)) {
        var hl = parseFloat(hlRaw);
        if (isFinite(hl) && hl >= HALF_LIFE_MIN && hl <= HALF_LIFE_MAX) out.halfLife = Math.round(hl * 2) / 2;
      }
    }
    var drinks = [];
    var any = false;
    for (var i = 1; i <= 3; i++) {
      var key = 'd' + i;
      if (!has(key)) {
        drinks.push(null);
        continue;
      }
      var raw = String(p[key]).trim();
      if (raw === 'none') {
        drinks.push({ type: 'none' });
        any = true;
        continue;
      }
      var seg = raw.split(',');
      if (seg.length !== 3) {
        drinks.push(null);
        continue;
      }
      var type = seg[0].trim();
      var mgRaw = seg[1].trim();
      var tm = toMinutes(seg[2].trim());
      if (DRINK_TYPES.indexOf(type) < 0 || type === 'none') {
        drinks.push(null);
        continue;
      }
      if (!/^\d+(\.\d+)?$/.test(mgRaw)) {
        drinks.push(null);
        continue;
      }
      var mg = parseFloat(mgRaw);
      if (!(mg > 0) || mg > 1000 || !isFinite(tm)) {
        drinks.push(null);
        continue;
      }
      if (type !== 'custom' && PRESET_MG[type] != null && Math.round(mg * 10) / 10 !== PRESET_MG[type]) {
        type = 'custom';
      }
      drinks.push({ type: type, mg: mg, time: format24(tm) });
      any = true;
    }
    if (any) out.drinks = drinks;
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
      shareText: function (rem, total, bedClock, cutoffClock, hl, url) {
        return (
          'Caffeine at bedtime: about ' +
          rem +
          ' mg left at ' +
          bedClock +
          ' from ' +
          total +
          ' mg (half-life ' +
          hl +
          ' h, last-caffeine time ' +
          cutoffClock +
          '). ' +
          url
        );
      },
      levels: { low: 'Mostly cleared', moderate: 'Some may remain', high: 'Likely still active' },
      desc: {
        empty: 'Add a drink above to see how much caffeine is left at bedtime.',
        low: function (rem, bed) {
          return 'About ' + rem + ' mg is left at ' + bed + ' — below the 30 mg "mostly cleared" line.';
        },
        moderate: function (rem, bed) {
          return (
            'About ' +
            rem +
            ' mg is still in your system at ' +
            bed +
            '. Some people notice that much — finish caffeine earlier to get under 30 mg.'
          );
        },
        high: function (rem, bed) {
          return (
            'About ' +
            rem +
            ' mg is still active at ' +
            bed +
            '. Move your last caffeinated drink earlier for an easier night.'
          );
        }
      },
      totalFrom: function (total) {
        return 'from ' + total + ' mg total';
      },
      cutoffSub: function (dur, bedClock) {
        return 'at least ' + dur + ' before your ' + bedClock + ' bedtime';
      },
      cutoffNone: 'your total is already under 30 mg — no earlier cutoff needed',
      halfLife: function (v) {
        return v + ' h';
      },
      dur: fmtDurEN,
      mg: function (v) {
        return v + ' mg';
      },
      thresholdLabel: function (mg) {
        return mg + ' mg line';
      },
      bedtimeAxis: function (clock) {
        return 'Bedtime ' + clock;
      },
      atLastDrink: function (clock) {
        return 'At ' + clock + ' (last drink)';
      },
      plusHalfLives: function (k, clock) {
        return 'After ' + k + (k === 1 ? ' half-life' : ' half-lives') + ' (' + clock + ')';
      },
      caption: function (total, rem, bedClock, hl) {
        return (
          total +
          ' mg of caffeine at the first drink → about ' +
          rem +
          ' mg at ' +
          bedClock +
          ' bedtime (half-life ' +
          hl +
          ' h).'
        );
      },
      captionEmpty: 'Add at least one drink to draw the curve.'
    },
    ja: {
      copied: 'コピーしました',
      copyFail: '自動でコピーできませんでした。下の欄からコピーしてください。',
      shareText: function (rem, total, bedClock, cutoffClock, hl, url) {
        return (
          '就寝時（' +
          bedClock +
          '）のカフェイン残量：約' +
          rem +
          ' mg（合計' +
          total +
          ' mg・半減期' +
          hl +
          '時間・最後のカフェイン ' +
          cutoffClock +
          '）。' +
          url
        );
      },
      levels: { low: 'ほぼ抜けた', moderate: '少し残る', high: 'しっかり残る' },
      desc: {
        empty: '上の飲み物をえらぶと、就寝時に残るカフェイン量が表示されます。',
        low: function (rem, bed) {
          return bed + '時点の残量は約' + rem + ' mg。目安の30 mgを下回り、ほぼ抜けています。';
        },
        moderate: function (rem, bed) {
          return (
            bed +
            '時点でも約' +
            rem +
            ' mgが体内に残っています。人によっては影響を感じる量。30 mg未満にするには、もっと早めに切り上げましょう。'
          );
        },
        high: function (rem, bed) {
          return (
            bed +
            '時点でも約' +
            rem +
            ' mgが効いている可能性があります。最後のカフェインをもう少し早めにしましょう。'
          );
        }
      },
      totalFrom: function (total) {
        return '合計 ' + total + ' mg から';
      },
      cutoffSub: function (dur, bedClock) {
        return '就寝 ' + bedClock + ' の少なくとも' + dur + '前';
      },
      cutoffNone: '合計がすでに30 mg未満なので、早めに切り上げる必要はありません',
      halfLife: function (v) {
        return v + '時間';
      },
      dur: fmtDurJA,
      mg: function (v) {
        return v + ' mg';
      },
      thresholdLabel: function (mg) {
        return mg + ' mg ライン';
      },
      bedtimeAxis: function (clock) {
        return '就寝 ' + clock;
      },
      atLastDrink: function (clock) {
        return clock + '（最後の一杯）';
      },
      plusHalfLives: function (k, clock) {
        return k + '半減期後（' + clock + '）';
      },
      caption: function (total, rem, bedClock, hl) {
        return (
          '最初の一杯で合計' +
          total +
          ' mg → 就寝 ' +
          bedClock +
          ' 時点で約' +
          rem +
          ' mg（半減期 ' +
          hl +
          '時間）。'
        );
      },
      captionEmpty: '飲み物を1つ以上入れるとグラフが表示されます。'
    }
  };

  var api = {
    constants: {
      DAY: DAY,
      DEFAULT_HALF_LIFE: DEFAULT_HALF_LIFE,
      HALF_LIFE_MIN: HALF_LIFE_MIN,
      HALF_LIFE_MAX: HALF_LIFE_MAX,
      THRESHOLD_MG: THRESHOLD_MG,
      MODERATE_MG: MODERATE_MG,
      HIGH_MG: HIGH_MG,
      PRESET_MG: PRESET_MG
    },
    clamp: clamp,
    mod: mod,
    toMinutes: toMinutes,
    format24: format24,
    format12: format12,
    formatClock: formatClock,
    hoursBetween: hoursBetween,
    remainingMg: remainingMg,
    levelFor: levelFor,
    evaluate: evaluate,
    curveSeries: curveSeries,
    intakeDots: intakeDots,
    decaySteps: decaySteps,
    niceMax: niceMax,
    buildShareQuery: buildShareQuery,
    parseShareQuery: parseShareQuery,
    STR: STR
  };

  root.CaffeineCalc = api;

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
    var SVG_NS = 'http://www.w3.org/2000/svg';

    function el(id) {
      return doc.getElementById(id);
    }

    var rows = [1, 2, 3].map(function (n) {
      return {
        type: el('drink-type-' + n),
        mg: el('drink-mg-' + n),
        time: el('drink-time-' + n),
        extra: el('drink-extra-' + n)
      };
    });
    var inputs = {
      bed: el('bed-time'),
      half: el('half-life')
    };
    var out = {
      halfOut: el('half-life-out'),
      badge: el('bedtime-badge'),
      desc: el('bedtime-desc'),
      remaining: el('remaining-value'),
      total: el('total-mg'),
      cutoff: el('cutoff-value'),
      cutoffSub: el('cutoff-sub'),
      chart: el('decay-chart'),
      grid: el('chart-grid'),
      fill: el('chart-fill'),
      line: el('chart-line'),
      dots: el('chart-dots'),
      labels: el('chart-labels'),
      caption: el('chart-caption'),
      halfList: el('half-life-list'),
      shareX: el('share-x'),
      copyBtn: el('btn-copy-link'),
      copyFeedback: el('copy-feedback'),
      copyFallback: el('copy-fallback')
    };
    if (!rows[0].type || !inputs.bed || !inputs.half || !out.chart) {
      return;
    }
    var lastShareText = '';

    function syncRow(row) {
      if (!row || !row.type) return;
      var v = row.type.value;
      var off = v === 'none';
      if (row.extra) row.extra.hidden = off;
      if (!off && v !== 'custom' && PRESET_MG[v] != null && row.mg) {
        row.mg.value = String(PRESET_MG[v]);
      }
    }

    rows.forEach(function (row) {
      if (!row.type) return;
      syncRow(row);
      row.type.addEventListener('change', function () {
        syncRow(row);
        update();
      });
      if (row.mg) {
        row.mg.addEventListener('input', function () {
          if (!row.type) return;
          var v = row.type.value;
          if (v !== 'none' && v !== 'custom' && PRESET_MG[v] != null) {
            var cur = parseFloat(row.mg.value);
            if (cur !== PRESET_MG[v]) row.type.value = 'custom';
          }
          update();
        });
        row.mg.addEventListener('change', update);
      }
      if (row.time) {
        row.time.addEventListener('input', update);
        row.time.addEventListener('change', update);
      }
    });

    inputs.bed.addEventListener('input', update);
    inputs.bed.addEventListener('change', update);
    inputs.half.addEventListener('input', update);
    inputs.half.addEventListener('change', update);

    function collectIntakes() {
      var list = [];
      rows.forEach(function (row) {
        if (!row.type || row.type.value === 'none') return;
        var mg = parseFloat(row.mg ? row.mg.value : '');
        var t = toMinutes(row.time ? row.time.value : '');
        if (!(mg > 0) || !isFinite(t)) return;
        list.push({ mg: clamp(mg, 0, 1000), timeMin: t });
      });
      return list;
    }

    function svgEl(name, attrs, text) {
      var node = doc.createElementNS(SVG_NS, name);
      if (attrs) {
        Object.keys(attrs).forEach(function (k) {
          node.setAttribute(k, attrs[k]);
        });
      }
      if (text != null) node.textContent = text;
      return node;
    }

    function clearNode(node) {
      if (!node) return;
      while (node.firstChild) node.removeChild(node.firstChild);
    }

    function fmtMgValue(v) {
      return S.mg(String(Math.round(v)));
    }

    function drawChart(ev, bedMin, series, intakes) {
      clearNode(out.grid);
      clearNode(out.dots);
      clearNode(out.labels);
      out.line.setAttribute('d', '');
      out.fill.setAttribute('d', '');

      var L = 38;
      var R = 348;
      var T = 16;
      var B = 178;
      var spanE = series.maxE > 0 ? series.maxE : 1;
      var yMax = niceMax(series.maxMg);

      function xOf(e) {
        return L + ((spanE - e) / spanE) * (R - L);
      }
      function yOf(mg) {
        return B - (clamp(mg, 0, yMax) / yMax) * (B - T);
      }

      for (var i = 0; i <= 4; i++) {
        var val = (yMax * i) / 4;
        var y = yOf(val);
        out.grid.appendChild(svgEl('line', { x1: L, y1: y, x2: R, y2: y, class: 'chart-grid' }));
        out.grid.appendChild(
          svgEl('text', { x: L - 6, y: y + 4, 'text-anchor': 'end', class: 'chart-axis' }, String(Math.round(val)))
        );
      }

      if (ev.totalMg > 0 && THRESHOLD_MG < yMax) {
        var yTh = yOf(THRESHOLD_MG);
        out.grid.appendChild(svgEl('line', { x1: L, y1: yTh, x2: R, y2: yTh, class: 'chart-threshold' }));
        out.grid.appendChild(
          svgEl('text', { x: L + 2, y: yTh - 5, 'text-anchor': 'start', class: 'chart-label' }, S.thresholdLabel(THRESHOLD_MG))
        );
      }

      var pts = series.points;
      if (ev.totalMg > 0 && pts.length) {
        var dLine = pts
          .map(function (p, idx) {
            return (idx ? 'L' : 'M') + xOf(p.e).toFixed(1) + ' ' + yOf(p.mg).toFixed(1);
          })
          .join(' ');
        out.line.setAttribute('d', dLine);
        out.fill.setAttribute('d', dLine + ' L' + R + ' ' + B + ' L' + L + ' ' + B + ' Z');

        var dots = intakeDots(intakes, bedMin, series.halfLife);
        dots.forEach(function (dot) {
          var cx = xOf(dot.e);
          var cy = yOf(dot.mg);
          out.dots.appendChild(svgEl('circle', { cx: cx.toFixed(1), cy: cy.toFixed(1), r: 4, class: 'chart-dot' }));
          var anchor = cx < L + 36 ? 'start' : cx > R - 36 ? 'end' : 'middle';
          var labelY = cy - 8;
          if (labelY < T + 12) labelY = cy + 17;
          out.dots.appendChild(
            svgEl(
              'text',
              { x: cx.toFixed(1), y: labelY.toFixed(1), 'text-anchor': anchor, class: 'chart-label' },
              fmtMgValue(dot.mg)
            )
          );
        });

        var bedY = yOf(ev.remainingMg);
        out.dots.appendChild(
          svgEl('circle', { cx: R, cy: bedY.toFixed(1), r: 4.5, class: 'chart-dot chart-dot--bed' })
        );
        out.dots.appendChild(
          svgEl(
            'text',
            {
              x: R,
              y: Math.max(T + 10, bedY - 8).toFixed(1),
              'text-anchor': 'end',
              class: 'chart-label chart-label--bed'
            },
            fmtMgValue(ev.remainingMg)
          )
        );

        if (dots.length) {
          out.labels.appendChild(
            svgEl('text', { x: L, y: B + 16, 'text-anchor': 'start', class: 'chart-axis' }, formatClock(dots[0].timeMin, lang))
          );
        }
      }
      out.labels.appendChild(
        svgEl('text', { x: R, y: B + 16, 'text-anchor': 'end', class: 'chart-axis' }, S.bedtimeAxis(formatClock(bedMin, lang)))
      );
    }

    function update() {
      var half = parseFloat(inputs.half.value);
      if (!isFinite(half)) half = DEFAULT_HALF_LIFE;

      out.halfOut.textContent = S.halfLife(half);

      var bedMin = toMinutes(inputs.bed.value);
      if (!isFinite(bedMin)) bedMin = 23 * 60;
      var bedClock = formatClock(bedMin, lang);
      var intakes = collectIntakes();
      var ev = evaluate(intakes, bedMin, half);

      out.badge.textContent = S.levels[ev.level];
      out.badge.setAttribute('data-level', ev.level);
      out.desc.textContent = ev.totalMg > 0 ? S.desc[ev.level](fmtMgValue(ev.remainingMg), bedClock) : S.desc.empty;

      out.remaining.textContent = ev.totalMg > 0 ? fmtMgValue(ev.remainingMg) : S.mg('0');
      out.total.textContent = S.totalFrom(String(Math.round(ev.totalMg)));
      out.cutoff.textContent = ev.totalMg > 0 ? formatClock(ev.cutoffMin, lang) : '—';
      if (ev.totalMg <= 0) {
        out.cutoffSub.textContent = '';
      } else if (ev.cutoffHoursBefore > 0) {
        out.cutoffSub.textContent = S.cutoffSub(S.dur(ev.cutoffHoursBefore * 60), bedClock);
      } else {
        out.cutoffSub.textContent = S.cutoffNone;
      }

      var series = curveSeries(intakes, bedMin, half);
      drawChart(ev, bedMin, series, intakes);

      if (ev.totalMg > 0) {
        out.caption.textContent = S.caption(
          String(Math.round(ev.totalMg)),
          String(Math.round(ev.remainingMg)),
          bedClock,
          String(ev.halfLife)
        );
      } else {
        out.caption.textContent = S.captionEmpty;
      }

      lastShareText = S.shareText(
        fmtMgValue(ev.totalMg > 0 ? ev.remainingMg : 0),
        String(Math.round(ev.totalMg)),
        bedClock,
        ev.totalMg > 0 ? formatClock(ev.cutoffMin, lang) : '—',
        String(ev.halfLife),
        ''
      ).replace(/\s+$/, '');
      if (out.shareX) {
        out.shareX.setAttribute('href', shareIntentUrl(lastShareText, withShareUtm(currentShareUrl())));
      }

      clearNode(out.halfList);
      if (ev.totalMg > 0) {
        var maxStepMg = Math.max(ev.atLatest, 1);
        decaySteps(ev).forEach(function (step) {
          var li = doc.createElement('li');
          li.className = 'half-item' + (step.mg < THRESHOLD_MG ? ' is-low' : '');

          var head = doc.createElement('div');
          head.className = 'half-head';

          var when = doc.createElement('span');
          when.textContent =
            step.step === 0
              ? S.atLastDrink(formatClock(step.timeMin, lang))
              : S.plusHalfLives(step.step, formatClock(step.timeMin, lang));

          var val = doc.createElement('span');
          val.textContent = fmtMgValue(step.mg);

          head.appendChild(when);
          head.appendChild(val);

          var bar = doc.createElement('div');
          bar.className = 'half-bar';
          var fill = doc.createElement('i');
          fill.style.width = Math.max(2, Math.round((step.mg / maxStepMg) * 100)) + '%';
          bar.appendChild(fill);

          li.appendChild(head);
          li.appendChild(bar);
          out.halfList.appendChild(li);
        });
      }
    }

    /* ---------- Share link + copy ---------- */

    function readState() {
      var hl = parseFloat(inputs.half.value);
      if (!isFinite(hl)) hl = DEFAULT_HALF_LIFE;
      var drinks = rows.map(function (row) {
        if (!row || !row.type) return { type: 'none' };
        var type = row.type.value;
        if (type === 'none') return { type: 'none' };
        return {
          type: type,
          mg: parseFloat(row.mg ? row.mg.value : ''),
          time: row.time ? row.time.value : ''
        };
      });
      return { bed: inputs.bed.value, halfLife: hl, drinks: drinks };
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
      if (q.bed) inputs.bed.value = q.bed;
      if (q.halfLife !== undefined) inputs.half.value = String(q.halfLife);
      if (q.drinks) {
        for (var i = 0; i < 3; i++) {
          var d = q.drinks[i];
          var row = rows[i];
          if (!d || !row || !row.type) continue;
          if (d.type === 'none') {
            row.type.value = 'none';
            if (row.extra) row.extra.hidden = true;
          } else {
            row.type.value = d.type;
            if (row.mg) row.mg.value = String(d.mg);
            if (row.time) row.time.value = d.time;
            if (row.extra) row.extra.hidden = false;
          }
        }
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
