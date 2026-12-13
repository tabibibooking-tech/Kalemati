/* كلماتي — تنظيف النص الملصوق من أدوات الذكاء الاصطناعي */
(function () {
  'use strict';

  var input = K.byId('clean-input');
  if (!input) return;
  var output = K.byId('clean-output');
  var statusEl = K.byId('clean-status');
  var reportEl = K.byId('clean-report');

  var optInvisible = K.byId('opt-invisible');
  var optSpaces = K.byId('opt-spaces');
  var optMarkdown = K.byId('opt-markdown');
  var optBullets = K.byId('opt-bullets');
  var optBlank = K.byId('opt-blank');

  var INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD\u180E\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

  function countMatches(re) {
    var m = re.global ? (re.lastIndex = 0, arguments[1].match(re)) : null;
    return m ? m.length : 0;
  }

  function clean(value) {
    var text = value;
    var report = [];
    var n;

    if (optInvisible.checked) {
      n = (text.match(INVISIBLE) || []).length;
      text = text.replace(INVISIBLE, '');
      report.push({ label: 'أحرف خفية ومحارف تحكم', count: n });
    }

    if (optMarkdown.checked) {
      var md = 0;
      text = text.replace(/```[a-zA-Z0-9+#-]*\n?/g, function () { md++; return ''; });
      text = text.replace(/`([^`\n]+)`/g, function (_, inner) { md++; return inner; });
      text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, function (_, alt) { md++; return alt; });
      text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, function (_, label) { md++; return label; });
      text = text.replace(/(\*\*\*|___)(.+?)\1/g, function (_, __, inner) { md++; return inner; });
      text = text.replace(/(\*\*|__)(.+?)\1/g, function (_, __, inner) { md++; return inner; });
      text = text.replace(/(^|[\s(])([*_])([^\s*_][^*_]*?)\2(?=[\s).,!?،؛:]|$)/g, function (_, pre, __, inner) { md++; return pre + inner; });
      text = text.replace(/~~(.+?)~~/g, function (_, inner) { md++; return inner; });
      text = text.replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, function () { md++; return ''; });
      text = text.replace(/^[ \t]{0,3}>[ \t]?/gm, function () { md++; return ''; });
      text = text.replace(/^[ \t]{0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/gm, function () { md++; return ''; });
      text = text.replace(/^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(\|[ \t]*:?-{3,}:?[ \t]*)+\|?[ \t]*$/gm, function () { md++; return ''; });
      report.push({ label: 'علامات ماركداون', count: md });
    }

    if (optBullets.checked) {
      n = 0;
      text = text.replace(/^[ \t]*[-–—•·*+▪◦][ \t]+/gm, function () { n++; return ''; });
      text = text.replace(/^[ \t]*[0-9\u0660-\u0669]{1,3}[.)][ \t]+/gm, function () { n++; return ''; });
      report.push({ label: 'رموز قوائم في أول السطر', count: n });
    }

    if (optSpaces.checked) {
      var sp = 0;
      text = text.replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, function () { sp++; return ' '; });
      text = text.replace(/\t/g, function () { sp++; return ' '; });
      text = text.replace(/ {2,}/g, function () { sp++; return ' '; });
      text = text.replace(/[ \t]+$/gm, function () { sp++; return ''; });
      text = text.replace(/ +([،؛:,.!?؟)»])/g, function (_, p) { sp++; return p; });
      report.push({ label: 'مسافات زائدة', count: sp });
    }

    if (optBlank.checked) {
      n = 0;
      text = text.replace(/[ \t]+\n/g, '\n');
      text = text.replace(/\n{3,}/g, function () { n++; return '\n\n'; });
      text = text.replace(/^\s+|\s+$/g, '');
      report.push({ label: 'أسطر فارغة متكررة', count: n });
    }

    return { text: text, report: report };
  }

  function run() {
    var value = input.value;
    if (!value) {
      output.textContent = '';
      reportEl.innerHTML = '<span class="out-empty">الناتج يظهر هنا بعد التنظيف.</span>';
      return;
    }
    var result = clean(value);
    output.textContent = result.text;
    var rows = result.report.map(function (item) {
      return '<li><span>' + K.escapeHtml(item.label) + '</span><span class="fl-size">' + K.formatAr(item.count) + '</span></li>';
    }).join('');
    var total = result.report.reduce(function (sum, item) { return sum + item.count; }, 0);
    reportEl.innerHTML = '<ul class="file-list">' + rows + '</ul>' +
      '<p class="mini-note">إجمالي التغييرات: ' + K.formatAr(total) + ' — النص الأصلي ما اتغيّرش، والتغييرات بتحصل على النسخة اللي بتشوفها.</p>';
  }

  input.addEventListener('input', run);
  [optInvisible, optSpaces, optMarkdown, optBullets, optBlank].forEach(function (el) {
    el.addEventListener('change', run);
  });

  K.byId('clean-run').addEventListener('click', function () {
    if (!input.value.trim()) return K.setStatus(statusEl, 'الصق النص الأول.', true);
    run();
    K.setStatus(statusEl, 'اتنظف النص، شوف الناتج تحت.');
  });

  K.byId('clean-copy').addEventListener('click', function () {
    if (!output.textContent) return K.setStatus(statusEl, 'ما فيش ناتج لنسخه.', true);
    K.copyText(output.textContent).then(function () {
      K.setStatus(statusEl, 'اتنسخ النص النظيف.');
    }).catch(function () {
      K.setStatus(statusEl, 'تعذر النسخ. حدّد النص وانسخه يدويًا.', true);
    });
  });

  K.byId('clean-download').addEventListener('click', function () {
    if (!output.textContent) return K.setStatus(statusEl, 'ما فيش ناتج ننزّله.', true);
    K.downloadText(output.textContent, 'kalimati-clean.txt');
    K.setStatus(statusEl, 'بدأ تنزيل الملف.');
  });

  K.byId('clean-swap').addEventListener('click', function () {
    if (!output.textContent) return K.setStatus(statusEl, 'ما فيش ناتج نرجّعه.', true);
    input.value = output.textContent;
    run();
    input.focus();
    K.setStatus(statusEl, 'الناتج رجع لمساحة النص.');
  });

  K.byId('clean-sample').addEventListener('click', function () {
    input.value = '## عنوان من أداة ذكاء اصطناعي\n\n**ملاحظة مهمة:** ده نص فيه علامات ماركداون و\u200bأحرف خفية.\n\n- النقطة الأولى\n- النقطة الثانية\n\n\n\n> اقتباس من رد الشاتbot\n\nاتفضل [الرابط ده](https://example.com) للمزيد — وشكرًا.';
    run();
    input.focus();
    K.setStatus(statusEl, 'مثال فيه مشاكل شائعة جاهز.');
  });

  K.byId('clean-clear').addEventListener('click', function () {
    input.value = '';
    run();
    input.focus();
  });

  run();
})();
