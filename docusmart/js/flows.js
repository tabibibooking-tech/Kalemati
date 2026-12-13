/* flows.js — filter preview, page store, export (PDF / images / Kalemati handoff). */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var state = window.DS.state;
  var toast = window.DS.toast;

  var KALEMATI_PDF_URL = 'https://tabibibooking-tech.github.io/Kalemati/pdf.html';
  var edit = null;      // {base, rot, mode}
  var previewTimer = null;

  // ================= filter screen =================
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

  function openFilter(warped) {
    edit = { base: warped, rot: 0, mode: 'color' };
    document.querySelectorAll('#filter-chips .chip').forEach(function (c) {
      c.classList.toggle('active', c.dataset.mode === 'color');
    });
    window.DS.show('screen-filter');
    buildPreview();
  }

  function buildPreview() {
    var busy = $('#filter-busy');
    busy.hidden = false;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(function () {
      var rotated = rotateCanvas(edit.base, edit.rot);
      var small = downscale(rotated, 1100);
      if (edit.mode !== 'original') Enhance.apply(small, edit.mode);
      var out = $('#filter-canvas');
      out.width = small.width;
      out.height = small.height;
      out.getContext('2d').drawImage(small, 0, 0);
      busy.hidden = true;
    }, 20);
  }

  function savePage() {
    var busy = $('#filter-busy');
    busy.hidden = false;
    setTimeout(function () {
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
      store.put(page).catch(function () {});
      busy.hidden = true;
      window.DS.stopCamera();
      window.DS.show('screen-pages');
      renderPages();
      toast('اتحفظت الصفحة (' + state.pages.length + ')');
    }, 20);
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
      img.alt = 'صفحة ' + (i + 1);
      card.appendChild(img);

      var num = document.createElement('span');
      num.className = 'page-num';
      num.textContent = i + 1;
      card.appendChild(num);

      var actions = document.createElement('div');
      actions.className = 'page-actions';

      var up = document.createElement('button');
      up.textContent = '↑';
      up.title = 'تحريك لبره';
      up.disabled = i === 0;
      up.onclick = function () { move(i, -1); };
      actions.appendChild(up);

      var del = document.createElement('button');
      del.textContent = '✕';
      del.title = 'حذف';
      del.onclick = function () { removeAt(i); };
      actions.appendChild(del);

      var down = document.createElement('button');
      down.textContent = '↓';
      down.title = 'تحريك لجوه';
      down.disabled = i === state.pages.length - 1;
      down.onclick = function () { move(i, 1); };
      actions.appendChild(down);

      card.appendChild(actions);
      grid.appendChild(card);
    });

    $('#pages-count').textContent = state.pages.length;
    var has = state.pages.length > 0;
    ['btn-pdf', 'btn-save-images', 'btn-kalemati'].forEach(function (id) {
      document.getElementById(id).disabled = !has;
    });
    $('#pages-title').textContent = has ? state.pages.length + ' صفحة' : 'الصفحات';
  }

  function move(i, dir) {
    var j = i + dir;
    if (j < 0 || j >= state.pages.length) return;
    var t = state.pages[i];
    state.pages[i] = state.pages[j];
    state.pages[j] = t;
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
    if (!confirm('أمسح كل الصفحات المحفوظة؟')) return;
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
    var jobs = state.pages.map(function (p) { return pageCanvas(p); });
    return Promise.all(jobs).then(function (canvases) {
      var imgs = [];
      canvases.forEach(function (c) {
        if (!c) return;
        imgs.push({ dataUrl: c.toDataURL('image/jpeg', quality), width: c.width, height: c.height });
      });
      if (!imgs.length) throw new Error('مفيش صفحات');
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
    var file = new File([blob], name, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).then(function () {
        toast('اتفتح قائمة المشاركة');
      }).catch(function () { downloadBlob(blob, name); });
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
    toast('نزل الملف: ' + name, 4000);
  }

  function exportPdf(quality, pageSize, openKalemati) {
    toast('بجهّز الـPDF…', 5000);
    return buildPdf(quality, pageSize).then(function (blob) {
      var name = fileName('pdf');
      if (openKalemati) {
        downloadBlob(blob, name);
        setTimeout(function () {
          window.open(KALEMATI_PDF_URL, '_blank', 'noopener');
        }, 600);
      } else {
        deliver(blob, name, 'application/pdf');
      }
      return blob;
    }).catch(function (e) {
      toast('فشل إنشاء الـPDF: ' + (e && e.message ? e.message : 'خطأ'));
    });
  }

  function saveImages() {
    if (!state.pages.length) return;
    var i = 0;
    function next() {
      if (i >= state.pages.length) { toast('خلصت الصور'); return; }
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
        return open().then(function (db) {
          return new Promise(function (resolve) {
            try {
              localStorage.setItem('ds-order', JSON.stringify(ids));
            } catch (e) {}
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

  // ================= init =================
  function init() {
    document.querySelectorAll('#filter-chips .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        document.querySelectorAll('#filter-chips .chip').forEach(function (c) {
          c.classList.remove('active');
        });
        chip.classList.add('active');
        edit.mode = chip.dataset.mode;
        buildPreview();
      });
    });

    $('#btn-filter-save').addEventListener('click', savePage);
    $('#btn-rotate-filter').addEventListener('click', function () {
      edit.rot = (edit.rot + 90) % 360;
      buildPreview();
    });

    $('#btn-pdf').addEventListener('click', function () {
      $('#modal-pdf').hidden = false;
    });
    $('#btn-pdf-cancel').addEventListener('click', function () {
      $('#modal-pdf').hidden = true;
    });
    $('#btn-pdf-go').addEventListener('click', function () {
      var q = parseFloat($('#pdf-quality').value);
      var size = $('#pdf-size').value;
      $('#modal-pdf').hidden = true;
      exportPdf(q, size, false);
    });

    $('#btn-save-images').addEventListener('click', saveImages);
    $('#btn-kalemati').addEventListener('click', function () {
      exportPdf(0.9, 'a4', true);
    });
    $('#btn-pages-menu').addEventListener('click', clearAll);
  }

  window.Flows = {
    init: init,
    openFilter: openFilter,
    renderPages: renderPages,
    restore: restore,
    exportPdf: exportPdf,
    buildPdf: buildPdf
  };
})();
