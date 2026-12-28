/* Sleep Micro Tools — Winter Air-Out Timer (Tool #6)
 *
 * 100% client-side. Nothing typed here leaves the browser.
 * Pure calculation helpers are exposed on globalThis.AiroutTimer for tests.
 *
 * Formulas (same Magnus constants family as the humidity and humidifier tools)
 *   Saturation vapour pressure: es(T) = 6.112 * exp(17.62 * T / (243.12 + T))  hPa
 *   Absolute humidity:          AH(T, RH) = 216.7 * (RH / 100 * es) / (273.15 + T)  g/m3
 *   Saturation density:         sat(T) = 216.7 * es / (273.15 + T)  g/m3
 *   Vapour pressure:            e(AH, T) = AH * (273.15 + T) / 216.7  hPa
 *   Dew point (Magnus):         gamma = ln(RH/100) + 17.62 * T / (243.12 + T);  Td = 243.12 * gamma / (17.62 - gamma)
 *   Window glass temperature:   Tglass = Tout + 0.55 * (Tin - Tout)   (typical double glazing)
 *   Condensation level:         margin = Tglass - Td:  <= 0 high, <= 2.5 moderate, else low
 *   Well-mixed decay:           C(t) = C_out + (C_in - C_out) * e^(-ACH * t)
 *   CO2 time:                   ln((1500 - 420) / (800 - 420)) / ACH   hours
 *   Humidity time:              ln((AH_in - AH_out) / (AH_goal - AH_out)) / ACH   hours
 *   Recommended time:           max(CO2 time, humidity time) rounded up, clamped to 1..60 minutes
 *   Heat going out (reference): 1.2 kg/m3 * 1.005 kJ/kgK * V * ACH * t(h) * (Tin - Tout) / 3600 kWh
 *
 * General ventilation and indoor-humidity guidance only — not medical advice.
 */
