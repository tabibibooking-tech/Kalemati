/* كلماتي — مقارنة التشابه بين نصين (محليًا في المتصفح) */
(function () {
  'use strict';

  var a = K.byId('sim-a');
  if (!a) return;
  var b = K.byId('sim-b');
  var statusEl = K.byId('sim-status');
  var scoreEl = K.byId('sim-score');
  var meterEl = K.byId('sim-meter');
  var summaryEl = K.byId('sim-summary');
  var outA = K.byId('sim-out-a');
  var outB = K.byId('sim-out-b');

  var STOPWORDS = ('من في على إلى عن أن إن كان كانت يكون تكون هذا هذه ذلك تلك التي الذي الذين اللاتي هو هي هم هن أنا نحن أنت أنتم مع أو ثم قد لا ما لم لن كل بعض بعد قبل بين حتى لكن كما عند منذ غير سوف له لها به بها هم كانوا وهو وهي وفي وعلى وإلى وعن وأن وإن هناك أيضا أيضاً حيث إذا كانوا يكونوا ولا وما فهو فهي كي لكي أي أيها يا').split(/\s+/);
  var STOP = Object.create(null);
  STOPWORDS.forEach(function (w) { STOP[w] = true; });

  function normalize(value) {
    return String(value)
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .toLowerCase();
  }

  function tokensOf(sentence) {
    var cleaned = normalize(sentence).replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (!cleaned) return [];
    return cleaned.split(' ').filter(function (w) { return w.length > 1 && !STOP[w]; });
  }

  function splitSentences(text) {
    var pieces = String(text)
      .replace(/\r/g, '')
      .split(/(?<=[.!؟?…])\s+|\n+/);
    var out = [];
    pieces.forEach(function (p) {
      var t = p.trim();
      if (t && /[\p{L}\p{N}]/u.test(t)) out.push(t);
    });
    return out;
  }

  function setOf(list) {
    var set = Object.create(null);
    list.forEach(function (w) { set[w] = true; });
    return set;
  }

  function jaccard(setA, setB) {
    var keysA = Object.keys(setA);
    if (!keysA.length) return 0;
    var inter = 0;
    keysA.forEach(function (k) { if (setB[k]) inter++; });
    var union = keysA.length + Object.keys(setB).length - inter;
    return union === 0 ? 0 : inter / union;
  }

  function highlight(list, matchedIndexes, cssClass) {
    return list.map(function (sentence, i) {
      var safe = K.escapeHtml(sentence);
      return matchedIndexes[i] ? '<mark class="' + cssClass + '">' + safe + '</mark>' : safe;
    }).join(' ');
  }

  function run() {
    var textA = a.value;
    var textB = b.value;
    if (!textA.trim() || !textB.trim()) {
      scoreEl.textContent = '—';
      meterEl.style.width = '0%';
      summaryEl.textContent = 'اكتب النصين الأول وبعدين اضغط «قارن النصين».';
      outA.innerHTML = '<span class="out-empty">النص الأول يظهر هنا.</span>';
      outB.innerHTML = '<span class="out-empty">النص الثاني يظهر هنا.</span>';
      return;
    }

    var sentencesA = splitSentences(textA);
    var sentencesB = splitSentences(textB);
    var setsA = sentencesA.map(function (s) { return setOf(tokensOf(s)); });
    var setsB = sentencesB.map(function (s) { return setOf(tokensOf(s)); });

    var usedB = Object.create(null);
    var matchedA = [];
    var matchedB = [];
    var pairs = [];

    for (var i = 0; i < sentencesA.length; i++) {
      if (!Object.keys(setsA[i]).length) continue;
      var bestJ = 0;
      var bestIdx = -1;
      for (var j = 0; j < sentencesB.length; j++) {
        if (usedB[j]) continue;
        var score = jaccard(setsA[i], setsB[j]);
        if (score > bestJ) { bestJ = score; bestIdx = j; }
      }
      if (bestIdx >= 0 && bestJ >= 0.5) {
        matchedA[i] = true;
        matchedB[bestIdx] = true;
        usedB[bestIdx] = true;
        pairs.push(bestJ);
      }
    }

    var allA = setOf(tokensOf(textA));
    var allB = setOf(tokensOf(textB));
    var keysA = Object.keys(allA);
    var inter = 0;
    keysA.forEach(function (k) { if (allB[k]) inter++; });
    var union = keysA.length + Object.keys(allB).length - inter;
    var percent = union ? Math.round((inter / union) * 100) : 0;

    scoreEl.textContent = K.formatAr(percent) + '٪';
    meterEl.style.width = percent + '%';

    var matchedCount = pairs.length;
    var avgMatch = matchedCount ? Math.round((pairs.reduce(function (s, v) { return s + v; }, 0) / matchedCount) * 100) : 0;
    summaryEl.textContent = 'جمل النص الأول: ' + K.formatAr(sentencesA.length) +
      ' · جمل النص الثاني: ' + K.formatAr(sentencesB.length) +
      ' · جمل متطابقة: ' + K.formatAr(matchedCount) +
      ' · متوسط تطابق الجمل المتطابقة: ' + K.formatAr(avgMatch) + '٪' +
      ' · كلمات مشتركة: ' + K.formatAr(inter) + ' من ' + K.formatAr(union) + '.';

    outA.innerHTML = highlight(sentencesA, matchedA, 'a') || '<span class="out-empty">ما فيش جمل واضحة.</span>';
    outB.innerHTML = highlight(sentencesB, matchedB, 'b') || '<span class="out-empty">ما فيش جمل واضحة.</span>';
  }

  K.byId('sim-run').addEventListener('click', function () {
    if (!a.value.trim() || !b.value.trim()) return K.setStatus(statusEl, 'محتاج نصين عشان أقارن.', true);
    run();
    K.setStatus(statusEl, 'خلصت المقارنة، النتيجة فوق.');
  });

  K.byId('sim-clear').addEventListener('click', function () {
    a.value = '';
    b.value = '';
    run();
    a.focus();
  });

  K.byId('sim-sample').addEventListener('click', function () {
    a.value = 'الكلمات الواضحة بتوصل الفكرة ببساطة. القارئ بيحب النص القصير المباشر. الكتابة الجيدة بتبدأ بجملة واحدة مفهومة.';
    b.value = 'الكلمات الواضحة توصل الفكرة ببساطة. القارئ يحب النص القصير والمباشر. الكتابة الجيدة تبدأ بجملة واحدة مفهومة. النص العربي محتاج مراجعة قبل النشر.';
    run();
    K.setStatus(statusEl, 'مثال جاهز: النصين متشابهين في المعنى والصياغة.');
  });

  run();
})();
