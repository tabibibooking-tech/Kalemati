/* detect.js — find the document quadrilateral in a photo, in pure JS.

   Pipeline:
     1. Downscale to ~420px and build a grayscale image.
     2. Build a Sobel edge map once.
     3. Generate several candidate quads from cheap masks (bright region,
        region differing from the surface, largest edge blob).
     4. Score every candidate by how much of its perimeter actually lies on
        strong edges, weighted by area and interior brightness. This is what
        rejects the "whole frame" and "half the page" answers.
     5. Refit each side to the nearby edge pixels and intersect the lines, so
        the corners land on the page edge rather than on a blob boundary.

   Exposes window.Detect. */
(function (global) {
  'use strict';

  var WORK = 420;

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
    var step = Math.max(1, Math.floor(n / 36));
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
      var mB = sumB / wB, mF = (sum - sumB) / wF;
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

  // Sobel magnitude, normalised 0..1 by the 99th percentile.
  function edgeMap(gray, w, h) {
    var mag = new Float32Array(w * h);
    var hist = new Uint32Array(256);
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        var i = y * w + x;
        var tl = gray[i - w - 1], tc = gray[i - w], tr = gray[i - w + 1];
        var ml = gray[i - 1], mr = gray[i + 1];
        var bl = gray[i + w - 1], bc = gray[i + w], br = gray[i + w + 1];
        var gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
        var gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
        var m = Math.sqrt(gx * gx + gy * gy);
        mag[i] = m;
        var q = m > 255 ? 255 : m | 0;
        hist[q]++;
      }
    }
    var acc = 0, total = w * h, p99 = 1;
    for (var k = 255; k >= 0; k--) {
      acc += hist[k];
      if (acc >= total * 0.01) { p99 = Math.max(1, k); break; }
    }
    for (var j = 0; j < mag.length; j++) mag[j] = Math.min(1, mag[j] / p99);
    return mag;
  }

  function sampleMag(mag, w, h, x, y) {
    var xi = Math.round(x), yi = Math.round(y);
    if (xi < 1 || yi < 1 || xi >= w - 1 || yi >= h - 1) return 0;
    return mag[yi * w + xi];
  }

  // Fraction of the quad's perimeter that sits on a strong edge.
  function quadSupport(quad, mag, w, h) {
    var hits = 0, total = 0;
    for (var s = 0; s < 4; s++) {
      var a = quad[s], b = quad[(s + 1) % 4];
      var len = Math.hypot(b.x - a.x, b.y - a.y);
      var steps = Math.max(8, Math.round(len / 2));
      var dx = (b.x - a.x) / steps, dy = (b.y - a.y) / steps;
      var nx = -dy, ny = dx;
      var nl = Math.hypot(nx, ny) || 1;
      nx /= nl; ny /= nl;
      for (var i = 0; i < steps; i++) {
        var px = a.x + dx * i, py = a.y + dy * i;
        var best = 0;
        for (var t = -2; t <= 2; t++) {
          var m = sampleMag(mag, w, h, px + nx * t, py + ny * t);
          if (m > best) best = m;
        }
        if (best > 0.22) hits++;
        total++;
      }
    }
    return total ? hits / total : 0;
  }

  // Refit each side to nearby edge pixels, then intersect neighbouring lines.
  function refine(quad, mag, w, h) {
    var lines = [];
    for (var s = 0; s < 4; s++) {
      var a = quad[s], b = quad[(s + 1) % 4];
      var len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 20) return null;
      var steps = Math.max(16, Math.round(len / 2));
      var dx = (b.x - a.x) / steps, dy = (b.y - a.y) / steps;
      var nx = -dy, ny = dx;
      var nl = Math.hypot(nx, ny) || 1;
      nx /= nl; ny /= nl;

      var pts = [];
      for (var i = 0; i <= steps; i++) {
        var px = a.x + dx * i, py = a.y + dy * i;
        var bestM = 0, bestT = 0;
        for (var t = -5; t <= 5; t++) {
          var m = sampleMag(mag, w, h, px + nx * t, py + ny * t);
          if (m > bestM) { bestM = m; bestT = t; }
        }
        if (bestM > 0.2) pts.push({ x: px + nx * bestT, y: py + ny * bestT });
      }
      if (pts.length < steps * 0.35) return null;

      // total least squares line through the collected points
      var mx = 0, my = 0;
      for (var p = 0; p < pts.length; p++) { mx += pts[p].x; my += pts[p].y; }
      mx /= pts.length; my /= pts.length;
      var sxx = 0, syy = 0, sxy = 0;
      for (var q = 0; q < pts.length; q++) {
        var vx = pts[q].x - mx, vy = pts[q].y - my;
        sxx += vx * vx; syy += vy * vy; sxy += vx * vy;
      }
      var theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      lines.push({ x: mx, y: my, dx: Math.cos(theta), dy: Math.sin(theta) });
    }

    var out = [];
    for (var k = 0; k < 4; k++) {
      var l1 = lines[k], l2 = lines[(k + 1) % 4];
      var den = l1.dx * l2.dy - l1.dy * l2.dx;
      if (Math.abs(den) < 1e-6) return null;
      var t2 = ((l1.x - l2.x) * l1.dy - (l1.y - l2.y) * l1.dx) / den;
      var pt = { x: l2.x + l2.dx * t2, y: l2.y + l2.dy * t2 };
      // the intersection is the corner between side k and side k+1
      if (!isFinite(pt.x) || !isFinite(pt.y)) return null;
      out.push(pt);
    }
    return out;
  }

  function detect(sourceCanvas, opts) {
    opts = opts || {};
    var W = sourceCanvas.width, H = sourceCanvas.height;
    var sw = opts.fast ? 300 : WORK;
    var sh = Math.max(1, Math.round(H * sw / W));
    var maxH = opts.fast ? 380 : 560;
    if (sh > maxH) { sh = maxH; sw = Math.round(W * sh / H); }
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

    var mag = edgeMap(lum, sw, sh);
    var tA = otsu(hist, total);

    // ---- masks ----
    var maskA = new Uint8Array(total);
    for (var i2 = 0; i2 < total; i2++) maskA[i2] = lum[i2] > tA ? 1 : 0;
    maskA = close(close(maskA, sw, sh), sw, sh);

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
    for (var i3 = 0, p3 = 0; i3 < total; i3++, p3 += 4) {
      var dr = data[p3] - bgR, dg = data[p3 + 1] - bgG, db = data[p3 + 2] - bgB;
      maskB[i3] = Math.sqrt(dr * dr + dg * dg + db * db) > 46 ? 1 : 0;
    }
    maskB = close(close(maskB, sw, sh), sw, sh);

    var maskC = new Uint8Array(total);
    for (var i4 = 0; i4 < total; i4++) maskC[i4] = mag[i4] > 0.25 ? 1 : 0;
    maskC = close(maskC, sw, sh);

    // Paper is almost colourless. A saturated background (a patterned cloth, a
    // coloured table) is not, so this separates the page from a busy surface
    // even when the surface is just as bright.
    var maskD = new Uint8Array(total);
    for (var i5 = 0, p5 = 0; i5 < total; i5++, p5 += 4) {
      var r5 = data[p5], g5 = data[p5 + 1], b5 = data[p5 + 2];
      var mx = Math.max(r5, g5, b5), mn = Math.min(r5, g5, b5);
      var sat = mx > 8 ? (mx - mn) / mx : 0;
      maskD[i5] = (sat < 0.26 && lum[i5] > 70) ? 1 : 0;
    }
    maskD = close(close(maskD, sw, sh), sw, sh);

    // a second Otsu cut, slightly looser, for pages whose shadow splits them
    var maskE = new Uint8Array(total);
    for (var i6 = 0; i6 < total; i6++) maskE[i6] = lum[i6] > Math.max(10, tA - 26) ? 1 : 0;
    maskE = close(close(maskE, sw, sh), sw, sh);

    function quadFromMask(mask) {
      var blob = largestBlob(mask, sw, sh);
      var coverage = blob.count / total;
      if (coverage < 0.06) return null;
      var hull = convexHull(blob.pts);
      var found = bestQuad(hull);
      if (!found) return null;
      return { quad: orderQuad(found.quad), coverage: coverage };
    }

    var candidates = [];
    var cA = quadFromMask(maskA); if (cA) candidates.push(cA);
    var cB = quadFromMask(maskB); if (cB) candidates.push(cB);
    var cC = quadFromMask(maskC); if (cC) candidates.push(cC);
    var cD = quadFromMask(maskD); if (cD) candidates.push(cD);
    var cE = quadFromMask(maskE); if (cE) candidates.push(cE);
    // the whole frame, only as a last resort
    candidates.push({
      quad: [{ x: 1, y: 1 }, { x: sw - 2, y: 1 }, { x: sw - 2, y: sh - 2 }, { x: 1, y: sh - 2 }],
      coverage: 1
    });

    function interiorMean(q) {
      var cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
      var cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
      var sum = 0, n = 0;
      for (var dy = -2; dy <= 2; dy++) {
        for (var dx = -2; dx <= 2; dx++) {
          var px = Math.round(cx + dx * 8), py = Math.round(cy + dy * 8);
          if (px < 0 || py < 0 || px >= sw || py >= sh) continue;
          sum += lum[py * sw + px]; n++;
        }
      }
      return n ? sum / n : 0;
    }

    var best = null, bestScore = -1;
    for (var k = 0; k < candidates.length; k++) {
      var c = candidates[k];
      var area = quadArea(c.quad) / total;
      if (area < 0.10) continue;
      var sup = quadSupport(c.quad, mag, sw, sh);
      var bright = interiorMean(c.quad) / 255;
      var score = Math.pow(area, 0.45) * (0.18 + 0.82 * sup) * (0.45 + 0.55 * bright);
      c.support = sup;
      c.score = score;
      if (score > bestScore) { bestScore = score; best = c; }
    }

    var kx = W / sw, ky = H / sh;
    function toFull(q) {
      return q.map(function (pt) { return { x: pt.x * kx, y: pt.y * ky }; });
    }
    function inset(conf) {
      var ix = W * 0.06, iy = H * 0.06;
      return {
        quad: [{ x: ix, y: iy }, { x: W - ix, y: iy }, { x: W - ix, y: H - iy }, { x: ix, y: H - iy }],
        confidence: conf, detected: false, support: 0
      };
    }

    if (!best || bestScore < 0.12) return inset(0.15);

    // refine sides onto the edge map, then sanity-check the result
    var refined = opts.fast ? null : refine(best.quad, mag, sw, sh);
    var quad = best.quad;
    if (refined) {
      var refArea = quadArea(refined) / total;
      var origArea = quadArea(best.quad) / total;
      var ok = refArea > 0.08 && refArea < 1.02 && refArea > origArea * 0.55 && refArea < origArea * 1.45;
      if (ok) {
        var moved = 0;
        for (var m2 = 0; m2 < 4; m2++) {
          moved = Math.max(moved, Math.hypot(refined[m2].x - best.quad[m2].x, refined[m2].y - best.quad[m2].y));
        }
        if (moved < Math.min(sw, sh) * 0.18) quad = refined;
      }
    }

    var ordered = orderQuad(quad);
    if (!ordered[0] || !ordered[1] || !ordered[2] || !ordered[3]) return inset(0.15);

    var full = toFull(ordered);
    var ratio = quadArea(full) / (W * H);
    if (ratio < 0.08) return inset(0.15);

    var sideMin = Infinity;
    for (var s2 = 0; s2 < 4; s2++) {
      var d2 = Math.hypot(full[s2].x - full[(s2 + 1) % 4].x, full[s2].y - full[(s2 + 1) % 4].y);
      if (d2 < sideMin) sideMin = d2;
    }
    if (sideMin < Math.min(W, H) * 0.12) return inset(0.15);

    var conf = Math.min(1, 0.30 + 0.55 * best.support + 0.35 * ratio);
    return { quad: full, confidence: conf, detected: true, support: best.support };
  }

  global.Detect = {
    detect: detect,
    convexHull: convexHull,
    orderQuad: orderQuad,
    quadArea: quadArea,
    otsu: otsu
  };
})(window);
