/* Sleep Micro Tools — Bedroom Humidity, Dew Point & Dehumidifier Cost Calculator
 *
 * 100% client-side. Nothing typed here leaves the browser.
 * Pure calculation helpers are exposed on globalThis.HumidityCalc for tests.
 *
 * Formulas
 *   Dew point (Magnus, Alduchov & Eskridge 1996): a = 17.625, b = 243.04 (°C)
 *     gamma = ln(RH/100) + a*T/(b+T);  Td = b*gamma/(a-gamma)
 *   Estimated inner window-glass temperature (typical double glazing):
 *     Tglass = Tout + 0.55 * (Tin - Tout)
 *   Mold risk  : RH < 55% low, 55–64% moderate, >= 65% high
 *   Condensation: glass at/below dew point high, within 2.5°C above moderate, else low
 *   Cost        : (W/1000) * hours/day * days * rate
 */
(function (root) {
  'use strict';

  var MAGNUS_A = 17.625;
  var MAGNUS_B = 243.04;
  var GLASS_FACTOR = 0.55;
  var DAYS_PER_MONTH = 30;
  var DAYS_PER_YEAR = 365;
  var RH_MIN = 20;
  var RH_MAX = 95;
  var TARGET_MIN = 40;
  var TARGET_MAX = 50;
  var MOLD_MODERATE_RH = 55;
  var MOLD_HIGH_RH = 65;
  var COND_MODERATE_MARGIN_C = 2.5;
  var LEVEL_RANK = { low: 0, moderate: 1, high: 2 };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function cToF(c) {
    return (c * 9) / 5 + 32;
  }

  function fToC(f) {
    return ((f - 32) * 5) / 9;
  }

  function dewPointC(tempC, rhPercent) {
    var rh = clamp(Number(rhPercent), 0.1, 100);
    var gamma = Math.log(rh / 100) + (MAGNUS_A * tempC) / (MAGNUS_B + tempC);
    return (MAGNUS_B * gamma) / (MAGNUS_A - gamma);
  }

  function glassTempC(indoorC, outdoorC) {
    return outdoorC + GLASS_FACTOR * (indoorC - outdoorC);
  }

  function comfortBand(dewC) {
    if (dewC < 10) return 'dry';
    if (dewC < 13) return 'comfortable';
    if (dewC < 16) return 'slightlyHumid';
    if (dewC < 19) return 'muggy';
    return 'sticky';
  }

  function assess(indoorC, rhPercent, outdoorC) {
    var dew = dewPointC(indoorC, rhPercent);
    var glass = glassTempC(indoorC, outdoorC);
    var margin = glass - dew;
    var condensation =
      margin <= 0 ? 'high' : margin <= COND_MODERATE_MARGIN_C ? 'moderate' : 'low';
    var mold =
      rhPercent >= MOLD_HIGH_RH ? 'high' : rhPercent >= MOLD_MODERATE_RH ? 'moderate' : 'low';
    var overall = LEVEL_RANK[mold] >= LEVEL_RANK[condensation] ? mold : condensation;
    var drivers = [];
    if (overall !== 'low') {
      if (mold === overall) drivers.push('mold');
      if (condensation === overall) drivers.push('condensation');
    }
    return {
      dewPointC: dew,
      glassTempC: glass,
      marginC: margin,
      condensation: condensation,
      mold: mold,
      overall: overall,
      drivers: drivers,
      comfort: comfortBand(dew)
    };
  }

  function energyCost(watts, hoursPerDay, ratePerKwh) {
    var kwhDay = (watts / 1000) * hoursPerDay;
    var kwhMonth = kwhDay * DAYS_PER_MONTH;
    var kwhYear = kwhDay * DAYS_PER_YEAR;
    return {
      kwhDay: kwhDay,
      kwhMonth: kwhMonth,
      kwhYear: kwhYear,
      costDay: kwhDay * ratePerKwh,
      costMonth: kwhMonth * ratePerKwh,
      costYear: kwhYear * ratePerKwh
    };
  }

  /* ---------- Share link (query string) ---------- */

  var SHARE_BOUNDS = {
    C: { tMin: 5, tMax: 40, outMin: -20, outMax: 45 },
    F: { tMin: 41, tMax: 104, outMin: -4, outMax: 113 }
  };
  var WATT_MIN = 0;
  var WATT_MAX = 3000;

  function rateMaxFor(lang) {
    return lang === 'ja' ? 200 : 5;
  }

  function fmtShareNum(v) {
    return String(Math.round(Number(v) * 100) / 100);
  }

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

  function buildShareQuery(state) {
    var st = state || {};
    var unit = st.unit === 'F' ? 'F' : 'C';
    var parts = [
      't=' + fmtShareNum(st.inTemp),
      'rh=' + Math.round(Number(st.rh)),
      'out=' + fmtShareNum(st.outTemp),
      'w=' + fmtShareNum(st.watt),
      'h=' + fmtShareNum(st.hours),
      'r=' + fmtShareNum(st.rate)
    ];
    if (unit === 'F') parts.push('u=f');
    return '?' + parts.join('&');
  }

  /* Returns only the values that are valid for the page (lang) — anything
   * missing or out of range is left out so the default stays in place. */
  function parseShareQuery(search, lang) {
    var out = {};
    var p = parseQueryString(search);
    function num(key) {
      if (!Object.prototype.hasOwnProperty.call(p, key)) return NaN;
      var v = p[key].trim();
      if (!/^-?\d+(\.\d+)?$/.test(v)) return NaN;
      return parseFloat(v);
    }
    var u = p.u;
    var unit = u && String(u).toLowerCase() === 'f' ? 'F' : 'C';
    if (unit === 'F') out.unit = 'F';
    var b = SHARE_BOUNDS[unit];
    var t = num('t');
    if (isFinite(t) && t >= b.tMin && t <= b.tMax) out.inTemp = t;
    var rh = num('rh');
    if (isFinite(rh) && rh >= RH_MIN && rh <= RH_MAX) out.rh = Math.round(rh);
    var o = num('out');
    if (isFinite(o) && o >= b.outMin && o <= b.outMax) out.outTemp = o;
    var w = num('w');
    if (isFinite(w) && w >= WATT_MIN && w <= WATT_MAX) out.watt = w;
    var h = num('h');
    if (isFinite(h) && h >= 0 && h <= 24) out.hours = h;
    var r = num('r');
    if (isFinite(r) && r >= 0 && r <= rateMaxFor(lang)) out.rate = r;
    return out;
  }

  /* ---------- Dynamic UI strings (static labels live in the HTML) ---------- */

  var STR = {
    en: {
      copied: 'Copied!',
      copyFail: 'Could not copy automatically — copy it from the box below.',
      shareText: function (rh, dew, level, url) {
        return (
          'Bedroom humidity check: ' + rh + '% RH → dew point ' + dew + ' · risk: ' + level + '. ' + url
        );
      },
      levels: { low: 'Low', moderate: 'Moderate', high: 'High' },
      comfort: {
        dry: 'Dry and crisp',
        comfortable: 'Comfortable',
        slightlyHumid: 'Slightly humid',
        muggy: 'Muggy',
        sticky: 'Sticky & uncomfortable'
      },
      riskLow: 'Conditions look comfortable. A quick daily airing keeps it that way.',
      riskModerate: {
        mold: 'Humidity is creeping into mold-friendly territory. Aim for 40–50% RH.',
        condensation:
          'Your windows are getting close to fogging up. Air the room out for a few minutes.',
        both: 'A little humid and close to the dew point. Ventilate briefly and aim for 40–50%.'
      },
      riskHigh: {
        mold: 'High humidity — mold-friendly conditions. Dehumidify or ventilate now.',
        condensation:
          'Condensation is likely on your windows. Ventilate briefly and run the dehumidifier.',
        both: 'High humidity and likely condensation. Ventilate and dehumidify now.'
      },
      moldNote: {
        low: 'RH is below 55% — low mold risk.',
        moderate: 'RH is 55–64% — keep an eye on corners and window frames.',
        high: 'RH is 65% or more — mold-friendly. Aim for 40–50%.'
      },
      condNote: {
        low: function (glass, dew, marginAbs) {
          return (
            'Estimated glass temp ' +
            glass +
            ' stays ' +
            marginAbs +
            ' above the dew point (' +
            dew +
            ') — unlikely to fog.'
          );
        },
        moderate: function (glass, dew, marginAbs) {
          return (
            'Estimated glass temp ' +
            glass +
            ' is only ' +
            marginAbs +
            ' above the dew point (' +
            dew +
            ') — window edges may fog.'
          );
        },
        high: function (glass, dew, marginAbs) {
          return (
            'Estimated glass temp ' +
            glass +
            ' is ' +
            marginAbs +
            ' below the dew point (' +
            dew +
            ') — condensation likely.'
          );
        }
      },
      verdict: {
        inZone: 'Right in the target zone.',
        above: function (d) {
          return '+' + d + ' pts above the 40–50% zone.';
        },
        below: function (d) {
          return '−' + d + ' pts below the 40–50% zone.';
        },
        dry: ' Very dry air can feel uncomfortable too.'
      },
      kwhDay: function (v) {
        return v + ' kWh/day';
      },
      kwhMonth: function (v) {
        return v + ' kWh/month';
      },
      hours: function (v) {
        return v + ' h';
      }
    },
    ja: {
      copied: 'コピーしました',
      copyFail: '自動でコピーできませんでした。下の欄からコピーしてください。',
      shareText: function (rh, dew, level, url) {
        return '寝室の湿度チェック：湿度' + rh + '% → 露点 ' + dew + '・リスク' + level + '。' + url;
      },
      levels: { low: '低い', moderate: 'やや高め', high: '高い' },
      comfort: {
        dry: '乾いてさらっとした空気',
        comfortable: '快適',
        slightlyHumid: 'ややしっとり',
        muggy: 'むっと感じやすい',
        sticky: '蒸し暑い'
      },
      riskLow: '快適でリスクの低い状態です。毎日の短い換気を続けましょう。',
      riskModerate: {
        mold: 'カビが育ちやすい湿度に近づいています。湿度40〜50%を目指しましょう。',
        condensation: '窓が結露しやすい状態です。数分の換気で空気を入れ替えましょう。',
        both: 'やや湿り気があり、露点にも近づいています。短い換気と湿度40〜50%を心がけて。'
      },
      riskHigh: {
        mold: '湿度が高く、カビが育ちやすい状態。今すぐ除湿・換気を。',
        condensation: '窓の結露が起きやすい状態。短い換気と除湿器の運転を。',
        both: '湿度も結露も高リスク。今すぐ換気・除湿しましょう。'
      },
      moldNote: {
        low: '湿度55%未満 — カビのリスクは低め。',
        moderate: '湿度55〜64% — 部屋の隅や窓枠をこまめにチェック。',
        high: '湿度65%以上 — カビが育ちやすい湿度。40〜50%を目指しましょう。'
      },
      condNote: {
        low: function (glass, dew, marginAbs) {
          return (
            'ガラス内側の推定温度 ' +
            glass +
            ' は露点 ' +
            dew +
            ' より ' +
            marginAbs +
            ' 高い状態。結露の可能性は低めです。'
          );
        },
        moderate: function (glass, dew, marginAbs) {
          return (
            'ガラス内側の推定温度 ' +
            glass +
            ' は露点 ' +
            dew +
            ' より ' +
            marginAbs +
            ' 高いだけ。窓のふちが曇りやすいかも。'
          );
        },
        high: function (glass, dew, marginAbs) {
          return (
            'ガラス内側の推定温度 ' +
            glass +
            ' は露点 ' +
            dew +
            ' より ' +
            marginAbs +
            ' 低い状態。結露しやすいです。'
          );
        }
      },
      verdict: {
        inZone: '目標レンジの中です。',
        above: function (d) {
          return '目標レンジより' + d + 'ポイント高い。';
        },
        below: function (d) {
          return '目標レンジより' + d + 'ポイント低い。';
        },
        dry: '乾燥しすぎにも注意。'
      },
      kwhDay: function (v) {
        return v + ' kWh/日';
      },
      kwhMonth: function (v) {
        return v + ' kWh/月';
      },
      hours: function (v) {
        return v + ' 時間';
      }
    }
  };

  var api = {
    constants: {
      MAGNUS_A: MAGNUS_A,
      MAGNUS_B: MAGNUS_B,
      GLASS_FACTOR: GLASS_FACTOR,
      DAYS_PER_MONTH: DAYS_PER_MONTH,
      DAYS_PER_YEAR: DAYS_PER_YEAR,
      RH_MIN: RH_MIN,
      RH_MAX: RH_MAX,
      TARGET_MIN: TARGET_MIN,
      TARGET_MAX: TARGET_MAX,
      MOLD_MODERATE_RH: MOLD_MODERATE_RH,
      MOLD_HIGH_RH: MOLD_HIGH_RH,
      COND_MODERATE_MARGIN_C: COND_MODERATE_MARGIN_C
    },
    clamp: clamp,
    cToF: cToF,
    fToC: fToC,
    dewPointC: dewPointC,
    glassTempC: glassTempC,
    comfortBand: comfortBand,
    assess: assess,
    energyCost: energyCost,
    buildShareQuery: buildShareQuery,
    parseShareQuery: parseShareQuery,
    STR: STR
  };

  root.HumidityCalc = api;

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
      inTemp: el('in-temp'),
      inRh: el('in-rh'),
      outTemp: el('out-temp'),
      watt: el('in-watt'),
      hours: el('in-hours'),
      rate: el('in-rate')
    };
    if (!inputs.inTemp || !inputs.inRh || !inputs.outTemp) {
      return;
    }

    var out = {
      rhOut: el('in-rh-out'),
      hoursOut: el('in-hours-out'),
      riskBadge: el('risk-badge'),
      riskDesc: el('risk-desc'),
      dewValue: el('dew-value'),
      dewComfort: el('dew-comfort'),
      humidityVerdict: el('humidity-verdict'),
      gaugePin: el('gauge-pin'),
      moldBadge: el('mold-badge'),
      moldNote: el('mold-note'),
      condBadge: el('cond-badge'),
      condNote: el('cond-note'),
      costMonth: el('cost-month'),
      costYear: el('cost-year'),
      kwhMonth: el('kwh-month'),
      kwhDay: el('kwh-day'),
      inTempLabel: el('in-temp-label'),
      outTempLabel: el('out-temp-label'),
      unitC: el('unit-c'),
      unitF: el('unit-f'),
      shareX: el('share-x'),
      copyBtn: el('btn-copy-link'),
      copyFeedback: el('copy-feedback'),
      copyFallback: el('copy-fallback')
    };

    var unit = 'C'; // the °C/°F toggle exists on the EN page only
    var lastShareText = '';

    var defaults = {
      inTemp: parseFloat(inputs.inTemp.value),
      rh: parseFloat(inputs.inRh.value),
      outTemp: parseFloat(inputs.outTemp.value),
      watt: parseFloat(inputs.watt.value),
      hours: parseFloat(inputs.hours.value),
      rate: parseFloat(inputs.rate.value)
    };

    function num(node, fallback, min, max) {
      if (!node) return fallback;
      var v = parseFloat(node.value);
      if (!isFinite(v)) return fallback;
      return clamp(v, min, max);
    }

    function round1(v) {
      return Math.round(v * 10) / 10;
    }

    function tempBounds() {
      return unit === 'F'
        ? { min: 41, max: 104, outMin: -4, outMax: 113 }
        : { min: 5, max: 40, outMin: -20, outMax: 45 };
    }

    function fmtTemp(c) {
      var v = unit === 'F' ? cToF(c) : c;
      return v.toFixed(1) + '°' + unit;
    }

    function fmtDelta(marginC) {
      var v = unit === 'F' ? marginC * 1.8 : marginC;
      return Math.abs(v).toFixed(1) + '°' + unit;
    }

    function fmtMoney(value) {
      if (lang === 'ja') {
        return '¥' + Math.round(value).toLocaleString('ja-JP');
      }
      return (
        '$' +
        value.toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        })
      );
    }

    function fmtKwh(value) {
      return value < 10 ? value.toFixed(1) : String(Math.round(value));
    }

    function update() {
      var b = tempBounds();
      var inRaw = num(inputs.inTemp, defaults.inTemp, b.min, b.max);
      var outRaw = num(inputs.outTemp, defaults.outTemp, b.outMin, b.outMax);
      var inC = unit === 'F' ? fToC(inRaw) : inRaw;
      var outC = unit === 'F' ? fToC(outRaw) : outRaw;
      var rh = num(inputs.inRh, defaults.rh, RH_MIN, RH_MAX);
      var watt = num(inputs.watt, defaults.watt, 0, 3000);
      var hours = num(inputs.hours, defaults.hours, 0, 24);
      var rate = num(inputs.rate, defaults.rate, 0, lang === 'ja' ? 200 : 5);

      var a = assess(inC, rh, outC);
      var c = energyCost(watt, hours, rate);

      out.rhOut.textContent = rh + '%';
      out.hoursOut.textContent = S.hours(Math.round(hours * 2) / 2);

      out.riskBadge.textContent = S.levels[a.overall];
      out.riskBadge.setAttribute('data-level', a.overall);
      var riskDesc;
      if (a.overall === 'low') {
        riskDesc = S.riskLow;
      } else {
        var table = a.overall === 'high' ? S.riskHigh : S.riskModerate;
        var key = a.drivers.length === 2 ? 'both' : a.drivers[0];
        riskDesc = table[key];
      }
      out.riskDesc.textContent = riskDesc;

      out.dewValue.textContent = fmtTemp(a.dewPointC);
      out.dewComfort.textContent = S.comfort[a.comfort];

      var verdict;
      if (rh < TARGET_MIN) {
        verdict = S.verdict.below(TARGET_MIN - rh);
      } else if (rh > TARGET_MAX) {
        verdict = S.verdict.above(rh - TARGET_MAX);
      } else {
        verdict = S.verdict.inZone;
      }
      if (rh < 30) {
        verdict += S.verdict.dry;
      }
      out.humidityVerdict.textContent = verdict;

      var pinPct = clamp(((rh - RH_MIN) / (RH_MAX - RH_MIN)) * 100, 0, 100);
      out.gaugePin.style.left = pinPct + '%';
      out.gaugePin.setAttribute('data-label', rh + '%');

      out.moldBadge.textContent = S.levels[a.mold];
      out.moldBadge.setAttribute('data-level', a.mold);
      out.moldNote.textContent = S.moldNote[a.mold];

      out.condBadge.textContent = S.levels[a.condensation];
      out.condBadge.setAttribute('data-level', a.condensation);
      out.condNote.textContent = S.condNote[a.condensation](
        fmtTemp(a.glassTempC),
        fmtTemp(a.dewPointC),
        fmtDelta(a.marginC)
      );

      out.costMonth.textContent = fmtMoney(c.costMonth);
      out.costYear.textContent = fmtMoney(c.costYear);
      out.kwhMonth.textContent = S.kwhMonth(fmtKwh(c.kwhMonth));
      out.kwhDay.textContent = S.kwhDay(fmtKwh(c.kwhDay));

      lastShareText = S.shareText(rh, fmtTemp(a.dewPointC), S.levels[a.overall], '').replace(/\s+$/, '');
      if (out.shareX) {
        out.shareX.setAttribute('href', shareIntentUrl(lastShareText, withShareUtm(currentShareUrl())));
      }
    }

    /* ---------- Share link + copy ---------- */

    function readState() {
      var b = tempBounds();
      return {
        unit: unit,
        inTemp: num(inputs.inTemp, defaults.inTemp, b.min, b.max),
        rh: num(inputs.inRh, defaults.rh, RH_MIN, RH_MAX),
        outTemp: num(inputs.outTemp, defaults.outTemp, b.outMin, b.outMax),
        watt: num(inputs.watt, defaults.watt, 0, 3000),
        hours: num(inputs.hours, defaults.hours, 0, 24),
        rate: num(inputs.rate, defaults.rate, 0, rateMaxFor(lang))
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
      var q = parseShareQuery(location.search, lang);
      if (q.unit === 'F' && out.unitC && out.unitF) {
        applyUnit('F');
      }
      if (q.inTemp !== undefined) inputs.inTemp.value = String(q.inTemp);
      if (q.outTemp !== undefined) inputs.outTemp.value = String(q.outTemp);
      if (q.rh !== undefined) inputs.inRh.value = String(q.rh);
      if (q.watt !== undefined) inputs.watt.value = String(q.watt);
      if (q.hours !== undefined) inputs.hours.value = String(q.hours);
      if (q.rate !== undefined) inputs.rate.value = String(q.rate);
    }

    function applyUnit(nextUnit) {
      if (nextUnit === unit) return;
      var inNum = parseFloat(inputs.inTemp.value);
      var outNum = parseFloat(inputs.outTemp.value);
      var inC = isFinite(inNum) ? (unit === 'F' ? fToC(inNum) : inNum) : NaN;
      var outC = isFinite(outNum) ? (unit === 'F' ? fToC(outNum) : outNum) : NaN;
      unit = nextUnit;

      if (out.unitC) out.unitC.setAttribute('aria-pressed', String(unit === 'C'));
      if (out.unitF) out.unitF.setAttribute('aria-pressed', String(unit === 'F'));

      if (out.inTempLabel) {
        out.inTempLabel.textContent = 'Indoor temperature (°' + unit + ')';
      }
      if (out.outTempLabel) {
        out.outTempLabel.textContent = 'Outdoor temperature (°' + unit + ')';
      }

      var b = tempBounds();
      inputs.inTemp.setAttribute('min', String(b.min));
      inputs.inTemp.setAttribute('max', String(b.max));
      inputs.outTemp.setAttribute('min', String(b.outMin));
      inputs.outTemp.setAttribute('max', String(b.outMax));

      if (isFinite(inC)) {
        inputs.inTemp.value = String(round1(unit === 'F' ? cToF(inC) : inC));
      }
      if (isFinite(outC)) {
        inputs.outTemp.value = String(round1(unit === 'F' ? cToF(outC) : outC));
      }
      update();
    }

    Object.keys(inputs).forEach(function (key) {
      var node = inputs[key];
      if (!node) return;
      node.addEventListener('input', update);
      node.addEventListener('change', update);
    });

    if (out.unitC && out.unitF) {
      out.unitC.addEventListener('click', function () {
        applyUnit('C');
      });
      out.unitF.addEventListener('click', function () {
        applyUnit('F');
      });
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
