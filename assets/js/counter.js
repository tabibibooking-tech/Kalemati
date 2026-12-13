/* كلماتي — عدّاد الكلمات والحروف للعربية */
(function () {
  'use strict';

  var input = K.byId('text-input');
  if (!input) return;

  var wordCountEl = K.byId('word-count');
  var charCountEl = K.byId('char-count');
  var noSpaceEl = K.byId('char-no-space-count');
  var paragraphEl = K.byId('paragraph-count');
  var readingEl = K.byId('reading-time');
  var editorCountEl = K.byId('editor-word-count');
  var statusEl = K.byId('status-message');
  var extraSentences = K.byId('sentence-count');
  var extraLines = K.byId('line-count');
  var extraUnique = K.byId('unique-count');

  function updateStats() {
    var value = input.value;
    var words = K.countWords(value);
    var characters = K.countGraphemes(value);
    var charactersWithoutWhitespace = K.countGraphemes(value.replace(/\s/gu, ''));
    var paragraphs = K.countParagraphs(value);
    var sentences = K.countSentences(value);
    var lines = value ? value.split('\n').length : 0;
    var unique = 0;
    if (words) {
      var seen = Object.create(null);
      var tokens = value.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu) || [];
      for (var i = 0; i < tokens.length; i++) {
        var key = tokens[i].replace(/[\u064B-\u065F\u0670]/g, '');
        seen[key] = true;
      }
      unique = Object.keys(seen).length;
    }
    var minutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));

    wordCountEl.textContent = K.formatAr(words);
    charCountEl.textContent = K.formatAr(characters);
    noSpaceEl.textContent = K.formatAr(charactersWithoutWhitespace);
    paragraphEl.textContent = K.formatAr(paragraphs);
    readingEl.textContent = K.formatAr(minutes) + ' ' + (minutes === 1 ? 'دقيقة' : 'دقائق');
    editorCountEl.textContent = K.formatAr(words) + ' ' + (words === 1 ? 'كلمة' : 'كلمات');
    if (extraSentences) extraSentences.textContent = K.formatAr(sentences);
    if (extraLines) extraLines.textContent = K.formatAr(lines);
    if (extraUnique) extraUnique.textContent = K.formatAr(unique);
  }

  function normalizeText(value) {
    return value
      .replace(/\u00a0/gu, ' ')
      .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/gu, '')
      .split('\n')
      .map(function (line) { return line.replace(/[\t ]+/gu, ' ').trim(); })
      .join('\n')
      .replace(/\n{3,}/gu, '\n\n')
      .trim();
  }

  input.addEventListener('input', updateStats);

  var formatButton = K.byId('format-button');
  if (formatButton) formatButton.addEventListener('click', function () {
    if (!input.value.trim()) return K.setStatus(statusEl, 'اكتب أو الصق نصًا أولًا.', true);
    input.value = normalizeText(input.value);
    updateStats();
    input.focus();
    K.setStatus(statusEl, 'اتنظفت المسافات والأسطر الزائدة.');
  });

  var copyButton = K.byId('copy-button');
  if (copyButton) copyButton.addEventListener('click', function () {
    if (!input.value) return K.setStatus(statusEl, 'ما فيش نص لنسخه.', true);
    K.copyText(input.value).then(function () {
      K.setStatus(statusEl, 'اتنسخ النص للحافظة.');
    }).catch(function () {
      K.setStatus(statusEl, 'تعذر النسخ. حدّد النص وانسخه يدويًا.', true);
    });
  });

  var pasteButton = K.byId('paste-button');
  if (pasteButton) pasteButton.addEventListener('click', function () {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      return K.setStatus(statusEl, 'المتصفح ما سمحش باللصق. الصق النص داخل المساحة مباشرة.', true);
    }
    navigator.clipboard.readText().then(function (value) {
      if (!value) return K.setStatus(statusEl, 'الحافظة فاضية.', true);
      input.value = value;
      updateStats();
      input.focus();
      K.setStatus(statusEl, 'اتلصق النص من الحافظة.');
    }).catch(function () {
      K.setStatus(statusEl, 'المتصفح ما سمحش باللصق. الصق النص داخل المساحة مباشرة.', true);
    });
  });

  var sampleButton = K.byId('sample-button');
  if (sampleButton) sampleButton.addEventListener('click', function () {
    input.value = 'الكلمات الواضحة بتوصل الفكرة ببساطة.\n\nاكتب نصك أو الصقه هنا، وشوف عدد الكلمات والحروف والفقرات في لحظتها. وكل ده بيحصل على جهازك، من غير حساب أو رفع للنص.';
    updateStats();
    input.focus();
    K.setStatus(statusEl, 'ظهر لك مثال تقدر تعدّله أو تمسحه.');
  });

  var clearButton = K.byId('clear-button');
  if (clearButton) clearButton.addEventListener('click', function () {
    input.value = '';
    updateStats();
    input.focus();
    K.setStatus(statusEl, 'اتمسح النص.');
  });

  var downloadButton = K.byId('download-button');
  if (downloadButton) downloadButton.addEventListener('click', function () {
    if (!input.value) return K.setStatus(statusEl, 'اكتب نصًا أولًا عشان تنزّله.', true);
    K.downloadText(input.value, 'kalimati-text.txt');
    K.setStatus(statusEl, 'بدأ تنزيل ملف النص.');
  });

  updateStats();
})();
