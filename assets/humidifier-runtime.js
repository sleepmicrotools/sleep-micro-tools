/* Sleep Micro Tools — Humidifier Run-Time & Water Need Calculator (Bedroom)
 *
 * 100% client-side. Nothing typed here leaves the browser.
 * Pure calculation helpers are exposed on globalThis.HumidifierRuntime for tests.
 *
 * Formulas (same Magnus constants family as the humidity calculator)
 *   Saturation vapour pressure: es(T) = 6.112 * exp(17.62 * T / (243.12 + T))  hPa
 *   Absolute humidity:          AH(T, RH) = 216.7 * ((RH / 100) * es) / (273.15 + T)  g/m3
 *   Room volume:                V = area * ceiling height
 *   Boost water:                L = max(0, AH_target - AH_now) * V / 1000
 *   Boost minutes:              L / output * 60      (output in mL/h)
 *   Maintenance load:           L/h = max(0, AH_target - AH_now) * ACH * V / 1000
 *   Minutes per hour running:   L/h / output * 60
 *   Tank runtime:               tank litres / maintenance L per hour
 *   Overnight check:            tank runtime >= 8 hours
 *   Target warning:             target RH above 60% -> condensation / mold risk
 *
 * General indoor-humidity guidance only — not medical advice.
 */
