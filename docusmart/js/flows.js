/* flows.js — review screen (one primary action), page store, export. */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var state = window.DS.state;
  function t(k) { return window.I18N ? window.I18N.t(k) : k; }
  function toast(m, ms) { window.DS.toast(m, ms); }

  var KALEMATI_PDF_URL = 'https://tabibibooking-tech.github.io/Kalemati/pdf.html';
  var edit = null;            // {base, rot, mode}
  var previewTimer = null;
  var pdfSize = 'a4';
  var pdfQuality = 0.82;
  var pendingPage = null;     // committed page waiting to be exported

  // ================= helpers =================
  function cloneCanvas(src) {
    var c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  }

  function rotateCanvas(src, deg) {
    deg = ((deg % 360) + 360) % 360;
    if (!deg) return cloneCanvas(src);
    var c = document.createElement('canvas');
    if (deg === 180) { c.width = src.width; c.height = src.height; }
    else { c.width = src.height; c.height = src.width; }
    var ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(deg * Math.PI / 180);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    return c;
  }

  function downscale(src, maxEdge) {
    var s = Math.min(1, maxEdge / Math.max(src.width, src.height));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(src.width * s));
    c.height = Math.max(1, Math.round(src.height * s));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  // ================= review screen =================
  function openReview(warped) {
    edit = { base: warped, rot: 0, mode: 'color' };
    pendingPage = null;
    var chips = document.querySelectorAll('#review-chips .chip');
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('active', chips[i].dataset.mode === 'color');
    }
    window.DS.show('screen-review');
    updateReviewCount();
    buildPreview();
  }

  function updateReviewCount() {
    var el = $('#review-count');
    if (el) el.textContent = state.pages.length;
  }

  function buildPreview() {
    if (!edit) return;
    var busy = $('#review-busy');
    busy.hidden = false;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(function () {
      var rotated = rotateCanvas(edit.base, edit.rot);
      var small = downscale(rotated, 1100);
      if (edit.mode !== 'original') Enhance.apply(small, edit.mode);
      var out = $('#review-canvas');
      out.width = small.width;
      out.height = small.height;
      out.getContext('2d').drawImage(small, 0, 0);
      busy.hidden = true;
    }, 20);
  }

  // Turn the page on screen into a stored page (once).
  function commitPage() {
    if (!edit) return null;
    if (pendingPage) return pendingPage;
    var full = rotateCanvas(edit.base, edit.rot);
    if (edit.mode !== 'original') Enhance.apply(full, edit.mode);
    var thumb = downscale(full, 420);
    var page = {
      id: 'p' + Date.now() + Math.floor(Math.random() * 1000),
      canvas: full,
      w: full.width,
      h: full.height,
      thumb: thumb.toDataURL('image/jpeg', 0.72),
      dataUrl: full.toDataURL('image/jpeg', 0.92)
    };
    state.pages.push(page);
    pendingPage = page;
    store.put(page).catch(function () {});
    updateReviewCount();
    return page;
  }

  function resetAfterSave() {
    edit = null;
    pendingPage = null;
  }

  // ================= pages =================
  function renderPages() {
    var grid = $('#page-grid');
    var empty = $('#pages-empty');
    grid.innerHTML = '';
    empty.hidden = state.pages.length > 0;

    state.pages.forEach(function (p, i) {
      var card = document.createElement('div');
      card.className = 'page-card';

      var img = document.createElement('img');
      img.src = p.thumb;
      img.alt = 'page ' + (i + 1);
      card.appendChild(img);

      var num = document.createElement('span');
      num.className = 'page-num';
      num.textContent = i + 1;
      card.appendChild(num);

      var actions = document.createElement('div');
      actions.className = 'page-actions';

      var up = document.createElement('button');
      up.textContent = '↑';
      up.title = 'Move up';
      up.disabled = i === 0;
      up.onclick = function () { move(i, -1); };
      actions.appendChild(up);

      var del = document.createElement('button');
      del.textContent = '✕';
      del.title = 'Delete';
      del.onclick = function () { removeAt(i); };
      actions.appendChild(del);

      var down = document.createElement('button');
      down.textContent = '↓';
      down.title = 'Move down';
      down.disabled = i === state.pages.length - 1;
      down.onclick = function () { move(i, 1); };
      actions.appendChild(down);

      card.appendChild(actions);
      grid.appendChild(card);
    });

    $('#pages-count').textContent = state.pages.length;
    var has = state.pages.length > 0;
    ['btn-pdf', 'btn-save-images', 'btn-kalemati'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.disabled = !has;
    });
    var title = $('#pages-title');
    if (title) title.textContent = has ? t('pagesTitle') + ' (' + state.pages.length + ')' : t('pagesTitle');
    updateReviewCount();
  }

  function move(i, dir) {
    var j = i + dir;
    if (j < 0 || j >= state.pages.length) return;
    var tmp = state.pages[i];
    state.pages[i] = state.pages[j];
    state.pages[j] = tmp;
    store.saveOrder(state.pages.map(function (p) { return p.id; })).catch(function () {});
    renderPages();
  }

  function removeAt(i) {
    var p = state.pages[i];
    state.pages.splice(i, 1);
    if (p) store.remove(p.id).catch(function () {});
    renderPages();
  }

  function clearAll() {
    if (!state.pages.length) return;
    if (!confirm(t('tClear'))) return;
    state.pages.slice().forEach(function (p) { store.remove(p.id).catch(function () {}); });
    state.pages = [];
    renderPages();
  }

  // ================= export =================
  function pageCanvas(p) {
    return new Promise(function (resolve) {
      if (p.canvas) return resolve(p.canvas);
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        p.canvas = c;
        resolve(c);
      };
      img.onerror = function () { resolve(null); };
      img.src = p.dataUrl;
    });
  }

  function buildPdf(quality, pageSize) {
    quality = quality || pdfQuality;
    pageSize = pageSize || pdfSize;
    var jobs = state.pages.map(function (p) { return pageCanvas(p); });
    return Promise.all(jobs).then(function (canvases) {
      var imgs = [];
      canvases.forEach(function (c) {
        if (!c) return;
        imgs.push({ dataUrl: c.toDataURL('image/jpeg', quality), width: c.width, height: c.height });
      });
      if (!imgs.length) throw new Error('no pages');
      return ScanPDF.build(imgs, { pageSize: pageSize, margin: pageSize === 'fit' ? 0 : 14 });
    });
  }

  function fileName(ext) {
    var d = new Date();
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return 'DocuSmart-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' +
      pad(d.getHours()) + pad(d.getMinutes()) + '.' + ext;
  }

  function deliver(blob, name, mime) {
    var file;
    try { file = new File([blob], name, { type: mime }); } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(function () {
        downloadBlob(blob, name);
      });
      return;
    }
    downloadBlob(blob, name);
  }

  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1500);
    toast(t('tDownloaded') + ': ' + name, 3500);
  }

  // The single primary action: commit whatever is on screen, build the PDF from
  // every page, and hand it to the share sheet in the same step.
  function savePdfNow(openKalemati) {
    var busy = $('#review-busy');
    if (busy) busy.hidden = false;
    if (edit) commitPage();
    if (!state.pages.length) {
      if (busy) busy.hidden = true;
      toast(t('tNoPages'));
      return Promise.resolve(null);
    }
    toast(t('tBuilding'), 4000);
    return buildPdf(pdfQuality, pdfSize).then(function (blob) {
      if (busy) busy.hidden = true;
      var name = fileName('pdf');
      if (openKalemati) {
        downloadBlob(blob, name);
        setTimeout(function () {
          window.open(KALEMATI_PDF_URL, '_blank', 'noopener');
        }, 600);
      } else {
        deliver(blob, name, 'application/pdf');
      }
      resetAfterSave();
      renderPages();
      window.DS.show('screen-pages');
      return blob;
    }).catch(function (e) {
      if (busy) busy.hidden = true;
      toast(t('tPdfFail'));
      return null;
    });
  }

  function saveJpgNow() {
    var page = commitPage();
    if (!page) { toast(t('tNoPages')); return; }
    pageCanvas(page).then(function (c) {
      if (!c) return;
      c.toBlob(function (blob) {
        if (blob) deliver(blob, fileName('jpg'), 'image/jpeg');
        resetAfterSave();
        renderPages();
        window.DS.show('screen-pages');
      }, 'image/jpeg', 0.92);
    });
  }

  function addAnotherPage() {
    commitPage();
    resetAfterSave();
    renderPages();
    window.DS.show('screen-camera');
    window.DS.startCamera();
  }

  function saveImages() {
    if (!state.pages.length) return;
    var i = 0;
    function next() {
      if (i >= state.pages.length) { toast(t('tImagesDone')); return; }
      var p = state.pages[i++];
      pageCanvas(p).then(function (c) {
        if (!c) return next();
        c.toBlob(function (blob) {
          if (blob) downloadBlob(blob, 'DocuSmart-page-' + i + '.jpg');
          setTimeout(next, 700);
        }, 'image/jpeg', 0.92);
      });
    }
    next();
  }

  // ================= IndexedDB store =================
  var store = (function () {
    var DB_NAME = 'docusmart';
    var STORE = 'pages';
    var dbp = null;

    function open() {
      if (dbp) return dbp;
      dbp = new Promise(function (resolve, reject) {
        if (!window.indexedDB) return reject(new Error('no idb'));
        var req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(STORE)) {
            db.createObjectStore(STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      });
      return dbp;
    }

    function tx(mode) {
      return open().then(function (db) {
        return db.transaction(STORE, mode).objectStore(STORE);
      });
    }

    return {
      put: function (page) {
        return tx('readwrite').then(function (s) {
          return new Promise(function (resolve, reject) {
            var req = s.put({
              id: page.id,
              dataUrl: page.dataUrl,
              thumb: page.thumb,
              w: page.w,
              h: page.h,
              ts: Date.now()
            });
            req.onsuccess = function () { resolve(); };
            req.onerror = function () { reject(req.error); };
          });
        });
      },
      remove: function (id) {
        return tx('readwrite').then(function (s) {
          return new Promise(function (resolve) { s.delete(id).oncomplete = resolve; });
        });
      },
      all: function () {
        return tx('readonly').then(function (s) {
          return new Promise(function (resolve, reject) {
            var req = s.getAll();
            req.onsuccess = function () { resolve(req.result || []); };
            req.onerror = function () { reject(req.error); };
          });
        });
      },
      saveOrder: function (ids) {
        return open().then(function () {
          return new Promise(function (resolve) {
            try { localStorage.setItem('ds-order', JSON.stringify(ids)); } catch (e) {}
            resolve();
          });
        });
      }
    };
  })();

  function restore() {
    return store.all().then(function (rows) {
      if (!rows.length) return 0;
      var order = [];
      try { order = JSON.parse(localStorage.getItem('ds-order') || '[]'); } catch (e) {}
      var byId = {};
      rows.forEach(function (r) { byId[r.id] = r; });
      var seq = order.map(function (id) { return byId[id]; }).filter(Boolean);
      rows.forEach(function (r) { if (order.indexOf(r.id) === -1) seq.push(r); });
      seq.sort(function (a, b) {
        var ia = order.indexOf(a.id), ib = order.indexOf(b.id);
        if (ia === -1 && ib === -1) return a.ts - b.ts;
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
      });
      state.pages = seq.map(function (r) {
        return { id: r.id, canvas: null, w: r.w, h: r.h, thumb: r.thumb, dataUrl: r.dataUrl };
      });
      return state.pages.length;
    }).catch(function () { return 0; });
  }

  // ================= guides =================
  var GUIDES = [
    { href: 'image-to-pdf.html', en: 'Image to PDF', ar: 'تحويل صورة إلى PDF' },
    { href: 'scanner-online.html', en: 'Online scanner', ar: 'سكانر أونلاين' },
    { href: 'document-scan.html', en: 'Scanning documents', ar: 'تصوير مستندات' },
    { href: 'scan-with-camera.html', en: 'Scan with the camera', ar: 'مسح وثيقة بالكاميرا' }
  ];

  function renderGuides() {
    var nav = $('#guides');
    if (!nav) return;
    var ar = window.I18N && window.I18N.lang === 'ar';
    nav.innerHTML = '';
    GUIDES.forEach(function (g) {
      var a = document.createElement('a');
      a.href = g.href;
      a.textContent = ar ? g.ar : g.en;
      nav.appendChild(a);
    });
  }

  // ================= init =================
  function init() {
    var chips = document.querySelectorAll('#review-chips .chip');
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener('click', function () {
        for (var j = 0; j < chips.length; j++) chips[j].classList.remove('active');
        this.classList.add('active');
        edit.mode = this.dataset.mode;
        buildPreview();
      });
    }

    $('#btn-save-pdf').addEventListener('click', function () { savePdfNow(false); });
    $('#btn-add-page').addEventListener('click', addAnotherPage);
    $('#btn-save-jpg').addEventListener('click', saveJpgNow);
    $('#btn-more').addEventListener('click', function () { $('#modal-pdf').hidden = false; });
    $('#btn-review-back').addEventListener('click', function () {
      resetAfterSave();
      window.DS.show('screen-camera');
      window.DS.startCamera();
    });
    $('#btn-review-pages').addEventListener('click', function () {
      window.DS.show('screen-pages');
    });

    $('#btn-pdf').addEventListener('click', function () { $('#modal-pdf').hidden = false; });
    $('#btn-pdf-cancel').addEventListener('click', function () { $('#modal-pdf').hidden = true; });
    $('#btn-pdf-go').addEventListener('click', function () {
      pdfQuality = parseFloat($('#pdf-quality').value);
      pdfSize = $('#pdf-size').value;
      $('#modal-pdf').hidden = true;
      savePdfNow(false);
    });

    $('#btn-save-images').addEventListener('click', saveImages);
    $('#btn-kalemati').addEventListener('click', function () { savePdfNow(true); });
    $('#btn-pages-menu').addEventListener('click', clearAll);

    renderGuides();
  }

  window.Flows = {
    init: init,
    openReview: openReview,
    renderPages: renderPages,
    renderGuides: renderGuides,
    restore: restore,
    buildPdf: buildPdf,
    savePdfNow: savePdfNow
  };
})();
