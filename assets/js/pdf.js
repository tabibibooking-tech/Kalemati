/* كلماتي — مجموعة أدوات PDF: دمج، تقسيم، ضغط، صور إلى PDF، صورة داخل PDF */
(function () {
  'use strict';

  var root = K.byId('pdf-tools');
  if (!root) return;

  var PDFLib = window.PDFLib;
  var A4 = [595.28, 841.89];
  var LETTER = [612, 792];

  /* ---------- أدوات مساعدة ---------- */

  function readBytes(file) {
    return file.arrayBuffer().then(function (buffer) { return new Uint8Array(buffer); });
  }

  function renderFileList(listEl, files, onRemove) {
    listEl.innerHTML = '';
    Array.prototype.forEach.call(files, function (file, index) {
      var li = document.createElement('li');
      li.innerHTML = '<span class="fl-name">' + K.escapeHtml(file.name) + '</span>' +
        '<span class="fl-size">' + K.formatBytes(file.size) + '</span>';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fl-x';
      btn.setAttribute('aria-label', 'إزالة ' + file.name);
      btn.textContent = '×';
      btn.addEventListener('click', function () { onRemove(index); });
      li.appendChild(btn);
      listEl.appendChild(li);
    });
  }

  function dropSetup(dropEl, inputEl, multiple, onChange) {
    var files = [];
    function sync() { onChange(files); }
    dropEl.addEventListener('click', function () { inputEl.click(); });
    dropEl.addEventListener('dragover', function (e) { e.preventDefault(); dropEl.classList.add('over'); });
    dropEl.addEventListener('dragleave', function () { dropEl.classList.remove('over'); });
    dropEl.addEventListener('drop', function (e) {
      e.preventDefault();
      dropEl.classList.remove('over');
      var dropped = Array.prototype.slice.call(e.dataTransfer.files).filter(function (f) {
        return /\.pdf$/i.test(f.name);
      });
      if (!dropped.length) return;
      files = multiple ? files.concat(dropped) : dropped.slice(0, 1);
      sync();
    });
    inputEl.addEventListener('change', function () {
      var picked = Array.prototype.slice.call(inputEl.files);
      files = multiple ? files.concat(picked) : picked.slice(0, 1);
      inputEl.value = '';
      sync();
    });
    return {
      get: function () { return files; },
      set: function (list) { files = list; sync(); },
      remove: function (index) { files.splice(index, 1); sync(); }
    };
  }

  function needFiles(files, statusEl, message) {
    if (!files.length) {
      K.setStatus(statusEl, message, true);
      return false;
    }
    return true;
  }

  function savePdf(bytes, filename, statusEl, message) {
    K.downloadBlob(new Blob([bytes], { type: 'application/pdf' }), filename);
    K.setStatus(statusEl, message || 'بدأ تنزيل الملف.');
  }

  function saveZip(blob, filename, statusEl) {
    K.downloadBlob(blob, filename);
    K.setStatus(statusEl, 'بدأ تنزيل ملف ZIP فيه الملفات.');
  }

  function busy(button, isBusy, text) {
    if (!button) return;
    if (isBusy) {
      button.dataset.original = button.textContent;
      button.disabled = true;
      button.textContent = text || 'جاري العمل…';
    } else {
      button.disabled = false;
      if (button.dataset.original) button.textContent = button.dataset.original;
    }
  }

  /* ---------- ١) دمج ---------- */
  var mergeStatus = K.byId('merge-status');
  var mergeButton = K.byId('merge-run');
  var mergeList = K.byId('merge-list');
  var mergeStore = dropSetup(K.byId('merge-drop'), K.byId('merge-input'), true, function (files) {
    renderFileList(mergeList, files, function (i) { mergeStore.remove(i); });
    mergeButton.disabled = files.length < 2;
  });
  mergeButton.disabled = true;

  mergeButton.addEventListener('click', function () {
    var files = mergeStore.get();
    if (!needFiles(files, mergeStatus, 'اختار ملفين PDF على الأقل.')) return;
    if (files.length < 2) return K.setStatus(mergeStatus, 'الدمج محتاج ملفين على الأقل.', true);
    busy(mergeButton, true);
    K.setStatus(mergeStatus, 'بقرأ الملفات…');
    (async function () {
      try {
        var merged = await PDFLib.PDFDocument.create();
        var total = 0;
        for (var i = 0; i < files.length; i++) {
          var bytes = await readBytes(files[i]);
          var src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
          var pages = await merged.copyPages(src, src.getPageIndices());
          pages.forEach(function (page) { merged.addPage(page); });
          total += pages.length;
        }
        var out = await merged.save();
        savePdf(out, 'kalimati-merged.pdf', mergeStatus,
          'اتدمج ' + K.formatAr(files.length) + ' ملفات في ملف واحد فيه ' + K.formatAr(total) + ' صفحة. بدأ التنزيل.');
      } catch (error) {
        K.setStatus(mergeStatus, 'تعذر الدمج: ' + (error && error.message ? error.message : 'ملف غير مقروء') + '. لو الملف محمي بكلمة سر، شيل الحماية الأول.', true);
      } finally {
        busy(mergeButton, false);
      }
    })();
  });

  /* ---------- ٢) تقسيم ---------- */
  var splitStatus = K.byId('split-status');
  var splitButton = K.byId('split-run');
  var splitList = K.byId('split-list');
  var splitMode = K.byId('split-mode');
  var splitRanges = K.byId('split-ranges');
  var splitStore = dropSetup(K.byId('split-drop'), K.byId('split-input'), false, function (files) {
    renderFileList(splitList, files, function (i) { splitStore.remove(i); });
    splitButton.disabled = !files.length;
  });
  splitButton.disabled = true;

  splitMode.addEventListener('change', function () {
    splitRanges.disabled = splitMode.value !== 'ranges';
  });
  splitRanges.disabled = true;

  function parseRanges(text, pageCount) {
    var groups = [];
    String(text).split(/[,،\n]+/).forEach(function (chunk) {
      var part = chunk.trim();
      if (!part) return;
      var m = part.match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if (m) {
        var from = parseInt(m[1], 10);
        var to = parseInt(m[2], 10);
        if (from > to) { var tmp = from; from = to; to = tmp; }
        if (from < 1 || to > pageCount) throw new Error('نطاق خارج عدد الصفحات (' + pageCount + ')');
        var list = [];
        for (var p = from; p <= to; p++) list.push(p);
        groups.push({ label: from + '-' + to, pages: list });
        return;
      }
      var single = parseInt(part, 10);
      if (isNaN(single) || single < 1 || single > pageCount) throw new Error('رقم صفحة غير صالح: ' + part);
      groups.push({ label: String(single), pages: [single] });
    });
    return groups;
  }

  splitButton.addEventListener('click', function () {
    var files = splitStore.get();
    if (!needFiles(files, splitStatus, 'اختار ملف PDF الأول.')) return;
    busy(splitButton, true);
    (async function () {
      try {
        var bytes = await readBytes(files[0]);
        var src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
        var pageCount = src.getPageCount();
        var baseName = files[0].name.replace(/\.pdf$/i, '');
        var mode = splitMode.value;

        if (mode === 'all') {
          if (pageCount === 1) {
            K.setStatus(splitStatus, 'الملف فيه صفحة واحدة، ما فيش حاجة تتقسم.', true);
            return;
          }
          var zip = new JSZip();
          for (var i = 0; i < pageCount; i++) {
            var one = await PDFLib.PDFDocument.create();
            var copied = await one.copyPages(src, [i]);
            one.addPage(copied[0]);
            var outBytes = await one.save();
            zip.file(baseName + '-page-' + (i + 1) + '.pdf', outBytes);
          }
          var blob = await zip.generateAsync({ type: 'blob' });
          saveZip(blob, baseName + '-pages.zip', splitStatus);
          K.setStatus(splitStatus, 'اتقسم الملف لـ ' + K.formatAr(pageCount) + ' صفحة منفصلة داخل ZIP. بدأ التنزيل.');
          return;
        }

        var groups = parseRanges(splitRanges.value, pageCount);
        if (!groups.length) throw new Error('اكتب نطاق صفحات زي 1-3,5');
        if (groups.length === 1) {
          var single = await PDFLib.PDFDocument.create();
          var singlePages = await single.copyPages(src, groups[0].pages.map(function (p) { return p - 1; }));
          singlePages.forEach(function (p) { single.addPage(p); });
          savePdf(await single.save(), baseName + '-' + groups[0].label + '.pdf', splitStatus);
          K.setStatus(splitStatus, 'اتعمل ملف بصفحات ' + groups[0].label + '. بدأ التنزيل.');
          return;
        }
        var zip2 = new JSZip();
        for (var g = 0; g < groups.length; g++) {
          var doc = await PDFLib.PDFDocument.create();
          var pages2 = await doc.copyPages(src, groups[g].pages.map(function (p) { return p - 1; }));
          pages2.forEach(function (p) { doc.addPage(p); });
          zip2.file(baseName + '-' + groups[g].label + '.pdf', await doc.save());
        }
        var blob2 = await zip2.generateAsync({ type: 'blob' });
        saveZip(blob2, baseName + '-split.zip', splitStatus);
        K.setStatus(splitStatus, 'اتعمل ' + K.formatAr(groups.length) + ' ملفات داخل ZIP. بدأ التنزيل.');
      } catch (error) {
        K.setStatus(splitStatus, 'تعذر التقسيم: ' + (error && error.message ? error.message : 'ملف غير مقروء') + '.', true);
      } finally {
        busy(splitButton, false);
      }
    })();
  });

  /* ---------- ٣) ضغط ---------- */
  var cmpStatus = K.byId('cmp-status');
  var cmpButton = K.byId('cmp-run');
  var cmpList = K.byId('cmp-list');
  var cmpLevel = K.byId('cmp-level');
  var cmpResult = K.byId('cmp-result');
  var cmpStore = dropSetup(K.byId('cmp-drop'), K.byId('cmp-input'), false, function (files) {
    renderFileList(cmpList, files, function (i) { cmpStore.remove(i); });
    cmpButton.disabled = !files.length;
  });
  cmpButton.disabled = true;

  var LEVELS = {
    screen: { dpi: 72, quality: 0.45, label: 'أقوى ضغط' },
    balanced: { dpi: 110, quality: 0.6, label: 'متوازن' },
    high: { dpi: 150, quality: 0.75, label: 'جودة أعلى' }
  };

  async function rasterizePdf(bytes, level, onProgress) {
    if (!window.pdfjsLib) throw new Error('مكتبة قراءة PDF لم تتحمل، حدّث الصفحة');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'assets/vendor/pdf.worker.min.js';
    var pdf = await window.pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    var out = await PDFLib.PDFDocument.create();
    for (var i = 1; i <= pdf.numPages; i++) {
      if (onProgress) onProgress(i, pdf.numPages);
      var page = await pdf.getPage(i);
      var viewport = page.getViewport({ scale: level.dpi / 72 });
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: viewport }).promise;
      var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/jpeg', level.quality); });
      var embedded = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      var newPage = out.addPage([viewport.width, viewport.height]);
      newPage.drawImage(embedded, { x: 0, y: 0, width: viewport.width, height: viewport.height });
      page.cleanup();
    }
    return out.save();
  }

  cmpButton.addEventListener('click', function () {
    var files = cmpStore.get();
    if (!needFiles(files, cmpStatus, 'اختار ملف PDF الأول.')) return;
    var levelName = cmpLevel.value;
    var level = LEVELS[levelName] || LEVELS.balanced;
    busy(cmpButton, true, 'بضغط…');
    cmpResult.innerHTML = '';
    (async function () {
      try {
        var file = files[0];
        var bytes = await readBytes(file);
        var before = file.size;
        var candidates = [];
        var notes = [];

        /* (١) إعادة بناء الملف بدون إعادة رسم الصفحات: تحافظ على النص قابلًا للتحديد */
        try {
          var plain = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
          candidates.push({ kind: 'structural', bytes: await plain.save({ useObjectStreams: true }) });
        } catch (structuralError) {
          notes.push('تعذرت إعادة بناء الملف');
        }

        /* (٢) إعادة رسم الصفحات كصور بجودة أقل */
        try {
          candidates.push({
            kind: 'raster:' + levelName,
            bytes: await rasterizePdf(bytes, level, function (i, total) {
              K.setStatus(cmpStatus, 'بضغط الصفحة ' + K.formatAr(i) + ' من ' + K.formatAr(total) + '…');
            })
          });
        } catch (rasterError) {
          notes.push('تعذرت إعادة رسم الصفحات');
        }

        if (!candidates.length) throw new Error('ملف غير مقروء');

        candidates.sort(function (a, b) { return a.bytes.byteLength - b.bytes.byteLength; });
        var best = candidates[0];

        /* (٣) لو المستوى المختار مش كافي، جرّب أقوى ضغط مرة واحدة */
        if (best.bytes.byteLength >= before && levelName !== 'screen') {
          try {
            K.setStatus(cmpStatus, 'بنجرب ضغط أقوى…');
            candidates.push({ kind: 'raster:screen', bytes: await rasterizePdf(bytes, LEVELS.screen, null) });
            candidates.sort(function (a, b) { return a.bytes.byteLength - b.bytes.byteLength; });
            best = candidates[0];
          } catch (strongError) { /* نسيب أفضل نتيجة متاحة */ }
        }

        var after = best.bytes.byteLength;
        var saved = before > 0 ? Math.round((1 - after / before) * 100) : 0;
        var detail = candidates.map(function (c) {
          var name = c.kind === 'structural' ? 'إعادة بناء بدون رسم' : 'إعادة رسم (' + (LEVELS[c.kind.split(':')[1]] || {}).label + ')';
          return name + ': ' + K.formatBytes(c.bytes.byteLength);
        }).join(' · ');

        if (after < before) {
          savePdf(best.bytes, file.name.replace(/\.pdf$/i, '') + '-compressed.pdf', cmpStatus,
            'خلص الضغط. الملف بقى ' + K.formatBytes(after) + ' بدل ' + K.formatBytes(before) + '.');
          cmpResult.innerHTML = '<div class="notice green"><div><strong>النتيجة:</strong> قبل ' + K.formatBytes(before) +
            ' ← بعد ' + K.formatBytes(after) + ' (وفرت ' + K.formatAr(Math.max(0, saved)) + '٪). ' + detail + '.</div></div>' +
            (best.kind === 'structural'
              ? '<p class="mini-note">النسخة اللي نزلت حافظت على النص قابلًا للتحديد والبحث، لأنها إعادة بناء للملف من غير إعادة رسم الصفحات.</p>'
              : '<p class="mini-note">النسخة اللي نزلت اتعملت بإعادة رسم الصفحات كصور، فالنص جواها مش هيفضل قابل للتحديد أو البحث. الملف الأصلي عندك ما اتغيّرش.</p>');
        } else {
          K.setStatus(cmpStatus, 'الملف الأصلي أصغر، ما فيش نسخة أوفر.', true);
          cmpResult.innerHTML = '<div class="notice warn"><div><strong>مفيش توفير:</strong> الملف الأصلي ' + K.formatBytes(before) +
            '، وأصغر نسخة قدرت أعملها ' + K.formatBytes(after) + '. ' + detail +
            '. الملف الأصلي محسّن أصلًا، فمش هنزّل نسخة أكبر منه.</div></div>';
        }
      } catch (error) {
        K.setStatus(cmpStatus, 'تعذر الضغط: ' + (error && error.message ? error.message : 'ملف غير مقروء') + '. لو الملف محمي بكلمة سر، شيل الحماية الأول.', true);
      } finally {
        busy(cmpButton, false);
      }
    })();
  });

  /* ---------- ٤) صور إلى PDF ---------- */
  var imgStatus = K.byId('img-status');
  var imgButton = K.byId('img2pdf-run');
  var imgList = K.byId('img-list');
  var imgPage = K.byId('img-page');
  var imgMargin = K.byId('img-margin');
  var imgStore = (function () {
    var files = [];
    var drop = K.byId('img-drop');
    var input = K.byId('img-input');
    function sync() {
      imgList.innerHTML = '';
      files.forEach(function (file, index) {
        var li = document.createElement('li');
        li.innerHTML = '<span class="fl-name">' + K.formatAr(index + 1) + '. ' + K.escapeHtml(file.name) + '</span>' +
          '<span class="fl-size">' + K.formatBytes(file.size) + '</span>';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fl-x';
        btn.textContent = '×';
        btn.setAttribute('aria-label', 'إزالة ' + file.name);
        btn.addEventListener('click', function () { files.splice(index, 1); sync(); });
        li.appendChild(btn);
        imgList.appendChild(li);
      });
      imgButton.disabled = !files.length;
    }
    function add(list) {
      var images = Array.prototype.slice.call(list).filter(function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name); });
      files = files.concat(images);
      sync();
    }
    drop.addEventListener('click', function () { input.click(); });
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('over'); add(e.dataTransfer.files); });
    input.addEventListener('change', function () { add(input.files); input.value = ''; });
    return { get: function () { return files; }, reset: function () { files = []; sync(); } };
  })();
  imgButton.disabled = true;

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { resolve({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('صورة غير مقروءة: ' + file.name)); };
      img.src = url;
    });
  }

  async function embedImage(doc, file) {
    var isPng = /png$/i.test(file.type) || /\.png$/i.test(file.name);
    var bytes = await readBytes(file);
    if (isPng) return doc.embedPng(bytes);
    if (/jpe?g$/i.test(file.type) || /\.jpe?g$/i.test(file.name)) return doc.embedJpg(bytes);
    var loaded = await loadImage(file);
    var canvas = document.createElement('canvas');
    canvas.width = loaded.img.naturalWidth;
    canvas.height = loaded.img.naturalHeight;
    canvas.getContext('2d').drawImage(loaded.img, 0, 0);
    var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/jpeg', 0.9); });
    URL.revokeObjectURL(loaded.url);
    return doc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
  }

  imgButton.addEventListener('click', function () {
    var files = imgStore.get();
    if (!needFiles(files, imgStatus, 'اختار صورة واحدة على الأقل.')) return;
    busy(imgButton, true);
    (async function () {
      try {
        var doc = await PDFLib.PDFDocument.create();
        var margin = Math.max(0, Math.min(72, parseInt(imgMargin.value, 10) || 0));
        var mode = imgPage.value;
        for (var i = 0; i < files.length; i++) {
          K.setStatus(imgStatus, 'بضيف الصورة ' + K.formatAr(i + 1) + ' من ' + K.formatAr(files.length) + '…');
          var embedded = await embedImage(doc, files[i]);
          if (mode === 'fit') {
            var w = embedded.width + margin * 2;
            var h = embedded.height + margin * 2;
            var page = doc.addPage([w, h]);
            page.drawImage(embedded, { x: margin, y: margin, width: embedded.width, height: embedded.height });
          } else {
            var size = mode === 'letter' ? LETTER : A4;
            var p2 = doc.addPage(size);
            var maxW = size[0] - margin * 2;
            var maxH = size[1] - margin * 2;
            var ratio = Math.min(maxW / embedded.width, maxH / embedded.height);
            var drawW = embedded.width * ratio;
            var drawH = embedded.height * ratio;
            p2.drawImage(embedded, {
              x: (size[0] - drawW) / 2,
              y: (size[1] - drawH) / 2,
              width: drawW,
              height: drawH
            });
          }
        }
        var out = await doc.save();
        savePdf(out, 'kalimati-images.pdf', imgStatus,
          'اتعمل ملف PDF فيه ' + K.formatAr(files.length) + ' صفحة. بدأ التنزيل.');
      } catch (error) {
        K.setStatus(imgStatus, 'تعذر إنشاء الملف: ' + (error && error.message ? error.message : 'صورة غير مقروءة') + '.', true);
      } finally {
        busy(imgButton, false);
      }
    })();
  });

  /* ---------- ٥) إضافة صورة داخل PDF ---------- */
  var addStatus = K.byId('add-status');
  var addButton = K.byId('addimg-run');
  var addPdfInput = K.byId('add-pdf');
  var addImgInput = K.byId('add-img');
  var addPdfName = K.byId('add-pdf-name');
  var addImgName = K.byId('add-img-name');
  var addPageInput = K.byId('add-page');
  var addPos = K.byId('add-pos');
  var addScale = K.byId('add-scale');
  var addMargin = K.byId('add-margin');
  var pickedPdf = null;
  var pickedImg = null;

  var addDrop = K.byId('add-drop');
  if (addDrop) addDrop.addEventListener('click', function () { addPdfInput.click(); });
  var addImgDrop = K.byId('add-img-drop');
  if (addImgDrop) addImgDrop.addEventListener('click', function () { addImgInput.click(); });

  addPdfInput.addEventListener('change', function () {
    pickedPdf = addPdfInput.files[0] || null;
    addPdfName.textContent = pickedPdf ? pickedPdf.name + ' (' + K.formatBytes(pickedPdf.size) + ')' : 'ما فيش ملف مختار';
  });
  addImgInput.addEventListener('change', function () {
    pickedImg = addImgInput.files[0] || null;
    addImgName.textContent = pickedImg ? pickedImg.name + ' (' + K.formatBytes(pickedImg.size) + ')' : 'ما فيش صورة مختارة';
  });

  function placeOnGrid(pos, pageW, pageH, w, h, margin) {
    var x = margin;
    var y = margin;
    if (pos === 'tc' || pos === 'mc' || pos === 'bc') x = (pageW - w) / 2;
    if (pos === 'tr' || pos === 'mr' || pos === 'br') x = pageW - w - margin;
    if (pos === 'ml' || pos === 'mc' || pos === 'mr') y = (pageH - h) / 2;
    if (pos === 'tl' || pos === 'tc' || pos === 'tr') y = pageH - h - margin;
    return { x: x, y: y };
  }

  addButton.addEventListener('click', function () {
    if (!pickedPdf) return K.setStatus(addStatus, 'اختار ملف PDF الأول.', true);
    if (!pickedImg) return K.setStatus(addStatus, 'اختار الصورة اللي هتتضاف.', true);
    busy(addButton, true);
    (async function () {
      try {
        K.setStatus(addStatus, 'بنقرأ الملف…');
        var pdfBytes = await readBytes(pickedPdf);
        var doc = await PDFLib.PDFDocument.load(pdfBytes, { ignoreEncryption: true });
        var pageCount = doc.getPageCount();
        var pageNumber = parseInt(addPageInput.value, 10) || 1;
        if (pageNumber < 1 || pageNumber > pageCount) {
          throw new Error('الملف فيه ' + pageCount + ' صفحة، اختار رقم بين 1 و' + pageCount);
        }
        var page = doc.getPage(pageNumber - 1);
        var size = page.getSize();
        var embedded = await embedImage(doc, pickedImg);
        var scalePercent = Math.max(5, Math.min(100, parseInt(addScale.value, 10) || 40));
        var margin = Math.max(0, Math.min(200, parseInt(addMargin.value, 10) || 24));
        var targetW = size.width * (scalePercent / 100);
        var targetH = embedded.height * (targetW / embedded.width);
        var maxH = size.height - margin * 2;
        if (targetH > maxH) {
          targetH = maxH;
          targetW = embedded.width * (targetH / embedded.height);
        }
        var xy = placeOnGrid(addPos.value, size.width, size.height, targetW, targetH, margin);
        page.drawImage(embedded, { x: xy.x, y: xy.y, width: targetW, height: targetH });
        var out = await doc.save();
        savePdf(out, pickedPdf.name.replace(/\.pdf$/i, '') + '-with-image.pdf', addStatus,
          'اتضافت الصورة في صفحة ' + K.formatAr(pageNumber) + '. بدأ التنزيل.');
      } catch (error) {
        K.setStatus(addStatus, 'تعذر إضافة الصورة: ' + (error && error.message ? error.message : 'ملف غير مقروء') + '.', true);
      } finally {
        busy(addButton, false);
      }
    })();
  });

  /* ---------- التبويبات ---------- */
  var tabs = Array.prototype.slice.call(root.querySelectorAll('.tabs button'));
  var panes = Array.prototype.slice.call(root.querySelectorAll('.tabpane'));
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      tabs.forEach(function (t) { t.setAttribute('aria-selected', t === tab ? 'true' : 'false'); });
      panes.forEach(function (pane) {
        pane.hidden = pane.id !== tab.getAttribute('data-pane');
      });
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', '#' + tab.getAttribute('data-pane'));
      }
    });
  });
  var initial = (window.location.hash || '').replace('#', '');
  var initialTab = tabs.filter(function (t) { return t.getAttribute('data-pane') === initial; })[0];
  if (initialTab) initialTab.click();
})();
