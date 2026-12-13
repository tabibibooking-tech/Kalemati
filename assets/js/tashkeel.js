/* كلماتي — إزالة التشكيل (التطويل والحركات) من النص العربي */
(function () {
  'use strict';

  var input = K.byId('tash-input');
  if (!input) return;
  var output = K.byId('tash-output');
  var statusEl = K.byId('tash-status');
  var statsEl = K.byId('tash-stats');

  var HARAKAT = /[\u064B-\u065F\u0670\u0653-\u0655]/g;
  var QURANIC = /[\u0610-\u061A\u06D6-\u06DC\u06DF-\u06E4\u06E7-\u06E8\u06EA-\u06ED\u08D3-\u08E1\u08E3-\u08FF]/g;
  var TATWEEL = /\u0640/g;

  var optHarakat = K.byId('opt-harakat');
  var optQuran = K.byId('opt-quran');
  var optTatweel = K.byId('opt-tatweel');

  function clean(value) {
    var removed = 0;
    var out = value;
    if (optHarakat.checked) {
      out = out.replace(HARAKAT, function () { removed++; return ''; });
    }
    if (optQuran.checked) {
      out = out.replace(QURANIC, function () { removed++; return ''; });
    }
    if (optTatweel.checked) {
      out = out.replace(TATWEEL, function () { removed++; return ''; });
    }
    return { text: out, removed: removed };
  }

  function run() {
    var value = input.value;
    if (!value) {
      output.textContent = '';
      statsEl.textContent = '';
      return;
    }
    var result = clean(value);
    output.textContent = result.text;
    var before = Array.from(value).length;
    var after = Array.from(result.text).length;
    statsEl.textContent = 'اتشال ' + K.formatAr(result.removed) + ' علامة، والنص بقى ' +
      K.formatAr(after) + ' حرف بدل ' + K.formatAr(before) + '.';
  }

  input.addEventListener('input', run);
  [optHarakat, optQuran, optTatweel].forEach(function (el) { el.addEventListener('change', run); });

  K.byId('tash-run').addEventListener('click', function () {
    if (!input.value.trim()) return K.setStatus(statusEl, 'الصق نصًا فيه تشكيل الأول.', true);
    run();
    K.setStatus(statusEl, 'اتشال التشكيل من النص كله.');
  });

  K.byId('tash-copy').addEventListener('click', function () {
    if (!output.textContent) return K.setStatus(statusEl, 'ما فيش نص ناتج لنسخه.', true);
    K.copyText(output.textContent).then(function () {
      K.setStatus(statusEl, 'اتنسخ النص بدون تشكيل.');
    }).catch(function () {
      K.setStatus(statusEl, 'تعذر النسخ. حدّد النص وانسخه يدويًا.', true);
    });
  });

  K.byId('tash-swap').addEventListener('click', function () {
    if (!output.textContent) return K.setStatus(statusEl, 'ما فيش ناتج نرجّعه للمساحة.', true);
    input.value = output.textContent;
    run();
    input.focus();
    K.setStatus(statusEl, 'الناتج رجع لمساحة النص.');
  });

  K.byId('tash-download').addEventListener('click', function () {
    if (!output.textContent) return K.setStatus(statusEl, 'ما فيش ناتج ننزّله.', true);
    K.downloadText(output.textContent, 'kalimati-bidoon-tashkeel.txt');
    K.setStatus(statusEl, 'بدأ تنزيل الملف.');
  });

  K.byId('tash-sample').addEventListener('click', function () {
    input.value = 'الْعَرَبِيَّةُ لُغَةٌ جَمِيلَةٌ، وَالتَّشْكِيلُ يُوَضِّحُ نُطْقَ الْكَلِمَاتِ.\nكَتَبَ مُحَمَّدٌ رِسَالَةً إِلَى صَدِيقِهِ فِي الْقَاهِرَةِ.';
    run();
    input.focus();
    K.setStatus(statusEl, 'مثال مشكول جاهز للتجربة.');
  });

  K.byId('tash-clear').addEventListener('click', function () {
    input.value = '';
    run();
    input.focus();
  });

  run();
})();
