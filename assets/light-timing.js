/* Sleep Micro Tools — Bedroom Light Planner (Tool #9)
 *
 * 100% client-side. Nothing typed here leaves the browser.
 * No network requests: every number is computed locally.
 * Pure calculation helpers are exposed on globalThis.LightTimingCalc for tests.
 *
 * Model (clock times in minutes from local midnight; tz in minutes from UTC; east longitude +)
 *   Sun (NOAA solar position algorithm, fractional year replaced by full JD series):
 *     JD at local noon → T = (JD − 2451545) / 36525
 *     L0, M, e, equation of centre C → apparent longitude λ → declination δ, equation of time EoT
 *     solar noon (local) = 720 − 4·lng − EoT + tz
 *     hour angle H(z) = acos((cos z − sin φ sin δ) / (cos φ cos δ))
 *       z = 90.833° (sunrise / sunset)   z = 96° (civil twilight)
 *     sunrise = noon − 4·H, sunset = noon + 4·H   (H null → polar night, H = 180° → polar day)
 *     daylight = sunset − sunrise;  noon altitude = 90 − |φ − δ|
 *   Morning light window = sunrise → sunrise + 60 min.
 *   Evening: sunset → block bright light; dim start = max(sunset, bedtime − 120 min).
 *   UV (clear-sky estimate, Madronich 2007 with ozone 300 DU):
 *     μ = sin(noon altitude), UVI = 12.5 · μ^2.42 (0 when the sun stays below the horizon)
 *     UV peak window = solar noon ± 120 min.  Clouds, ozone and shade change the real value.
 *   Moon: Moon−Sun ecliptic elongation ψ from an abridged Meeus lunar longitude series (≈ 0.2°)
 *     at 00:00 local time on the date;  illumination = (1 − cos ψ) / 2
 *     age = ψ / 360 · 29.530588853 d (synodic month); 8 phase names by ψ in 45° steps
 *     approximate moonrise = 06:00 + age · 24 h / 29.53 (≈ ±1.5 h, used only for the
 *     "moon up during sleep" badge); moonset ≈ moonrise + 12 h 20 m.
 *     badge: 'bright' when ≥ 30 min of the sleep window has the moon up and illumination ≥ 30%,
 *            'dim' when the moon is up ≥ 30 min but thinner, 'none' otherwise.
 *   Dark sleep window = [civil dusk on the date, civil dawn the next day] ∩ [bedtime, wake-up].
 *
 * General reference only — not medical advice. No medicines or supplements are covered.
 */
