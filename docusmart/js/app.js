/* app.js — DocuSmart core: screens, camera, auto edge detection, crop editor. */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  function T(k) { return window.I18N ? window.I18N.t(k) : k; }
  var state = {
    pages: [],
    stream: null,
    facing: 'environment',
    autoDetect: true,
    autoCapture: false,
    torchOn: false,
    source: null,      // full-res canvas of the shot being edited
    quad: null,        // current quad in source coordinates
    cropView: null,
    lastDetect: null
  };
  window.DS = { state: state, $: $ };

  // ---------------- screens ----------------
  var screens = ['screen-camera', 'screen-crop', 'screen-review', 'screen-pages'];
  function show(id) {
    screens.forEach(function (s) {
      document.getElementById(s).classList.toggle('active', s === id);
    });
    if (id === 'screen-pages') {
      if (window.Flows) window.Flows.renderPages();
    }
  }
  window.DS.show = show;

  // ---------------- toast ----------------
  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2600);
  }
  window.DS.toast = toast;

  // ---------------- camera ----------------
  var video = $('#video');
  var overlay = $('#overlay');

  function constraints() {
    return {
      audio: false,
      video: {
        facingMode: state.facing === 'environment' ? { ideal: 'environment' } : { ideal: 'user' },
        width: { ideal: 3840 },
        height: { ideal: 2160 }
      }
    };
  }

  function startCamera() {
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast(T('tNoCam'));
      return Promise.resolve(false);
    }
    return navigator.mediaDevices.getUserMedia(constraints()).then(function (stream) {
      state.stream = stream;
      video.srcObject = stream;
      return video.play().catch(function () {});
    }).then(function () {
      $('#hint').classList.remove('hide');
      startDetectLoop();
      return true;
    }).catch(function (err) {
      var m = T('tNoCam');
      if (err && err.name === 'NotAllowedError') m = T('tCamDenied');
      else if (err && err.name === 'NotFoundError') m = T('tCamNone');
      toast(m, 4000);
      return false;
    });
  }

  function stopCamera() {
    stopDetectLoop();
    if (state.stream) {
      state.stream.getTracks().forEach(function (t) { t.stop(); });
      state.stream = null;
    }
    video.srcObject = null;
  }
  window.DS.stopCamera = stopCamera;

  // ---------------- live detection ----------------
  var detectTimer = null;
  var stableCount = 0;

  function startDetectLoop() {
    stopDetectLoop();
    detectTimer = setInterval(tick, 550);
  }
  function stopDetectLoop() {
    if (detectTimer) clearInterval(detectTimer);
    detectTimer = null;
    var ctx = overlay.getContext('2d');
    ctx.clearRect(0, 0, overlay.width, overlay.height);
  }

  // The <video> is object-fit: cover, so only part of the sensor frame is
  // visible. Everything (overlay, detection, capture) must use that same
  // visible rectangle, otherwise what the user frames is not what gets shot.
  function previewSourceRect() {
    var vw = video.videoWidth, vh = video.videoHeight;
    var rect = video.getBoundingClientRect();
    if (!vw || !vh || !rect.width || !rect.height) return null;
    var scale = Math.max(rect.width / vw, rect.height / vh);
    var sw = Math.min(vw, rect.width / scale);
    var sh = Math.min(vh, rect.height / scale);
    return { sx: (vw - sw) / 2, sy: (vh - sh) / 2, sw: sw, sh: sh };
  }

  function tick() {
    if (!state.stream || !video.videoWidth) return;
    if (document.getElementById('screen-camera').classList.contains('active') === false) return;

    var vis = previewSourceRect();
    if (!vis) return;

    var dw = 360, dh = Math.round(vis.sh * dw / vis.sw);
    var c = document.createElement('canvas');
    c.width = dw; c.height = dh;
    c.getContext('2d').drawImage(video, vis.sx, vis.sy, vis.sw, vis.sh, 0, 0, dw, dh);

    var res = null;
    try { res = Detect.detect(c, { fast: true }); } catch (e) { res = null; }
    if (!res) return;

    var k = vis.sw / dw;
    var quad = res.quad.map(function (p) {
      return { x: vis.sx + p.x * k, y: vis.sy + p.y * k };
    });
    state.lastDetect = { quad: quad, confidence: res.confidence, detected: res.detected };
    drawOverlay(quad, res.detected ? res.confidence : 0);

    if (state.autoCapture && res.detected && res.confidence > 0.55) {
      stableCount++;
      if (stableCount >= 3) { stableCount = 0; capture(); }
    } else {
      stableCount = 0;
    }
  }

  function drawOverlay(quad, conf) {
    var vw = video.videoWidth, vh = video.videoHeight;
    var rect = video.getBoundingClientRect();
    overlay.width = Math.round(rect.width);
    overlay.height = Math.round(rect.height);
    var ctx = overlay.getContext('2d');
    ctx.clearRect(0, 0, overlay.width, overlay.height);

    // object-fit: cover mapping
    var scale = Math.max(overlay.width / vw, overlay.height / vh);
    var offX = (overlay.width - vw * scale) / 2;
    var offY = (overlay.height - vh * scale) / 2;
    var pts = quad.map(function (p) {
      return { x: p.x * scale + offX, y: p.y * scale + offY };
    });

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, overlay.width, overlay.height);
    pts.forEach(function (p, i) { i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); });
    ctx.closePath();
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fill('evenodd');
    ctx.restore();

    ctx.beginPath();
    pts.forEach(function (p, i) { i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); });
    ctx.closePath();
    ctx.lineWidth = 3;
    ctx.strokeStyle = conf > 0.5 ? '#3ddc97' : '#ffd166';
    ctx.stroke();

    pts.forEach(function (p) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = conf > 0.5 ? '#3ddc97' : '#ffd166';
      ctx.fill();
    });
  }

  // ---------------- capture ----------------
  function grabFrame() {
    var vis = previewSourceRect();
    if (!vis) {
      var vw0 = video.videoWidth, vh0 = video.videoHeight;
      vis = { sx: 0, sy: 0, sw: vw0, sh: vh0 };
    }
    var maxEdge = 4096;
    var s = Math.min(1, maxEdge / Math.max(vis.sw, vis.sh));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(vis.sw * s));
    c.height = Math.max(1, Math.round(vis.sh * s));
    var ctx = c.getContext('2d');
    ctx.drawImage(video, vis.sx, vis.sy, vis.sw, vis.sh, 0, 0, c.width, c.height);
    return c;
  }

  function capture() {
    if (!state.stream) return;
    var flash = $('#flash');
    flash.classList.add('go');
    setTimeout(function () { flash.classList.remove('go'); }, 130);

    var frame = grabFrame();
    var quad = null;
    // detect again on the full-resolution frame: the live overlay runs in a
    // fast mode, the shot deserves the precise one
    try {
      var d = Detect.detect(frame);
      quad = d.quad;
      if (!d.detected) quad = null;
    } catch (e) {
      var vis = previewSourceRect();
      if (state.lastDetect && vis) {
        var k = frame.width / vis.sw;
        quad = state.lastDetect.quad.map(function (p) {
          return { x: (p.x - vis.sx) * k, y: (p.y - vis.sy) * k };
        });
      }
    }
    openCrop(frame, quad);
  }
  window.DS.capture = capture;
  window.DS.startCamera = startCamera;

  function openCrop(sourceCanvas, quad) {
    state.source = sourceCanvas;
    if (quad && quad.length === 4) {
      state.quad = quad;
      state.autoQuad = quad.map(function (p) { return { x: p.x, y: p.y }; });
    } else {
      var d = Detect.detect(sourceCanvas);
      state.quad = d.quad;
      state.autoQuad = d.quad.map(function (p) { return { x: p.x, y: p.y }; });
      if (!d.detected) toast(T('tNoBound'), 3200);
    }
    show('screen-crop');
    layoutCrop();
  }
  window.DS.openCrop = openCrop;

  // ---------------- crop editor ----------------
  var cropCanvas = $('#crop-canvas');
  var cropCtx = cropCanvas.getContext('2d');
  var drag = null;

  function layoutCrop() {
    if (!state.source) return;
    var stage = $('#crop-stage');
    var pad = 14; // keep corner handles clear of the stage edges
    var availW = Math.max(40, stage.clientWidth - pad * 2);
    var availH = Math.max(40, stage.clientHeight - pad * 2);
    var sw = state.source.width, sh = state.source.height;
    var s = Math.min(availW / sw, availH / sh);
    var dw = Math.floor(sw * s), dh = Math.floor(sh * s);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    cropCanvas.style.width = dw + 'px';
    cropCanvas.style.height = dh + 'px';
    cropCanvas.width = Math.floor(dw * dpr);
    cropCanvas.height = Math.floor(dh * dpr);
    state.cropView = { scale: s * dpr, cssScale: s, dw: dw, dh: dh };
    drawCrop();
  }

  function toScreen(p) {
    var v = state.cropView;
    return { x: p.x * v.scale, y: p.y * v.scale };
  }
  function toImage(x, y) {
    var v = state.cropView;
    return { x: x / v.scale, y: y / v.scale };
  }

  function drawCrop() {
    if (!state.source || !state.cropView) return;
    var v = state.cropView;
    cropCtx.clearRect(0, 0, cropCanvas.width, cropCanvas.height);
    cropCtx.drawImage(state.source, 0, 0, cropCanvas.width, cropCanvas.height);

    var pts = state.quad.map(toScreen);
    var W = cropCanvas.width, H = cropCanvas.height;

    cropCtx.save();
    cropCtx.beginPath();
    cropCtx.rect(0, 0, W, H);
    pts.forEach(function (p, i) { i ? cropCtx.lineTo(p.x, p.y) : cropCtx.moveTo(p.x, p.y); });
    cropCtx.closePath();
    cropCtx.fillStyle = 'rgba(0,0,0,0.55)';
    cropCtx.fill('evenodd');
    cropCtx.restore();

    cropCtx.beginPath();
    pts.forEach(function (p, i) { i ? cropCtx.lineTo(p.x, p.y) : cropCtx.moveTo(p.x, p.y); });
    cropCtx.closePath();
    cropCtx.strokeStyle = '#3ddc97';
    cropCtx.lineWidth = 2 * (window.devicePixelRatio || 1);
    cropCtx.stroke();

    // thirds guides
    cropCtx.save();
    cropCtx.globalAlpha = 0.35;
    cropCtx.strokeStyle = '#ffffff';
    cropCtx.lineWidth = 1;
    for (var t = 1; t <= 2; t++) {
      var a = lerp(pts[0], pts[1], t / 3), b = lerp(pts[3], pts[2], t / 3);
      var c = lerp(pts[0], pts[3], t / 3), d = lerp(pts[1], pts[2], t / 3);
      cropCtx.beginPath(); cropCtx.moveTo(a.x, a.y); cropCtx.lineTo(b.x, b.y); cropCtx.stroke();
      cropCtx.beginPath(); cropCtx.moveTo(c.x, c.y); cropCtx.lineTo(d.x, d.y); cropCtx.stroke();
    }
    cropCtx.restore();

    var r = 11 * (window.devicePixelRatio || 1);
    pts.forEach(function (p, i) {
      cropCtx.beginPath();
      cropCtx.arc(p.x, p.y, r + 3, 0, Math.PI * 2);
      cropCtx.fillStyle = 'rgba(61,220,151,0.25)';
      cropCtx.fill();
      cropCtx.beginPath();
      cropCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
      cropCtx.fillStyle = '#3ddc97';
      cropCtx.fill();
      cropCtx.lineWidth = 2;
      cropCtx.strokeStyle = '#08130e';
      cropCtx.stroke();
    });
  }

  function lerp(a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }

  function pointerPos(e) {
    var rect = cropCanvas.getBoundingClientRect();
    var dpr = cropCanvas.width / rect.width;
    return { x: (e.clientX - rect.left) * dpr, y: (e.clientY - rect.top) * dpr };
  }

  function nearestCorner(p) {
    var pts = state.quad.map(toScreen);
    var hitR = 30 * (window.devicePixelRatio || 1);
    var best = -1, bestD = Infinity;
    pts.forEach(function (q, i) {
      var d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bestD) { bestD = d; best = i; }
    });
    return bestD <= hitR ? best : -1;
  }

  function onDown(e) {
    if (!state.quad) return;
    e.preventDefault();
    var p = pointerPos(e);
    var idx = nearestCorner(p);
    if (idx === -1) return;
    drag = { idx: idx };
    var ch = $('#crop-hint');
    if (ch) ch.classList.add('hide');
    cropCanvas.setPointerCapture(e.pointerId);
    showLoupe(state.quad[idx], e);
  }

  function onMove(e) {
    if (!drag) return;
    e.preventDefault();
    var p = pointerPos(e);
    var img = toImage(p.x, p.y);
    var maxX = state.source.width - 1, maxY = state.source.height - 1;
    state.quad[drag.idx] = {
      x: Math.max(0, Math.min(maxX, img.x)),
      y: Math.max(0, Math.min(maxY, img.y))
    };
    drawCrop();
    showLoupe(state.quad[drag.idx], e);
  }

  function onUp() {
    drag = null;
    $('#loupe').hidden = true;
  }

  function showLoupe(pt, e) {
    var loupe = $('#loupe');
    var lc = $('#loupe-canvas');
    var lctx = lc.getContext('2d');
    var zoom = 4;
    var size = 220;
    var srcSize = size / zoom;
    var sx = pt.x - srcSize / 2, sy = pt.y - srcSize / 2;
    lctx.fillStyle = '#000';
    lctx.fillRect(0, 0, size, size);
    lctx.drawImage(state.source, sx, sy, srcSize, srcSize, 0, 0, size, size);
    lctx.strokeStyle = '#3ddc97';
    lctx.lineWidth = 2;
    lctx.beginPath();
    lctx.moveTo(size / 2 - 14, size / 2); lctx.lineTo(size / 2 + 14, size / 2);
    lctx.moveTo(size / 2, size / 2 - 14); lctx.lineTo(size / 2, size / 2 + 14);
    lctx.stroke();

    var rect = $('#crop-stage').getBoundingClientRect();
    var lx = e.clientX - rect.left;
    var ly = e.clientY - rect.top - 80;
    if (ly < 60) ly = e.clientY - rect.top + 80;
    loupe.style.left = lx + 'px';
    loupe.style.top = ly + 'px';
    loupe.hidden = false;
  }

  cropCanvas.addEventListener('pointerdown', onDown);
  cropCanvas.addEventListener('pointermove', onMove);
  cropCanvas.addEventListener('pointerup', onUp);
  cropCanvas.addEventListener('pointercancel', onUp);

  // ---------------- wiring ----------------
  function bind() {
    $('#btn-shutter').addEventListener('click', capture);
    $('#btn-close-camera').addEventListener('click', function () {
      stopCamera();
      show('screen-pages');
    });
    $('#btn-pages').addEventListener('click', function () {
      stopCamera();
      show('screen-pages');
    });
    $('#btn-add').addEventListener('click', function () {
      show('screen-camera');
      startCamera();
    });

    $('#btn-switch').addEventListener('click', function () {
      state.facing = state.facing === 'environment' ? 'user' : 'environment';
      startCamera();
    });

    $('#btn-auto').addEventListener('click', function () {
      state.autoDetect = !state.autoDetect;
      this.dataset.on = state.autoDetect ? '1' : '0';
      if (!state.autoDetect) {
        var ctx = overlay.getContext('2d');
        ctx.clearRect(0, 0, overlay.width, overlay.height);
      }
      toast(state.autoDetect ? T('tAutoOn') : T('tAutoOff'));
    });

    $('#btn-torch').addEventListener('click', function () {
      if (!state.stream) return;
      var track = state.stream.getVideoTracks()[0];
      if (!track || !track.getCapabilities) { toast(T('tTorchOff')); return; }
      var caps = track.getCapabilities();
      if (!caps.torch) { toast(T('tTorchNo')); return; }
      state.torchOn = !state.torchOn;
      track.applyConstraints({ advanced: [{ torch: state.torchOn }] }).then(function () {
        $('#btn-torch').classList.toggle('on', state.torchOn);
      }).catch(function () { toast(T('tTorchFail')); });
    });

    $('#btn-gallery').addEventListener('click', function () {
      $('#file-input').click();
    });
    $('#file-input').addEventListener('change', function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      if (!files.length) return;
      loadImageFile(files[0]);
      e.target.value = '';
    });

    // crop screen
    $('#btn-crop-back').addEventListener('click', function () {
      state.source = null; state.quad = null;
      show('screen-camera');
      startCamera();
    });
    $('#btn-crop-done').addEventListener('click', function () {
      var out = Warp.warp(state.source, state.quad, { maxEdge: 3200 });
      if (!out) { toast(T('tWarpFail')); return; }
      window.Flows.openReview(out);
    });
    $('#btn-redetect').addEventListener('click', function () {
      if (state.autoQuad) {
        state.quad = state.autoQuad.map(function (p) { return { x: p.x, y: p.y }; });
        drawCrop();
        toast(T('tFound'));
        return;
      }
      var d = Detect.detect(state.source);
      state.quad = d.quad;
      state.autoQuad = d.quad.map(function (p) { return { x: p.x, y: p.y }; });
      drawCrop();
      toast(d.detected ? T('tFound') : T('tNotFound'));
    });
    $('#btn-fullframe').addEventListener('click', function () {
      var w = state.source.width, h = state.source.height;
      state.quad = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
      drawCrop();
    });
    $('#btn-rotate-crop').addEventListener('click', function () {
      rotateSource();
    });
    var flipBtn = $('#btn-flip-crop');
    if (flipBtn) {
      flipBtn.addEventListener('click', function () {
        rotateSource(180);
      });
    }

    // language toggle
    var langBtn = $('#btn-lang');
    if (langBtn) {
      langBtn.addEventListener('click', function () { window.I18N.toggle(); });
    }

    window.addEventListener('resize', function () {
      if (document.getElementById('screen-crop').classList.contains('active')) layoutCrop();
    });
  }

  function rotateSource(deg) {
    deg = deg || 90;
    var rad = deg * Math.PI / 180;
    var swap = (deg % 180) !== 0;
    var c = document.createElement('canvas');
    c.width = swap ? state.source.height : state.source.width;
    c.height = swap ? state.source.width : state.source.height;
    var ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(rad);
    ctx.drawImage(state.source, -state.source.width / 2, -state.source.height / 2);
    state.source = c;
    var w = c.width, h = c.height;
    state.quad = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
    if (deg % 360 === 0 || deg === 180) {
      // rotation keeps the page aligned; re-detect so the frame follows the text
      var d = Detect.detect(state.source);
      if (d.detected) state.quad = d.quad;
    }
    layoutCrop();
  }

  function loadImageFile(file) {
    stopCamera();
    var loader = (window.ImageIO && window.ImageIO.loadFile)
      ? window.ImageIO.loadFile(file, 4096)
      : Promise.reject(new Error('no image loader'));
    loader.then(function (canvas) {
      openCrop(canvas, null);
    }).catch(function () {
      toast(T('tDecodeFail'));
    });
  }
  window.DS.loadImageFile = loadImageFile;

  // ---------------- boot ----------------
  document.addEventListener('DOMContentLoaded', function () {
    if (window.I18N) window.I18N.init();
    bind();
    if (window.Flows && window.Flows.init) window.Flows.init();
    // restore saved pages
    if (window.Flows && window.Flows.restore) {
      window.Flows.restore().then(function (n) {
        if (n > 0) {
          show('screen-pages');
          toast(T('tRestored') + ' (' + n + ')');
        } else {
          show('screen-camera');
          startCamera();
        }
      });
    } else {
      show('screen-camera');
      startCamera();
    }
  });


  // service worker (offline shell)
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  window.DS.onLanguageChange = function () {
    if (window.Flows) {
      window.Flows.renderPages();
      window.Flows.renderGuides();
    }
  };

  // pause camera when tab hidden
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stopCamera();
    else if (document.getElementById('screen-camera').classList.contains('active')) startCamera();
  });
})();
