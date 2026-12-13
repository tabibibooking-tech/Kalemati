/* warp.js — perspective (four-corner) correction with pure JS sampling.
   No dependencies. Exposes window.Warp. */
(function (global) {
  'use strict';

  // Solve an n x n linear system with partial pivoting. a is n x (n+1).
  function solve(a, n) {
    for (var col = 0; col < n; col++) {
      var piv = col;
      for (var r = col + 1; r < n; r++) {
        if (Math.abs(a[r][col]) > Math.abs(a[piv][col])) piv = r;
      }
      if (Math.abs(a[piv][col]) < 1e-12) return null;
      if (piv !== col) { var t = a[piv]; a[piv] = a[col]; a[col] = t; }
      var d = a[col][col];
      for (var c = col; c <= n; c++) a[col][c] /= d;
      for (var r2 = 0; r2 < n; r2++) {
        if (r2 === col) continue;
        var f = a[r2][col];
        if (f === 0) continue;
        for (var c2 = col; c2 <= n; c2++) a[r2][c2] -= f * a[col][c2];
      }
    }
    var x = new Array(n);
    for (var i = 0; i < n; i++) x[i] = a[i][n];
    return x;
  }

  // Homography mapping src[i] -> dst[i] (i = 0..3).
  // Returns [a,b,c,d,e,f,g,h] such that
  //   u = (a*x + b*y + c) / (g*x + h*y + 1)
  //   v = (d*x + e*y + f) / (g*x + h*y + 1)
  function homography(src, dst) {
    var a = [];
    for (var i = 0; i < 4; i++) {
      var x = src[i].x, y = src[i].y, u = dst[i].x, v = dst[i].y;
      a.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
      a.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    return solve(a, 8);
  }

  // Inverse of the 3x3 matrix built from h.
  function invert(h) {
    var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    var A = e * 1 - f * hh;
    var B = -(d * 1 - f * g);
    var C = d * hh - e * g;
    var det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-12) return null;
    var inv = [
      A / det, -(b * 1 - c * hh) / det, (b * f - c * e) / det,
      B / det, (a * 1 - c * g) / det, -(a * f - c * d) / det,
      C / det, -(a * hh - b * g) / det, (a * e - b * d) / det
    ];
    return inv; // row-major 3x3
  }

  function dist(p, q) {
    var dx = p.x - q.x, dy = p.y - q.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  // Quad is ordered TL, TR, BR, BL in image coordinates.
  function quadSize(quad) {
    var wTop = dist(quad[0], quad[1]);
    var wBottom = dist(quad[3], quad[2]);
    var hLeft = dist(quad[0], quad[3]);
    var hRight = dist(quad[1], quad[2]);
    return { w: Math.max(wTop, wBottom), h: Math.max(hLeft, hRight) };
  }

  // Warp the source canvas region described by quad into a new canvas.
  // opts: { maxEdge: number, quality interpolation }
  function warp(sourceCanvas, quad, opts) {
    opts = opts || {};
    var maxEdge = opts.maxEdge || 2400;
    var size = quadSize(quad);
    var outW = Math.max(16, Math.round(size.w));
    var outH = Math.max(16, Math.round(size.h));
    var scale = Math.min(1, maxEdge / Math.max(outW, outH));
    if (scale < 1) {
      outW = Math.max(16, Math.round(outW * scale));
      outH = Math.max(16, Math.round(outH * scale));
    }

    var srcW = sourceCanvas.width, srcH = sourceCanvas.height;
    var srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
    var srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;

    // Map destination rect corners back to source: dst -> src
    var dst = [{ x: 0, y: 0 }, { x: outW, y: 0 }, { x: outW, y: outH }, { x: 0, y: outH }];
    var h = homography(dst, quad);
    if (!h) return null;
    var inv = invert(h);
    if (!inv) return null;
    // inv maps src->dst; we need dst->src, which is h itself as a 3x3.
    var m = [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];

    var out = new ImageData(outW, outH);
    var od = out.data;

    for (var y = 0; y < outH; y++) {
      var yy = y + 0.5;
      for (var x = 0; x < outW; x++) {
        var xx = x + 0.5;
        var w = m[6] * xx + m[7] * yy + m[8];
        if (w === 0) w = 1e-9;
        var sx = (m[0] * xx + m[1] * yy + m[2]) / w;
        var sy = (m[3] * xx + m[4] * yy + m[5]) / w;

        var o = (y * outW + x) * 4;
        if (sx < 0 || sy < 0 || sx > srcW - 1 || sy > srcH - 1) {
          od[o] = 255; od[o + 1] = 255; od[o + 2] = 255; od[o + 3] = 255;
          continue;
        }
        // bilinear sample
        var x0 = sx | 0, y0 = sy | 0;
        var x1 = x0 + 1 < srcW ? x0 + 1 : x0;
        var y1 = y0 + 1 < srcH ? y0 + 1 : y0;
        var fx = sx - x0, fy = sy - y0;
        var i00 = (y0 * srcW + x0) * 4, i10 = (y0 * srcW + x1) * 4;
        var i01 = (y1 * srcW + x0) * 4, i11 = (y1 * srcW + x1) * 4;
        var w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy);
        var w01 = (1 - fx) * fy, w11 = fx * fy;
        od[o] = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
        od[o + 1] = srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
        od[o + 2] = srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
        od[o + 3] = 255;
      }
    }

    var c = document.createElement('canvas');
    c.width = outW; c.height = outH;
    c.getContext('2d').putImageData(out, 0, 0);
    return c;
  }

  global.Warp = { warp: warp, homography: homography, quadSize: quadSize, dist: dist };
})(window);