(function (root) {
  'use strict';

  var DEFAULT_CITY = 'new-york';
  var DEFAULT_DATE = '2026-12-29';
  var DEFAULT_BED = 23 * 60; /* 23:00 */
  var DEFAULT_WAKE = 7 * 60; /* 07:00 */
  var DEFAULT_WINDOW = 'E';

  var SYNODIC = 29.530588853;
  var NEW_MOON_JD = 2451550.26;
  var SUNRISE_ZENITH = 90.833;
  var CIVIL_ZENITH = 96;
  var MORNING_WINDOW_MIN = 60;
  var UV_WINDOW_MIN = 120;
  var DIM_BEFORE_BED_MIN = 120;
  var UV_COEFF = 12.5;
  var UV_EXP = 2.42;
  var MOON_UP_MIN = 30; /* minutes of moon-up overlap that count */
  var MOON_BRIGHT_PCT = 30; /* illumination that calls for blackout curtains */
  var MOON_UP_SPAN_MIN = 740; /* ≈ 12 h 20 m above the horizon */
  var LAT_MIN = -89.9;
  var LAT_MAX = 89.9;
  var LNG_MIN = -180;
  var LNG_MAX = 180;
  var TZ_MIN = -720;
  var TZ_MAX = 840;
  var YEAR_MIN = 1900;
  var YEAR_MAX = 2100;

  var WINDOW_DIRS = ['N', 'E', 'S', 'W'];

  /* City presets: standard UTC offsets (daylight saving is not applied — the UTC offset field can be changed). */
  var CITIES = {
    seoul: { name: 'Seoul', nameJa: 'ソウル', lat: 37.5665, lng: 126.978, tz: 540 },
    tokyo: { name: 'Tokyo', nameJa: '東京', lat: 35.6762, lng: 139.6503, tz: 540 },
    osaka: { name: 'Osaka', nameJa: '大阪', lat: 34.6937, lng: 135.5023, tz: 540 },
    singapore: { name: 'Singapore', nameJa: 'シンガポール', lat: 1.3521, lng: 103.8198, tz: 480 },
    'hong-kong': { name: 'Hong Kong', nameJa: '香港', lat: 22.3193, lng: 114.1694, tz: 480 },
    bangkok: { name: 'Bangkok', nameJa: 'バンコク', lat: 13.7563, lng: 100.5018, tz: 420 },
    sydney: { name: 'Sydney', nameJa: 'シドニー', lat: -33.8688, lng: 151.2093, tz: 600 },
    auckland: { name: 'Auckland', nameJa: 'オークランド', lat: -36.8485, lng: 174.7633, tz: 720 },
    'new-york': { name: 'New York', nameJa: 'ニューヨーク', lat: 40.7128, lng: -74.006, tz: -300 },
    'san-francisco': { name: 'San Francisco', nameJa: 'サンフランシスコ', lat: 37.7749, lng: -122.4194, tz: -480 },
    'los-angeles': { name: 'Los Angeles', nameJa: 'ロサンゼルス', lat: 34.0522, lng: -118.2437, tz: -480 },
    chicago: { name: 'Chicago', nameJa: 'シカゴ', lat: 41.8781, lng: -87.6298, tz: -360 },
    toronto: { name: 'Toronto', nameJa: 'トロント', lat: 43.6532, lng: -79.3832, tz: -300 },
    london: { name: 'London', nameJa: 'ロンドン', lat: 51.5072, lng: -0.1276, tz: 0 },
    paris: { name: 'Paris', nameJa: 'パリ', lat: 48.8566, lng: 2.3522, tz: 60 },
    berlin: { name: 'Berlin', nameJa: 'ベルリン', lat: 52.52, lng: 13.405, tz: 60 },
    madrid: { name: 'Madrid', nameJa: 'マドリード', lat: 40.4168, lng: -3.7038, tz: 60 },
    dubai: { name: 'Dubai', nameJa: 'ドバイ', lat: 25.2048, lng: 55.2708, tz: 240 },
    mumbai: { name: 'Mumbai', nameJa: 'ムンバイ', lat: 19.076, lng: 72.8777, tz: 330 },
    delhi: { name: 'Delhi', nameJa: 'デリー', lat: 28.6139, lng: 77.209, tz: 330 },
    moscow: { name: 'Moscow', nameJa: 'モスクワ', lat: 55.7558, lng: 37.6173, tz: 180 },
    cairo: { name: 'Cairo', nameJa: 'カイロ', lat: 30.0444, lng: 31.2357, tz: 120 },
    'sao-paulo': { name: 'São Paulo', nameJa: 'サンパウロ', lat: -23.5505, lng: -46.6333, tz: -180 },
    'mexico-city': { name: 'Mexico City', nameJa: 'メキシコシティ', lat: 19.4326, lng: -99.1332, tz: -360 },
    honolulu: { name: 'Honolulu', nameJa: 'ホノルル', lat: 21.3069, lng: -157.8583, tz: -600 },
    anchorage: { name: 'Anchorage', nameJa: 'アンカレッジ', lat: 61.2181, lng: -149.9003, tz: -540 },
    reykjavik: { name: 'Reykjavik', nameJa: 'レイキャビク', lat: 64.1466, lng: -21.9426, tz: 0 },
    tromso: { name: 'Tromsø', nameJa: 'トロムソ', lat: 69.6492, lng: 18.9553, tz: 60 }
  };

  var CITY_ORDER = [
    'seoul', 'tokyo', 'osaka', 'singapore', 'hong-kong', 'bangkok', 'sydney', 'auckland',
    'new-york', 'san-francisco', 'los-angeles', 'chicago', 'toronto',
    'london', 'paris', 'berlin', 'madrid', 'dubai', 'mumbai', 'delhi', 'moscow', 'cairo',
    'sao-paulo', 'mexico-city', 'honolulu', 'anchorage', 'reykjavik', 'tromso'
  ];

  var TZ_OPTIONS = [
    -600, -540, -480, -420, -360, -300, -240, -210, -180, -120, -60, 0, 60, 120, 180, 210, 240, 270,
    300, 330, 345, 360, 390, 420, 480, 525, 540, 570, 600, 630, 660, 720, 780
  ];

  var PHASES = ['new', 'waxingCrescent', 'firstQuarter', 'waxingGibbous', 'full', 'waningGibbous', 'lastQuarter', 'waningCrescent'];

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

  function formatDurEN(minutes) {
    var n = Math.round(Math.abs(Number(minutes) || 0));
    if (n < 60) return n + ' min';
    var h = Math.floor(n / 60);
    var m = n % 60;
    return m === 0 ? h + ' h' : h + ' h ' + m + ' m';
  }

  function formatDurJA(minutes) {
    var n = Math.round(Math.abs(Number(minutes) || 0));
    if (n < 60) return n + '分';
    var h = Math.floor(n / 60);
    var m = n % 60;
    return m === 0 ? h + '時間' : h + '時間' + m + '分';
  }

  function formatDur(minutes, lang) {
    return lang === 'ja' ? formatDurJA(minutes) : formatDurEN(minutes);
  }

  function formatTz(min) {
    var n = Math.round(Number(min) || 0);
    var sign = n < 0 ? '\u2212' : '+';
    var a = Math.abs(n);
    var h = Math.floor(a / 60);
    var m = a % 60;
    return 'UTC' + sign + h + (m ? ':' + (m < 10 ? '0' + m : String(m)) : '');
  }

  function parseTz(value, fallback) {
    var fb = typeof fallback === 'number' && isFinite(fallback) ? fallback : 0;
    if (value === undefined || value === null || value === '') return fb;
    var n = typeof value === 'number' ? value : Number(String(value).trim());
    if (!isFinite(n)) return fb;
    n = Math.round(n);
    if (n < TZ_MIN || n > TZ_MAX) return fb;
    return n;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /* Date helpers (UTC calendar days) */

  function daysFromCivil(y, m, d) {
    return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  }

  function civilFromDays(days) {
    var dt = new Date(days * 86400000);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }

  function parseDate(value, fallback) {
    var fb = fallback && fallback.y ? fallback : parseDate(DEFAULT_DATE, { y: 2026, m: 12, d: 29 });
    var s = String(value === undefined || value === null ? '' : value).trim();
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (!m) return { y: fb.y, m: fb.m, d: fb.d };
    var y = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10);
    var da = parseInt(m[3], 10);
    if (y < YEAR_MIN || y > YEAR_MAX || mo < 1 || mo > 12 || da < 1 || da > 31) return { y: fb.y, m: fb.m, d: fb.d };
    var dt = new Date(Date.UTC(y, mo - 1, da));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== da) {
      return { y: fb.y, m: fb.m, d: fb.d };
    }
    return { y: y, m: mo, d: da };
  }

  function formatDate(y, m, d) {
    return String(y) + '-' + pad2(m) + '-' + pad2(d);
  }

  function addDays(date, n) {
    var c = civilFromDays(daysFromCivil(date.y, date.m, date.d) + n);
    return { y: c.y, m: c.m, d: c.d };
  }

  /* Julian day from a UTC calendar date + fractional UTC hours */
  function julianDay(y, m, d, hour) {
    var yy = y;
    var mm = m;
    if (mm <= 2) {
      yy -= 1;
      mm += 12;
    }
    var A = Math.floor(yy / 100);
    var B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (yy + 4716)) + Math.floor(30.6001 * (mm + 1)) + d + B - 1524.5 + (hour || 0) / 24;
  }

  /* NOAA solar position: declination (deg), equation of time (min), solar noon (local min) */
  function solarPosition(jd) {
    var T = (jd - 2451545) / 36525;
    var L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
    if (L0 < 0) L0 += 360;
    var M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    var e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    var Mr = (M * Math.PI) / 180;
    var C =
      Math.sin(Mr) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
      Math.sin(2 * Mr) * (0.019993 - 0.000101 * T) +
      Math.sin(3 * Mr) * 0.000289;
    var trueLong = L0 + C;
    var omega = 125.04 - 1934.136 * T;
    var omegaR = (omega * Math.PI) / 180;
    var lambda = trueLong - 0.00569 - 0.00478 * Math.sin(omegaR);
    var eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    var eps = eps0 + 0.00256 * Math.cos(omegaR);
    var epsR = (eps * Math.PI) / 180;
    var lamR = (lambda * Math.PI) / 180;
    var declRad = Math.asin(Math.sin(epsR) * Math.sin(lamR));
    var declDeg = (declRad * 180) / Math.PI;
    var yv = Math.tan(epsR / 2) * Math.tan(epsR / 2);
    var L0r = (L0 * Math.PI) / 180;
    var eqTimeMin =
      4 *
      ((yv * Math.sin(2 * L0r) -
        2 * e * Math.sin(Mr) +
        4 * e * yv * Math.sin(Mr) * Math.cos(2 * L0r) -
        0.5 * yv * yv * Math.sin(4 * L0r) -
        1.25 * e * e * Math.sin(2 * Mr)) *
        180) /
      Math.PI;
    return { declDeg: declDeg, eqTimeMin: eqTimeMin, T: T };
  }

  function hourAngleDeg(zenithDeg, latDeg, declDeg) {
    var latR = (latDeg * Math.PI) / 180;
    var declR = (declDeg * Math.PI) / 180;
    var denom = Math.cos(latR) * Math.cos(declR);
    var c = (Math.cos((zenithDeg * Math.PI) / 180) - Math.sin(latR) * Math.sin(declR)) / denom;
    if (c > 1) return null; /* the sun never reaches this altitude */
    if (c < -1) return 180; /* the sun stays above it all day */
    return (Math.acos(c) * 180) / Math.PI;
  }

  /* Sun for one calendar date at a place (all times local minutes, 0..1439) */
  function sunTimes(date, lat, lng, tz) {
    var jd = julianDay(date.y, date.m, date.d, 12 - tz / 60);
    var sp = solarPosition(jd);
    var noonRaw = 720 - 4 * lng - sp.eqTimeMin + tz;
    var noon = wrap(noonRaw);
    var decl = sp.declDeg;
    var noonAlt = 90 - Math.abs(lat - decl);

    var hRise = hourAngleDeg(SUNRISE_ZENITH, lat, decl);
    var hCivil = hourAngleDeg(CIVIL_ZENITH, lat, decl);

    var state = 'normal';
    var sunrise = null;
    var sunset = null;
    if (hRise === null) {
      state = 'polarNight';
    } else if (hRise >= 180) {
      state = 'polarDay';
    } else {
      sunrise = wrap(noonRaw - 4 * hRise);
      sunset = wrap(noonRaw + 4 * hRise);
    }

    var civilDawn = null;
    var civilDusk = null;
    if (hCivil !== null && hCivil < 180) {
      civilDawn = wrap(noonRaw - 4 * hCivil);
      civilDusk = wrap(noonRaw + 4 * hCivil);
    }

    var daylight = null;
    if (state === 'normal') daylight = sunset - sunrise;
    else if (state === 'polarDay') daylight = 1440;
    else daylight = 0;

    return {
      state: state,
      sunriseMin: sunrise,
      sunsetMin: sunset,
      solarNoonMin: noon,
      daylightMin: daylight,
      civilDawnMin: civilDawn,
      civilDuskMin: civilDusk,
      declDeg: decl,
      eqTimeMin: sp.eqTimeMin,
      noonAltDeg: noonAlt
    };
  }

  /* Clear-sky UV index estimate at solar noon (Madronich 2007, ozone 300 DU) */
  function clearSkyUvi(noonAltDeg) {
    if (!(noonAltDeg > 0)) return 0;
    var mu = Math.sin((noonAltDeg * Math.PI) / 180);
    if (mu <= 0) return 0;
    return UV_COEFF * Math.pow(mu, UV_EXP);
  }

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  /* Moon elongation (Moon − Sun ecliptic longitude, degrees 0..360) — abridged Meeus lunar longitude series.
     Accurate to ≈ 0.2° → illumination within ~1 %p; phase names within ~30 min of the true phase. */
  function moonElongation(jd) {
    var T = (jd - 2451545) / 36525;
    var rad = Math.PI / 180;
    var Lp = 218.3164477 + 481267.88123421 * T;
    var D = 297.8501921 + 445267.1114034 * T;
    var M = 357.5291092 + 35999.0502909 * T;
    var Mp = 134.9633964 + 477198.8675055 * T;
    var F = 93.272095 + 483202.0175233 * T;
    var L0 = 280.4665 + 36000.7698 * T;
    var lamMoon =
      Lp +
      6.289 * Math.sin(Mp * rad) +
      1.274 * Math.sin((2 * D - Mp) * rad) +
      0.658 * Math.sin(2 * D * rad) +
      0.214 * Math.sin(2 * Mp * rad) -
      0.186 * Math.sin(M * rad) -
      0.114 * Math.sin(2 * F * rad) +
      0.059 * Math.sin((2 * D - 2 * Mp) * rad) +
      0.057 * Math.sin((2 * D - M - Mp) * rad) +
      0.053 * Math.sin((2 * D + Mp) * rad) +
      0.046 * Math.sin((2 * D - M) * rad) +
      0.041 * Math.sin((M - Mp) * rad) -
      0.035 * Math.sin(D * rad) -
      0.031 * Math.sin((M + Mp) * rad);
    var lamSun = L0 + 1.915 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad);
    var psi = (lamMoon - lamSun) % 360;
    if (psi < 0) psi += 360;
    return psi;
  }

  function phaseIndexFromElongation(psi) {
    if (psi < 22.5 || psi >= 337.5) return 0;
    if (psi < 67.5) return 1;
    if (psi < 112.5) return 2;
    if (psi < 157.5) return 3;
    if (psi < 202.5) return 4;
    if (psi < 247.5) return 5;
    if (psi < 292.5) return 6;
    return 7;
  }

  /* Moon age, illumination, phase and approximate moon-up overlap with the sleep window.
     Evaluated at 00:00 local time on the date (the moon you see tonight). */
  function moonInfo(date, tz, bedMin, nightLenMin) {
    var jd = julianDay(date.y, date.m, date.d, -tz / 60);
    var psi = moonElongation(jd);
    var frac = (1 - Math.cos((psi * Math.PI) / 180)) / 2;
    var illumPct = Math.round(frac * 100);
    var age = (psi / 360) * SYNODIC;
    var idx = phaseIndexFromElongation(psi);

    var moonrise = wrap(360 + (age / SYNODIC) * 1440);
    var moonsetRaw = moonrise + MOON_UP_SPAN_MIN;
    var moonset = wrap(moonsetRaw);

    var overlap = 0;
    if (nightLenMin > 0) {
      var s0 = bedMin;
      var s1 = bedMin + nightLenMin;
      for (var k = -1; k <= 1; k++) {
        var a = moonrise + k * 1440;
        var b = moonsetRaw + k * 1440;
        var lo = Math.max(s0, a);
        var hi = Math.min(s1, b);
        if (hi > lo) overlap += hi - lo;
      }
      overlap = Math.round(overlap);
    }

    var badge = 'none';
    if (overlap >= MOON_UP_MIN) badge = illumPct >= MOON_BRIGHT_PCT ? 'bright' : 'dim';

    return {
      ageDays: age,
      elongationDeg: psi,
      illumPct: illumPct,
      phaseIndex: idx,
      phase: PHASES[idx],
      moonriseMin: moonrise,
      moonsetMin: moonset,
      overlapMin: overlap,
      badge: badge
    };
  }

  function normaliseWindow(value) {
    var s = String(value === undefined || value === null ? '' : value).trim().toUpperCase();
    for (var i = 0; i < WINDOW_DIRS.length; i++) {
      if (WINDOW_DIRS[i] === s) return s;
    }
    return DEFAULT_WINDOW;
  }

  /* Full evaluation ------------------------------------------------------ */

  function evaluate(inputs) {
    var inp = inputs || {};
    var cityGiven = inp.city !== undefined && inp.city !== null && String(inp.city).trim() !== '';
    var coordsGiven =
      (inp.lat !== undefined && inp.lat !== null && inp.lat !== '') ||
      (inp.lng !== undefined && inp.lng !== null && inp.lng !== '');
    var cityKey = cityGiven ? String(inp.city).trim().toLowerCase() : coordsGiven ? 'custom' : DEFAULT_CITY;
    var preset = CITIES[cityKey] || null;
    if (!preset) cityKey = 'custom';

    var lat = Number(inp.lat);
    var lng = Number(inp.lng);
    var tz = Number(inp.tz);
    if (!isFinite(lat) || inp.lat === '' || inp.lat === undefined || inp.lat === null) {
      lat = preset ? preset.lat : CITIES[DEFAULT_CITY].lat;
    }
    if (!isFinite(lng) || inp.lng === '' || inp.lng === undefined || inp.lng === null) {
      lng = preset ? preset.lng : CITIES[DEFAULT_CITY].lng;
    }
    if (!isFinite(tz) || inp.tz === '' || inp.tz === undefined || inp.tz === null) {
      tz = preset ? preset.tz : CITIES[DEFAULT_CITY].tz;
    }
    lat = clamp(lat, LAT_MIN, LAT_MAX);
    lng = clamp(lng, LNG_MIN, LNG_MAX);
    tz = parseTz(Math.round(tz), preset ? preset.tz : 540);

    var date = parseDate(inp.date, parseDate(DEFAULT_DATE, null));
    var bedMin = parseTime(inp.bed === undefined || inp.bed === null || inp.bed === '' ? '23:00' : inp.bed, DEFAULT_BED);
    var wakeMin = parseTime(inp.wake === undefined || inp.wake === null || inp.wake === '' ? '07:00' : inp.wake, DEFAULT_WAKE);
    var nightLen = wrap(wakeMin - bedMin);
    var windowDir = normaliseWindow(inp.windowDir !== undefined ? inp.windowDir : inp.window);

    var sun = sunTimes(date, lat, lng, tz);
    var nextDate = addDays(date, 1);
    var nextSun = sunTimes(nextDate, lat, lng, tz);
    var nextCivilDawn = nextSun.civilDawnMin;

    var morning = null;
    if (sun.sunriseMin !== null) {
      morning = { startMin: sun.sunriseMin, endMin: wrap(sun.sunriseMin + MORNING_WINDOW_MIN) };
    }

    var evening = null;
    var dimStart = null;
    if (sun.sunsetMin !== null) {
      dimStart = Math.max(sun.sunsetMin, wrap(bedMin - DIM_BEFORE_BED_MIN));
      dimStart = wrap(dimStart);
      evening = { sunsetMin: sun.sunsetMin, duskMin: sun.civilDuskMin, dimStartMin: dimStart };
    }

    var uv = null;
    if (sun.noonAltDeg > 0) {
      uv = {
        peakUvi: round1(clearSkyUvi(sun.noonAltDeg)),
        peakMin: sun.solarNoonMin,
        startMin: wrap(sun.solarNoonMin - UV_WINDOW_MIN),
        endMin: wrap(sun.solarNoonMin + UV_WINDOW_MIN)
      };
    }

    var moon = moonInfo(date, tz, bedMin, nightLen);

    var dark = null;
    if (sun.civilDuskMin !== null && nextCivilDawn !== null && nightLen > 0) {
      var duskAbs = sun.civilDuskMin;
      var dawnNextAbs = 1440 + nextCivilDawn;
      var bedAbs = bedMin;
      var wakeAbs = bedMin + nightLen;
      var darkMin = Math.max(0, Math.min(wakeAbs, dawnNextAbs) - Math.max(bedAbs, duskAbs));
      darkMin = Math.round(Math.min(nightLen, darkMin));
      dark = { minutes: darkMin, brightMinutes: Math.max(0, nightLen - darkMin) };
    }

    return {
      city: cityKey,
      lat: lat,
      lng: lng,
      tz: tz,
      date: formatDate(date.y, date.m, date.d),
      y: date.y,
      m: date.m,
      d: date.d,
      bedMin: bedMin,
      wakeMin: wakeMin,
      nightLenMin: nightLen,
      windowDir: windowDir,
      sun: sun,
      nextCivilDawnMin: nextCivilDawn,
      morning: morning,
      evening: evening,
      uv: uv,
      moon: moon,
      dark: dark
    };
  }

  /* Dynamic UI strings (static labels live in the HTML) ------------------- */

  var STR = {
    en: {
      cityName: function (key, st) {
        if (key !== 'custom' && CITIES[key]) return CITIES[key].name;
        return 'Custom (' + st.lat.toFixed(2) + ', ' + st.lng.toFixed(2) + ')';
      },
      cityNameJa: function (key, st) {
        if (key !== 'custom' && CITIES[key]) return CITIES[key].nameJa;
        return '任意の地点（' + st.lat.toFixed(2) + ', ' + st.lng.toFixed(2) + '）';
      },
      mainNormal: function (rise, set) {
        return 'Sunrise ' + rise + ' · Sunset ' + set;
      },
      mainPolarDay: 'Midnight sun — the sun does not set',
      mainPolarNight: 'Polar night — the sun does not rise',
      subNormal: function (place, date, dur) {
        return place + ' · ' + date + ' · daylight ' + dur;
      },
      subPolarDay: function (place, date) {
        return place + ' · ' + date + ' · daylight 24 h';
      },
      subPolarNight: function (place, date) {
        return place + ' · ' + date + ' · daylight 0 min';
      },
      morningRange: function (a, b) {
        return a + ' – ' + b;
      },
      morningSub: 'Open curtains at sunrise · 10–20 min of bright light',
      morningNone: 'No sunrise on this date',
      morningNoneSub: 'No direct sun — step outside for daylight if you can',
      dimValue: function (t) {
        return t;
      },
      dimSub: function (sunset, dusk) {
        return 'Sunset ' + sunset + ' · dusk ends ' + dusk + ' · keep lights low';
      },
      dimSunset: function (sunset) {
        return 'Start dimming at sunset ' + sunset;
      },
      dimNone: 'No sunset on this date',
      dimNoneSub: 'No sunset — use curtains and a fixed dimming time',
      moonValue: function (phase, pct) {
        return phase + ' · ' + pct + '%';
      },
      moonBright: function (span) {
        return 'Up during your sleep (' + span + ') · blackout curtains recommended';
      },
      moonDim: function (span) {
        return 'Up during your sleep (' + span + ') · thin moon, little light';
      },
      moonNone: 'Not up during your sleep · no moonlit bedroom tonight',
      uvValue: function (time, uvi) {
        return time + ' · UV ' + uvi.toFixed(1);
      },
      uvSub: function (a, b) {
        return 'Peak window ' + a + ' – ' + b + ' · clear-sky estimate, clouds lower it';
      },
      uvNone: '—',
      uvNoneSub: 'Sun stays below the horizon — no UV peak',
      darkValue: function (mins) {
        return mins + ' min';
      },
      darkSub: function (nightDur, dusk, dawn) {
        return 'of ' + nightDur + ' in bed · fully dark from ' + dusk + ' to ' + dawn;
      },
      darkNone: '—',
      darkNoneSub: 'No full-dark window on this date',
      darkNoSleep: '—',
      darkNoSleepSub: 'Set a bedtime and wake-up time to check',
      windowNote: {
        E: 'East-facing window: morning sun comes straight in — open the curtains at sunrise and let it land on your face.',
        S: 'South-facing window: bright light most of the day — the sunrise hour still helps most, then you can shade the rest.',
        W: 'West-facing window: little direct morning sun — step outside during the morning light window, and close the curtains at sunset.',
        N: 'North-facing window: only soft daylight — go outside for 10–20 minutes during the morning light window.'
      },
      tlDawn: 'First light (civil dawn)',
      tlDawnNote: 'Sky starts to brighten',
      tlSunrise: 'Sunrise · morning light window',
      tlSunriseNote: function (a, b) {
        return 'Open curtains · bright light ' + a + ' – ' + b;
      },
      tlNoon: 'Solar noon · UV peak window',
      tlNoonNote: function (uvi, a, b) {
        return 'UV ' + uvi.toFixed(1) + ' max (clear-sky estimate) · peak window ' + a + ' – ' + b;
      },
      tlSunset: 'Sunset · start blocking evening light',
      tlSunsetNote: function (dim) {
        return 'Close curtains · dim lights from ' + dim;
      },
      tlDusk: 'Dusk ends · full darkness outside',
      tlDuskNote: function (dawn) {
        return 'Dark outside until ' + dawn;
      },
      tlDim: 'Dim the lights',
      tlDimNote: function (bed) {
        return '2 h before bedtime ' + bed;
      },
      tlBed: 'Bedtime · dark sleep window',
      tlBedNote: function (wake, darkMin, moonPct, moonPhase) {
        return 'Wake ' + wake + ' · ' + darkMin + ' min fully dark · moon ' + moonPct + '% (' + moonPhase + ')';
      },
      tlNoSleep: 'Set a bedtime and wake-up time to see the dark sleep window.',
      tlPolarDay: 'The sun does not set today — no dark window outdoors.',
      tlPolarNight: 'The sun does not rise today — only twilight around solar noon.',
      phaseNames: {
        new: 'New Moon',
        waxingCrescent: 'Waxing Crescent',
        firstQuarter: 'First Quarter',
        waxingGibbous: 'Waxing Gibbous',
        full: 'Full Moon',
        waningGibbous: 'Waning Gibbous',
        lastQuarter: 'Last Quarter',
        waningCrescent: 'Waning Crescent'
      },
      headerNormal: function (place, date, rise, set, dur) {
        return 'Bedroom light plan — ' + place + ' · ' + date + ': Sunrise ' + rise + ' · Sunset ' + set + ' (daylight ' + dur + ').';
      },
      headerPolarDay: function (place, date) {
        return 'Bedroom light plan — ' + place + ' · ' + date + ': Midnight sun, the sun does not set.';
      },
      headerPolarNight: function (place, date) {
        return 'Bedroom light plan — ' + place + ' · ' + date + ': Polar night, the sun does not rise.';
      },
      lineMorning: function (a, b) {
        return 'Morning light window ' + a + ' – ' + b + '.';
      },
      lineEvening: function (dim, sunset, dusk) {
        return 'Dim lights from ' + dim + ' · sunset ' + sunset + ' · dusk ends ' + dusk + '.';
      },
      lineMoon: function (phase, pct, tail) {
        return 'Moon: ' + phase + ' ' + pct + '% · ' + tail + '.';
      },
      moonTailBright: function (span) {
        return 'up during sleep ' + span + ' — blackout curtains recommended';
      },
      moonTailDim: function (span) {
        return 'up during sleep ' + span + ' — thin moon, little light';
      },
      moonTailNone: 'not up during sleep',
      lineUv: function (uvi, time, a, b) {
        return 'Peak UV ' + uvi.toFixed(1) + ' at ' + time + ' (clear-sky estimate) · peak window ' + a + ' – ' + b + '.';
      },
      lineUvNone: 'No UV peak — the sun stays below the horizon.',
      lineDark: function (mins, nightDur, dusk, dawn) {
        return 'Dark sleep window: ' + mins + ' min of ' + nightDur + ' in bed (dusk ' + dusk + ' → dawn ' + dawn + ').';
      },
      lineDarkNone: 'No full-dark window on this date.',
      lineSleep: function (bed, wake) {
        return 'Bedtime ' + bed + ' · wake-up ' + wake + '.';
      },
      disclaimer: 'General reference only — not medical advice.',
      copied: 'Copied!',
      copyFail: 'Copy failed — select the text below and copy it.'
    },
    ja: {
      cityName: function (key, st) {
        return STR.ja.cityNameJa(key, st);
      },
      cityNameJa: function (key, st) {
        if (key !== 'custom' && CITIES[key]) return CITIES[key].nameJa;
        return '任意の地点（' + st.lat.toFixed(2) + ', ' + st.lng.toFixed(2) + '）';
      },
      mainNormal: function (rise, set) {
        return '日の出 ' + rise + '・日の入り ' + set;
      },
      mainPolarDay: '白夜 — 太陽が沈みません',
      mainPolarNight: '極夜 — 太陽が昇りません',
      subNormal: function (place, date, dur) {
        return place + '・' + date + '・昼の長さ ' + dur;
      },
      subPolarDay: function (place, date) {
        return place + '・' + date + '・昼の長さ 24時間';
      },
      subPolarNight: function (place, date) {
        return place + '・' + date + '・昼の長さ 0分';
      },
      morningRange: function (a, b) {
        return a + '〜' + b;
      },
      morningSub: '日の出にカーテンを開け、明るい光を10〜20分',
      morningNone: 'この日は日の出がありません',
      morningNoneSub: '直射日光はありません。できるだけ屋外で昼の光を浴びましょう',
      dimValue: function (t) {
        return t;
      },
      dimSub: function (sunset, dusk) {
        return '日の入り ' + sunset + '・薄明終了 ' + dusk + '・照明は控えめに';
      },
      dimSunset: function (sunset) {
        return '日の入り ' + sunset + ' から減光を';
      },
      dimNone: 'この日は日の入りがありません',
      dimNoneSub: '日の入りがない日です。カーテンと決まった減光時刻で調整を',
      moonValue: function (phase, pct) {
        return phase + '・' + pct + '%';
      },
      moonBright: function (span) {
        return '睡眠中に月が出ています（' + span + '）・遮光カーテンがおすすめ';
      },
      moonDim: function (span) {
        return '睡眠中に月が出ています（' + span + '）・細い月で光はわずか';
      },
      moonNone: '睡眠中に月は出ていません・月明かりの心配はありません',
      uvValue: function (time, uvi) {
        return time + '・UV ' + uvi.toFixed(1);
      },
      uvSub: function (a, b) {
        return 'ピーク時間帯 ' + a + '〜' + b + '・快晴での推定値（雲で下がります）';
      },
      uvNone: '—',
      uvNoneSub: '太陽が地平線の下にあり、UVピークはありません',
      darkValue: function (mins) {
        return mins + '分';
      },
      darkSub: function (nightDur, dusk, dawn) {
        return '就寝 ' + nightDur + ' のうち完全な暗さ（' + dusk + '〜' + dawn + '）';
      },
      darkNone: '—',
      darkNoneSub: 'この日は完全な暗さの時間帯がありません',
      darkNoSleep: '—',
      darkNoSleepSub: '就寝時刻と起床時刻を入れると計算できます',
      windowNote: {
        E: '東向きの窓：朝日が直接入ります。日の出にカーテンを開け、顔に光を当てましょう。',
        S: '南向きの窓：一日中明るい窓です。日の出の1時間が最も効果的で、それ以外は遮光してOK。',
        W: '西向きの窓：朝の直射光は少なめ。朝の光の時間帯は屋外に出て、日の入りにはカーテンを閉めましょう。',
        N: '北向きの窓：やわらかな昼光だけ。朝の光の時間帯に10〜20分、外で光を浴びましょう。'
      },
      tlDawn: '薄明開始（最初の光）',
      tlDawnNote: '空が明るみ始める',
      tlSunrise: '日の出・朝の光の時間帯',
      tlSunriseNote: function (a, b) {
        return 'カーテンを開ける・明るい光 ' + a + '〜' + b;
      },
      tlNoon: '南中・UVピーク時間帯',
      tlNoonNote: function (uvi, a, b) {
        return 'UV 最大 ' + uvi.toFixed(1) + '（快晴推定）・ピーク時間帯 ' + a + '〜' + b;
      },
      tlSunset: '日の入り・夜の光を遮り始める',
      tlSunsetNote: function (dim) {
        return 'カーテンを閉める・' + dim + ' から減光';
      },
      tlDusk: '薄明終了・屋外は完全な暗さ',
      tlDuskNote: function (dawn) {
        return dawn + ' まで屋外は暗いまま';
      },
      tlDim: '照明を落とす',
      tlDimNote: function (bed) {
        return '就寝 ' + bed + ' の2時間前';
      },
      tlBed: '就寝・暗い睡眠時間帯',
      tlBedNote: function (wake, darkMin, moonPct, moonPhase) {
        return '起床 ' + wake + '・完全な暗さ ' + darkMin + '分・月 ' + moonPct + '%（' + moonPhase + '）';
      },
      tlNoSleep: '就寝時刻と起床時刻を入れると、暗い睡眠時間帯を表示します。',
      tlPolarDay: 'この日は太陽が沈みません。屋外に暗い時間帯はありません。',
      tlPolarNight: 'この日は太陽が昇りません。南中ごろの薄明だけが明るい時間帯です。',
      phaseNames: {
        new: '新月',
        waxingCrescent: '三日月',
        firstQuarter: '上弦の月',
        waxingGibbous: '満ちていく月',
        full: '満月',
        waningGibbous: '欠けていく月',
        lastQuarter: '下弦の月',
        waningCrescent: '有明の月'
      },
      headerNormal: function (place, date, rise, set, dur) {
        return '寝室の光プラン — ' + place + '・' + date + '：日の出 ' + rise + '・日の入り ' + set + '（昼の長さ ' + dur + '）。';
      },
      headerPolarDay: function (place, date) {
        return '寝室の光プラン — ' + place + '・' + date + '：白夜、太陽が沈みません。';
      },
      headerPolarNight: function (place, date) {
        return '寝室の光プラン — ' + place + '・' + date + '：極夜、太陽が昇りません。';
      },
      lineMorning: function (a, b) {
        return '朝の光の時間帯 ' + a + '〜' + b + '。';
      },
      lineEvening: function (dim, sunset, dusk) {
        return dim + ' から減光・日の入り ' + sunset + '・薄明終了 ' + dusk + '。';
      },
      lineMoon: function (phase, pct, tail) {
        return '月：' + phase + ' ' + pct + '%・' + tail + '。';
      },
      moonTailBright: function (span) {
        return '睡眠中に月が出ています（' + span + '）＝遮光カーテンがおすすめ';
      },
      moonTailDim: function (span) {
        return '睡眠中に月が出ています（' + span + '）＝細い月で光はわずか';
      },
      moonTailNone: '睡眠中に月は出ていません',
      lineUv: function (uvi, time, a, b) {
        return 'UVピーク ' + uvi.toFixed(1) + '（' + time + '・快晴推定）・ピーク時間帯 ' + a + '〜' + b + '。';
      },
      lineUvNone: 'UVピークなし — 太陽は地平線の下です。',
      lineDark: function (mins, nightDur, dusk, dawn) {
        return '暗い睡眠時間帯：就寝 ' + nightDur + ' のうち ' + mins + '分（薄明終了 ' + dusk + ' → 翌朝の薄明開始 ' + dawn + '）。';
      },
      lineDarkNone: 'この日は完全な暗さの時間帯がありません。',
      lineSleep: function (bed, wake) {
        return '就寝 ' + bed + '・起床 ' + wake + '。';
      },
      disclaimer: '一般的な目安であり、医療アドバイスではありません。',
      copied: 'コピーしました',
      copyFail: 'コピーできませんでした。下のテキストを選んでコピーしてください。'
    }
  };

  function phaseName(st, lang) {
    var S = STR[lang === 'ja' ? 'ja' : 'en'];
    return S.phaseNames[st.moon.phase];
  }

  function placeLabel(st, lang) {
    return lang === 'ja' ? STR.ja.cityNameJa(st.city, st) : STR.en.cityName(st.city, st);
  }

  function mainValue(st, lang) {
    var S = STR[lang === 'ja' ? 'ja' : 'en'];
    if (st.sun.state === 'polarDay') return S.mainPolarDay;
    if (st.sun.state === 'polarNight') return S.mainPolarNight;
    return S.mainNormal(formatTime(st.sun.sunriseMin), formatTime(st.sun.sunsetMin));
  }

  function mainSub(st, lang) {
    var S = STR[lang === 'ja' ? 'ja' : 'en'];
    var place = placeLabel(st, lang);
    if (st.sun.state === 'polarDay') return S.subPolarDay(place, st.date);
    if (st.sun.state === 'polarNight') return S.subPolarNight(place, st.date);
    return S.subNormal(place, st.date, formatDur(st.sun.daylightMin, lang));
  }

  function moonSpanText(st) {
    var m = st.moon;
    if (!m.overlapMin) return '';
    var mins = m.overlapMin;
    var h = Math.floor(mins / 60);
    var r = mins % 60;
    return h > 0 ? h + ' h ' + (r < 10 ? '0' + r : r) + ' m' : r + ' min';
  }

  /* Timeline rows for the results card (7 rows on a normal day) */
  function buildTimeline(st, lang) {
    var L = lang === 'ja' ? 'ja' : 'en';
    var S = STR[L];
    var rows = [];
    var sun = st.sun;
    var moonPhase = phaseName(st, L);

    if (sun.state === 'polarNight' && sun.civilDawnMin === null) {
      rows.push({ cls: 'tl-row tl-row--lt', time: formatTime(sun.solarNoonMin), title: S.tlNoon, notes: [S.tlPolarNight] });
    }

    if (sun.civilDawnMin !== null) {
      rows.push({ cls: 'tl-row tl-row--lt', time: formatTime(sun.civilDawnMin), title: S.tlDawn, notes: [S.tlDawnNote] });
    }
    if (st.morning) {
      rows.push({
        cls: 'tl-row tl-row--lt tl-row--sunrise',
        time: formatTime(sun.sunriseMin),
        title: S.tlSunrise,
        notes: [S.tlSunriseNote(formatTime(st.morning.startMin), formatTime(st.morning.endMin))]
      });
    }
    if (st.uv) {
      rows.push({
        cls: 'tl-row tl-row--lt',
        time: formatTime(sun.solarNoonMin),
        title: S.tlNoon,
        notes: [S.tlNoonNote(st.uv.peakUvi, formatTime(st.uv.startMin), formatTime(st.uv.endMin))]
      });
    }
    if (sun.sunsetMin !== null) {
      rows.push({
        cls: 'tl-row tl-row--lt tl-row--sunset',
        time: formatTime(sun.sunsetMin),
        title: S.tlSunset,
        notes: [S.tlSunsetNote(st.evening && st.evening.dimStartMin !== null ? formatTime(st.evening.dimStartMin) : formatTime(st.bedMin))]
      });
    }
    if (sun.civilDuskMin !== null) {
      rows.push({
        cls: 'tl-row tl-row--lt',
        time: formatTime(sun.civilDuskMin),
        title: S.tlDusk,
        notes: [S.tlDuskNote(st.nextCivilDawnMin !== null ? formatTime(st.nextCivilDawnMin) : '—')]
      });
    }
    if (st.evening) {
      rows.push({
        cls: 'tl-row tl-row--lt',
        time: formatTime(st.evening.dimStartMin),
        title: S.tlDim,
        notes: [S.tlDimNote(formatTime(st.bedMin))]
      });
    }
    if (st.dark) {
      rows.push({
        cls: 'tl-row tl-row--lt tl-row--bed',
        time: formatTime(st.bedMin) + ' – ' + formatTime(st.wakeMin),
        title: S.tlBed,
        notes: [S.tlBedNote(formatTime(st.wakeMin), st.dark.minutes, st.moon.illumPct, moonPhase)]
      });
    } else if (st.nightLenMin > 0) {
      rows.push({
        cls: 'tl-row tl-row--lt tl-row--bed',
        time: formatTime(st.bedMin) + ' – ' + formatTime(st.wakeMin),
        title: S.tlBed,
        notes: [sun.state === 'polarDay' ? S.tlPolarDay : sun.state === 'polarNight' ? S.tlPolarNight : S.tlNoSleep]
      });
    }
    return rows;
  }

  /* Copy / share text ---------------------------------------------------- */

  function formatResultText(st, url, lang) {
    var L = lang === 'ja' ? 'ja' : 'en';
    var S = STR[L];
    var place = placeLabel(st, L);
    var stop = L === 'ja' ? '。' : '.';
    var lines = [];

    if (st.sun.state === 'polarDay') lines.push(S.headerPolarDay(place, st.date));
    else if (st.sun.state === 'polarNight') lines.push(S.headerPolarNight(place, st.date));
    else {
      lines.push(
        S.headerNormal(
          place,
          st.date,
          formatTime(st.sun.sunriseMin),
          formatTime(st.sun.sunsetMin),
          formatDur(st.sun.daylightMin, L)
        )
      );
    }

    if (st.morning) lines.push(S.lineMorning(formatTime(st.morning.startMin), formatTime(st.morning.endMin)));
    if (st.evening) {
      lines.push(
        S.lineEvening(
          formatTime(st.evening.dimStartMin),
          formatTime(st.evening.sunsetMin),
          st.evening.duskMin !== null ? formatTime(st.evening.duskMin) : '—'
        )
      );
    }

    var phase = phaseName(st, L);
    var tail;
    if (st.moon.badge === 'bright') tail = S.moonTailBright(moonSpanText(st));
    else if (st.moon.badge === 'dim') tail = S.moonTailDim(moonSpanText(st));
    else tail = S.moonTailNone;
    lines.push(S.lineMoon(phase, st.moon.illumPct, tail));

    if (st.uv) {
      lines.push(
        S.lineUv(
          st.uv.peakUvi,
          formatTime(st.uv.peakMin),
          formatTime(st.uv.startMin),
          formatTime(st.uv.endMin)
        )
      );
    } else {
      lines.push(S.lineUvNone);
    }

    if (st.dark) {
      lines.push(
        S.lineDark(
          st.dark.minutes,
          formatDur(st.nightLenMin, L),
          formatTime(st.sun.civilDuskMin),
          formatTime(st.nextCivilDawnMin)
        )
      );
    } else if (st.nightLenMin > 0) {
      lines.push(S.lineDarkNone);
    }

    lines.push(S.lineSleep(formatTime(st.bedMin), formatTime(st.wakeMin)));
    lines.push(S.windowNote[st.windowDir]);
    lines.push(S.disclaimer);
    if (url) lines.push(url);
    return lines.join('\n');
  }

  var api = {
    constants: {
      DEFAULT_CITY: DEFAULT_CITY,
      DEFAULT_DATE: DEFAULT_DATE,
      DEFAULT_BED: DEFAULT_BED,
      DEFAULT_WAKE: DEFAULT_WAKE,
      DEFAULT_WINDOW: DEFAULT_WINDOW,
      SYNODIC: SYNODIC,
      NEW_MOON_JD: NEW_MOON_JD,
      SUNRISE_ZENITH: SUNRISE_ZENITH,
      CIVIL_ZENITH: CIVIL_ZENITH,
      MORNING_WINDOW_MIN: MORNING_WINDOW_MIN,
      UV_WINDOW_MIN: UV_WINDOW_MIN,
      DIM_BEFORE_BED_MIN: DIM_BEFORE_BED_MIN,
      UV_COEFF: UV_COEFF,
      UV_EXP: UV_EXP,
      MOON_UP_MIN: MOON_UP_MIN,
      MOON_BRIGHT_PCT: MOON_BRIGHT_PCT,
      MOON_UP_SPAN_MIN: MOON_UP_SPAN_MIN,
      LAT_MIN: LAT_MIN,
      LAT_MAX: LAT_MAX,
      LNG_MIN: LNG_MIN,
      LNG_MAX: LNG_MAX,
      TZ_MIN: TZ_MIN,
      TZ_MAX: TZ_MAX,
      YEAR_MIN: YEAR_MIN,
      YEAR_MAX: YEAR_MAX
    },
    CITIES: CITIES,
    CITY_ORDER: CITY_ORDER,
    TZ_OPTIONS: TZ_OPTIONS,
    PHASES: PHASES,
    clamp: clamp,
    wrap: wrap,
    parseTime: parseTime,
    formatTime: formatTime,
    formatDurEN: formatDurEN,
    formatDurJA: formatDurJA,
    formatDur: formatDur,
    formatTz: formatTz,
    parseTz: parseTz,
    parseDate: parseDate,
    formatDate: formatDate,
    addDays: addDays,
    julianDay: julianDay,
    solarPosition: solarPosition,
    hourAngleDeg: hourAngleDeg,
    sunTimes: sunTimes,
    clearSkyUvi: clearSkyUvi,
    moonElongation: moonElongation,
    phaseIndexFromElongation: phaseIndexFromElongation,
    moonInfo: moonInfo,
    normaliseWindow: normaliseWindow,
    evaluate: evaluate,
    placeLabel: placeLabel,
    phaseName: phaseName,
    mainValue: mainValue,
    mainSub: mainSub,
    buildTimeline: buildTimeline,
    formatResultText: formatResultText,
    STR: STR
  };

  root.LightTimingCalc = api;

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
      city: el('city'),
      date: el('date'),
      lat: el('lat'),
      lng: el('lng'),
      bed: el('bed-time'),
      wake: el('wake-time'),
      windowDir: el('window-dir'),
      tz: el('tz-offset')
    };
    var out = {
      sunValue: el('sun-value'),
      sunSub: el('sun-sub'),
      morningValue: el('morning-value'),
      morningSub: el('morning-sub'),
      dimValue: el('dim-value'),
      dimSub: el('dim-sub'),
      moonValue: el('moon-value'),
      moonSub: el('moon-sub'),
      uvValue: el('uv-value'),
      uvSub: el('uv-sub'),
      darkValue: el('dark-value'),
      darkSub: el('dark-sub'),
      windowNote: el('window-note'),
      planTitle: el('plan-title'),
      plan: el('plan'),
      copyBtn: el('btn-copy'),
      copyFeedback: el('copy-feedback'),
      copyFallback: el('copy-fallback'),
      shareX: el('share-x')
    };
    if (!inputs.city || !inputs.lat || !inputs.lng || !inputs.bed || !inputs.wake || !out.sunValue) {
      return;
    }

    /* Default date = today (local calendar date) when the field is empty */
    if (inputs.date && !inputs.date.value) {
      var now = new Date();
      inputs.date.value = formatDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
    }

    var lastSt = evaluate({});
    var feedbackTimer = null;

    function readState() {
      return {
        city: inputs.city.value,
        date: inputs.date ? inputs.date.value : '',
        lat: inputs.lat.value,
        lng: inputs.lng.value,
        bed: inputs.bed.value,
        wake: inputs.wake.value,
        windowDir: inputs.windowDir ? inputs.windowDir.value : DEFAULT_WINDOW,
        tz: inputs.tz ? inputs.tz.value : ''
      };
    }

    function buildQuery(st) {
      return (
        '?city=' +
        encodeURIComponent(st.city) +
        '&lat=' +
        encodeURIComponent(String(Math.round(st.lat * 10000) / 10000)) +
        '&lng=' +
        encodeURIComponent(String(Math.round(st.lng * 10000) / 10000)) +
        '&tz=' +
        encodeURIComponent(String(st.tz)) +
        '&d=' +
        encodeURIComponent(st.date) +
        '&bed=' +
        encodeURIComponent(formatTime(st.bedMin)) +
        '&wake=' +
        encodeURIComponent(formatTime(st.wakeMin)) +
        '&w=' +
        encodeURIComponent(st.windowDir)
      );
    }

    function shareUrl(st) {
      var base = typeof location !== 'undefined' ? location.origin + location.pathname : '';
      return base + buildQuery(st);
    }

    function setSelect(node, value) {
      if (!node) return false;
      for (var i = 0; i < node.options.length; i++) {
        if (node.options[i].value === String(value)) {
          node.selectedIndex = i;
          return true;
        }
      }
      return false;
    }

    function applyCityPreset() {
      var opt = inputs.city.options[inputs.city.selectedIndex];
      if (!opt) return;
      var lat = opt.getAttribute('data-lat');
      var lng = opt.getAttribute('data-lng');
      var tz = opt.getAttribute('data-tz');
      if (lat !== null && lng !== null) {
        inputs.lat.value = lat;
        inputs.lng.value = lng;
      }
      if (tz !== null && inputs.tz) setSelect(inputs.tz, tz);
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
      var rows = buildTimeline(st, lang);
      for (var i = 0; i < rows.length; i++) {
        out.plan.appendChild(addRow(rows[i].cls, rows[i].time, rows[i].title, rows[i].notes));
      }
    }

    function update() {
      var st = evaluate(readState());
      lastSt = st;
      var sun = st.sun;

      if (out.sunValue) out.sunValue.textContent = mainValue(st, lang);
      if (out.sunSub) out.sunSub.textContent = mainSub(st, lang);

      if (out.morningValue) out.morningValue.textContent = st.morning ? S.morningRange(formatTime(st.morning.startMin), formatTime(st.morning.endMin)) : S.morningNone;
      if (out.morningSub) out.morningSub.textContent = st.morning ? S.morningSub : S.morningNoneSub;

      if (out.dimValue) out.dimValue.textContent = st.evening ? S.dimValue(formatTime(st.evening.dimStartMin)) : S.dimNone;
      if (out.dimSub) {
        out.dimSub.textContent = st.evening
          ? st.evening.duskMin !== null
            ? S.dimSub(formatTime(st.evening.sunsetMin), formatTime(st.evening.duskMin))
            : S.dimSunset(formatTime(st.evening.sunsetMin))
          : S.dimNoneSub;
      }

      if (out.moonValue) out.moonValue.textContent = S.moonValue(phaseName(st, lang), st.moon.illumPct);
      if (out.moonSub) {
        out.moonSub.textContent =
          st.moon.badge === 'bright' ? S.moonBright(moonSpanText(st)) : st.moon.badge === 'dim' ? S.moonDim(moonSpanText(st)) : S.moonNone;
      }

      if (out.uvValue) out.uvValue.textContent = st.uv ? S.uvValue(formatTime(st.uv.peakMin), st.uv.peakUvi) : S.uvNone;
      if (out.uvSub) out.uvSub.textContent = st.uv ? S.uvSub(formatTime(st.uv.startMin), formatTime(st.uv.endMin)) : S.uvNoneSub;

      if (out.darkValue) {
        out.darkValue.textContent = st.dark ? S.darkValue(st.dark.minutes) : st.nightLenMin > 0 ? S.darkNone : S.darkNoSleep;
      }
      if (out.darkSub) {
        out.darkSub.textContent = st.dark
          ? S.darkSub(formatDur(st.nightLenMin, lang), formatTime(sun.civilDuskMin), formatTime(st.nextCivilDawnMin))
          : st.nightLenMin > 0
            ? S.darkNoneSub
            : S.darkNoSleepSub;
      }

      if (out.windowNote) out.windowNote.textContent = S.windowNote[st.windowDir];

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

    [inputs.date, inputs.bed, inputs.wake, inputs.windowDir, inputs.tz].forEach(function (node) {
      if (!node) return;
      node.addEventListener('input', update);
      node.addEventListener('change', update);
    });

    if (inputs.city) {
      inputs.city.addEventListener('change', function () {
        if (inputs.city.value !== 'custom') applyCityPreset();
        update();
      });
    }

    [inputs.lat, inputs.lng].forEach(function (node) {
      node.addEventListener('input', function () {
        if (inputs.city.value !== 'custom') {
          var opt = inputs.city.options[inputs.city.selectedIndex];
          var presetLat = opt ? parseFloat(opt.getAttribute('data-lat')) : NaN;
          var presetLng = opt ? parseFloat(opt.getAttribute('data-lng')) : NaN;
          var curLat = parseFloat(inputs.lat.value);
          var curLng = parseFloat(inputs.lng.value);
          if (!(Math.abs(curLat - presetLat) < 1e-6 && Math.abs(curLng - presetLng) < 1e-6)) {
            setSelect(inputs.city, 'custom');
          }
        }
        update();
      });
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
      var c = p.get('city');
      if (c && (c === 'custom' || CITIES[c])) {
        setSelect(inputs.city, c);
        if (c !== 'custom') applyCityPreset(); /* city-only link: take its coordinates and UTC offset */
      }
      var la = p.get('lat');
      if (la !== null && la !== '' && isFinite(Number(la))) inputs.lat.value = String(clamp(Number(la), LAT_MIN, LAT_MAX));
      var ln = p.get('lng');
      if (ln !== null && ln !== '' && isFinite(Number(ln))) inputs.lng.value = String(clamp(Number(ln), LNG_MIN, LNG_MAX));
      var tz = p.get('tz');
      if (tz !== null && tz !== '' && inputs.tz) {
        var tzv = Number(tz);
        if (isFinite(tzv) && tzv >= TZ_MIN && tzv <= TZ_MAX) {
          var tzn = Math.round(tzv);
          if (!setSelect(inputs.tz, String(tzn))) {
            var extra = doc.createElement('option');
            extra.value = String(tzn);
            extra.textContent = formatTz(tzn);
            inputs.tz.appendChild(extra);
            setSelect(inputs.tz, String(tzn));
          }
        }
      }
      var d = p.get('d');
      if (d && inputs.date) {
        var pd = parseDate(d, null);
        inputs.date.value = formatDate(pd.y, pd.m, pd.d);
      }
      var b = p.get('bed');
      if (b && /^\d{1,2}:\d{1,2}$/.test(b)) inputs.bed.value = formatTime(parseTime(b, DEFAULT_BED));
      var w = p.get('wake');
      if (w && /^\d{1,2}:\d{1,2}$/.test(w)) inputs.wake.value = formatTime(parseTime(w, DEFAULT_WAKE));
      var wd = p.get('w');
      if (wd && inputs.windowDir && WINDOW_DIRS.indexOf(String(wd).toUpperCase()) !== -1) {
        inputs.windowDir.value = String(wd).toUpperCase();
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