(function (root) {
  'use strict';

  var ES_A = 17.62;
  var ES_B = 243.12;

  var CO2_IN = 1500;
  var CO2_OUT = 420;
  var CO2_TARGET = 800;
  var RH_GOAL = 40;

  var DEFAULT_AREA_M2 = 20;
  var DEFAULT_HEIGHT = 2.4;
  var DEFAULT_TIN = 20;
  var DEFAULT_RH_IN = 50;
  var DEFAULT_TOUT = 0;
  var DEFAULT_RH_OUT = 80;
  var DEFAULT_ACH = 5;

  var AREA_MIN_M2 = 3;
  var AREA_MAX_M2 = 200;
  var HEIGHT_MIN = 1.8;
  var HEIGHT_MAX = 4.0;
  var TIN_MIN = 5;
  var TIN_MAX = 40;
  var TOUT_MIN = -30;
  var TOUT_MAX = 35;
  var RH_IN_MIN = 20;
  var RH_IN_MAX = 95;
  var RH_OUT_MIN = 20;
  var RH_OUT_MAX = 100;
  var ACH_MIN = 0.5;
  var ACH_MAX = 30;
  var MAX_MINUTES = 60;
  var SLOW_MINUTES = 30;

  var GLASS_FACTOR = 0.55;
  var COND_MODERATE_MARGIN_C = 2.5;
  var AIR_DENSITY = 1.2; /* kg/m3 */
  var AIR_CP = 1.005; /* kJ/(kg*K) */

  var SQFT_TO_M2 = 0.09290304;
  var TATAMI_TO_M2 = 1.62;

  var ACH_OPTIONS = [2, 5, 12];

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  function cToF(c) {
    return (c * 9) / 5 + 32;
  }

  function fToC(f) {
    return ((f - 32) * 5) / 9;
  }

  function satVaporPressure(tempC) {
    var t = Number(tempC);
    if (!isFinite(t)) t = DEFAULT_TIN;
    return 6.112 * Math.exp((ES_A * t) / (ES_B + t));
  }

  function satDensity(tempC) {
    var t = Number(tempC);
    if (!isFinite(t)) t = DEFAULT_TIN;
    return (216.7 * satVaporPressure(t)) / (273.15 + t);
  }

  function absHumidity(tempC, rhPercent) {
    var t = Number(tempC);
    if (!isFinite(t)) t = DEFAULT_TIN;
    var rh = Number(rhPercent);
    if (!isFinite(rh)) rh = DEFAULT_RH_IN;
    rh = clamp(rh, 0, 100);
    return (216.7 * ((rh / 100) * satVaporPressure(t))) / (273.15 + t);
  }

  function vaporP(absHum, tempC) {
    var ah = Number(absHum);
    var t = Number(tempC);
    if (!isFinite(ah) || ah < 0) ah = 0;
    if (!isFinite(t)) t = DEFAULT_TIN;
    return (ah * (273.15 + t)) / 216.7;
  }

  function dewPoint(tempC, rhPercent) {
    var t = Number(tempC);
    if (!isFinite(t)) t = DEFAULT_TIN;
    var rh = Number(rhPercent);
    if (!isFinite(rh)) rh = DEFAULT_RH_IN;
    rh = clamp(rh, 0.1, 100);
    var gamma = Math.log(rh / 100) + (ES_A * t) / (ES_B + t);
    return (ES_B * gamma) / (ES_A - gamma);
  }

  function dewPointFromAH(absHum, tempC) {
    var e = vaporP(absHum, tempC);
    if (!(e > 0)) return NaN;
    var gamma = Math.log(e / 6.112);
    return (ES_B * gamma) / (ES_A - gamma);
  }

  function glassTemp(indoorC, outdoorC) {
    var ti = Number(indoorC);
    var to = Number(outdoorC);
    if (!isFinite(ti)) ti = DEFAULT_TIN;
    if (!isFinite(to)) to = DEFAULT_TOUT;
    return to + GLASS_FACTOR * (ti - to);
  }

  function condLevel(margin) {
    var m = Number(margin);
    if (!isFinite(m)) return 'low';
    if (m <= 0) return 'high';
    if (m <= COND_MODERATE_MARGIN_C) return 'moderate';
    return 'low';
  }

  function readNumber(value, fallback, min, max) {
    var v = Number(value);
    if (!isFinite(v)) v = fallback;
    return clamp(v, min, max);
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

  /* ---------- Timer helpers (pure) ---------- */

  function formatClock(ms) {
    var n = Number(ms);
    if (!isFinite(n) || n < 0) n = 0;
    var totalSec = Math.ceil(n / 1000);
    var m = Math.floor(totalSec / 60);
    var s = totalSec % 60;
    return (m < 10 ? '0' + m : String(m)) + ':' + (s < 10 ? '0' + s : String(s));
  }

  function timerRemaining(deadline, now) {
    var r = Number(deadline) - Number(now);
    if (!isFinite(r) || r < 0) return 0;
    return r;
  }

  /* ---------- Full evaluation ---------- */

  function evaluate(inputs) {
    var inp = inputs || {};
    var areaM2 = readNumber(inp.areaM2, DEFAULT_AREA_M2, AREA_MIN_M2, AREA_MAX_M2);
    var height = readNumber(inp.height, DEFAULT_HEIGHT, HEIGHT_MIN, HEIGHT_MAX);
    var tinC = readNumber(inp.tinC, DEFAULT_TIN, TIN_MIN, TIN_MAX);
    var rhIn = readNumber(inp.rhIn, DEFAULT_RH_IN, RH_IN_MIN, RH_IN_MAX);
    var toutC = readNumber(inp.toutC, DEFAULT_TOUT, TOUT_MIN, TOUT_MAX);
    var rhOut = readNumber(inp.rhOut, DEFAULT_RH_OUT, RH_OUT_MIN, RH_OUT_MAX);
    var ach = readNumber(inp.ach, DEFAULT_ACH, ACH_MIN, ACH_MAX);

    var volume = areaM2 * height;
    var ahIn = absHumidity(tinC, rhIn);
    var ahOut = absHumidity(toutC, rhOut);
    var ahTarget = absHumidity(tinC, RH_GOAL);

    var tCo2Min = (Math.log((CO2_IN - CO2_OUT) / (CO2_TARGET - CO2_OUT)) / ach) * 60;

    var dryAlready = rhIn <= RH_GOAL;
    var outdoorWetter = ahOut >= ahIn;
    var cannotDry = ahOut >= ahTarget && ahIn > ahTarget;

    var tRhMin;
    if (dryAlready) {
      tRhMin = 0;
    } else if (ahOut >= ahTarget) {
      tRhMin = null;
    } else {
      tRhMin = (Math.log((ahIn - ahOut) / (ahTarget - ahOut)) / ach) * 60;
    }

    var requiredMin = Math.max(tCo2Min, tRhMin || 0);
    var rawCeil = Math.ceil(requiredMin - 1e-9);
    var capped = rawCeil > MAX_MINUTES;
    var recommendedMin = clamp(rawCeil, 1, MAX_MINUTES);
    var slow = recommendedMin > SLOW_MINUTES;

    var decay = Math.exp(-ach * (recommendedMin / 60));
    var ahAfter = ahOut + (ahIn - ahOut) * decay;
    var sat = satDensity(tinC);
    var rhAfter = sat > 0 ? (100 * ahAfter) / sat : 0;
    rhAfter = clamp(rhAfter, 0, 100);

    var dewBefore = dewPoint(tinC, rhIn);
    var dewAfter = dewPointFromAH(ahAfter, tinC);
    var glassC = glassTemp(tinC, toutC);
    var marginBefore = glassC - dewBefore;
    var marginAfter = glassC - dewAfter;
    var condBefore = condLevel(marginBefore);
    var condAfter = condLevel(marginAfter);
    var co2After = CO2_OUT + (CO2_IN - CO2_OUT) * decay;
    var moistureRemovedL = ((ahIn - ahAfter) * volume) / 1000;
    var heatOutKwh =
      (AIR_DENSITY * AIR_CP * volume * ach * (recommendedMin / 60) * Math.max(0, tinC - toutC)) / 3600;

    return {
      areaM2: areaM2,
      height: height,
      tinC: tinC,
      rhIn: rhIn,
      toutC: toutC,
      rhOut: rhOut,
      ach: ach,
      volume: volume,
      ahIn: ahIn,
      ahOut: ahOut,
      ahTarget: ahTarget,
      tCo2Min: tCo2Min,
      tRhMin: tRhMin,
      requiredMin: requiredMin,
      recommendedMin: recommendedMin,
      capped: capped,
      slow: slow,
      ahAfter: ahAfter,
      rhAfter: rhAfter,
      dewBefore: dewBefore,
      dewAfter: dewAfter,
      glassC: glassC,
      marginBefore: marginBefore,
      marginAfter: marginAfter,
      condBefore: condBefore,
      condAfter: condAfter,
      co2After: co2After,
      moistureRemovedL: moistureRemovedL,
      outdoorWetter: outdoorWetter,
      cannotDry: cannotDry,
      dryAlready: dryAlready,
      heatOutKwh: heatOutKwh
    };
  }

  /* ---------- Formatting helpers ---------- */

  function fmtNum(v) {
    var r = Math.round(Number(v) * 100) / 100;
    return String(r);
  }

  function fmtCo2(v) {
    return String(Math.round(Number(v) / 50) * 50);
  }

  /* ---------- Dynamic UI strings (static labels live in the HTML) ---------- */

  var STR = {
    en: {
      copied: 'Copied!',
      copyFail: 'Could not copy automatically — copy it from the box below.',
      level: { low: 'Low', moderate: 'Moderate', high: 'High' },
      areaLabel: function (unit) {
        return unit === 'ft2' ? 'Room area (sq ft)' : 'Room area (m²)';
      },
      tinLabel: function (unit) {
        return 'Indoor temperature (°' + unit + ')';
      },
      toutLabel: function (unit) {
        return 'Outdoor temperature (°' + unit + ')';
      },
      achLabel: function (ach) {
        var a = Number(ach);
        if (Math.abs(a - 2) < 0.01) return 'Window tilted (2 air changes/h)';
        if (Math.abs(a - 5) < 0.01) return 'One window wide open (5 air changes/h)';
        if (Math.abs(a - 12) < 0.01) return 'Cross draft, two openings (12 air changes/h)';
        return 'Custom (' + fmtNum(a) + ' air changes/h)';
      },
      recValue: function (min) {
        return min === 1 ? '1 minute' : min + ' minutes';
      },
      recSub: function (achText, co2Only) {
        if (co2Only) return 'CO₂ only · ' + achText + ' · about 1,500 → 800 ppm';
        return achText + ' · CO₂ about 1,500 → 800 ppm';
      },
      hintCross: function (altMin) {
        return (
          "Open wider than this and it's faster — a cross draft (two openings) does it in about " +
          altMin +
          ' min.'
        );
      },
      hintSlow: function (curMin, altMin) {
        return (
          curMin +
          ' min is long for winter — open two openings (cross draft) and it is about ' +
          altMin +
          ' min.'
        );
      },
      hintCapped:
        'Capped at 60 minutes — check that the window is really wide open, or open two openings.',
      hintOutdoor:
        "CO₂ only — outdoor air is wetter than your room, so airing won't dry it today.",
      hintCannotDry: function (rhAfter) {
        return (
          "Airing helps a little but won't reach 40% — expect about " + rhAfter + '% humidity after.'
        );
      },
      hintFastest: 'Cross draft — the quickest preset. Close the window at zero.',
      condDesc: function (dewB, dewA, glass, before, after) {
        return (
          'Dew point ' +
          dewB +
          '°C → ' +
          dewA +
          '°C (estimated window glass ' +
          glass +
          '°C) — window-fogging risk: ' +
          before +
          ' → ' +
          after +
          '.'
        );
      },
      condWarn: "Outdoor air holds more moisture than your room — airing won't dry it.",
      rhAfterValue: function (rhIn, rhAfter) {
        return Math.round(rhIn) + '% → ' + Math.round(rhAfter) + '%';
      },
      rhAfterSub: function (tinText) {
        return 'once the room warms back to ' + tinText + '°C';
      },
      dewValue: function (dewB, dewA) {
        return round1(dewB) + '°C → ' + round1(dewA) + '°C';
      },
      dewSub: function (glassText) {
        return 'estimate · estimated window glass ' + glassText + '°C';
      },
      co2Value: function (co2) {
        return '≈ ' + fmtCo2(co2) + ' ppm';
      },
      co2Sub: 'estimated from ~1,500 ppm (closed bedroom)',
      moistureValue: function (litres) {
        var n = Number(litres);
        var abs = Math.abs(n).toFixed(2);
        return n < -0.004 ? '−' + abs + ' L' : abs + ' L';
      },
      moistureSubPos: 'moisture lost from the room air, as liquid water',
      moistureSubNeg: 'negative — the room air picks up moisture instead',
      heatValue: function (kwh) {
        var n = Number(kwh);
        if (!(n > 0.001)) return '0 kWh';
        return '≈ ' + n.toFixed(2) + ' kWh';
      },
      heatSub: 'reference only — heat carried out with the vented air',
      startBtn: function (min) {
        return 'Start ' + min + '-min timer';
      },
      pauseBtn: 'Pause',
      resumeBtn: 'Resume',
      statusIdle: 'Ready — open the window, then press start.',
      statusRunning: 'Running — close the window when it reaches zero.',
      statusPaused: 'Paused.',
      statusDone: 'Done — close the window now.',
      shareText: function (st, url) {
        return (
          'Winter air-out: ' +
          st.recommendedMin +
          ' min for a ' +
          Math.round(st.areaM2) +
          ' m² room → humidity ' +
          Math.round(st.rhIn) +
          '% → ' +
          Math.round(st.rhAfter) +
          '%, dew point ' +
          round1(st.dewBefore) +
          ' → ' +
          round1(st.dewAfter) +
          '°C, CO₂ ' +
          CO2_IN +
          ' → ' +
          fmtCo2(st.co2After) +
          ' ppm. ' +
          url
        );
      }
    },
    ja: {
      copied: 'コピーしました',
      copyFail: '自動でコピーできませんでした。下の欄からコピーしてください。',
      level: { low: '低', moderate: '中', high: '高' },
      areaLabel: function (unit) {
        return unit === 'tatami' ? '部屋の広さ（畳）' : '部屋の広さ（㎡）';
      },
      tinLabel: function () {
        return '室内温度（℃）';
      },
      toutLabel: function () {
        return '室外温度（℃）';
      },
      achLabel: function (ach) {
        var a = Number(ach);
        if (Math.abs(a - 2) < 0.01) return '窓を少し開ける（換気2回/h）';
        if (Math.abs(a - 5) < 0.01) return '窓を1つ全開（換気5回/h）';
        if (Math.abs(a - 12) < 0.01) return '2か所開けの風通し（換気12回/h）';
        return 'カスタム（換気' + fmtNum(a) + '回/h）';
      },
      recValue: function (min) {
        return min + '分';
      },
      recSub: function (achText, co2Only) {
        if (co2Only) return 'CO₂のみ・' + achText + '・約1,500 → 800 ppm';
        return achText + '・CO₂ 約1,500 → 800 ppm';
      },
      hintCross: function (altMin) {
        return 'もっと大きく開ければ速く済みます。2か所開けの風通しなら約' + altMin + '分です。';
      },
      hintSlow: function (curMin, altMin) {
        return curMin + '分は冬には長めです。2か所を開ければ約' + altMin + '分で済みます。';
      },
      hintCapped: '上限は60分です。窓が本当に全開か確認し、できれば2か所開けましょう。',
      hintOutdoor: 'CO₂のみ — 外気のほうが湿っているため、今日は換気しても乾きません。',
      hintCannotDry: function (rhAfter) {
        return '換気で少しは下がりますが40%には届かず、換気後は約' + rhAfter + '%です。';
      },
      hintFastest: '2か所開けの風通しは最も速い設定です。0で窓を閉めましょう。',
      condDesc: function (dewB, dewA, glass, before, after) {
        return (
          '露点 ' +
          dewB +
          '℃ → ' +
          dewA +
          '℃（推定ガラス面 ' +
          glass +
          '℃）— 窓の曇りリスク：' +
          before +
          ' → ' +
          after +
          '。'
        );
      },
      condWarn: '外気のほうが室内より水分が多いため、換気しても湿度は下がりません。',
      rhAfterValue: function (rhIn, rhAfter) {
        return Math.round(rhIn) + '% → ' + Math.round(rhAfter) + '%';
      },
      rhAfterSub: function (tinText) {
        return '室温が' + tinText + '℃に戻った時点の推定';
      },
      dewValue: function (dewB, dewA) {
        return round1(dewB) + '℃ → ' + round1(dewA) + '℃';
      },
      dewSub: function (glassText) {
        return '推定・窓ガラス面 ' + glassText + '℃';
      },
      co2Value: function (co2) {
        return '約 ' + fmtCo2(co2) + ' ppm';
      },
      co2Sub: '密閉した寝室 約1,500 ppm からの推定',
      moistureValue: function (litres) {
        var n = Number(litres);
        var abs = Math.abs(n).toFixed(2);
        return n < -0.004 ? '−' + abs + ' L' : abs + ' L';
      },
      moistureSubPos: '室内の空気から抜けた水分量（水に換算）',
      moistureSubNeg: 'マイナス — 逆に室内の水分が増えます',
      heatValue: function (kwh) {
        var n = Number(kwh);
        if (!(n > 0.001)) return '0 kWh';
        return '約 ' + n.toFixed(2) + ' kWh';
      },
      heatSub: '参考値 — 換気で逃げる空気の熱量',
      startBtn: function (min) {
        return min + '分タイマー開始';
      },
      pauseBtn: '一時停止',
      resumeBtn: '再開',
      statusIdle: '準備完了 — 窓を開けてスタートを押してください。',
      statusRunning: '計測中 — 0になったら窓を閉めましょう。',
      statusPaused: '一時停止中。',
      statusDone: '完了 — 今すぐ窓を閉めましょう。',
      shareText: function (st, url) {
        return (
          '冬の換気：' +
          Math.round(st.areaM2) +
          '㎡の寝室なら' +
          st.recommendedMin +
          '分 → 湿度 ' +
          Math.round(st.rhIn) +
          '%→' +
          Math.round(st.rhAfter) +
          '%、露点 ' +
          round1(st.dewBefore) +
          '→' +
          round1(st.dewAfter) +
          '℃、CO₂ ' +
          CO2_IN +
          '→' +
          fmtCo2(st.co2After) +
          ' ppm。 ' +
          url
        );
      }
    }
  };

  var api = {
    constants: {
      ES_A: ES_A,
      ES_B: ES_B,
      CO2_IN: CO2_IN,
      CO2_OUT: CO2_OUT,
      CO2_TARGET: CO2_TARGET,
      RH_GOAL: RH_GOAL,
      DEFAULT_AREA_M2: DEFAULT_AREA_M2,
      DEFAULT_HEIGHT: DEFAULT_HEIGHT,
      DEFAULT_TIN: DEFAULT_TIN,
      DEFAULT_RH_IN: DEFAULT_RH_IN,
      DEFAULT_TOUT: DEFAULT_TOUT,
      DEFAULT_RH_OUT: DEFAULT_RH_OUT,
      DEFAULT_ACH: DEFAULT_ACH,
      AREA_MIN_M2: AREA_MIN_M2,
      AREA_MAX_M2: AREA_MAX_M2,
      HEIGHT_MIN: HEIGHT_MIN,
      HEIGHT_MAX: HEIGHT_MAX,
      TIN_MIN: TIN_MIN,
      TIN_MAX: TIN_MAX,
      TOUT_MIN: TOUT_MIN,
      TOUT_MAX: TOUT_MAX,
      RH_IN_MIN: RH_IN_MIN,
      RH_IN_MAX: RH_IN_MAX,
      RH_OUT_MIN: RH_OUT_MIN,
      RH_OUT_MAX: RH_OUT_MAX,
      ACH_MIN: ACH_MIN,
      ACH_MAX: ACH_MAX,
      MAX_MINUTES: MAX_MINUTES,
      SLOW_MINUTES: SLOW_MINUTES,
      GLASS_FACTOR: GLASS_FACTOR,
      COND_MODERATE_MARGIN_C: COND_MODERATE_MARGIN_C,
      SQFT_TO_M2: SQFT_TO_M2,
      TATAMI_TO_M2: TATAMI_TO_M2,
      ACH_OPTIONS: ACH_OPTIONS
    },
    clamp: clamp,
    round1: round1,
    cToF: cToF,
    fToC: fToC,
    satVaporPressure: satVaporPressure,
    satDensity: satDensity,
    absHumidity: absHumidity,
    vaporP: vaporP,
    dewPoint: dewPoint,
    dewPointFromAH: dewPointFromAH,
    glassTemp: glassTemp,
    condLevel: condLevel,
    areaToM2: areaToM2,
    m2ToArea: m2ToArea,
    evaluate: evaluate,
    formatClock: formatClock,
    timerRemaining: timerRemaining,
    STR: STR
  };

  root.AiroutTimer = api;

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
      tin: el('tin'),
      rh: el('rh'),
      tout: el('tout'),
      rhout: el('rhout'),
      ach: el('ach'),
      achCustom: el('ach-custom')
    };
    var out = {
      areaLabel: el('area-label'),
      areaM2Btn: el('area-unit-m2'),
      areaAltBtn: el('area-unit-ft2') || el('area-unit-tatami'),
      tinLabel: el('tin-label'),
      toutLabel: el('tout-label'),
      tempCBtn: el('temp-unit-c'),
      tempFBtn: el('temp-unit-f'),
      rhOut: el('rh-out'),
      rhoutOut: el('rhout-out'),
      recValue: el('rec-value'),
      recSub: el('rec-sub'),
      recHint: el('rec-hint'),
      condBadges: el('cond-badges'),
      condBefore: el('cond-before'),
      condAfter: el('cond-after'),
      condDesc: el('cond-desc'),
      condWarn: el('cond-warn'),
      rhAfterValue: el('rh-after-value'),
      rhAfterSub: el('rh-after-sub'),
      dewValue: el('dew-value'),
      dewSub: el('dew-sub'),
      co2Value: el('co2-value'),
      co2Sub: el('co2-sub'),
      moistureValue: el('moisture-value'),
      moistureSub: el('moisture-sub'),
      heatValue: el('heat-value'),
      heatSub: el('heat-sub'),
      timerPanel: el('timer-panel'),
      clock: el('timer-clock'),
      bar: el('timer-bar'),
      start: el('timer-start'),
      reset: el('timer-reset'),
      sound: el('timer-sound'),
      status: el('timer-status'),
      humLink: el('humidifier-link'),
      shareX: el('share-x'),
      copyBtn: el('btn-copy'),
      copyFeedback: el('copy-feedback'),
      copyFallback: el('copy-fallback')
    };
    if (!inputs.area || !inputs.height || !inputs.tin || !inputs.rh || !out.recValue) {
      return;
    }

    var unitArea = 'm2';
    var altUnit = el('area-unit-ft2') ? 'ft2' : 'tatami';
    var unitTemp = 'C';
    var lastSt = evaluate({});
    var lastShareText = '';
    var lastShareUrl = '';
    var feedbackTimer = null;

    var timer = {
      state: 'idle',
      deadline: 0,
      remainingMs: 0,
      totalMs: lastSt.recommendedMin * 60000,
      intervalId: null,
      audioCtx: null
    };

    function num(node, fallback) {
      if (!node) return fallback;
      var v = parseFloat(node.value);
      if (!isFinite(v)) return fallback;
      return v;
    }

    function syncPresetFromAch() {
      if (!inputs.ach || !inputs.achCustom) return;
      var v = parseFloat(inputs.achCustom.value);
      var key = 'custom';
      for (var i = 0; i < ACH_OPTIONS.length; i++) {
        if (Math.abs(ACH_OPTIONS[i] - v) < 0.01) {
          key = String(ACH_OPTIONS[i]);
          break;
        }
      }
      inputs.ach.value = key;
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
      var curIn = parseFloat(inputs.tin.value);
      var curOut = inputs.tout ? parseFloat(inputs.tout.value) : NaN;
      var inC = isFinite(curIn) ? (unitTemp === 'F' ? fToC(curIn) : curIn) : DEFAULT_TIN;
      var outC = isFinite(curOut) ? (unitTemp === 'F' ? fToC(curOut) : curOut) : DEFAULT_TOUT;
      unitTemp = next;
      out.tempCBtn.setAttribute('aria-pressed', String(unitTemp === 'C'));
      out.tempFBtn.setAttribute('aria-pressed', String(unitTemp === 'F'));
      if (out.tinLabel) out.tinLabel.textContent = S.tinLabel(unitTemp);
      if (out.toutLabel) out.toutLabel.textContent = S.toutLabel(unitTemp);
      if (unitTemp === 'F') {
        inputs.tin.setAttribute('min', String(Math.round(cToF(TIN_MIN))));
        inputs.tin.setAttribute('max', String(Math.round(cToF(TIN_MAX))));
        inputs.tin.setAttribute('step', '1');
        inputs.tin.value = String(Math.round(cToF(inC)));
        if (inputs.tout) {
          inputs.tout.setAttribute('min', String(Math.round(cToF(TOUT_MIN))));
          inputs.tout.setAttribute('max', String(Math.round(cToF(TOUT_MAX))));
          inputs.tout.setAttribute('step', '1');
          inputs.tout.value = String(Math.round(cToF(outC)));
        }
      } else {
        inputs.tin.setAttribute('min', String(TIN_MIN));
        inputs.tin.setAttribute('max', String(TIN_MAX));
        inputs.tin.setAttribute('step', '0.5');
        inputs.tin.value = String(round1(inC));
        if (inputs.tout) {
          inputs.tout.setAttribute('min', String(TOUT_MIN));
          inputs.tout.setAttribute('max', String(TOUT_MAX));
          inputs.tout.setAttribute('step', '0.5');
          inputs.tout.value = String(round1(outC));
        }
      }
      update();
    }

    function buildShareQuery(st) {
      return (
        '?area=' +
        fmtNum(st.areaM2) +
        '&h=' +
        fmtNum(st.height) +
        '&tin=' +
        fmtNum(st.tinC) +
        '&rh=' +
        Math.round(st.rhIn) +
        '&tout=' +
        fmtNum(st.toutC) +
        '&rhout=' +
        Math.round(st.rhOut) +
        '&ach=' +
        fmtNum(st.ach)
      );
    }

    function hintFor(st, altMin) {
      if (st.capped) return S.hintCapped;
      if (st.slow) return S.hintSlow(st.recommendedMin, altMin);
      if (st.outdoorWetter) return S.hintOutdoor;
      if (st.cannotDry) return S.hintCannotDry(Math.round(st.rhAfter));
      if (st.ach >= 12) return S.hintFastest;
      return S.hintCross(altMin);
    }

    function paintIdle(min) {
      if (out.clock) out.clock.textContent = formatClock(min * 60000);
      if (out.bar) out.bar.style.width = '100%';
      if (out.start) out.start.textContent = S.startBtn(min);
      if (out.status) out.status.textContent = S.statusIdle;
    }

    function paintTimer(rem) {
      var r = rem < 0 ? 0 : rem;
      if (out.clock) out.clock.textContent = formatClock(r);
      if (out.bar) {
        var pct = timer.totalMs > 0 ? (r / timer.totalMs) * 100 : 0;
        if (pct < 0) pct = 0;
        if (pct > 100) pct = 100;
        out.bar.style.width = pct.toFixed(2) + '%';
      }
    }

    function update() {
      var areaFallback = unitArea === 'm2' ? DEFAULT_AREA_M2 : m2ToArea(DEFAULT_AREA_M2, unitArea);
      var areaRaw = num(inputs.area, areaFallback);
      var areaM2 = areaToM2(areaRaw, unitArea);
      var height = num(inputs.height, DEFAULT_HEIGHT);
      var tinRaw = num(inputs.tin, unitTemp === 'F' ? cToF(DEFAULT_TIN) : DEFAULT_TIN);
      var tinC = unitTemp === 'F' ? fToC(tinRaw) : tinRaw;
      var rhIn = num(inputs.rh, DEFAULT_RH_IN);
      var toutRaw = inputs.tout
        ? num(inputs.tout, unitTemp === 'F' ? cToF(DEFAULT_TOUT) : DEFAULT_TOUT)
        : DEFAULT_TOUT;
      var toutC = unitTemp === 'F' ? fToC(toutRaw) : toutRaw;
      var rhOut = num(inputs.rhout, DEFAULT_RH_OUT);
      var ach = num(inputs.achCustom, DEFAULT_ACH);

      if (out.rhOut) out.rhOut.textContent = Math.round(rhIn) + '%';
      if (out.rhoutOut) out.rhoutOut.textContent = Math.round(rhOut) + '%';

      var st = evaluate({
        areaM2: areaM2,
        height: height,
        tinC: tinC,
        rhIn: rhIn,
        toutC: toutC,
        rhOut: rhOut,
        ach: ach
      });
      lastSt = st;

      var alt = evaluate({
        areaM2: st.areaM2,
        height: st.height,
        tinC: st.tinC,
        rhIn: st.rhIn,
        toutC: st.toutC,
        rhOut: st.rhOut,
        ach: 12
      });

      /* Main result */
      if (out.recValue) out.recValue.textContent = S.recValue(st.recommendedMin);
      if (out.recSub) {
        out.recSub.textContent = S.recSub(
          S.achLabel(st.ach),
          st.outdoorWetter || st.cannotDry || st.dryAlready
        );
      }
      if (out.recHint) {
        var hint = hintFor(st, alt.recommendedMin);
        out.recHint.textContent = hint;
        out.recHint.hidden = !hint;
      }

      /* Condensation risk before → after */
      if (out.condBadges) out.condBadges.hidden = st.outdoorWetter;
      if (out.condWarn) out.condWarn.hidden = !st.outdoorWetter;
      if (out.condBefore) {
        out.condBefore.textContent = S.level[st.condBefore];
        out.condBefore.setAttribute('data-level', st.condBefore);
      }
      if (out.condAfter) {
        out.condAfter.textContent = S.level[st.condAfter];
        out.condAfter.setAttribute('data-level', st.condAfter);
      }
      if (out.condDesc) {
        if (st.outdoorWetter) {
          out.condDesc.hidden = true;
        } else {
          out.condDesc.hidden = false;
          out.condDesc.textContent = S.condDesc(
            round1(st.dewBefore),
            round1(st.dewAfter),
            round1(st.glassC),
            S.level[st.condBefore],
            S.level[st.condAfter]
          );
        }
      }

      /* Stats */
      if (out.rhAfterValue) out.rhAfterValue.textContent = S.rhAfterValue(st.rhIn, st.rhAfter);
      if (out.rhAfterSub) out.rhAfterSub.textContent = S.rhAfterSub(String(round1(st.tinC)));
      if (out.dewValue) out.dewValue.textContent = S.dewValue(st.dewBefore, st.dewAfter);
      if (out.dewSub) out.dewSub.textContent = S.dewSub(String(round1(st.glassC)));
      if (out.co2Value) out.co2Value.textContent = S.co2Value(st.co2After);
      if (out.co2Sub) out.co2Sub.textContent = S.co2Sub;
      if (out.moistureValue) out.moistureValue.textContent = S.moistureValue(st.moistureRemovedL);
      if (out.moistureSub) {
        out.moistureSub.textContent = st.outdoorWetter ? S.moistureSubNeg : S.moistureSubPos;
      }
      if (out.heatValue) out.heatValue.textContent = S.heatValue(st.heatOutKwh);
      if (out.heatSub) out.heatSub.textContent = S.heatSub;

      /* Deep link to the humidifier run-time calculator (Tool #5) */
      if (out.humLink) {
        var rhForLink = clamp(Math.round(st.rhAfter), 10, 90);
        out.humLink.setAttribute(
          'href',
          'humidifier-runtime.html?area=' +
            fmtNum(st.areaM2) +
            '&height=' +
            fmtNum(st.height) +
            '&temp=' +
            fmtNum(st.tinC) +
            '&rh=' +
            rhForLink +
            '&target=45&out=250&ach=0.5'
        );
      }

      /* Share on X + Copy result (result text + attributed URL) */
      var base = typeof location !== 'undefined' ? location.origin + location.pathname : '';
      lastShareUrl = base + buildShareQuery(st);
      lastShareText = S.shareText(st, '').replace(/\s+$/, '');
      if (out.shareX) {
        out.shareX.setAttribute('href', shareIntentUrl(lastShareText, withShareUtm(lastShareUrl)));
      }

      /* Timer: while running or paused the chosen length stays as it is */
      if (timer.state === 'idle') {
        timer.totalMs = st.recommendedMin * 60000;
        paintIdle(st.recommendedMin);
      } else if (timer.state === 'done') {
        if (out.start) out.start.textContent = S.startBtn(st.recommendedMin);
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

    /* ---------- Timer ---------- */

    function stopTick() {
      if (timer.intervalId) {
        clearInterval(timer.intervalId);
        timer.intervalId = null;
      }
    }

    function ensureAudio() {
      if (timer.audioCtx) {
        if (timer.audioCtx.state === 'suspended' && timer.audioCtx.resume) {
          try {
            timer.audioCtx.resume();
          } catch (err) {
            /* ignore */
          }
        }
        return;
      }
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) timer.audioCtx = new AC();
      } catch (err) {
        timer.audioCtx = null;
      }
    }

    function playDoneCue() {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([200, 100, 200]);
        }
      } catch (err) {
        /* ignore */
      }
      var ctx = timer.audioCtx;
      if (!ctx) return;
      try {
        var t0 = ctx.currentTime;
        var notes = [
          [660, 0, 0.18],
          [880, 0.22, 0.25]
        ];
        for (var i = 0; i < notes.length; i++) {
          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          var start = t0 + notes[i][1];
          var end = start + notes[i][2];
          osc.type = 'sine';
          osc.frequency.setValueAtTime(notes[i][0], start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.15, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, end);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(end + 0.03);
        }
      } catch (err) {
        /* ignore */
      }
    }

    function finishTimer() {
      stopTick();
      timer.state = 'done';
      timer.remainingMs = 0;
      paintTimer(0);
      if (out.start) out.start.textContent = S.startBtn(lastSt.recommendedMin);
      if (out.timerPanel) {
        out.timerPanel.classList.remove('is-running', 'is-paused');
        out.timerPanel.classList.add('is-done');
      }
      if (out.status) out.status.textContent = S.statusDone;
      if (!out.sound || out.sound.checked) playDoneCue();
    }

    function tick() {
      if (timer.state !== 'running') return;
      var rem = timerRemaining(timer.deadline, Date.now());
      paintTimer(rem);
      if (rem <= 0) finishTimer();
    }

    function onStartClick() {
      ensureAudio();
      if (timer.state === 'running') {
        timer.remainingMs = timerRemaining(timer.deadline, Date.now());
        stopTick();
        timer.state = 'paused';
        if (out.start) out.start.textContent = S.resumeBtn;
        if (out.timerPanel) {
          out.timerPanel.classList.remove('is-running');
          out.timerPanel.classList.add('is-paused');
        }
        if (out.status) out.status.textContent = S.statusPaused;
        paintTimer(timer.remainingMs);
        return;
      }
      if (timer.state === 'paused') {
        timer.deadline = Date.now() + timer.remainingMs;
        timer.state = 'running';
        if (out.start) out.start.textContent = S.pauseBtn;
        if (out.timerPanel) {
          out.timerPanel.classList.remove('is-paused', 'is-done');
          out.timerPanel.classList.add('is-running');
        }
        if (out.status) out.status.textContent = S.statusRunning;
        timer.intervalId = setInterval(tick, 250);
        tick();
        return;
      }
      /* idle or done → start a fresh timer with the current recommendation */
      timer.totalMs = Math.max(1, lastSt.recommendedMin) * 60000;
      timer.deadline = Date.now() + timer.totalMs;
      timer.remainingMs = timer.totalMs;
      timer.state = 'running';
      if (out.start) out.start.textContent = S.pauseBtn;
      if (out.timerPanel) {
        out.timerPanel.classList.remove('is-paused', 'is-done');
        out.timerPanel.classList.add('is-running');
      }
      if (out.status) out.status.textContent = S.statusRunning;
      paintTimer(timer.totalMs);
      stopTick();
      timer.intervalId = setInterval(tick, 250);
    }

    function onResetClick() {
      stopTick();
      timer.state = 'idle';
      timer.remainingMs = 0;
      if (out.timerPanel) out.timerPanel.classList.remove('is-running', 'is-paused', 'is-done');
      timer.totalMs = lastSt.recommendedMin * 60000;
      paintIdle(lastSt.recommendedMin);
    }

    /* ---------- Event wiring ---------- */

    [inputs.area, inputs.height, inputs.tin, inputs.rh, inputs.tout, inputs.rhout, inputs.achCustom].forEach(
      function (node) {
        if (!node) return;
        node.addEventListener('input', update);
        node.addEventListener('change', update);
      }
    );
    if (inputs.ach) {
      inputs.ach.addEventListener('change', function () {
        var v = inputs.ach.value;
        if (v !== 'custom' && inputs.achCustom) {
          inputs.achCustom.value = v;
        }
        update();
      });
    }
    if (inputs.achCustom) {
      inputs.achCustom.addEventListener('input', function () {
        syncPresetFromAch();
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
    if (out.start) out.start.addEventListener('click', onStartClick);
    if (out.reset) out.reset.addEventListener('click', onResetClick);

    if (typeof doc.addEventListener === 'function') {
      doc.addEventListener('visibilitychange', function () {
        if (!doc.hidden) tick();
      });
    }
    if (typeof root.addEventListener === 'function') {
      root.addEventListener('pagehide', function () {
        stopTick();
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
      var h = q('h');
      if (isFinite(h) && inputs.height) inputs.height.value = String(round1(clamp(h, HEIGHT_MIN, HEIGHT_MAX)));
      var ti = q('tin');
      if (isFinite(ti)) inputs.tin.value = String(round1(clamp(ti, TIN_MIN, TIN_MAX)));
      var r = q('rh');
      if (isFinite(r)) inputs.rh.value = String(clamp(Math.round(r), RH_IN_MIN, RH_IN_MAX));
      var to = q('tout');
      if (isFinite(to) && inputs.tout) inputs.tout.value = String(round1(clamp(to, TOUT_MIN, TOUT_MAX)));
      var ro = q('rhout');
      if (isFinite(ro) && inputs.rhout) inputs.rhout.value = String(clamp(Math.round(ro), RH_OUT_MIN, RH_OUT_MAX));
      var ac = q('ach');
      if (isFinite(ac) && inputs.achCustom && inputs.ach) {
        inputs.achCustom.value = String(round1(clamp(ac, ACH_MIN, ACH_MAX)));
        syncPresetFromAch();
      }
    }

    applyQuery();
    syncPresetFromAch();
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