(function (root) {
  'use strict';

  var ES_A = 17.62;
  var ES_B = 243.12;

  var DEFAULT_AREA_M2 = 20;
  var DEFAULT_HEIGHT = 2.4;
  var DEFAULT_TEMP = 20;
  var DEFAULT_RH = 30;
  var DEFAULT_TARGET = 45;
  var DEFAULT_OUT = 250;
  var DEFAULT_ACH = 0.5;
  var DEFAULT_TANK_L = 3.0;

  var AREA_MIN_M2 = 3;
  var AREA_MAX_M2 = 200;
  var HEIGHT_MIN = 1.8;
  var HEIGHT_MAX = 4.0;
  var TEMP_MIN = 5;
  var TEMP_MAX = 40;
  var RH_MIN = 10;
  var RH_MAX = 90;
  var TARGET_MIN = 30;
  var TARGET_MAX = 75;
  var TARGET_LOW_MAX = 50;
  var TARGET_WARN = 60;
  var OUTPUT_MIN = 50;
  var OUTPUT_MAX = 1500;
  var ACH_MIN = 0.05;
  var ACH_MAX = 5;
  var TANK_MIN = 1.0;
  var TANK_MAX = 6.0;
  var NIGHT_HOURS = 8;

  var SQFT_TO_M2 = 0.09290304;
  var TATAMI_TO_M2 = 1.62;

  var ACH_OPTIONS = [0.3, 0.5, 1.0];
  var PRESET_OUT = { ultrasonic: 250, evaporative: 300, warm: 400 };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function cToF(c) {
    return (c * 9) / 5 + 32;
  }

  function fToC(f) {
    return ((f - 32) * 5) / 9;
  }

  function satVaporPressure(tempC) {
    var t = Number(tempC);
    if (!isFinite(t)) t = DEFAULT_TEMP;
    return 6.112 * Math.exp((ES_A * t) / (ES_B + t));
  }

  function absHumidity(tempC, rhPercent) {
    var t = Number(tempC);
    if (!isFinite(t)) t = DEFAULT_TEMP;
    var rh = Number(rhPercent);
    if (!isFinite(rh)) rh = DEFAULT_RH;
    rh = clamp(rh, 0, 100);
    return (216.7 * ((rh / 100) * satVaporPressure(t))) / (273.15 + t);
  }

  function roomVolume(areaM2, heightM) {
    return areaM2 * heightM;
  }

  function deltaAbsHumidity(tempC, rhNow, rhTarget) {
    var delta = absHumidity(tempC, rhTarget) - absHumidity(tempC, rhNow);
    return delta > 0 ? delta : 0;
  }

  function readOutput(outMlPerH) {
    var o = Number(outMlPerH);
    if (!isFinite(o) || o <= 0) o = DEFAULT_OUT;
    return clamp(o, OUTPUT_MIN, OUTPUT_MAX);
  }

  function waterNeededL(areaM2, heightM, tempC, rhNow, rhTarget) {
    var v = roomVolume(Number(areaM2) || 0, Number(heightM) || 0);
    if (!(v > 0)) return 0;
    return (deltaAbsHumidity(tempC, rhNow, rhTarget) * v) / 1000;
  }

  function boostMinutes(litres, outMlPerH) {
    var l = Number(litres);
    if (!(l > 0) || !isFinite(l)) return 0;
    return (l * 1000 / readOutput(outMlPerH)) * 60;
  }

  function maintLitresPerHour(areaM2, heightM, tempC, rhNow, rhTarget, ach) {
    var v = roomVolume(Number(areaM2) || 0, Number(heightM) || 0);
    var a = Number(ach);
    if (!isFinite(a) || a < 0) a = DEFAULT_ACH;
    if (!(v > 0)) return 0;
    return (deltaAbsHumidity(tempC, rhNow, rhTarget) * a * v) / 1000;
  }

  function maintMinutesPerHour(maintLph, outMlPerH) {
    var lph = Number(maintLph);
    if (!(lph > 0) || !isFinite(lph)) return 0;
    return (lph * 1000 / readOutput(outMlPerH)) * 60;
  }

  function tankHours(tankL, maintLph) {
    var t = Number(tankL);
    var lph = Number(maintLph);
    if (!isFinite(t) || t < 0) t = 0;
    if (!(lph > 0) || !isFinite(lph)) return Infinity;
    return t / lph;
  }

  function overnightOk(tankL, maintLph) {
    return tankHours(tankL, maintLph) >= NIGHT_HOURS;
  }

  function targetLevel(targetRh) {
    var t = Number(targetRh);
    if (!isFinite(t)) t = DEFAULT_TARGET;
    if (t > TARGET_WARN) return 'high';
    if (t > TARGET_LOW_MAX) return 'moderate';
    return 'low';
  }

  function areaToM2(value, unit) {
    var v = Number(value);
    if (!isFinite(v)) return DEFAULT_AREA_M2;
    if (unit === 'ft2') return v * SQFT_TO_M2;
    if (unit === 'tatami') return v * TATAMI_TO_M2;
    return v;
  }

  function m2ToArea(areaM2, unit) {
    var v = Number(areaM2);
    if (!isFinite(v)) return DEFAULT_AREA_M2;
    if (unit === 'ft2') return v / SQFT_TO_M2;
    if (unit === 'tatami') return v / TATAMI_TO_M2;
    return v;
  }

  function nearestAch(value) {
    var v = Number(value);
    if (!isFinite(v)) return DEFAULT_ACH;
    v = clamp(v, ACH_MIN, ACH_MAX);
    var best = ACH_OPTIONS[0];
    var bestDiff = Math.abs(v - best);
    for (var i = 1; i < ACH_OPTIONS.length; i++) {
      var d = Math.abs(v - ACH_OPTIONS[i]);
      if (d < bestDiff) {
        best = ACH_OPTIONS[i];
        bestDiff = d;
      }
    }
    return best;
  }

  /* ---------- Full evaluation ---------- */

  function evaluate(inputs) {
    var inp = inputs || {};
    var areaM2 = clamp(Number(inp.areaM2), AREA_MIN_M2, AREA_MAX_M2);
    if (!isFinite(areaM2)) areaM2 = DEFAULT_AREA_M2;
    var height = clamp(Number(inp.height), HEIGHT_MIN, HEIGHT_MAX);
    if (!isFinite(height)) height = DEFAULT_HEIGHT;
    var tempC = clamp(Number(inp.tempC), TEMP_MIN, TEMP_MAX);
    if (!isFinite(tempC)) tempC = DEFAULT_TEMP;
    var rhNow = clamp(Number(inp.rhNow), RH_MIN, RH_MAX);
    if (!isFinite(rhNow)) rhNow = DEFAULT_RH;
    var rhTarget = clamp(Number(inp.rhTarget), TARGET_MIN, TARGET_MAX);
    if (!isFinite(rhTarget)) rhTarget = DEFAULT_TARGET;
    var outMlPerH = readOutput(inp.outMlPerH);
    var ach = clamp(Number(inp.ach), ACH_MIN, ACH_MAX);
    if (!isFinite(ach)) ach = DEFAULT_ACH;
    var tankL = clamp(Number(inp.tankL), TANK_MIN, TANK_MAX);
    if (!isFinite(tankL)) tankL = DEFAULT_TANK_L;

    var volume = roomVolume(areaM2, height);
    var ahNow = absHumidity(tempC, rhNow);
    var ahTarget = absHumidity(tempC, rhTarget);
    var delta = ahTarget > ahNow ? ahTarget - ahNow : 0;
    var boostL = (delta * volume) / 1000;
    var boostMin = boostL > 0 ? boostMinutes(boostL, outMlPerH) : 0;
    var maintLph = (delta * ach * volume) / 1000;
    var maintMinPerHour = maintLph > 0 ? maintMinutesPerHour(maintLph, outMlPerH) : 0;
    var hours = maintLph > 0 ? tankHours(tankL, maintLph) : Infinity;

    return {
      areaM2: areaM2,
      height: height,
      volume: volume,
      tempC: tempC,
      rhNow: rhNow,
      rhTarget: rhTarget,
      outMlPerH: outMlPerH,
      ach: ach,
      tankL: tankL,
      ahNow: ahNow,
      ahTarget: ahTarget,
      deltaAH: delta,
      boostL: boostL,
      boostMin: boostMin,
      maintLph: maintLph,
      maintMinPerHour: maintMinPerHour,
      tankHours: hours,
      overnightOk: hours >= NIGHT_HOURS,
      needless: boostL <= 0,
      cannotKeepUp: maintMinPerHour >= 60,
      targetLevel: targetLevel(rhTarget)
    };
  }

  /* ---------- Formatting helpers ---------- */

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  function fmtAmount(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return '0';
    return n >= 0.1 ? n.toFixed(2) : n.toFixed(3);
  }

  function fmtMinEN(min) {
    var m = Math.round(Number(min) || 0);
    if (m <= 0) return '0 min';
    if (m > 600) return Math.round(m / 60) + ' h';
    return m + ' min';
  }

  function fmtMinJA(min) {
    var m = Math.round(Number(min) || 0);
    if (m <= 0) return '0分';
    if (m > 600) return Math.round(m / 60) + '時間';
    return m + '分';
  }

  function fmtHoursEN(h) {
    var n = Number(h);
    if (!isFinite(n)) return '—';
    if (n >= 100) return Math.round(n) + ' h';
    if (n >= 10) return Math.round(n) + ' h';
    return round1(n) + ' h';
  }

  function fmtHoursJA(h) {
    var n = Number(h);
    if (!isFinite(n)) return '—';
    if (n >= 10) return Math.round(n) + '時間';
    return round1(n) + '時間';
  }

  /* ---------- Dynamic UI strings (static labels live in the HTML) ---------- */

  var STR = {
    en: {
      copied: 'Copied!',
      copyFail: 'Could not copy automatically — copy it from the box below.',
      targetLabel: function (t) {
        return 'Target humidity · ' + t + '%';
      },
      targetBadge: {
        low: 'In the 40–50% range',
        lowDry: 'Below 40% — quite dry',
        moderate: 'Above the 40–50% range',
        high: 'Over 60% — condensation & mold risk'
      },
      targetDesc: {
        low: function (t) {
          return (
            t +
            '% sits in the usual comfortable 40–50% range for a bedroom. Boost to reach it, then let maintenance hold it there.'
          );
        },
        lowDry: function (t) {
          return (
            'A ' +
            t +
            '% target is on the dry side. Many guides suggest 40–50% for a bedroom if you want a little more moisture.'
          );
        },
        moderate:
          '51–60% is on the humid side — fine for a short while, but keep an eye on windows and cold exterior walls.',
        high:
          'Above 60% RH, condensation on cold windows and mold risk climb quickly. Most home guidance suggests aiming for 40–50% instead.'
      },
      boostValue: function (litres) {
        return fmtAmount(litres) + ' L';
      },
      boostSub: function (min, out) {
        if (!(min > 0)) return 'already at or above the target';
        return 'about ' + fmtMinEN(min) + ' at ' + Math.round(out) + ' mL/h';
      },
      maintValue: function (lph) {
        return fmtAmount(lph) + ' L/h';
      },
      maintSub: function (min) {
        if (!(min > 0)) return 'no running needed';
        if (min >= 59.5) {
          return 'about ' + fmtMinEN(min) + ' per hour — run it continuously; this output can barely keep up';
        }
        return 'run about ' + fmtMinEN(min) + ' per hour';
      },
      tankLabel: function (litres) {
        return 'Tank runtime (' + litres + ' L)';
      },
      tankValue: function (h) {
        if (!isFinite(h)) return '—';
        return '≈ ' + fmtHoursEN(h);
      },
      nightOk: '8-Hour Overnight OK ✅',
      nightRefill: 'Refill Needed ⚠️',
      nightNone: 'No humidifying needed ✅',
      tankSubOk: function (tank, h) {
        return (
          'A ' + tank + ' L tank lasts about ' + fmtHoursEN(h) +
          ' at the maintenance rate — plenty for an 8-hour night.'
        );
      },
      tankSubRefill: function (tank, h) {
        return (
          'A ' + tank + ' L tank lasts only about ' + fmtHoursEN(h) +
          ' at the maintenance rate. Top it up before bed or pick a larger tank for an 8-hour night.'
        );
      },
      tankSubNone: 'The room is already at or above the target humidity — no humidifying needed.',
      areaLabel: function (unit) {
        return unit === 'ft2' ? 'Room area (sq ft)' : 'Room area (m²)';
      },
      tempLabel: function (unit) {
        return 'Room temperature (°' + unit + ')';
      },
      shareText: function (st, url) {
        return (
          'Bedroom humidity ' + Math.round(st.rhNow) + '% → ' + Math.round(st.rhTarget) + '% at ' + round1(st.tempC) + '°C: ' +
          'boost ' + fmtAmount(st.boostL) + ' L (about ' + fmtMinEN(st.boostMin) + ' at ' + Math.round(st.outMlPerH) + ' mL/h), ' +
          'then about ' + fmtMinEN(st.maintMinPerHour) + ' per hour. A ' + st.tankL.toFixed(1) + ' L tank lasts about ' + fmtHoursEN(st.tankHours) + '. ' +
          url
        );
      }
    },
    ja: {
      copied: 'コピーしました',
      copyFail: '自動でコピーできませんでした。下の欄からコピーしてください。',
      targetLabel: function (t) {
        return '目標湿度・' + t + '%';
      },
      targetBadge: {
        low: '40〜50%の適正範囲',
        lowDry: '40%未満 — やや乾燥',
        moderate: '40〜50%より高め',
        high: '60%超 — 結露・カビのリスク'
      },
      targetDesc: {
        low: function (t) {
          return (
            t + '%は寝室の快適目安40〜50%の範囲です。まず目標まで加湿し、その後は維持運転で保ちましょう。'
          );
        },
        lowDry: function (t) {
          return (
            '目標' + t + '%はやや乾燥ぎみです。もう少ししっとりさせたい場合は40〜50%を目安にしましょう。'
          );
        },
        moderate:
          '51〜60%はやや湿り気のある範囲です。短時間なら大丈夫ですが、窓や冷たい外壁の様子を見ておきましょう。',
        high:
          '湿度が60%を超えると、冷たい窓の結露やカビのリスクが急に高まります。一般には40〜50%が目安とされています。'
      },
      boostValue: function (litres) {
        return fmtAmount(litres) + ' L';
      },
      boostSub: function (min, out) {
        if (!(min > 0)) return 'すでに目標以上です';
        return '約' + fmtMinJA(min) + '（' + Math.round(out) + ' mL/h の場合）';
      },
      maintValue: function (lph) {
        return fmtAmount(lph) + ' L/時';
      },
      maintSub: function (min) {
        if (!(min > 0)) return '運転は不要です';
        if (min >= 59.5) {
          return '1時間あたり約' + fmtMinJA(min) + ' — ほぼ連続運転。この加湿量では追いつきにくい状態です';
        }
        return '1時間あたり約' + fmtMinJA(min) + '運転';
      },
      tankLabel: function (litres) {
        return 'タンクのもち（' + litres + ' L）';
      },
      tankValue: function (h) {
        if (!isFinite(h)) return '—';
        return '約' + fmtHoursJA(h);
      },
      nightOk: '一晩8時間 OK ✅',
      nightRefill: '給水が必要 ⚠️',
      nightNone: '加湿は不要 ✅',
      tankSubOk: function (tank, h) {
        return '維持運転の水量なら ' + tank + ' L のタンクで約' + fmtHoursJA(h) + 'もちます。一晩8時間なら十分です。';
      },
      tankSubRefill: function (tank, h) {
        return (
          '維持運転の水量では ' + tank + ' L のタンクで約' + fmtHoursJA(h) +
          'しかもちません。寝る前に給水するか、大きめのタンクがおすすめです。'
        );
      },
      tankSubNone: '部屋はすでに目標湿度以上です。加湿は必要ありません。',
      areaLabel: function (unit) {
        return unit === 'tatami' ? '部屋の広さ（畳）' : '部屋の広さ（㎡）';
      },
      tempLabel: function (unit) {
        return '室温（℃）';
      },
      shareText: function (st, url) {
        return (
          '寝室の湿度 ' + Math.round(st.rhNow) + '%→' + Math.round(st.rhTarget) + '%（' + round1(st.tempC) + '℃）：' +
          '加湿 ' + fmtAmount(st.boostL) + ' L（約' + fmtMinJA(st.boostMin) + '）、維持は1時間あたり約' + fmtMinJA(st.maintMinPerHour) + '。' +
          st.tankL.toFixed(1) + ' L タンクで約' + fmtHoursJA(st.tankHours) + '。 ' + url
        );
      }
    }
  };

  var api = {
    constants: {
      ES_A: ES_A,
      ES_B: ES_B,
      DEFAULT_AREA_M2: DEFAULT_AREA_M2,
      DEFAULT_HEIGHT: DEFAULT_HEIGHT,
      DEFAULT_TEMP: DEFAULT_TEMP,
      DEFAULT_RH: DEFAULT_RH,
      DEFAULT_TARGET: DEFAULT_TARGET,
      DEFAULT_OUT: DEFAULT_OUT,
      DEFAULT_ACH: DEFAULT_ACH,
      DEFAULT_TANK_L: DEFAULT_TANK_L,
      AREA_MIN_M2: AREA_MIN_M2,
      AREA_MAX_M2: AREA_MAX_M2,
      HEIGHT_MIN: HEIGHT_MIN,
      HEIGHT_MAX: HEIGHT_MAX,
      TEMP_MIN: TEMP_MIN,
      TEMP_MAX: TEMP_MAX,
      RH_MIN: RH_MIN,
      RH_MAX: RH_MAX,
      TARGET_MIN: TARGET_MIN,
      TARGET_MAX: TARGET_MAX,
      TARGET_LOW_MAX: TARGET_LOW_MAX,
      TARGET_WARN: TARGET_WARN,
      OUTPUT_MIN: OUTPUT_MIN,
      OUTPUT_MAX: OUTPUT_MAX,
      TANK_MIN: TANK_MIN,
      TANK_MAX: TANK_MAX,
      NIGHT_HOURS: NIGHT_HOURS,
      SQFT_TO_M2: SQFT_TO_M2,
      TATAMI_TO_M2: TATAMI_TO_M2,
      ACH_OPTIONS: ACH_OPTIONS,
      PRESET_OUT: PRESET_OUT
    },
    clamp: clamp,
    cToF: cToF,
    fToC: fToC,
    satVaporPressure: satVaporPressure,
    absHumidity: absHumidity,
    roomVolume: roomVolume,
    deltaAbsHumidity: deltaAbsHumidity,
    waterNeededL: waterNeededL,
    boostMinutes: boostMinutes,
    maintLitresPerHour: maintLitresPerHour,
    maintMinutesPerHour: maintMinutesPerHour,
    tankHours: tankHours,
    overnightOk: overnightOk,
    targetLevel: targetLevel,
    areaToM2: areaToM2,
    m2ToArea: m2ToArea,
    nearestAch: nearestAch,
    evaluate: evaluate,
    STR: STR
  };

  root.HumidifierRuntime = api;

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
      area: el('area'),
      height: el('height'),
      temp: el('temp'),
      rh: el('rh'),
      target: el('target'),
      preset: el('out-preset'),
      outCustom: el('out-custom'),
      ach: el('ach'),
      tank: el('tank')
    };
    var out = {
      areaLabel: el('area-label'),
      areaM2Btn: el('area-unit-m2'),
      areaAltBtn: el('area-unit-ft2') || el('area-unit-tatami'),
      tempLabel: el('temp-label'),
      tempCBtn: el('temp-unit-c'),
      tempFBtn: el('temp-unit-f'),
      rhOut: el('rh-out'),
      targetOut: el('target-out'),
      tankOut: el('tank-out'),
      targetLabel: el('target-label'),
      targetBadge: el('target-badge'),
      targetDesc: el('target-desc'),
      warnLink: el('target-warn-link'),
      boostValue: el('boost-value'),
      boostSub: el('boost-sub'),
      maintValue: el('maint-value'),
      maintSub: el('maint-sub'),
      tankLabel: el('tank-label'),
      tankValue: el('tank-value'),
      overnightBadge: el('overnight-badge'),
      tankSub: el('tank-sub'),
      shareX: el('share-x'),
      copyBtn: el('btn-copy'),
      copyFeedback: el('copy-feedback'),
      copyFallback: el('copy-fallback')
    };
    if (!inputs.area || !inputs.height || !inputs.temp || !inputs.rh || !inputs.target || !out.targetBadge) {
      return;
    }
    var lastShareText = '';
    var lastShareUrl = '';
    var feedbackTimer = null;

    var unitArea = 'm2';
    var altUnit = el('area-unit-ft2') ? 'ft2' : 'tatami';
    var unitTemp = 'C';

    function num(node, fallback, min, max) {
      if (!node) return fallback;
      var v = parseFloat(node.value);
      if (!isFinite(v)) return fallback;
      return clamp(v, min, max);
    }

    function fmtNum(v) {
      var r = Math.round(v * 100) / 100;
      return String(r);
    }

    function syncPresetFromOut() {
      if (!inputs.preset || !inputs.outCustom) return;
      var v = parseFloat(inputs.outCustom.value);
      var key = 'custom';
      Object.keys(PRESET_OUT).forEach(function (k) {
        if (Math.abs(PRESET_OUT[k] - v) < 0.5) key = k;
      });
      inputs.preset.value = key;
    }

    function setAreaUnit(next) {
      if (next === unitArea) return;
      var cur = parseFloat(inputs.area.value);
      var m2 = isFinite(cur) ? areaToM2(cur, unitArea) : DEFAULT_AREA_M2;
      unitArea = next;
      if (out.areaM2Btn) out.areaM2Btn.setAttribute('aria-pressed', String(unitArea === 'm2'));
      if (out.areaAltBtn) out.areaAltBtn.setAttribute('aria-pressed', String(unitArea === altUnit));
      if (out.areaLabel) out.areaLabel.textContent = S.areaLabel(unitArea);
      if (unitArea === 'm2') {
        inputs.area.setAttribute('min', String(AREA_MIN_M2));
        inputs.area.setAttribute('max', String(AREA_MAX_M2));
        inputs.area.setAttribute('step', '0.5');
        inputs.area.value = String(round1(m2));
      } else if (unitArea === 'ft2') {
        inputs.area.setAttribute('min', String(Math.round(AREA_MIN_M2 / SQFT_TO_M2)));
        inputs.area.setAttribute('max', String(Math.round(AREA_MAX_M2 / SQFT_TO_M2)));
        inputs.area.setAttribute('step', '1');
        inputs.area.value = String(Math.round(m2ToArea(m2, 'ft2')));
      } else {
        inputs.area.setAttribute('min', String(round1(AREA_MIN_M2 / TATAMI_TO_M2)));
        inputs.area.setAttribute('max', String(round1(AREA_MAX_M2 / TATAMI_TO_M2)));
        inputs.area.setAttribute('step', '0.5');
        inputs.area.value = String(round1(m2ToArea(m2, 'tatami')));
      }
      update();
    }

    function setTempUnit(next) {
      if (!out.tempCBtn || !out.tempFBtn || next === unitTemp) return;
      var cur = parseFloat(inputs.temp.value);
      var c = isFinite(cur) ? (unitTemp === 'F' ? fToC(cur) : cur) : DEFAULT_TEMP;
      unitTemp = next;
      out.tempCBtn.setAttribute('aria-pressed', String(unitTemp === 'C'));
      out.tempFBtn.setAttribute('aria-pressed', String(unitTemp === 'F'));
      if (out.tempLabel) out.tempLabel.textContent = S.tempLabel(unitTemp);
      if (unitTemp === 'F') {
        inputs.temp.setAttribute('min', String(Math.round(cToF(TEMP_MIN))));
        inputs.temp.setAttribute('max', String(Math.round(cToF(TEMP_MAX))));
        inputs.temp.setAttribute('step', '1');
        inputs.temp.value = String(Math.round(cToF(c)));
      } else {
        inputs.temp.setAttribute('min', String(TEMP_MIN));
        inputs.temp.setAttribute('max', String(TEMP_MAX));
        inputs.temp.setAttribute('step', '0.5');
        inputs.temp.value = String(round1(c));
      }
      update();
    }

    function buildQuery(st) {
      return (
        '?area=' + fmtNum(st.areaM2) +
        '&height=' + fmtNum(st.height) +
        '&temp=' + fmtNum(st.tempC) +
        '&rh=' + Math.round(st.rhNow) +
        '&target=' + Math.round(st.rhTarget) +
        '&out=' + Math.round(st.outMlPerH) +
        '&ach=' + fmtNum(st.ach) +
        '&tank=' + fmtNum(st.tankL)
      );
    }

    function update() {
      var areaFallback = unitArea === 'm2' ? DEFAULT_AREA_M2 : m2ToArea(DEFAULT_AREA_M2, unitArea);
      var areaRaw = num(inputs.area, areaFallback, 0, 1e7);
      var areaM2 = areaToM2(areaRaw, unitArea);
      var height = num(inputs.height, DEFAULT_HEIGHT, 0, 20);
      var tempFallback = unitTemp === 'F' ? cToF(DEFAULT_TEMP) : DEFAULT_TEMP;
      var tempRaw = num(inputs.temp, tempFallback, -100, 200);
      var tempC = unitTemp === 'F' ? fToC(tempRaw) : tempRaw;
      var rh = num(inputs.rh, DEFAULT_RH, RH_MIN, RH_MAX);
      var target = num(inputs.target, DEFAULT_TARGET, TARGET_MIN, TARGET_MAX);
      var outMl = num(inputs.outCustom, DEFAULT_OUT, OUTPUT_MIN, OUTPUT_MAX);
      var ach = num(inputs.ach, DEFAULT_ACH, ACH_MIN, ACH_MAX);
      var tankL = num(inputs.tank, DEFAULT_TANK_L, TANK_MIN, TANK_MAX);

      if (out.rhOut) out.rhOut.textContent = Math.round(rh) + '%';
      if (out.targetOut) out.targetOut.textContent = Math.round(target) + '%';
      if (out.tankOut) out.tankOut.textContent = tankL.toFixed(1) + ' L';

      var st = evaluate({
        areaM2: areaM2,
        height: height,
        tempC: tempC,
        rhNow: rh,
        rhTarget: target,
        outMlPerH: outMl,
        ach: ach,
        tankL: tankL
      });

      var tRounded = Math.round(st.rhTarget);
      if (out.targetLabel) out.targetLabel.textContent = S.targetLabel(tRounded);
      var badgeKey = st.targetLevel === 'low' ? (tRounded < 40 ? 'lowDry' : 'low') : st.targetLevel;
      out.targetBadge.textContent = S.targetBadge[badgeKey];
      out.targetBadge.setAttribute('data-level', st.targetLevel);
      if (out.targetDesc) {
        var desc = S.targetDesc[badgeKey];
        out.targetDesc.textContent = typeof desc === 'function' ? desc(tRounded) : desc;
      }
      if (out.warnLink) out.warnLink.hidden = st.targetLevel !== 'high';

      if (out.boostValue) out.boostValue.textContent = st.needless ? '0 L' : S.boostValue(st.boostL);
      if (out.boostSub) out.boostSub.textContent = S.boostSub(st.boostMin, st.outMlPerH);
      if (out.maintValue) out.maintValue.textContent = S.maintValue(st.maintLph);
      if (out.maintSub) {
        out.maintSub.textContent = S.maintSub(st.maintMinPerHour);
        if (out.maintSub.parentNode) {
          out.maintSub.parentNode.classList.toggle('is-warn', st.maintMinPerHour >= 59.5);
        }
      }
      var tankText = st.tankL.toFixed(1);
      if (out.tankLabel) out.tankLabel.textContent = S.tankLabel(tankText);
      if (out.tankValue) out.tankValue.textContent = S.tankValue(st.tankHours);
      if (out.overnightBadge) {
        if (st.needless) {
          out.overnightBadge.textContent = S.nightNone;
          out.overnightBadge.setAttribute('data-level', 'low');
        } else if (st.overnightOk) {
          out.overnightBadge.textContent = S.nightOk;
          out.overnightBadge.setAttribute('data-level', 'low');
        } else {
          out.overnightBadge.textContent = S.nightRefill;
          out.overnightBadge.setAttribute('data-level', 'moderate');
        }
      }
      if (out.tankSub) {
        if (st.needless) out.tankSub.textContent = S.tankSubNone;
        else if (st.overnightOk) out.tankSub.textContent = S.tankSubOk(tankText, st.tankHours);
        else out.tankSub.textContent = S.tankSubRefill(tankText, st.tankHours);
      }

      var base = typeof location !== 'undefined' ? location.origin + location.pathname : '';
      lastShareUrl = base + buildQuery(st);
      lastShareText = S.shareText(st, '').replace(/\s+$/, '');
      if (out.shareX) {
        out.shareX.setAttribute('href', shareIntentUrl(lastShareText, withShareUtm(lastShareUrl)));
      }
    }

    /* ---------- Copy result (result text + URL, one tap) ---------- */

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
        var text = lastShareText ? lastShareText + '\n' + lastShareUrl : lastShareUrl;
        copyText(text).then(function (ok) {
          showCopyResult(ok, text);
        });
      });
    }

    /* ---------- Event wiring ---------- */

    [inputs.area, inputs.height, inputs.temp, inputs.rh, inputs.target, inputs.outCustom, inputs.tank].forEach(function (node) {
      if (!node) return;
      node.addEventListener('input', update);
      node.addEventListener('change', update);
    });
    if (inputs.ach) {
      inputs.ach.addEventListener('change', update);
    }
    if (inputs.preset) {
      inputs.preset.addEventListener('change', function () {
        var v = inputs.preset.value;
        if (PRESET_OUT[v] != null && inputs.outCustom) {
          inputs.outCustom.value = String(PRESET_OUT[v]);
        }
        update();
      });
    }
    if (inputs.outCustom) {
      inputs.outCustom.addEventListener('input', function () {
        syncPresetFromOut();
      });
    }
    if (out.areaM2Btn) {
      out.areaM2Btn.addEventListener('click', function () {
        setAreaUnit('m2');
      });
    }
    if (out.areaAltBtn) {
      out.areaAltBtn.addEventListener('click', function () {
        setAreaUnit(altUnit);
      });
    }
    if (out.tempCBtn) {
      out.tempCBtn.addEventListener('click', function () {
        setTempUnit('C');
      });
    }
    if (out.tempFBtn) {
      out.tempFBtn.addEventListener('click', function () {
        setTempUnit('F');
      });
    }

    /* ---------- Restore shared inputs from the query string ---------- */

    function applyQuery() {
      if (typeof location === 'undefined' || !location.search) return;
      var p;
      try {
        p = new URLSearchParams(location.search);
      } catch (err) {
        return;
      }
      function q(key) {
        var v = p.get(key);
        if (v === null || v === '') return NaN;
        return parseFloat(v);
      }
      var a = q('area');
      if (isFinite(a)) inputs.area.value = String(round1(clamp(a, AREA_MIN_M2, AREA_MAX_M2)));
      var h = q('height');
      if (isFinite(h) && inputs.height) inputs.height.value = String(round1(clamp(h, HEIGHT_MIN, HEIGHT_MAX)));
      var t = q('temp');
      if (isFinite(t)) inputs.temp.value = String(round1(clamp(t, TEMP_MIN, TEMP_MAX)));
      var r = q('rh');
      if (isFinite(r)) inputs.rh.value = String(clamp(Math.round(r), RH_MIN, RH_MAX));
      var tg = q('target');
      if (isFinite(tg)) inputs.target.value = String(clamp(Math.round(tg), TARGET_MIN, TARGET_MAX));
      var o = q('out');
      if (isFinite(o) && inputs.outCustom) {
        inputs.outCustom.value = String(clamp(Math.round(o), OUTPUT_MIN, OUTPUT_MAX));
        syncPresetFromOut();
      }
      var ac = q('ach');
      if (isFinite(ac) && inputs.ach) {
        var wantAch = nearestAch(ac);
        var opts = inputs.ach.options;
        for (var i = 0; i < opts.length; i++) {
          if (Math.abs(parseFloat(opts[i].value) - wantAch) < 1e-9) {
            inputs.ach.value = opts[i].value;
            break;
          }
        }
      }
      var tk = q('tank');
      if (isFinite(tk)) inputs.tank.value = String(clamp(tk, TANK_MIN, TANK_MAX));
    }

    applyQuery();
    syncPresetFromOut();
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
