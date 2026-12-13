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

  // Adaptive threshold using an integral image (Sauvola-style local mean).
  function adaptiveBinarize(data, n, w, h, k) {
    k = k === undefined ? 0.90 : k;
    var gray = new Uint8Array(n);
    for (var i = 0, p = 0; i < n; i++, p += 4) {
      gray[i] = (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) | 0;
    }
    gray = blurGray(gray, w, h);
    var integral = new Float64Array((w + 1) * (h + 1));
    for (var y = 0; y < h; y++) {
      var rowSum = 0;
      for (var x = 0; x < w; x++) {
        rowSum += gray[y * w + x];
        integral[(y + 1) * (w + 1) + (x + 1)] = integral[y * (w + 1) + (x + 1)] + rowSum;
      }
    }
    var r = Math.max(12, Math.round(Math.min(w, h) / 16));
    for (var yy = 0; yy < h; yy++) {
      var y0 = Math.max(0, yy - r), y1 = Math.min(h - 1, yy + r);
      for (var xx = 0; xx < w; xx++) {
        var x0 = Math.max(0, xx - r), x1 = Math.min(w - 1, xx + r);
        var area = (x1 - x0 + 1) * (y1 - y0 + 1);
        var sum = integral[(y1 + 1) * (w + 1) + (x1 + 1)]
          - integral[y0 * (w + 1) + (x1 + 1)]
          - integral[(y1 + 1) * (w + 1) + x0]
          + integral[y0 * (w + 1) + x0];
        var mean = sum / area;
        var idx = yy * w + xx;
        var val = gray[idx] > mean * k ? 255 : 0;
        var q = idx * 4;
        data[q] = data[q + 1] = data[q + 2] = val;
      }
    }
  }

  // Apply a named mode to a canvas in place, returning the same canvas.
  function apply(canvas, mode, strength) {
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    var data = img.data, n = canvas.width * canvas.height;

    if (mode === 'original') return canvas;

    whiteBalance(data, n);

    if (mode === 'color') {
      contrastStretch(data, n, 0.01, 0.99);
      // gentle saturation lift so paper stays white but ink stays readable
      var sat = strength === undefined ? 1.0 : strength;
      for (var i = 0, p = 0; i < n; i++, p += 4) {
        var y = data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114;
        data[p] = Math.min(255, y + (data[p] - y) * sat);
        data[p + 1] = Math.min(255, y + (data[p + 1] - y) * sat);
        data[p + 2] = Math.min(255, y + (data[p + 2] - y) * sat);
      }
    } else if (mode === 'gray') {
      toGray(data, n);
      contrastStretch(data, n, 0.02, 0.98);
    } else if (mode === 'bw') {
      toGray(data, n);
      contrastStretch(data, n, 0.02, 0.98);
      adaptiveBinarize(data, n, canvas.width, canvas.height, 0.90);
      despeckle(data, canvas.width, canvas.height);
    }

    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  global.Enhance = { apply: apply };
})(window);
