/* detect.js — find the document quadrilateral in a photo, in pure JS.
   Strategy: estimate the background from the frame border, mask pixels that
   differ from it, keep the largest blob, take its convex hull, and pick the
   four hull vertices with the largest area. Falls back to a safe inset rect
   when confidence is low. Exposes window.Detect. */
(function (global) {
  'use strict';

  function orderQuad(pts) {
    // pts: array of {x,y}; returns [TL, TR, BR, BL]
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
    // points: [{x,y}] ; Andrew monotone chain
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

  // Pick 4 hull points maximizing quadrilateral area. Hull is subsampled to
  // at most 40 points so the O(n^4) search stays cheap.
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

  function detect(sourceCanvas) {
    var W = sourceCanvas.width, H = sourceCanvas.height;
    var small = document.createElement('canvas');
    var sw = 360;
    var sh = Math.max(1, Math.round(H * sw / W));
    if (sh > 480) { sh = 480; sw = Math.round(W * sh / H); }
    small.width = sw; small.height = sh;
    var sctx = small.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(sourceCanvas, 0, 0, sw, sh);
    var data = sctx.getImageData(0, 0, sw, sh).data;

    // background estimate from the 2px border
    var br = [], bg = [], bb = [];
    for (var y = 0; y < sh; y++) {
      for (var x = 0; x < sw; x++) {
        if (x > 1 && x < sw - 2 && y > 1 && y < sh - 2) continue;
        var o = (y * sw + x) * 4;
        br.push(data[o]); bg.push(data[o + 1]); bb.push(data[o + 2]);
      }
    }
    var bgR = median(br), bgG = median(bg), bgB = median(bb);

    // mask pixels that differ from the background
    var mask = new Uint8Array(sw * sh);
    var TH = 46;
    for (var i = 0, p = 0; i < sw * sh; i++, p += 4) {
      var dr = data[p] - bgR, dg = data[p + 1] - bgG, db = data[p + 2] - bgB;
      var diff = Math.sqrt(dr * dr + dg * dg + db * db);
      mask[i] = diff > TH ? 1 : 0;
    }

    // morphological close then open (3x3)
    function morph(src, mode) {
      var out = new Uint8Array(src.length);
      for (var yy = 0; yy < sh; yy++) {
        for (var xx = 0; xx < sw; xx++) {
          var i0 = yy * sw + xx;
          var val = mode === 'dilate' ? 0 : 1;
          for (var ky = -1; ky <= 1; ky++) {
            var ny = yy + ky; if (ny < 0 || ny >= sh) continue;
            for (var kx = -1; kx <= 1; kx++) {
              var nx = xx + kx; if (nx < 0 || nx >= sw) continue;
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
    mask = morph(morph(mask, 'dilate'), 'erode');
    mask = morph(morph(mask, 'dilate'), 'erode');

    // largest connected component (4-connected flood fill)
    var seen = new Uint8Array(sw * sh);
    var bestPts = [], bestCount = 0;
    var stack = new Int32Array(sw * sh);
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

    var total = sw * sh;
    var coverage = bestCount / total;
    var fallback = function (conf) {
      var ix = W * 0.06, iy = H * 0.06;
      return {
        quad: [{ x: ix, y: iy }, { x: W - ix, y: iy }, { x: W - ix, y: H - iy }, { x: ix, y: H - iy }],
        confidence: conf,
        coverage: coverage,
        detected: false
      };
    };

    if (coverage < 0.10 || coverage > 0.985) return fallback(coverage > 0.985 ? 0.35 : 0.1);

    var hull = convexHull(bestPts);
    var found = bestQuad(hull);
    if (!found) return fallback(0.2);

    var quad = orderQuad(found.quad);
    if (!quad[0] || !quad[1] || !quad[2] || !quad[3]) return fallback(0.2);

    // back to full-resolution coordinates (pixel centres)
    var kx = W / sw, ky = H / sh;
    quad = quad.map(function (p) { return { x: (p.x + 0.5) * kx, y: (p.y + 0.5) * ky }; });

    // sanity: area must be a plausible share of the frame and sides not tiny
    var qArea = quadArea(quad);
    var frameArea = W * H;
    var ratio = qArea / frameArea;
    var conf = Math.min(1, 0.35 + ratio * 0.8);
    if (ratio < 0.08 || ratio > 0.995) return fallback(0.25);

    // reject slivers
    var sideMin = Infinity;
    for (var k = 0; k < 4; k++) {
      var d = Math.hypot(quad[k].x - quad[(k + 1) % 4].x, quad[k].y - quad[(k + 1) % 4].y);
      if (d < sideMin) sideMin = d;
    }
    if (sideMin < Math.min(W, H) * 0.12) return fallback(0.2);

    return { quad: quad, confidence: conf, coverage: coverage, detected: true };
  }

  global.Detect = { detect: detect, convexHull: convexHull, orderQuad: orderQuad, quadArea: quadArea };
})(window);
