/*!
 * ShareCard — shareable result card (1080×1080 PNG, pure browser Canvas).
 * EN/JA build for sleepmicrotools.github.io (template: humidity · lang: en | ja).
 * Generated from projects/share-card-kit/share-card.js by
 * projects/sleep-micro-tools-verify/build_share_card_enja.py — edit the kit, then rebuild.
 *
 * - No server, no CDN, no external requests (system fonts only)
 * - navigator.share({files}) when supported -> otherwise <a download> PNG save
 *   -> on iOS / in-app webviews, a "long-press to save" guide modal
 *
 * Usage
 *   <script src="../assets/share-card.js"></script>
 *   ShareCard.share('humidity', { indoorC: 20, rh: 55, outdoorC: 5 }, { lang: 'en' });
 *   var r = ShareCard.render('humidity', {...}, { lang: 'ja' }); // { canvas, model, layout }
 *
 * Global: window.ShareCard (module.exports under CommonJS)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShareCard = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var SIZE = 1080;
  var PAD = 72;
  var CONTENT_W = SIZE - PAD * 2; // 936

  var TEMPLATES = ['humidity'];
  var TEMPLATE_LANGS = {
    humidity: ['en', 'ja']
  };

  /* ======================================================================
   * 1. Small utilities
   * ==================================================================== */

  function assign(target) {
    for (var i = 1; i < arguments.length; i++) {
      var src = arguments[i];
      if (!src) continue;
      for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) target[k] = src[k];
    }
    return target;
  }

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

  function round1(n) { return Math.round(Number(n) * 10) / 10; }

  function numOr(v, fallback) {
    var n = Number(v);
    return (v === '' || v == null || !isFinite(n)) ? fallback : n;
  }

  /** Signed number: +1.2 / −1.2 / ±0 (+ is U+002B, − is U+2212) — same toFixed rounding as the tool */
  function fmtSigned(n, digits) {
    var d = digits == null ? 1 : digits;
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    var abs = Math.abs(v).toFixed(d);
    if (Number(abs) === 0) return '±' + abs;
    return (v > 0 ? '+' : '−') + abs;
  }

  /** Temperature label: -3 → '−3°C', 20 → '20°C' (JA uses single-char '℃') — matches the tool's toFixed(1) output */
  function fmtTempC(c, unit) {
    var v = Number(c);
    if (!isFinite(v)) v = 0;
    var neg = v < 0;
    var s = Math.abs(v).toFixed(1);
    if (Number(s) === 0) neg = false;
    s = s.replace(/\.0$/, '');
    return (neg ? '−' : '') + s + (unit || '°C');
  }

  /** One decimal (integers stay integers): 6.6 → '6.6', 7 → '7' */
  function fmt1(n) {
    var r = round1(n);
    return Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : r.toFixed(1);
  }

  function hexToRgba(hex, alpha) {
    if (!hex) return 'rgba(0,0,0,' + (alpha == null ? 1 : alpha) + ')';
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var n = parseInt(h, 16);
    if (!isFinite(n)) return hex;
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + (alpha == null ? 1 : alpha) + ')';
  }

  function sanitizeFilename(name) {
    var s = String(name || 'share-card.png').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-');
    if (!/\.png$/i.test(s)) s += '.png';
    return s;
  }

  /* ======================================================================
   * 2. Fonts, themes, colors
   * ==================================================================== */

  // No external font requests — OS system fonts only.
  var FONTS = {
    // Latin text uses the system Latin font first; Japanese glyphs fall back to CJK fonts.
    enSans: '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,"Liberation Sans","Noto Sans",sans-serif',
    jaSans: '-apple-system,BlinkMacSystemFont,"Helvetica Neue","Segoe UI",Roboto,Arial,"Liberation Sans","Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",Meiryo,"Noto Sans CJK JP","IPAGothic",sans-serif'
  };

  var GLOBAL_THEME = {
    bg: '#f2f5fb',
    grid: '#e6ebf6',
    panel: '#ffffff',
    line: '#dde4f2',
    ink: '#131a33',
    ink2: '#47536f',
    ink3: '#6b7794',
    accent: '#4f46e5',
    accent2: '#0e8a85',
    soft: '#e4e4fc',
    track: '#e1e7f3',
    shadow: 'rgba(19,26,51,0.10)',
    brandName: 'SLEEP MICRO TOOLS',
    domain: 'sleepmicrotools.github.io'
  };

  var THEMES = {
    en: assign({}, GLOBAL_THEME, { brandSub: 'Free in-browser sleep tools' }),
    ja: assign({}, GLOBAL_THEME, { brandSub: 'ブラウザだけで使える無料ツール' })
  };

  var ACCENTS = {
    humidity: { accent: '#4f46e5', accent2: '#0e8a85', soft: '#e4e4fc' }
  };

  // Humidity risk colors (same family as sleep-micro-tools --ok / --warn / --bad)
  var RISK = {
    low: { ink: '#157a45', soft: '#dff5e8' },
    moderate: { ink: '#8a5a00', soft: '#fdecc4' },
    high: { ink: '#b3261e', soft: '#fbe2e0' }
  };

  /* ======================================================================
   * 3. Text wrapping and fitting engine (EN / JA)
   * ==================================================================== */

  function setFont(ctx, weight, size, family) {
    ctx.font = String(weight || 400) + ' ' + size + 'px ' + family;
  }

  // Characters that must not start a line (closing brackets, punctuation, dashes)
  var NO_START = ['、', '。', '，', '．', '・', '：', '；', '？', '！', '）', '」', '』', '】', '〕', '〉', '》', '”', '’', ')', ']', '}', ',', '.', ';', ':', '!', '?', '%', '—', '…'];
  // Characters that must not end a line (opening brackets)
  var NO_END = ['（', '「', '『', '【', '〔', '〈', '《', '“', '‘', '(', '[', '{'];

  var RE_WORD_START = /[A-Za-z0-9+\-−–]/;
  var RE_WORD_CONT = /[A-Za-z0-9.,%°~+\-−–×℃/:]/;

  /** Raw tokenizer: Latin words + unit chunks stay together; CJK and other characters split per character */
  function rawTokens(text) {
    var out = [];
    var i = 0, n = text.length, gap = false;
    while (i < n) {
      var ch = text.charAt(i);
      if (/\s/.test(ch)) { gap = true; i++; continue; }
      var j = i;
      if (RE_WORD_START.test(ch)) {
        j = i + 1;
        while (j < n && RE_WORD_CONT.test(text.charAt(j))) j++;
      } else if (ch === '—' || ch === '…') {
        j = i + 1;
      } else {
        j = i + 1;
      }
      out.push({ t: text.slice(i, j), gap: gap });
      gap = false;
      i = j;
    }
    return out;
  }

  /** Line-break tokens after applying the line-start / line-end rules */
  function tokenize(text) {
    var raw = rawTokens(text), a = [], i, k;
    for (i = 0; i < raw.length; i++) {
      var tk = raw[i];
      // Closing brackets, punctuation and dashes attach to the previous token
      if (a.length && !tk.gap && NO_START.indexOf(tk.t) >= 0) {
        a[a.length - 1].t += tk.t;
        continue;
      }
      if (a.length && tk.t === '—') {
        a[a.length - 1].t += ' ' + tk.t;
        continue;
      }
      a.push({ t: tk.t, gap: tk.gap });
    }
    // Tokens ending with an opening bracket attach to the next token
    var res = [];
    for (k = 0; k < a.length; k++) {
      var cur = a[k];
      var last = cur.t.charAt(cur.t.length - 1);
      while (NO_END.indexOf(last) >= 0 && k + 1 < a.length && !a[k + 1].gap) {
        cur = { t: cur.t + a[k + 1].t, gap: cur.gap };
        k++;
        last = cur.t.charAt(cur.t.length - 1);
      }
      res.push(cur);
    }
    return res;
  }

  /** Force-split a token character by character when it is wider than maxWidth */
  function hardSplit(ctx, token, maxWidth) {
    var chars = Array.from ? Array.from(token) : token.split('');
    var parts = [], line = '';
    for (var i = 0; i < chars.length; i++) {
      var cand = line + chars[i];
      if (line && ctx.measureText(cand).width > maxWidth) {
        parts.push(line);
        line = chars[i];
      } else {
        line = cand;
      }
    }
    if (line) parts.push(line);
    return parts.length ? parts : [''];
  }

  /**
   * Wrap text into lines that fit maxWidth.
   * - An explicit \n starts a new paragraph.
   * - CJK text breaks per character; Latin words (with units) break per word.
   */
  function wrapText(ctx, text, maxWidth) {
    var paragraphs = String(text == null ? '' : text).split('\n');
    var lines = [];
    for (var p = 0; p < paragraphs.length; p++) {
      var para = paragraphs[p];
      if (!para) { if (paragraphs.length > 1) lines.push(''); continue; }
      var units = tokenize(para);
      var line = '';
      for (var i = 0; i < units.length; i++) {
        var u = units[i];
        var cand = line ? (line + (u.gap ? ' ' : '') + u.t) : u.t;
        if (ctx.measureText(cand).width <= maxWidth) { line = cand; continue; }
        if (!line) {
          // First token alone is too long: force-split it per character
          var parts = hardSplit(ctx, u.t, maxWidth);
          for (var q = 0; q < parts.length - 1; q++) lines.push(parts[q]);
          line = parts[parts.length - 1];
        } else {
          lines.push(line);
          if (ctx.measureText(u.t).width > maxWidth) {
            var parts2 = hardSplit(ctx, u.t, maxWidth);
            for (var q2 = 0; q2 < parts2.length - 1; q2++) lines.push(parts2[q2]);
            line = parts2[parts2.length - 1];
          } else {
            line = u.t;
          }
        }
      }
      if (line) lines.push(line);
    }
    return lines;
  }

  function ellipsize(ctx, text, maxWidth) {
    var s = String(text);
    if (ctx.measureText(s).width <= maxWidth) return s;
    var ell = '…';
    var chars = Array.from ? Array.from(s) : s.split('');
    var lo = 0, hi = chars.length;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      var cand = chars.slice(0, mid).join('').replace(/\s+$/, '') + ell;
      if (ctx.measureText(cand).width <= maxWidth) lo = mid; else hi = mid - 1;
    }
    return chars.slice(0, lo).join('').replace(/\s+$/, '') + ell;
  }

  /**
   * Fit a multi-line block: shrink from maxSize by step until it fits maxLines.
   * If it still overflows at the minimum size, ellipsize the last line and set truncated=true.
   */
  function fitText(ctx, text, o) {
    var maxSize = o.maxSize;
    var minSize = o.minSize || 16;
    var step = o.step || 2;
    var size = maxSize;
    var lines = [];
    setFont(ctx, o.weight, size, o.family);
    lines = wrapText(ctx, text, o.maxWidth);
    while (lines.length > o.maxLines && size - step >= minSize) {
      size -= step;
      setFont(ctx, o.weight, size, o.family);
      lines = wrapText(ctx, text, o.maxWidth);
    }
    var truncated = false;
    if (lines.length > o.maxLines) {
      lines = lines.slice(0, o.maxLines);
      lines[o.maxLines - 1] = ellipsize(ctx, lines[o.maxLines - 1], o.maxWidth);
      truncated = true;
    }
    var lineHeight = Math.round(size * (o.lineHeight || 1.2));
    return {
      size: size,
      lines: lines,
      lineHeight: lineHeight,
      height: lines.length * lineHeight,
      truncated: truncated
    };
  }

  /** Fit a single line: shrink to fit maxWidth, ellipsize if it still overflows */
  function fitSingleLine(ctx, text, o) {
    var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    var size = o.maxSize;
    var minSize = o.minSize || 14;
    var step = o.step || 1;
    setFont(ctx, o.weight, size, o.family);
    var w = ctx.measureText(s).width;
    while (w > o.maxWidth && size - step >= minSize) {
      size -= step;
      setFont(ctx, o.weight, size, o.family);
      w = ctx.measureText(s).width;
    }
    var truncated = false;
    var out = s;
    if (w > o.maxWidth) {
      out = ellipsize(ctx, s, o.maxWidth);
      w = ctx.measureText(out).width;
      truncated = true;
    }
    return { text: out, size: size, width: w, truncated: truncated, lines: [out] };
  }

  /* ======================================================================
   * 4. Template data builders
   * ==================================================================== */

  /* ---------- humidity : bedroom humidity & ventilation index (EN/JA) ---------- */

  function dewPointC(tempC, rhPercent) {
    var r = clamp(Number(rhPercent), 0.1, 100);
    var g = Math.log(r / 100) + (17.625 * tempC) / (243.04 + tempC);
    return (243.04 * g) / (17.625 - g);
  }

  function glassTempC(indoorC, outdoorC) {
    return outdoorC + 0.55 * (indoorC - outdoorC);
  }

  function riskRank(level) { return level === 'high' ? 2 : level === 'moderate' ? 1 : 0; }

  /** Same assessment rules as the humidity-calc tool */
  function assessHumidity(indoorC, rhPercent, outdoorC) {
    var dew = dewPointC(indoorC, rhPercent);
    var glass = glassTempC(indoorC, outdoorC);
    var margin = glass - dew;
    var condensation = margin <= 0 ? 'high' : margin <= 2.5 ? 'moderate' : 'low';
    var mold = rhPercent >= 65 ? 'high' : rhPercent >= 55 ? 'moderate' : 'low';
    var overall = riskRank(mold) >= riskRank(condensation) ? mold : condensation;
    return {
      dewC: dew, glassC: glass, marginC: margin,
      condensation: condensation, mold: mold, overall: overall
    };
  }

  var HUM_COPY = {
    en: {
      chip: 'HUMIDITY',
      kicker: 'TOOL RESULT · BEDROOM HUMIDITY',
      title: 'Is your bedroom air\nmold-friendly tonight?',
      riskLabel: 'Mold & condensation risk',
      levels: { low: 'Low', moderate: 'Moderate', high: 'High' },
      subject: function (inC, rh, outC, deg) { return 'Indoor ' + fmtTempC(inC, deg) + ' · RH ' + rh + '% · Outdoor ' + fmtTempC(outC, deg); },
      metrics: function (dew, glass, margin, deg) {
        return [
          { label: 'Dew point', value: fmtTempC(dew, deg) },
          { label: 'Window glass (est.)', value: fmtTempC(glass, deg) },
          { label: 'Glass vs dew point', value: fmtSigned(margin, 1) + deg }
        ];
      },
      ringSub: 'RH',
      actionsLabel: 'WHAT TO DO NEXT',
      actions: {
        low: [
          'Keep RH at 40–50% — a quick daily airing keeps it there.',
          'Wipe window-frame condensation before it drips.',
          'Aim for glass at least 3°C above the dew point.'
        ],
        moderate: {
          mold: [
            'Air the room out for 5–10 min to bring RH back to 40–50%.',
            'Wipe window frames and check corners for damp.',
            'Run a dehumidifier if indoor RH stays above 55%.'
          ],
          condensation: [
            'Air the room out for 5–10 min — windows are close to fogging.',
            'Wipe condensation on frames and sills before it drips.',
            'Keep RH at 40–50% and warm the room slightly.'
          ],
          both: [
            "Air the room out for 5–10 min — it's close to the dew point.",
            'Aim for 40–50% RH and wipe frames and corners.',
            'Run a dehumidifier if RH stays above 55%.'
          ]
        },
        high: {
          mold: [
            'Ventilate or dehumidify now — RH is in mold-friendly range.',
            'Wipe damp corners and window frames today.',
            'Bring indoor RH down to 40–50%.'
          ],
          condensation: [
            'Condensation is likely — ventilate briefly and run a dehumidifier.',
            'Wipe wet glass and frames before water drips.',
            'Keep RH at 40–50% and warm the room slightly.'
          ],
          both: [
            'Ventilate and dehumidify now — high humidity and condensation risk.',
            'Wipe wet glass and frames before water drips.',
            'Bring RH down to 40–50% today.'
          ]
        }
      },
      footer: 'General reference only — not medical advice'
    },
    ja: {
      chip: '湿度・換気',
      kicker: 'ツール結果 · 寝室の湿度・換気',
      title: '今夜の寝室の空気、\n結露・カビは大丈夫？',
      riskLabel: '結露・カビの総合リスク',
      levels: { low: '低い', moderate: 'やや高め', high: '高い' },
      subject: function (inC, rh, outC, deg) { return '室温 ' + fmtTempC(inC, deg) + ' · 湿度 ' + rh + '% · 外気 ' + fmtTempC(outC, deg); },
      metrics: function (dew, glass, margin, deg) {
        return [
          { label: '露点温度', value: fmtTempC(dew, deg) },
          { label: '窓ガラス（推定）', value: fmtTempC(glass, deg) },
          { label: '露点との差', value: fmtSigned(margin, 1) + deg }
        ];
      },
      ringSub: '湿度',
      actionsLabel: 'おすすめアクション',
      actions: {
        low: [
          '湿度は40〜50%をキープ。毎日5分の換気で十分。',
          '窓枠の結露は垂れる前に拭き取る。',
          'ガラス温度は露点より3℃以上高く保つ。'
        ],
        moderate: {
          mold: [
            '5〜10分の換気で湿度を40〜50%に戻しましょう。',
            '窓枠の結露を拭き、部屋の隅の湿気をチェック。',
            '湿度が55%を超える日は除湿器を運転。'
          ],
          condensation: [
            '5〜10分の換気を。窓のふちが曇りやすい状態です。',
            '窓枠・サッシの結露は垂れる前に拭き取る。',
            '湿度40〜50%を保ち、室温を少し上げる。'
          ],
          both: [
            '5〜10分の換気を。露点にも近づいています。',
            '湿度40〜50%を目指し、窓枠の湿気を拭く。',
            '湿度が55%を超える日は除湿器を運転。'
          ]
        },
        high: {
          mold: [
            '今すぐ換気・除湿を。カビが育ちやすい湿度です。',
            '部屋の隅や窓枠の湿気を今日中に拭き取る。',
            '湿度を40〜50%まで下げましょう。'
          ],
          condensation: [
            '窓の結露が起きやすい状態。短い換気と除湿を。',
            '濡れたガラス・窓枠は垂れる前に拭き取る。',
            '湿度40〜50%を保ち、室温を少し上げる。'
          ],
          both: [
            '湿度も結露も高リスク。今すぐ換気・除湿を。',
            '部屋の隅や窓枠の湿気を今日中に拭き取る。',
            '湿度を40〜50%まで下げましょう。'
          ]
        }
      },
      footer: '一般的な参考情報です（医療アドバイスではありません）'
    }
  };

  function buildHumidity(data, lang) {
    var ja = lang === 'ja';
    var C = HUM_COPY[ja ? 'ja' : 'en'];

    var indoor = numOr(data.indoorC != null ? data.indoorC : data.indoor, 20);
    var outdoor = numOr(data.outdoorC != null ? data.outdoorC : data.outdoor, -3);
    var rh = Math.round(clamp(numOr(data.rh, 55), 20, 95));

    var auto = assessHumidity(indoor, rh, outdoor);
    var dew = data.dewC != null && isFinite(Number(data.dewC)) ? Number(data.dewC) : auto.dewC;
    var glass = data.glassC != null && isFinite(Number(data.glassC)) ? Number(data.glassC) : auto.glassC;
    var margin = glass - dew;
    var condLv = data.condensation && riskRank(data.condensation) >= 0 ? data.condensation : auto.condensation;
    var moldLv = data.mold && riskRank(data.mold) >= 0 ? data.mold : auto.mold;
    var overall = data.overall && riskRank(data.overall) >= 0 ? data.overall : (riskRank(moldLv) >= riskRank(condLv) ? moldLv : condLv);
    if (data.overall) {
      // Caller passed overall only: recompute the drivers
      condLv = auto.condensation; moldLv = auto.mold;
      if (overall === 'low') { condLv = 'low'; moldLv = 'low'; }
    }
    var driver = '';
    if (overall !== 'low') {
      var mHit = moldLv === overall, cHit = condLv === overall;
      driver = mHit && cHit ? 'both' : (mHit ? 'mold' : 'condensation');
    }

    var table = C.actions[overall];
    var actions = (data.actions && data.actions.length)
      ? data.actions.slice(0, 3)
      : ((Object.prototype.toString.call(table) === '[object Array]') ? table : (table[driver] || table.both));

    var risk = RISK[overall] || RISK.low;
    var level = C.levels[overall] || C.levels.low;
    var deg = ja ? '℃' : '°C';

    return {
      chip: C.chip,
      kicker: C.kicker,
      title: data.title || C.title,
      subject: data.subject || C.subject(indoor, rh, outdoor, deg),
      value: data.value || level,
      valueLabel: data.valueLabel || C.riskLabel,
      valueMaxSize: 118,
      heroHeight: 244,
      valueColor: risk.ink,
      heroSoft: risk.soft,
      metricAccent: '#4f46e5',
      metrics: data.metrics || C.metrics(dew, glass, margin, deg),
      actionsLabel: C.actionsLabel,
      actions: actions,
      footerNote: data.footerNote || C.footer,
      watermark: { domain: 'sleepmicrotools.github.io', path: '' },
      url: 'https://sleepmicrotools.github.io/sleep-micro-tools/' + (ja ? 'ja' : 'en') + '/humidity-calc.html',
      visual: {
        type: 'ring', w: 196, h: 196,
        rh: rh, min: 20, max: 95, zoneMin: 40, zoneMax: 50,
        riskColor: risk.ink, subLabel: C.ringSub
      },
      shareTitle: (ja ? '寝室の湿度チェック · ' : 'Bedroom humidity check · ') + level,
      shareText: ja
        ? '寝室の湿度 ' + rh + '% → 露点 ' + fmtTempC(dew, deg) + '・リスク' + level + ' · sleepmicrotools.github.io'
        : 'Bedroom humidity ' + rh + '% RH → dew point ' + fmtTempC(dew) + ' · risk: ' + level + ' · sleepmicrotools.github.io',
      filename: 'sleepmicrotools-humidity-' + (ja ? 'ja' : 'en') + '-' + overall + '.png'
    };
  }

  var BUILDERS = {
    humidity: buildHumidity
  };

  function resolveLang(template, lang) {
    var allowed = TEMPLATE_LANGS[template] || ['en'];
    var l = String(lang || allowed[0]).toLowerCase();
    if (l === 'jp' || l === 'japanese') l = 'ja';
    return allowed.indexOf(l) >= 0 ? l : allowed[0];
  }

  function buildModel(template, data, opts) {
    opts = opts || {};
    data = data || {};
    if (!BUILDERS[template]) {
      throw new Error('ShareCard: unknown template "' + template + '" — use one of: ' + TEMPLATES.join(', '));
    }
    var lang = resolveLang(template, opts.lang || data.lang);
    var model = BUILDERS[template](data, lang, opts);

    var theme = {}, k;
    var base = THEMES[lang], ac = ACCENTS[template] || {};
    for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) theme[k] = base[k];
    for (k in ac) if (Object.prototype.hasOwnProperty.call(ac, k)) theme[k] = ac[k];
    if (model.themeOverride) for (k in model.themeOverride) theme[k] = model.themeOverride[k];

    model.theme = theme;
    model.lang = lang;
    model.template = template;
    return model;
  }

  /* ======================================================================
   * 5. Drawing helpers
   * ==================================================================== */

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** Draw tracked (letter-spaced) text with textBaseline='middle'. Returns total width */
  function drawTracked(ctx, text, x, centerY, o) {
    setFont(ctx, o.weight || 800, o.size || 22, o.family);
    ctx.fillStyle = o.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    var tracking = o.tracking || 0;
    var cx = x;
    var chars = Array.from ? Array.from(String(text)) : String(text).split('');
    for (var i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cx, centerY);
      cx += ctx.measureText(chars[i]).width + tracking;
    }
    return cx - x - tracking;
  }

  /** Draw lines vertically centered on each line's box */
  function drawLinesMiddle(ctx, lines, x, topY, lineHeight, o) {
    setFont(ctx, o.weight || 600, o.size, o.family);
    ctx.fillStyle = o.color;
    ctx.textAlign = o.align || 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (var i = 0; i < lines.length; i++) {
      var cy = topY + lineHeight * (i + 0.5);
      if (o.stroke) {
        ctx.strokeStyle = o.color;
        ctx.lineWidth = o.stroke;
        ctx.strokeText(lines[i], x, cy);
      }
      ctx.fillText(lines[i], x, cy);
    }
  }

  /** Brand mark: global (moon + star) */
  function drawBrandMark(ctx, x, y, t) {
    rr(ctx, x, y, 46, 46, 14);
    ctx.fillStyle = t.accent;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 22, y + 26, 11.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 31, y + 19, 9, 0, Math.PI * 2);
    ctx.fillStyle = t.accent;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 35, y + 15, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#fde047';
    ctx.fill();
  }

  /* ---------- Card visual ---------- */

  function drawRingVisual(ctx, x, y, w, h, t, ring) {
    var cx = x + w / 2, cy = y + h / 2;
    var r = 76;
    var lw = 17;
    var a0 = Math.PI * 0.75;
    var sweep = Math.PI * 1.5;
    var span = ring.max - ring.min;
    function ang(v) { return a0 + sweep * clamp((v - ring.min) / span, 0, 1); }

    ctx.lineCap = 'round';
    // Track
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a0 + sweep);
    ctx.strokeStyle = t.track;
    ctx.lineWidth = lw;
    ctx.stroke();
    // Current value arc
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, ang(ring.rh));
    ctx.strokeStyle = ring.riskColor;
    ctx.lineWidth = lw;
    ctx.stroke();
    // Target band (40–50%) — drawn on top of the value arc so it stays visible
    ctx.beginPath();
    ctx.arc(cx, cy, r, ang(ring.zoneMin), ang(ring.zoneMax));
    ctx.strokeStyle = '#2f9e63';
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.lineCap = 'round';
    // Knob dot
    var pa = ang(ring.rh);
    var px = cx + Math.cos(pa) * r;
    var py = cy + Math.sin(pa) * r;
    ctx.beginPath();
    ctx.arc(px, py, 12, 0, Math.PI * 2);
    ctx.fillStyle = t.panel;
    ctx.fill();
    ctx.strokeStyle = ring.riskColor;
    ctx.lineWidth = 5.5;
    ctx.stroke();
    ctx.lineCap = 'butt';

    // Center label
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    setFont(ctx, 800, 42, t._famText);
    ctx.fillStyle = t.ink;
    ctx.fillText(ring.rh + '%', cx, cy - 8);
    setFont(ctx, 700, 17, t._famText);
    ctx.fillStyle = t.ink3;
    ctx.fillText(ring.subLabel, cx, cy + 25);
  }

  function drawVisual(ctx, model, x, y, t) {
    var v = model.visual;
    ctx.save();
    if (v.type === 'ring') drawRingVisual(ctx, x, y, v.w, v.h, t, v);
    ctx.restore();
  }

  /* ======================================================================
   * 6. Card layout (1080×1080)
   * ==================================================================== */

  function drawCard(ctx, model) {
    var W = SIZE, H = SIZE, M = PAD;
    var t = model.theme;
    var lang = model.lang;
    var famText = lang === 'ja' ? FONTS.jaSans : FONTS.enSans;
    var famTitle = famText;
    var famValue = famText;
    var contentW = CONTENT_W;
    t._famText = famText;

    var layout = { size: SIZE, blocks: [], texts: [], warnings: [] };
    function block(name, x, y, w, h) {
      layout.blocks.push({ name: name, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
    }
    function textInfo(name, info, maxWidth) {
      layout.texts.push({
        name: name,
        lines: info.lines || [info.text],
        size: info.size,
        truncated: !!info.truncated,
        maxWidth: Math.round(maxWidth)
      });
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    /* ---------- Background: grid + soft circle at top right ---------- */
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = t.grid;
    ctx.lineWidth = 1.5;
    var g;
    for (g = 0; g <= W; g += 60) { ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, H); ctx.stroke(); }
    for (g = 0; g <= H; g += 60) { ctx.beginPath(); ctx.moveTo(0, g); ctx.lineTo(W, g); ctx.stroke(); }
    ctx.beginPath();
    ctx.arc(W - 108, 42, 238, 0, Math.PI * 2);
    ctx.fillStyle = t.soft;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(W - 108, 42, 190, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(t.accent, 0.5);
    ctx.lineWidth = 2.5;
    ctx.stroke();

    /* ---------- Header: brand mark + name + right chip ---------- */
    drawBrandMark(ctx, M, 58, t);
    drawTracked(ctx, t.brandName, M + 62, 71, { weight: 800, size: 22, family: famText, color: t.accent, tracking: 2.2 });
    setFont(ctx, 500, 20, famText);
    ctx.fillStyle = t.ink3;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.brandSub, M + 62, 99);
    block('header', M, 56, contentW, 52);

    // Right chip
    var chipFont = '800 24px ' + famText;
    setFont(ctx, 800, 24, famText);
    var chipText = String(model.chip || '');
    var chipW = Math.min(300, ctx.measureText(chipText).width + 48);
    var chipX = W - M - chipW;
    rr(ctx, chipX, 62, chipW, 50, 25);
    ctx.fillStyle = t.accent;
    ctx.fill();
    setFont(ctx, 800, 24, famText);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(chipText, chipX + chipW / 2, 88);
    block('chip', chipX, 62, chipW, 50);
    ctx.textAlign = 'left';

    /* ---------- Kicker ---------- */
    var y = 152;
    var kickerW = drawTracked(ctx, model.kicker, M, y + 13, { weight: 800, size: 22, family: famText, color: t.accent2, tracking: 1.5 });
    if (kickerW > contentW) layout.warnings.push('kicker too wide: ' + Math.round(kickerW));
    block('kicker', M, y, Math.min(contentW, kickerW), 26);

    /* ---------- Title (max 2 lines, auto shrink) ---------- */
    y = 192;
    var title = fitText(ctx, model.title, {
      weight: 800, family: famTitle, maxWidth: contentW, maxLines: 2,
      maxSize: 68, minSize: 48, step: 2, lineHeight: 1.16
    });
    var titleStroke = 0;
    drawLinesMiddle(ctx, title.lines, M, y, title.lineHeight, {
      weight: 800, size: title.size, family: famTitle, color: t.ink, stroke: titleStroke
    });
    block('title', M, y, contentW, title.height);
    textInfo('title', title, contentW);
    y += title.height + 8;

    /* ---------- Subject line ---------- */
    var subj = fitSingleLine(ctx, model.subject, {
      weight: 600, family: famText, maxSize: 30, minSize: 21, step: 1, maxWidth: contentW
    });
    setFont(ctx, 600, subj.size, famText);
    ctx.fillStyle = t.ink2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(subj.text, M, y + 19);
    block('subject', M, y, contentW, 38);
    textInfo('subject', subj, contentW);
    y += 38 + 12;

    /* ---------- Hero panel: key figure ---------- */
    var heroH = model.heroHeight || 244;
    var hero = { x: M, y: y, w: contentW, h: heroH };
    ctx.save();
    ctx.shadowColor = t.shadow;
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    rr(ctx, hero.x, hero.y, hero.w, hero.h, 34);
    ctx.fillStyle = t.panel;
    ctx.fill();
    ctx.restore();
    // Soft wash
    ctx.save();
    rr(ctx, hero.x, hero.y, hero.w, hero.h, 34);
    ctx.clip();
    var wash = ctx.createLinearGradient(0, hero.y, 0, hero.y + hero.h);
    var heroSoft = model.heroSoft || t.soft;
    wash.addColorStop(0, hexToRgba(heroSoft, 0.9));
    wash.addColorStop(0.62, hexToRgba(heroSoft, 0));
    ctx.fillStyle = wash;
    ctx.fillRect(hero.x, hero.y, hero.w, hero.h);
    ctx.restore();
    rr(ctx, hero.x, hero.y, hero.w, hero.h, 34);
    ctx.strokeStyle = t.line;
    ctx.lineWidth = 2;
    ctx.stroke();
    block('hero', hero.x, hero.y, hero.w, hero.h);

    var innerX = hero.x + 46;
    var innerRight = hero.x + hero.w - 46;
    var vis = model.visual || null;
    var visGap = vis ? 28 : 0;
    var innerMaxW = innerRight - innerX - (vis ? vis.w + visGap : 0);

    // Optional badge
    var pillH = 0;
    if (model.pill) {
      var pillText = String(model.pill.text);
      var pf = fitSingleLine(ctx, pillText, { weight: 800, family: famText, maxSize: 24, minSize: 18, step: 1, maxWidth: innerMaxW - 44 });
      pillH = 44;
      rr(ctx, innerX, hero.y + 20, pf.width + 44, pillH, 22);
      ctx.fillStyle = hexToRgba(t.accent, 0.13);
      ctx.fill();
      setFont(ctx, 800, pf.size, famText);
      ctx.fillStyle = t.accent;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(pf.text, innerX + 22, hero.y + 20 + pillH / 2);
      block('pill', innerX, hero.y + 20, pf.width + 44, pillH);
      textInfo('pill', pf, innerMaxW - 44);
    }

    // Value (large hero text)
    var labelBandH = 38;
    var labelCenterY = hero.y + hero.h - 42;
    var valueTop = model.pill ? hero.y + 20 + pillH + 8 : hero.y + 14;
    var valueBottom = labelCenterY - 24;
    var valueCenterY = (valueTop + valueBottom) / 2;
    var val = fitSingleLine(ctx, String(model.value), {
      weight: 900, family: famValue, maxSize: model.valueMaxSize || 150, minSize: 54, step: 2, maxWidth: innerMaxW
    });
    var valStroke = 0;
    drawLinesMiddle(ctx, [val.text], innerX, valueCenterY - val.size * 0.62, val.size * 1.24, {
      weight: 900, size: val.size, family: famValue, color: model.valueColor || t.accent, stroke: valStroke
    });
    block('value', innerX, valueCenterY - val.size * 0.55, val.width, val.size * 1.1);
    textInfo('value', val, innerMaxW);

    // Value caption
    var lab = fitSingleLine(ctx, model.valueLabel, {
      weight: 600, family: famText, maxSize: 30, minSize: 20, step: 1, maxWidth: innerMaxW
    });
    setFont(ctx, 600, lab.size, famText);
    ctx.fillStyle = t.ink2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(lab.text, innerX, labelCenterY);
    block('valueLabel', innerX, labelCenterY - labelBandH / 2, innerMaxW, labelBandH);
    textInfo('valueLabel', lab, innerMaxW);

    // Visual
    if (vis) {
      var vx = innerRight - vis.w;
      var vy = hero.y + (hero.h - vis.h) / 2;
      drawVisual(ctx, model, vx, vy, t);
      block('visual', vx, vy, vis.w, vis.h);
    }

    y = hero.y + hero.h + 14;

    /* ---------- 3 metric cells ---------- */
    var metricH = 96, metricGap = 16;
    var metricW = (contentW - metricGap * 2) / 3;
    var metricAccent = model.metricAccent || t.accent;
    var mTextW = metricW - 42 - 20;
    var mi;
    for (mi = 0; mi < 3; mi++) {
      var m = model.metrics[mi] || { label: '', value: '' };
      var mx = M + mi * (metricW + metricGap);
      rr(ctx, mx, y, metricW, metricH, 22);
      ctx.fillStyle = t.panel;
      ctx.fill();
      ctx.strokeStyle = t.line;
      ctx.lineWidth = 2;
      ctx.stroke();
      rr(ctx, mx + 16, y + 20, 10, metricH - 40, 5);
      ctx.fillStyle = metricAccent;
      ctx.fill();

      var mlab = fitSingleLine(ctx, m.label, { weight: 600, family: famText, maxSize: 21, minSize: 15, step: 1, maxWidth: mTextW });
      setFont(ctx, 600, mlab.size, famText);
      ctx.fillStyle = t.ink3;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(mlab.text, mx + 42, y + 25);

      var mval = fitSingleLine(ctx, m.value, { weight: 800, family: famValue, maxSize: 36, minSize: 21, step: 2, maxWidth: mTextW });
      var mvStroke = 0;
      drawLinesMiddle(ctx, [mval.text], mx + 42, y + 64 - mval.size * 0.6, mval.size * 1.2, {
        weight: 800, size: mval.size, family: famValue, color: metricAccent, stroke: mvStroke
      });
      block('metric' + mi, mx, y, metricW, metricH);
      textInfo('metric' + mi + '.label', mlab, mTextW);
      textInfo('metric' + mi + '.value', mval, mTextW);
    }
    block('metrics', M, y, contentW, metricH);
    y += metricH + 22;

    /* ---------- Recommended actions (2–3 lines) ---------- */
    var alW = drawTracked(ctx, model.actionsLabel, M, y + 11, { weight: 800, size: 21, family: famText, color: t.accent2, tracking: 1.3 });
    ctx.strokeStyle = t.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(M + Math.min(alW, contentW - 60) + 16, y + 12);
    ctx.lineTo(W - M, y + 12);
    ctx.stroke();
    block('actionsLabel', M, y, contentW, 24);
    y += 26;
    var actionsTop = y;

    var acts = (model.actions || []).slice(0, 3);
    var textX = M + 48;
    var textMaxW = contentW - 48;
    var fits = [];
    var i, totalH = 0;
    for (i = 0; i < acts.length; i++) {
      var fit = fitText(ctx, String(acts[i]), {
        weight: 600, family: famText, maxWidth: textMaxW, maxLines: 1,
        maxSize: 30, minSize: 23, step: 1, lineHeight: 1.28
      });
      if (fit.truncated) {
        fit = fitText(ctx, String(acts[i]), {
          weight: 600, family: famText, maxWidth: textMaxW, maxLines: 2,
          maxSize: 27, minSize: 21, step: 1, lineHeight: 1.26
        });
      }
      fits.push(fit);
      totalH += Math.max(42, fit.height + 4);
    }

    var divY = 974;
    // If the action block passes the footer divider, refit in compact mode
    if (y + totalH > divY - 8) {
      totalH = 0;
      for (i = 0; i < acts.length; i++) {
        var fitC = fitText(ctx, String(acts[i]), {
          weight: 600, family: famText, maxWidth: textMaxW, maxLines: 1,
          maxSize: 27, minSize: 21, step: 1, lineHeight: 1.24
        });
        fits[i] = fitC;
        totalH += Math.max(37, fitC.height + 2);
      }
    }
    var rowHBase = (y + totalH > divY - 8) ? 37 : 42;

    for (i = 0; i < fits.length; i++) {
      var f = fits[i];
      var rowTop = y;
      var rowH = Math.max(rowHBase, f.height + (rowHBase === 42 ? 4 : 2));
      var cy = rowTop + rowHBase / 2 - 1;
      // Number badge
      ctx.beginPath();
      ctx.arc(M + 17, cy, 16, 0, Math.PI * 2);
      ctx.fillStyle = t.soft;
      ctx.fill();
      setFont(ctx, 800, 20, famText);
      ctx.fillStyle = t.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), M + 17, cy + 1);
      // Action sentence
      drawLinesMiddle(ctx, f.lines, textX, rowTop + 2, f.lineHeight, {
        weight: 600, size: f.size, family: famText, color: t.ink
      });
      block('action' + i, M, rowTop, contentW, rowH);
      textInfo('action' + i, f, textMaxW);
      y = rowTop + rowH;
    }
    block('actions', M, actionsTop, contentW, y - actionsTop);

    if (y > divY - 6) layout.warnings.push('actions overflow past divider: bottom=' + Math.round(y) + ', divider=' + divY);

    /* ---------- Footer: divider + note + watermark ---------- */
    ctx.strokeStyle = t.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(M, divY);
    ctx.lineTo(W - M, divY);
    ctx.stroke();
    ctx.strokeStyle = t.accent;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(M + 3, divY);
    ctx.lineTo(M + 86, divY);
    ctx.stroke();
    ctx.lineCap = 'butt';
    block('divider', M, divY - 3, contentW, 6);

    var wmCenterY = 1014;
    var wmDomain = (model.watermark && model.watermark.domain) || t.domain;
    var wmPath = (model.watermark && model.watermark.path) || '';
    var famDomain = famText;
    setFont(ctx, 800, 28, famDomain);
    var domainW = ctx.measureText(wmDomain).width;
    var pathW = 0;
    if (wmPath) {
      setFont(ctx, 600, 24, famText);
      pathW = ctx.measureText(wmPath).width;
    }
    var wmTotalW = domainW + pathW;
    var wmX = W - M - wmTotalW;
    setFont(ctx, 800, 28, famDomain);
    ctx.fillStyle = t.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(wmDomain, wmX, wmCenterY);
    if (wmPath) {
      setFont(ctx, 600, 24, famText);
      ctx.fillStyle = t.ink3;
      ctx.fillText(wmPath, wmX + domainW + 2, wmCenterY + 1);
    }
    block('watermark', wmX, wmCenterY - 18, wmTotalW, 36);

    var noteMaxW = wmX - M - 34;
    var note = fitSingleLine(ctx, model.footerNote, {
      weight: 600, family: famText, maxSize: 24, minSize: 15, step: 1, maxWidth: noteMaxW
    });
    if (note.truncated) layout.warnings.push('footerNote truncated');
    setFont(ctx, 600, note.size, famText);
    ctx.fillStyle = t.ink3;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(note.text, M, wmCenterY + 1);
    block('footerNote', M, wmCenterY - 16, noteMaxW, 32);
    textInfo('footerNote', note, noteMaxW);

    // Truncated-text warnings
    for (var ti = 0; ti < layout.texts.length; ti++) {
      if (layout.texts[ti].truncated) layout.warnings.push('text truncated: ' + layout.texts[ti].name);
    }

    ctx.restore();
    delete t._famText;
    return layout;
  }

  /* ======================================================================
   * 7. Public API — render
   * ==================================================================== */

  function createCanvas() {
    var c = document.createElement('canvas');
    c.width = SIZE;
    c.height = SIZE;
    return c;
  }

  function renderInto(canvasEl, template, data, opts) {
    if (!canvasEl || typeof canvasEl.getContext !== 'function') {
      throw new Error('ShareCard.renderInto: canvas element required');
    }
    var model = buildModel(template, data, opts);
    if (canvasEl.width !== SIZE) canvasEl.width = SIZE;
    if (canvasEl.height !== SIZE) canvasEl.height = SIZE;
    var ctx = canvasEl.getContext('2d');
    var layout = drawCard(ctx, model);
    return { canvas: canvasEl, model: model, layout: layout };
  }

  function render(template, data, opts) {
    var canvas = createCanvas();
    return renderInto(canvas, template, data, opts);
  }

  function toDataURL(template, data, opts) {
    return render(template, data, opts).canvas.toDataURL('image/png');
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      if (canvas.toBlob) {
        canvas.toBlob(function (b) {
          if (b) resolve(b);
          else reject(new Error('ShareCard: canvas.toBlob returned null'));
        }, 'image/png');
        return;
      }
      try {
        var parts = canvas.toDataURL('image/png').split(',');
        var bin = atob(parts[1]);
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        resolve(new Blob([arr], { type: 'image/png' }));
      } catch (e) { reject(e); }
    });
  }

  function toBlob(template, data, opts) {
    return ready().then(function () {
      var r = render(template, data, opts);
      var filename = sanitizeFilename((opts && opts.filename) || r.model.filename);
      return canvasToBlob(r.canvas).then(function (blob) {
        return { blob: blob, filename: filename, canvas: r.canvas, model: r.model, layout: r.layout };
      });
    });
  }

  /* ======================================================================
   * 8. Share / download / "long-press to save" guide modal
   * ==================================================================== */

  var STYLE_ID = 'sharecard-kit-style';

  function uaString() {
    try { return (typeof navigator !== 'undefined' && navigator.userAgent) || ''; } catch (e) { return ''; }
  }

  function isIOS() {
    var u = uaString();
    if (/iPad|iPhone|iPod/.test(u)) return true;
    try {
      if (/Macintosh/.test(u) && typeof document !== 'undefined' && 'ontouchend' in document) return true;
    } catch (e) {}
    return false;
  }

  /** Detect KakaoTalk, Instagram, NAVER, LINE and other in-app webviews */
  function isInAppWebView() {
    var u = uaString();
    if (/KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|FBIOS|Line\/|DaumApps|Daum\(inapp|everytime|TikTok|Twitter|Snapchat|MicroMessenger|; wv\)|WebView|GSA\//i.test(u)) return true;
    if (isIOS() && !/Safari\//.test(u) && !/CriOS|FxiOS/.test(u)) return true;
    return false;
  }

  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      try { document.body.removeChild(a); } catch (e) {}
      try { URL.revokeObjectURL(url); } catch (e) {}
    }, 1500);
  }

  var GUIDE_COPY = {
    en: {
      title: 'Save the image',
      desc: 'Touch and hold (long-press) the image below, then choose <b>“Save Image”</b>.',
      sub: 'Inside in-app browsers, long-press is the most reliable way to save.',
      download: 'Download instead',
      close: 'Close',
      imgAlt: 'Share card image to save'
    },
    ja: {
      title: '画像を保存',
      desc: '下の画像を長押しして<b>「写真に保存」</b>を選んでください。',
      sub: 'アプリ内ブラウザでは長押し保存が確実です。',
      download: 'ダウンロード',
      close: '閉じる',
      imgAlt: '保存する診断カード画像'
    }
  };

  function ensureGuideStyle() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    var css = [
      '.scg-overlay{position:fixed;inset:0;z-index:2147483000;background:rgba(12,16,24,.62);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Apple SD Gothic Neo","Noto Sans KR","Noto Sans JP",sans-serif;}',
      '.scg-panel{width:100%;max-width:420px;max-height:94vh;overflow:auto;background:#ffffff;border-radius:22px;padding:16px 18px 14px;box-shadow:0 24px 60px rgba(0,0,0,.35);color:#1e1b16;box-sizing:border-box;}',
      '.scg-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 8px;}',
      '.scg-title{margin:0;font-size:18px;font-weight:800;letter-spacing:-.01em;line-height:1.3;}',
      '.scg-x{appearance:none;border:0;background:#f1ece2;color:#4a443a;font-weight:800;font-size:15px;line-height:1;border-radius:999px;width:34px;height:34px;cursor:pointer;flex:none;}',
      '.scg-desc{margin:0 0 10px;font-size:14.5px;line-height:1.55;color:#3d382f;}',
      '.scg-desc b{color:#1e1b16;}',
      '.scg-img{display:block;width:100%;height:auto;max-height:56vh;object-fit:contain;border-radius:14px;border:1px solid #e6dfd2;margin:0 auto 10px;-webkit-touch-callout:default;user-select:auto;-webkit-user-select:auto;}',
      '.scg-sub{margin:0 0 12px;font-size:12.5px;line-height:1.5;color:#7b7264;}',
      '.scg-actions{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;}',
      '.scg-btn{appearance:none;border:0;border-radius:12px;padding:11px 16px;font-size:14.5px;font-weight:800;cursor:pointer;font-family:inherit;}',
      '.scg-btn-primary{background:#1f5b4f;color:#ffffff;}',
      '.scg-btn-ghost{background:#f1ece2;color:#3d382f;}'
    ].join('');
    var el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = css;
    document.head.appendChild(el);
  }

  function hideGuide() {
    if (typeof document === 'undefined') return;
    var el = document.getElementById('sharecard-guide-overlay');
    if (el) {
      if (el._scOnKey) document.removeEventListener('keydown', el._scOnKey);
      if (el.parentNode) el.parentNode.removeChild(el);
    }
  }

  /**
   * "Long-press to save" guide modal.
   * opts: { lang, filename, blob, dataUrl, onDownload, onClose }
   */
  function showGuide(dataUrlOrOpts, maybeOpts) {
    if (typeof document === 'undefined') return null;
    var opts;
    var dataUrl;
    if (typeof dataUrlOrOpts === 'string') {
      dataUrl = dataUrlOrOpts;
      opts = maybeOpts || {};
    } else {
      opts = dataUrlOrOpts || {};
      dataUrl = opts.dataUrl || '';
    }
    ensureGuideStyle();
    hideGuide();

    var lang = GUIDE_COPY[opts.lang] ? opts.lang : 'en';
    var C = GUIDE_COPY[lang];
    var filename = sanitizeFilename(opts.filename || 'share-card.png');

    var overlay = document.createElement('div');
    overlay.className = 'scg-overlay';
    overlay.id = 'sharecard-guide-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', C.title);

    var panel = document.createElement('div');
    panel.className = 'scg-panel';

    var head = document.createElement('div');
    head.className = 'scg-head';
    var h = document.createElement('h2');
    h.className = 'scg-title';
    h.textContent = C.title;
    var xBtn = document.createElement('button');
    xBtn.type = 'button';
    xBtn.className = 'scg-x';
    xBtn.setAttribute('aria-label', C.close);
    xBtn.textContent = '✕';
    head.appendChild(h);
    head.appendChild(xBtn);

    var desc = document.createElement('p');
    desc.className = 'scg-desc';
    desc.innerHTML = C.desc;

    var img = document.createElement('img');
    img.className = 'scg-img';
    img.alt = C.imgAlt;
    img.src = dataUrl || '';

    var sub = document.createElement('p');
    sub.className = 'scg-sub';
    sub.textContent = C.sub;

    var actions = document.createElement('div');
    actions.className = 'scg-actions';
    var dl = document.createElement('button');
    dl.type = 'button';
    dl.className = 'scg-btn scg-btn-primary';
    dl.textContent = C.download;
    dl.addEventListener('click', function () {
      if (typeof opts.onDownload === 'function') { opts.onDownload(); return; }
      if (opts.blob) {
        triggerDownload(opts.blob, filename);
      } else if (dataUrl) {
        var a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    });
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'scg-btn scg-btn-ghost';
    closeBtn.textContent = C.close;
    actions.appendChild(dl);
    actions.appendChild(closeBtn);

    panel.appendChild(head);
    panel.appendChild(desc);
    panel.appendChild(img);
    panel.appendChild(sub);
    panel.appendChild(actions);
    overlay.appendChild(panel);

    function close() {
      hideGuide();
      if (typeof opts.onClose === 'function') opts.onClose();
    }
    xBtn.addEventListener('click', close);
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', function (ev) { if (ev.target === overlay) close(); });
    overlay._scOnKey = function (ev) { if (ev.key === 'Escape') close(); };
    document.addEventListener('keydown', overlay._scOnKey);
    document.body.appendChild(overlay);
    return overlay;
  }

  /**
   * Render PNG, then run the share flow.
   * mode: 'auto' (default) | 'share' | 'download' | 'guide'
   * Returns: Promise<{ method: 'share'|'download'|'guide', aborted?, filename, blob, canvas, model }>
   */
  function share(template, data, opts) {
    opts = opts || {};
    return ready().then(function () {
      var r = render(template, data, opts);
      var model = r.model;
      var filename = sanitizeFilename(opts.filename || model.filename || (template + '.png'));
      var title = opts.title || model.shareTitle || '';
      var text = opts.text != null ? opts.text : (model.shareText || '');
      var mode = opts.mode || 'auto';

      return canvasToBlob(r.canvas).then(function (blob) {
        var env = { ios: isIOS(), webview: isInAppWebView(), canShare: false };
        var file = null;
        try {
          if (typeof File === 'function') file = new File([blob], filename, { type: 'image/png' });
          env.canShare = !!(file
            && typeof navigator !== 'undefined'
            && typeof navigator.share === 'function'
            && typeof navigator.canShare === 'function'
            && navigator.canShare({ files: [file] }));
        } catch (e) { env.canShare = false; }

        function done(res) {
          res.filename = filename;
          res.blob = blob;
          res.canvas = r.canvas;
          res.model = r.model;
          res.env = env;
          if (typeof opts.onResult === 'function') { try { opts.onResult(res); } catch (e) {} }
          return res;
        }
        function guide() {
          var dataUrl = r.canvas.toDataURL('image/png');
          showGuide(dataUrl, { lang: model.lang, filename: filename, blob: blob, onClose: opts.onClose });
          return done({ method: 'guide' });
        }
        function download() {
          triggerDownload(blob, filename);
          return done({ method: 'download' });
        }

        if (mode === 'guide') return guide();
        if (mode === 'download') return download();
        if (mode !== 'share' && env.webview) return guide();

        if (mode === 'share' || mode === 'auto') {
          if (env.canShare && file) {
            var payload = { files: [file], title: title };
            if (text) payload.text = text;
            return Promise.resolve()
              .then(function () { return navigator.share(payload); })
              .then(function () { return done({ method: 'share' }); })
              .catch(function (err) {
                if (err && err.name === 'AbortError') return done({ method: 'share', aborted: true });
                // On failure: iOS / in-app webview -> long-press guide; otherwise -> download
                return (env.ios || env.webview) ? guide() : download();
              });
          }
          return (env.ios || env.webview) ? guide() : download();
        }
        return done({ method: 'none' });
      });
    });
  }

  /** Attach a share handler to a button. dataOrFn is an object or a () => data function */
  function bind(el, template, dataOrFn, opts) {
    if (!el || !el.addEventListener) return null;
    opts = opts || {};
    var busy = false;
    function onClick(ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (busy) return;
      busy = true;
      var data = typeof dataOrFn === 'function' ? dataOrFn() : dataOrFn;
      share(template, data, opts).then(function (res) {
        if (typeof opts.onDone === 'function') opts.onDone(res);
      }, function (err) {
        if (typeof opts.onError === 'function') opts.onError(err);
      }).then(function () { busy = false; });
    }
    el.addEventListener('click', onClick);
    return function unbind() { el.removeEventListener('click', onClick); };
  }

  function ready() {
    try {
      if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
        return document.fonts.ready.then(function () {}, function () {});
      }
    } catch (e) {}
    return Promise.resolve();
  }

  function capabilities() {
    var hasShare = false, hasCanShare = false;
    try {
      hasShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
      hasCanShare = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';
    } catch (e) {}
    return {
      shareApi: hasShare,
      canShareApi: hasCanShare,
      ios: isIOS(),
      webview: isInAppWebView(),
      userAgent: uaString()
    };
  }

  /* ======================================================================
   * 9. Sample data
   * ==================================================================== */

  var SAMPLES = {
    humidity: { indoorC: 20, rh: 55, outdoorC: 5 },
    'humidity:ja': { indoorC: 20, rh: 68, outdoorC: -3 }
  };

  function sample(template, lang) {
    var key = (template === 'humidity' && lang === 'ja') ? 'humidity:ja' : template;
    var src = SAMPLES[key] || {};
    var out = {};
    for (var k in src) {
      if (Object.prototype.toString.call(src[k]) === '[object Array]') out[k] = src[k].slice();
      else if (src[k] && typeof src[k] === 'object') out[k] = assign({}, src[k]);
      else out[k] = src[k];
    }
    return out;
  }

  /* ======================================================================
   * Exports
   * ==================================================================== */

  return {
    version: VERSION,
    SIZE: SIZE,
    TEMPLATES: TEMPLATES.slice(),
    TEMPLATE_LANGS: assign({}, TEMPLATE_LANGS),
    SAMPLES: SAMPLES,
    sample: sample,
    buildModel: buildModel,
    render: render,
    renderInto: renderInto,
    toDataURL: toDataURL,
    toBlob: toBlob,
    share: share,
    bind: bind,
    showGuide: showGuide,
    hideGuide: hideGuide,
    ready: ready,
    capabilities: capabilities,
    isIOS: isIOS,
    isInAppWebView: isInAppWebView,
    assessHumidity: assessHumidity,
    dewPointC: dewPointC,
    glassTempC: glassTempC,
    internals: {
      tokenize: tokenize,
      wrapText: wrapText,
      fitText: fitText,
      fitSingleLine: fitSingleLine,
      ellipsize: ellipsize,
      fmtSigned: fmtSigned,
      fmtTempC: fmtTempC
    }
  };
});
