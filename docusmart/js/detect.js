/* detect.js — find the document quadrilateral in a photo, in pure JS.
   Two independent hypotheses are scored and the better one wins:
     A) Otsu bright mask — the page is the large bright region. Works even when
        the page touches the frame edges (where a border-colour estimate breaks).
     B) Background-difference mask — the page differs from the surface it lies on.
   Each mask is cleaned, the largest blob is kept, its convex hull is taken, and
   the four hull vertices with the largest area become the quad.
   Exposes window.Detect. */
(function (global) {
  'use strict';

  function orderQuad(pts) {
    var tl = null, tr = null, br = null, bl = null;
    var minSum = Infinity, maxSum = -Infinity, minDiff = Infinity, maxDiff = -Infinity;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], s = p.x + p.y, d = p.x - p.y;
      if (s < minSum) { minSum = s; tl = p; }
      if (s > maxSum) { maxSum = s; br = p; }
      if (d > maxDiff) { maxDiff = d; tr = p; }
      if (d < minDiff) { minDiff = d; bl = p; }
    }
    return [tl, tr, br, bl];
  }

  function convexHull(points) {
    var pts = points.slice().sort(function (a, b) {
      return a.x === b.x ? a.y - b.y : a.x - b.x;
    });
    function cross(o, a, b) {
      return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    }
    var lower = [];
    for (var i = 0; i < pts.length; i++) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[i]) <= 0) lower.pop();
      lower.push(pts[i]);
    }
    var upper = [];
    for (var j = pts.length - 1; j >= 0; j--) {
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[j]) <= 0) upper.pop();
      upper.push(pts[j]);
    }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  }

  function polyArea(poly) {
    var a = 0;
    for (var i = 0; i < poly.length; i++) {
      var p = poly[i], q = poly[(i + 1) % poly.length];
      a += p.x * q.y - q.x * p.y;
    }
    return Math.abs(a) / 2;
  }

  function quadArea(q) { return polyArea(q); }

  function bestQuad(hull) {
    var n = hull.length;
    if (n < 4) return null;
    var idx = [];
    var step = Math.max(1, Math.floor(n / 40));
    for (var i = 0; i < n; i += step) idx.push(i);
    var m = idx.length;
    if (m < 4) return null;
    var best = null, bestArea = -1;
    for (var a = 0; a < m - 3; a++) {
      for (var b = a + 1; b < m - 2; b++) {
        for (var c = b + 1; c < m - 1; c++) {
          for (var d = c + 1; d < m; d++) {
            var q = [hull[idx[a]], hull[idx[b]], hull[idx[c]], hull[idx[d]]];
            var ar = quadArea(q);
            if (ar > bestArea) { bestArea = ar; best = q; }
          }
        }
      }
    }
    return best ? { quad: best, area: bestArea } : null;
  }

  function median(arr) {
    var a = arr.slice().sort(function (x, y) { return x - y; });
    return a[Math.floor(a.length / 2)];
  }

  // Otsu threshold over an 8-bit histogram.
  function otsu(hist, total) {
    var sum = 0;
    for (var i = 0; i < 256; i++) sum += i * hist[i];
    var sumB = 0, wB = 0, best = 0, bestVar = -1;
    for (var t = 0; t < 256; t++) {
      wB += hist[t];
      if (!wB) continue;
      var wF = total - wB;
      if (!wF) break;
      sumB += t * hist[t];
      var mB = sumB / wB;
      var mF = (sum - sumB) / wF;
      var between = wB * wF * (mB - mF) * (mB - mF);
      if (between > bestVar) { bestVar = between; best = t; }
    }
    return best;
  }

  function morph(src, sw, sh, mode) {
    var out = new Uint8Array(src.length);
    for (var y = 0; y < sh; y++) {
      for (var x = 0; x < sw; x++) {
        var i0 = y * sw + x;
        var val = mode === 'dilate' ? 0 : 1;
        for (var ky = -1; ky <= 1; ky++) {
          var ny = y + ky; if (ny < 0 || ny >= sh) continue;
          for (var kx = -1; kx <= 1; kx++) {
            var nx = x + kx; if (nx < 0 || nx >= sw) continue;
            var v = src[ny * sw + nx];
            if (mode === 'dilate') { if (v) { val = 1; } }
            else { if (!v) { val = 0; } }
          }
        }
        out[i0] = val;
      }
    }
    return out;
  }

  function close(src, sw, sh) {
    return morph(morph(src, sw, sh, 'dilate'), sw, sh, 'erode');
  }

  // Largest 4-connected blob. Returns {pts, count}.
  function largestBlob(mask, sw, sh) {
    var seen = new Uint8Array(sw * sh);
    var stack = new Int32Array(sw * sh);
    var bestPts = [], bestCount = 0;
    for (var s = 0; s < sw * sh; s++) {
      if (!mask[s] || seen[s]) continue;
      var sp = 0;
      stack[sp++] = s;
      seen[s] = 1;
      var pts = [];
      while (sp > 0) {
        var cur = stack[--sp];
        var cy = (cur / sw) | 0, cx = cur - cy * sw;
        pts.push({ x: cx, y: cy });
        if (cx > 0 && mask[cur - 1] && !seen[cur - 1]) { seen[cur - 1] = 1; stack[sp++] = cur - 1; }
        if (cx < sw - 1 && mask[cur + 1] && !seen[cur + 1]) { seen[cur + 1] = 1; stack[sp++] = cur + 1; }
        if (cy > 0 && mask[cur - sw] && !seen[cur - sw]) { seen[cur - sw] = 1; stack[sp++] = cur - sw; }
        if (cy < sh - 1 && mask[cur + sw] && !seen[cur + sw]) { seen[cur + sw] = 1; stack[sp++] = cur + sw; }
      }
      if (pts.length > bestCount) { bestCount = pts.length; bestPts = pts; }
    }
    return { pts: bestPts, count: bestCount };
  }

  function detect(sourceCanvas) {
    var W = sourceCanvas.width, H = sourceCanvas.height;
    var sw = 360;
    var sh = Math.max(1, Math.round(H * sw / W));
    if (sh > 480) { sh = 480; sw = Math.round(W * sh / H); }
    var small = document.createElement('canvas');
    small.width = sw; small.height = sh;
    var sctx = small.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(sourceCanvas, 0, 0, sw, sh);
    var data = sctx.getImageData(0, 0, sw, sh).data;

    var total = sw * sh;
    var lum = new Uint8Array(total);
    var hist = new Uint32Array(256);
    for (var i = 0, p = 0; i < total; i++, p += 4) {
      var y = (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) | 0;
      lum[i] = y;
      hist[y]++;
    }

    // ---- hypothesis A: page is the bright region (Otsu) ----
    var tA = otsu(hist, total);
    var maskA = new Uint8Array(total);
    for (var i2 = 0; i2 < total; i2++) maskA[i2] = lum[i2] > tA ? 1 : 0;
    maskA = close(close(maskA, sw, sh), sw, sh);

    // ---- hypothesis B: page differs from the surface (border colour) ----
    var br = [], bg = [], bb = [];
    for (var yy = 0; yy < sh; yy++) {
      for (var xx = 0; xx < sw; xx++) {
        if (xx > 1 && xx < sw - 2 && yy > 1 && yy < sh - 2) continue;
        var o = (yy * sw + xx) * 4;
        br.push(data[o]); bg.push(data[o + 1]); bb.push(data[o + 2]);
      }
    }
    var bgR = median(br), bgG = median(bg), bgB = median(bb);
    var maskB = new Uint8Array(total);
    var TH = 46;
    for (var i3 = 0, p3 = 0; i3 < total; i3++, p3 += 4) {
      var dr = data[p3] - bgR, dg = data[p3 + 1] - bgG, db = data[p3 + 2] - bgB;
      maskB[i3] = Math.sqrt(dr * dr + dg * dg + db * db) > TH ? 1 : 0;
    }
    maskB = close(close(maskB, sw, sh), sw, sh);

    function candidate(mask) {
      var blob = largestBlob(mask, sw, sh);
      var coverage = blob.count / total;
      if (coverage < 0.08) return null;
      if (coverage > 0.995) {
        return {
          quad: [{ x: 0, y: 0 }, { x: sw - 1, y: 0 }, { x: sw - 1, y: sh - 1 }, { x: 0, y: sh - 1 }],
          coverage: coverage, full: true
        };
      }
      var hull = convexHull(blob.pts);
      var found = bestQuad(hull);
      if (!found) return null;
      return { quad: found.quad, coverage: coverage, area: found.area };
    }

    function score(c, mask) {
      if (!c) return -1;
      var q = orderQuad(c.quad);
      var ratio = quadArea(q) / total;
      if (ratio < 0.08) return -1;
      // mean luminance inside the quad: a page is bright
      var cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
      var cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
      var samples = 0, sum = 0;
      for (var dy = -2; dy <= 2; dy++) {
        for (var dx = -2; dx <= 2; dx++) {
          var px = Math.round(cx + dx * 6), py = Math.round(cy + dy * 6);
          if (px < 0 || py < 0 || px >= sw || py >= sh) continue;
          sum += lum[py * sw + px]; samples++;
        }
      }
      var meanLum = samples ? sum / samples : 0;
      return ratio * (0.35 + 0.65 * (meanLum / 255));
    }

    var cA = candidate(maskA);
    var cB = candidate(maskB);
    var sA = score(cA, maskA);
    var sB = score(cB, maskB);
    var chosen = sA >= sB ? cA : cB;
    var chosenScore = Math.max(sA, sB);

    var kx = W / sw, ky = H / sh;
    var inset = function (conf) {
      var ix = W * 0.06, iy = H * 0.06;
      return {
        quad: [{ x: ix, y: iy }, { x: W - ix, y: iy }, { x: W - ix, y: H - iy }, { x: ix, y: H - iy }],
        confidence: conf, coverage: chosen ? chosen.coverage : 0, detected: false
      };
    };

    if (!chosen || chosenScore < 0.09) return inset(0.15);

    var quad = orderQuad(chosen.quad);
    if (!quad[0] || !quad[1] || !quad[2] || !quad[3]) return inset(0.15);
    quad = quad.map(function (q) { return { x: (q.x + 0.5) * kx, y: (q.y + 0.5) * ky }; });

    var qArea = quadArea(quad);
    var ratio = qArea / (W * H);
    if (ratio < 0.08) return inset(0.15);

    var sideMin = Infinity;
    for (var k = 0; k < 4; k++) {
      var d = Math.hypot(quad[k].x - quad[(k + 1) % 4].x, quad[k].y - quad[(k + 1) % 4].y);
      if (d < sideMin) sideMin = d;
    }
    if (sideMin < Math.min(W, H) * 0.12) return inset(0.15);

    // full-frame page (it fills the shot): still a real detection
    var conf = chosen.full ? 0.7 : Math.min(1, 0.4 + ratio * 0.7);
    return { quad: quad, confidence: conf, coverage: chosen.coverage, detected: true };
  }

  global.Detect = { detect: detect, convexHull: convexHull, orderQuad: orderQuad, quadArea: quadArea, otsu: otsu };
})(window);
