/* 《月下问道》五维/风格结算（与 tools/nikki/attr.py 同行）。
   小胡桃权威顺序：加总 clamp → 领先修正（循环至差 ≥2）→ 品质上限（不扣主维）→ 不全 ≥5。 */
(function (root) {
  'use strict';

  function add(dst, src) {
    if (!src) return;
    Object.keys(src).forEach(function (d) { dst[d] = (dst[d] || 0) + src[d]; });
  }

  function luma(hexcol) {
    if (!hexcol) return 1;
    var h = String(hexcol).replace('#', '');
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  function ranked(dims, R) {
    return R.dims.slice().sort(function (a, b) {
      var d = dims[b] - dims[a];
      return d !== 0 ? d : R.dims.indexOf(a) - R.dims.indexOf(b);
    });
  }

  function scoreDims(parts, R) {
    var dims = {};
    R.dims.forEach(function (d) { dims[d] = 0; });
    var tables = {
      material: R.material, collar: R.collar, sleeve: R.sleeve, body: R.body, hem: R.hem,
      bottomStyle: R.bottomStyle, length: R.length, pleats: R.pleats,
      pattern: R.pattern, embroidery: R.embroidery
    };
    var huaPe = 0, capPe = R.patternEmbroideryHuaGuiCap != null ? R.patternEmbroideryHuaGuiCap : 4;
    Object.keys(tables).forEach(function (key) {
      var typ = parts[key], tab = tables[key];
      if (!typ || !tab || !tab[typ]) return;
      var addend = {};
      Object.keys(tab[typ]).forEach(function (k) { addend[k] = tab[typ][k]; });
      if ((key === 'pattern' || key === 'embroidery') && addend['华贵']) {
        huaPe += addend['华贵'];
        delete addend['华贵'];
      }
      add(dims, addend);
    });
    if (huaPe) dims['华贵'] = (dims['华贵'] || 0) + Math.min(huaPe, capPe);
    var lo = R.clamp[0], hi = R.clamp[1];
    R.dims.forEach(function (d) { dims[d] = Math.max(lo, Math.min(hi, dims[d])); });
    return dims;
  }

  function applyQualityAndShape(dimsIn, quality, R) {
    var lo = R.clamp[0], hi = R.clamp[1];
    var dims = {};
    R.dims.forEach(function (d) { dims[d] = dimsIn[d] | 0; });
    var leadNeed = (R.primaryGap && R.primaryGap.minLead) || 2;
    var i, r;
    for (i = 0; i < 24; i++) {
      r = ranked(dims, R);
      if (dims[r[0]] - dims[r[1]] >= leadNeed) break;
      if (dims[r[0]] < hi) dims[r[0]] += 1;
      else if (dims[r[1]] > lo) dims[r[1]] -= 1;
      else break;
    }
    var primary = ranked(dims, R)[0];
    var cap = R.qualityCap[quality];
    for (i = 0; i < 80; i++) {
      var total = R.dims.reduce(function (s, d) { return s + dims[d]; }, 0);
      if (total <= cap) break;
      var order = R.dims.filter(function (d) { return d !== primary; })
        .sort(function (a, b) {
          var d = dims[a] - dims[b];
          return d !== 0 ? d : R.dims.indexOf(a) - R.dims.indexOf(b);
        });
      var stuck = true;
      for (var j = 0; j < order.length; j++) {
        if (dims[order[j]] > lo) { dims[order[j]] -= 1; stuck = false; break; }
      }
      if (stuck) break;
    }
    while (R.dims.every(function (d) { return dims[d] >= 5; })) {
      var order2 = R.dims.filter(function (d) { return d !== primary; })
        .sort(function (a, b) {
          var d = dims[a] - dims[b];
          return d !== 0 ? d : R.dims.indexOf(a) - R.dims.indexOf(b);
        });
      var trimmed = false;
      for (var k = 0; k < order2.length; k++) {
        if (dims[order2[k]] > lo) { dims[order2[k]] -= 1; trimmed = true; break; }
      }
      if (!trimmed) break;
    }
    R.dims.forEach(function (d) { dims[d] = Math.max(lo, Math.min(hi, dims[d])); });
    return dims;
  }

  function matchWhen(when, parts, dark) {
    if (when.any) return when.any.some(function (w) { return matchWhen(w, parts, dark); });
    return Object.keys(when).every(function (k) {
      if (k === 'dark') return !!when[k] === !!dark;
      var pv = parts[k], v = when[k];
      return Array.isArray(v) ? v.indexOf(pv) >= 0 : pv === v;
    });
  }

  function scoreTags(parts, R, hexcol, kind) {
    var S = R.styleTags;
    if (S.fixed && kind && S.fixed[kind]) return S.fixed[kind].slice();
    var votes = {};
    R.styles.forEach(function (s) { votes[s] = 0; });
    var total = 0;
    var pv = S.partVotes || {};
    Object.keys(pv).forEach(function (key) {
      var typ = parts[key];
      if (typ && pv[key] && pv[key][typ]) {
        Object.keys(pv[key][typ]).forEach(function (st) {
          votes[st] = (votes[st] || 0) + pv[key][typ][st];
          total += pv[key][typ][st];
        });
      }
    });
    var dark = hexcol ? luma(hexcol) < (S.darkLuma != null ? S.darkLuma : 0.35) : false;
    if (dark) {
      var dv = S.darkVotes != null ? S.darkVotes : 2;
      votes['夜行'] = (votes['夜行'] || 0) + dv;
      total += dv;
    }
    (S.comboVotes || []).forEach(function (combo) {
      if (matchWhen(combo.when, parts, dark)) {
        Object.keys(combo.give).forEach(function (st) {
          votes[st] = (votes[st] || 0) + combo.give[st];
          total += combo.give[st];
        });
      }
    });
    var fallback = S.fallbackTag || '居家';
    if (total <= 0) return [fallback];
    var rankedS = R.styles.slice().sort(function (a, b) {
      var d = votes[b] - votes[a];
      return d !== 0 ? d : (a < b ? -1 : 1);
    });
    var thr = S.threshold * total;
    var out = [];
    rankedS.slice(0, S.maxTags || 2).forEach(function (s) {
      if (votes[s] >= thr && votes[s] > 0) out.push(s);
    });
    if (!out.length) out = votes[rankedS[0]] > 0 ? [rankedS[0]] : [fallback];
    return out;
  }

  function scoreQi(parts, swatch, R) {
    var q = R.qiFrom || {};
    var pat = parts.pattern;
    if (pat && q.byPattern && q.byPattern[pat]) return q.byPattern[pat];
    if (swatch && q.bySwatch && q.bySwatch[swatch]) return q.bySwatch[swatch];
    return null;
  }

  function finalize(parts, opts) {
    opts = opts || {};
    var R = opts.rules;
    var quality = opts.quality || '普通';
    var dims = applyQualityAndShape(scoreDims(parts, R), quality, R);
    var r = ranked(dims, R);
    return {
      dims: dims,
      tags: scoreTags(parts, R, opts.hexcol, opts.kind),
      qi: scoreQi(parts, opts.swatch, R),
      quality: quality,
      primary: r[0],
      total: R.dims.reduce(function (s, d) { return s + dims[d]; }, 0)
    };
  }

  function assertItemDims(dims, quality, R, label) {
    var cap = R.qualityCap[quality];
    var total = R.dims.reduce(function (s, d) { return s + dims[d]; }, 0);
    var r = ranked(dims, R);
    var lead = dims[r[0]] - dims[r[1]];
    var prefix = label ? label + ': ' : '';
    if (total > cap) throw new Error(prefix + '总分 ' + total + ' 超过' + quality + '上限 ' + cap);
    if (lead < ((R.primaryGap && R.primaryGap.minLead) || 2)) {
      throw new Error(prefix + '主维领先不足 ' + lead + ' < 2');
    }
    return true;
  }

  var api = {
    scoreDims: scoreDims,
    applyQualityAndShape: applyQualityAndShape,
    scoreTags: scoreTags,
    scoreQi: scoreQi,
    finalize: finalize,
    assertItemDims: assertItemDims,
    ranked: ranked
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NikkiAttr = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
