/* enhance.js — document enhancement filters, pure JS on ImageData.
   Modes: original, color (auto white balance + contrast), gray, bw (adaptive).
   Exposes window.Enhance. */
(function (global) {
  'use strict';

  function histogram(arr, n) {
    var h = new Uint32Array(256);
    for (var i = 0; i < n; i++) h[arr[i]]++;
    return h;
  }

  function percentileFromHist(h, total, p) {
    var target = total * p;
    var acc = 0;
    for (var i = 0; i < 256; i++) {
      acc += h[i];
      if (acc >= target) return i;
    }
    return 255;
  }

  // Measured paper and ink levels from a luminance histogram.
  // Fixed percentiles are the wrong tool on a page with little ink: the 4th
  // percentile of a faint receipt sits inside the paper's own grain, so a
  // levels step anchored there stretches grain into black and the page comes
  // out a blotchy grey. Measuring where the paper and the ink actually are
  // keeps the paper white and the ink dark without amplifying noise.
  function paperInk(lum, n) {
    var h = histogram(lum, n);
    var paper = percentileFromHist(h, n, 0.90);
    // The ink level is the mean of the darkest half percent of pixels. A single
    // percentile is too jumpy here: on a page with little ink it lands on the
    // paper's grain, and on a page with almost none it lands on the paper.
    var want = n * 0.005, acc = 0, sum = 0;
    for (var i = 0; i < 256 && acc < want; i++) {
      var take = h[i] < want - acc ? h[i] : want - acc;
      acc += take; sum += take * i;
    }
    var ink = acc > 0 ? sum / acc : percentileFromHist(h, n, 0.005);
    if (paper < 30) paper = 30;
    if (ink > paper - 4) ink = paper - 4;
    if (ink < 0) ink = 0;
    return { paper: paper, ink: ink, contrast: paper - ink };
  }

  // Typical stroke width in pixels: the median run of ink pixels, across rows
  // and columns. This is what decides how hard the image can be sharpened. A
  // one-pixel stem has no room for an unsharp halo; a headline has plenty.
  function strokeWidthOf(lum, w, h, paper, ink) {
    var contrast = paper - ink;
    if (contrast < 12) return 0;
    var thr = ink + 0.5 * contrast;
    var hist = new Uint32Array(41);
    var total = 0, step = w * h > 3000000 ? 2 : 1;
    var y, x, run, row;
    for (y = 0; y < h; y += step) {
      row = y * w; run = 0;
      for (x = 0; x < w; x++) {
        if (lum[row + x] < thr) { run++; }
        else if (run) { if (run <= 40) { hist[run]++; total++; } run = 0; }
      }
      if (run && run <= 40) { hist[run]++; total++; }
    }
    for (x = 0; x < w; x += step) {
      run = 0;
      for (y = 0; y < h; y++) {
        if (lum[y * w + x] < thr) { run++; }
        else if (run) { if (run <= 40) { hist[run]++; total++; } run = 0; }
      }
      if (run && run <= 40) { hist[run]++; total++; }
    }
    if (total < 60) return 0;
    var acc = 0, half = total / 2;
    for (var k = 1; k <= 40; k++) {
      acc += hist[k];
      if (acc >= half) return k;
    }
    return 40;
  }

  // How much unsharp mask a stroke can take. At 4px and up (headlines, a form's
  // large print) full strength: the halo lands inside the stroke and only
  // steepens the edge. Below about 2px the halo starts adding ink outside the
  // original outline, which is what made small print and thermal receipts come
  // out bolder than the paper they were printed on. Faint ink has the least
  // headroom of all: a 3 and an 8 can close up into one another.
  function sharpenAmountFor(strokeWidth) {
    if (!(strokeWidth > 0)) return 0.24;
    var t = (strokeWidth - 1.7) / 2.0;      // 0 at 1.7px, 1 at 3.7px
    if (t < 0) t = 0; else if (t > 1) t = 1;
    return 0.06 + 0.28 * t;                 // 0.06 .. 0.34
  }

  function luminanceOf(data, n) {
    var l = new Uint8Array(n);
    for (var i = 0, p = 0; i < n; i++, p += 4) {
      l[i] = (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) | 0;
    }
    return l;
  }

  // Auto white balance: scale each channel so its 99th percentile reaches 250.
  function whiteBalance(data, n) {
    var r = new Uint8Array(n), g = new Uint8Array(n), b = new Uint8Array(n);
    for (var i = 0, p = 0; i < n; i++, p += 4) {
      r[i] = data[p]; g[i] = data[p + 1]; b[i] = data[p + 2];
    }
    var hr = histogram(r, n), hg = histogram(g, n), hb = histogram(b, n);
    var pr = Math.max(40, percentileFromHist(hr, n, 0.99));
    var pg = Math.max(40, percentileFromHist(hg, n, 0.99));
    var pb = Math.max(40, percentileFromHist(hb, n, 0.99));
    var sr = 250 / pr, sg = 250 / pg, sb = 250 / pb;
    // clamp gains so a very dark channel does not blow out
    sr = Math.min(sr, 3.2); sg = Math.min(sg, 3.2); sb = Math.min(sb, 3.2);
    for (var j = 0, q = 0; j < n; j++, q += 4) {
      data[q] = Math.min(255, data[q] * sr);
      data[q + 1] = Math.min(255, data[q + 1] * sg);
      data[q + 2] = Math.min(255, data[q + 2] * sb);
    }
  }

  // Contrast stretch on luminance percentiles.
  function contrastStretch(data, n, lowP, highP) {
    var l = luminanceOf(data, n);
    var h = histogram(l, n);
    var lo = percentileFromHist(h, n, lowP);
    var hi = percentileFromHist(h, n, highP);
    if (hi - lo < 8) return;
    var scale = 255 / (hi - lo);
    var lut = new Uint8Array(256);
    for (var i = 0; i < 256; i++) {
      var v = (i - lo) * scale;
      lut[i] = v < 0 ? 0 : v > 255 ? 255 : v | 0;
    }
    for (var j = 0, p = 0; j < n; j++, p += 4) {
      data[p] = lut[data[p]];
      data[p + 1] = lut[data[p + 1]];
      data[p + 2] = lut[data[p + 2]];
    }
  }

  function toGray(data, n) {
    for (var i = 0, p = 0; i < n; i++, p += 4) {
      var y = (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) | 0;
      data[p] = data[p + 1] = data[p + 2] = y;
    }
  }

  // Flatten slow illumination changes (a shadow, a lamp on one side) by dividing
  // the image by a heavily blurred copy of its own brightness. Text is high
  // frequency and survives; the gradient does not. This is the step that makes a
  // shadowed page come out white instead of grey.
  function flattenIllumination(data, w, h, target) {
    target = target || 236;
    var n = w * h;
    var lum = luminanceOf(data, n);

    // Estimate the paper brightness locally with a high percentile per block
    // instead of a box mean. A mean straddles a hard shadow edge and leaves a
    // halo; the paper's own brightness does not care which side of the edge it
    // is on, so the correction tracks the edge without smearing it.
    var BS = Math.max(6, Math.round(Math.min(w, h) / 140));
    var gw = Math.ceil(w / BS), gh = Math.ceil(h / BS);
    var field = new Float32Array(gw * gh);
    var hb = new Uint32Array(256);
    for (var by = 0; by < gh; by++) {
      var y0 = by * BS, y1 = Math.min(h, y0 + BS);
      for (var bx = 0; bx < gw; bx++) {
        hb.fill(0);
        var x0 = bx * BS, x1 = Math.min(w, x0 + BS), cnt = 0;
        for (var y = y0; y < y1; y++) {
          var ro = y * w;
          for (var x = x0; x < x1; x++) { hb[lum[ro + x]]++; cnt++; }
        }
        field[by * gw + bx] = cnt ? percentileFromHist(hb, cnt, 0.75) : 0;
      }
    }
    // 3x3 mean on the grid: averages out a block that landed entirely on ink,
    // and is still tight enough to follow a shadow edge's falloff.
    var mx = new Float32Array(gw * gh);
    for (var jj2 = 0; jj2 < gh; jj2++) {
      for (var ii2 = 0; ii2 < gw; ii2++) {
        var sum0 = 0, c0 = 0;
        for (var dj = -1; dj <= 1; dj++) {
          var jj = jj2 + dj; if (jj < 0 || jj >= gh) continue;
          for (var di = -1; di <= 1; di++) {
            var ii = ii2 + di; if (ii < 0 || ii >= gw) continue;
            sum0 += field[jj * gw + ii]; c0++;
          }
        }
        mx[jj2 * gw + ii2] = c0 ? sum0 / c0 : 0;
      }
    }

    // Only worth doing when the lighting actually varies across the page.
    var lo = Infinity, hi = 0;
    for (var k = 0; k < mx.length; k++) {
      var v = mx[k];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (lo < 1 || hi / lo < 1.06) return;

    for (var yy = 0; yy < h; yy++) {
      var fy = (yy + 0.5) / BS - 0.5;
      var j0 = Math.floor(fy); if (j0 < 0) j0 = 0; if (j0 > gh - 1) j0 = gh - 1;
      var j1 = j0 + 1 > gh - 1 ? gh - 1 : j0 + 1;
      var ty = fy - j0; if (ty < 0) ty = 0; if (ty > 1) ty = 1;
      for (var xx = 0; xx < w; xx++) {
        var fx = (xx + 0.5) / BS - 0.5;
        var i0 = Math.floor(fx); if (i0 < 0) i0 = 0; if (i0 > gw - 1) i0 = gw - 1;
        var i1 = i0 + 1 > gw - 1 ? gw - 1 : i0 + 1;
        var tx = fx - i0; if (tx < 0) tx = 0; if (tx > 1) tx = 1;
        var top = mx[j0 * gw + i0] * (1 - tx) + mx[j0 * gw + i1] * tx;
        var bot = mx[j1 * gw + i0] * (1 - tx) + mx[j1 * gw + i1] * tx;
        var est = top * (1 - ty) + bot * ty;
        if (est < 1) est = 1;
        var gain = target / est;
        if (gain > 3.8) gain = 3.8;
        if (gain < 0.6) gain = 0.6;
        var q = (yy * w + xx) * 4;
        data[q] = Math.min(255, data[q] * gain);
        data[q + 1] = Math.min(255, data[q + 1] * gain);
        data[q + 2] = Math.min(255, data[q + 2] * gain);
      }
    }
  }

  // Make the paper truly neutral: measure the average colour of the brightest
  // fifth of the page and scale each channel so that average becomes white.
  // Without this the levels step preserves a warm cast from indoor lighting.
  function neutralizePaper(data, n) {
    var l = luminanceOf(data, n);
    var h = histogram(l, n);
    var thr = percentileFromHist(h, n, 0.80);
    var sr = 0, sg = 0, sb = 0, c = 0;
    for (var i = 0, p = 0; i < n; i++, p += 4) {
      if (l[i] < thr) continue;
      sr += data[p]; sg += data[p + 1]; sb += data[p + 2]; c++;
    }
    if (!c) return;
    sr /= c; sg /= c; sb /= c;
    var mx = Math.max(sr, sg, sb, 1);
    var kr = Math.min(1.7, mx / Math.max(sr, 1));
    var kg = Math.min(1.7, mx / Math.max(sg, 1));
    var kb = Math.min(1.7, mx / Math.max(sb, 1));
    for (var j = 0, q = 0; j < n; j++, q += 4) {
      data[q] = Math.min(255, data[q] * kr);
      data[q + 1] = Math.min(255, data[q + 1] * kg);
      data[q + 2] = Math.min(255, data[q + 2] * kb);
    }
  }

  // Levels anchored on the measured ink and paper instead of on percentiles of
  // the whole page: paper goes to white, ink goes to (almost) black, and the
  // range in between is left alone so a faint stroke stays a stroke.
  function levelsMeasured(data, n, paper, ink) {
    var contrast = paper - ink;
    if (contrast < 10) return;
    var lo = ink - 0.08 * contrast;
    var hi = paper;
    if (lo < 0) lo = 0;
    if (hi > 255) hi = 255;
    if (hi - lo < 10) return;
    var scale = 255 / (hi - lo);
    var lut = new Uint8Array(256);
    for (var i = 0; i < 256; i++) {
      var v = (i - lo) * scale;
      lut[i] = v < 0 ? 0 : v > 255 ? 255 : v | 0;
    }
    for (var j = 0, p = 0; j < n; j++, p += 4) {
      data[p] = lut[data[p]];
      data[p + 1] = lut[data[p + 1]];
      data[p + 2] = lut[data[p + 2]];
    }
  }

  // Levels: map the [lo,hi] input range onto black..white, then apply gamma.
  function levels(data, n, loP, hiP, gamma) {
    var l = luminanceOf(data, n);
    var h = histogram(l, n);
    var lo = percentileFromHist(h, n, loP);
    var hi = percentileFromHist(h, n, hiP);
    if (hi - lo < 6) return;
    var inv = 1 / (hi - lo);
    var g = gamma || 1;
    var lut = new Uint8Array(256);
    for (var i = 0; i < 256; i++) {
      var v = (i - lo) * inv;
      v = v < 0 ? 0 : v > 1 ? 1 : v;
      v = Math.pow(v, g);
      lut[i] = Math.round(v * 255);
    }
    for (var j = 0, p = 0; j < n; j++, p += 4) {
      data[p] = lut[data[p]];
      data[p + 1] = lut[data[p + 1]];
      data[p + 2] = lut[data[p + 2]];
    }
  }

  // 3x3 box blur on a single-channel buffer (used to calm sensor noise before
  // binarising, so the black-and-white mode does not go blotchy).
  function blurGray(gray, w, h) {
    var out = new Uint8Array(gray.length);
    for (var y = 0; y < h; y++) {
      var y0 = y > 0 ? y - 1 : 0, y1 = y < h - 1 ? y + 1 : h - 1;
      for (var x = 0; x < w; x++) {
        var x0 = x > 0 ? x - 1 : 0, x1 = x < w - 1 ? x + 1 : w - 1;
        var sum = 0;
        for (var yy = y0; yy <= y1; yy++) {
          var row = yy * w;
          sum += gray[row + x0] + gray[row + x] + gray[row + x1];
        }
        out[y * w + x] = (sum / ((y1 - y0 + 1) * 3)) | 0;
      }
    }
    return out;
  }

  // Remove isolated speckles: a pixel keeps its value only if at least two of
  // its eight neighbours agree with it.
  function despeckle(data, w, h) {
    var src = new Uint8Array(w * h);
    for (var i = 0, p = 0; i < w * h; i++, p += 4) src[i] = data[p];
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        var idx = y * w + x;
        var v = src[idx];
        var same = 0;
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            if (src[(y + dy) * w + (x + dx)] === v) same++;
          }
        }
        var q = idx * 4;
        var nv = same >= 2 ? v : (v ? 0 : 255);
        data[q] = data[q + 1] = data[q + 2] = nv;
      }
    }
  }

  // Unsharp mask: restores the micro-contrast a phone lens and JPEG both eat.
  // This is the step that decides whether text still reads at 100% zoom.
  function unsharp(data, w, h, amount, radius) {
    var r = radius || 1;
    var src = new Uint8ClampedArray(data);
    var tmp = new Uint8ClampedArray(data.length);
    // separable box blur, horizontal then vertical
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
        var n = x1 - x0 + 1;
        for (var c = 0; c < 3; c++) {
          var sum = 0;
          for (var k = x0; k <= x1; k++) sum += src[(y * w + k) * 4 + c];
          tmp[(y * w + x) * 4 + c] = sum / n;
        }
        tmp[(y * w + x) * 4 + 3] = 255;
      }
    }
    for (var y2 = 0; y2 < h; y2++) {
      var y0 = Math.max(0, y2 - r), y1 = Math.min(h - 1, y2 + r);
      var m = y1 - y0 + 1;
      for (var x2 = 0; x2 < w; x2++) {
        for (var c2 = 0; c2 < 3; c2++) {
          var s2 = 0;
          for (var k2 = y0; k2 <= y1; k2++) s2 += tmp[(k2 * w + x2) * 4 + c2];
          var blur = s2 / m;
          var idx = (y2 * w + x2) * 4 + c2;
          var v = src[idx] + amount * (src[idx] - blur);
          data[idx] = v < 0 ? 0 : v > 255 ? 255 : v;
        }
      }
    }
  }

  // Black and white. After the levels step the paper sits near 255 and the ink
  // near 19, so the decision point is the middle of that normalised range.
  // A local-mean threshold cannot be used here: on dense small print the ink
  // pulls its own neighbourhood mean down, the threshold follows it down, and
  // the strokes come out thinner than the original or break apart entirely.
  // The lighting has already been flattened, so one fixed point is enough.
  function binarize(data, n, w, h, thr) {
    var gray = new Uint8Array(n);
    for (var i = 0, p = 0; i < n; i++, p += 4) {
      gray[i] = (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) | 0;
    }
    gray = blurGray(gray, w, h);
    for (var k = 0, q = 0; k < n; k++, q += 4) {
      var val = gray[k] > thr ? 255 : 0;
      data[q] = data[q + 1] = data[q + 2] = val;
    }
  }

  // Apply a named mode to a canvas in place, returning the same canvas.
  function apply(canvas, mode, strength) {
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    var data = img.data, n = canvas.width * canvas.height;
    var w = canvas.width, h = canvas.height;

    if (mode === 'original') return canvas;

    // A colour photograph is not a document. Per-channel white balance and the
    // saturation pass turn its colours neon, so leave the colour alone and only
    // sharpen. Documents are near-grey and never trip this.
    var chromaSum = 0, chromaN = 0, step = Math.max(1, Math.floor(n / 40000));
    for (var ci = 0, cp = 0; ci < n; ci += step, cp += 4 * step) {
      var mx0 = Math.max(data[cp], data[cp + 1], data[cp + 2]);
      var mn0 = Math.min(data[cp], data[cp + 1], data[cp + 2]);
      if (mx0 > 24) { chromaSum += (mx0 - mn0) / mx0; chromaN++; }
    }
    var photoMode = chromaN > 0 && (chromaSum / chromaN) > 0.16;

    if (photoMode) {
      unsharp(data, w, h, 0.2, 1);
      return canvas;
    }

    whiteBalance(data, n);
    flattenIllumination(data, w, h, 242);
    neutralizePaper(data, n);

    // Measure the page once: where the paper is, where the ink is, and how wide
    // a stroke is. Both the tone curve and the sharpen strength follow from it.
    var lum = luminanceOf(data, n);
    var pi = paperInk(lum, n);
    var sw = strokeWidthOf(lum, w, h, pi.paper, pi.ink);
    var amount = sharpenAmountFor(sw);

    if (mode === 'color') {
      levelsMeasured(data, n, pi.paper, pi.ink);
      var sat = strength === undefined ? 1.0 : strength;
      for (var i = 0, p = 0; i < n; i++, p += 4) {
        var y = data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114;
        data[p] = Math.min(255, y + (data[p] - y) * sat);
        data[p + 1] = Math.min(255, y + (data[p + 1] - y) * sat);
        data[p + 2] = Math.min(255, y + (data[p + 2] - y) * sat);
      }
      unsharp(data, w, h, amount, 1);
    } else if (mode === 'gray') {
      toGray(data, n);
      levelsMeasured(data, n, pi.paper, pi.ink);
      unsharp(data, w, h, amount, 1);
    } else if (mode === 'bw') {
      toGray(data, n);
      levelsMeasured(data, n, pi.paper, pi.ink);
      // A one-pixel stem is anti-aliased, so its darkest pixel never reaches
      // the ink level and a threshold at the midpoint of the range cuts the
      // stroke into dashes. Thin strokes need the decision point nearer the
      // paper; wide ones can sit at the midpoint.
      var thr = 175 - 12 * Math.max(0, Math.min(4, sw - 1));
      if (pi.paper - pi.ink < 12) thr = 0.5 * (pi.paper + pi.ink);
      binarize(data, n, w, h, thr);
      despeckle(data, w, h);
    }

    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  global.Enhance = { apply: apply };
})(window);
