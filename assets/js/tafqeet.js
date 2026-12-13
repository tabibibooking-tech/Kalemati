/* كلماتي — تحويل الأرقام إلى كلمات عربية (تفقيط) */
(function () {
  'use strict';

  var input = K.byId('taf-input');
  if (!input) return;
  var outEl = K.byId('taf-output');
  var digitsEl = K.byId('taf-digits');
  var statusEl = K.byId('taf-status');
  var currencySel = K.byId('taf-currency');
  var chequeBox = K.byId('taf-cheque');

  var ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
  var ONES_F = ['', 'إحدى', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثمان', 'تسع'];
  var TEENS = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  var TEENS_F = ['عشر', 'إحدى عشرة', 'اثنتا عشرة', 'ثلاث عشرة', 'أربع عشرة', 'خمس عشرة', 'ست عشرة', 'سبع عشرة', 'ثماني عشرة', 'تسع عشرة'];
  var TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  var HUNDREDS = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة'];

  var SCALES = [
    { one: 'تريليون', dual: 'تريليونان', plural: 'تريليونات', acc: 'تريليونًا' },
    { one: 'مليار', dual: 'ملياران', plural: 'مليارات', acc: 'مليارًا' },
    { one: 'مليون', dual: 'مليونان', plural: 'ملايين', acc: 'مليونًا' },
    { one: 'ألف', dual: 'ألفان', plural: 'آلاف', acc: 'ألفًا' }
  ];

  var CURRENCIES = {
    EGP: {
      main: { one: 'جنيه مصري واحد', dual: 'جنيهان مصريان', plural: 'جنيهات مصرية', acc: 'جنيهًا مصريًا', plain: 'جنيه مصري' },
      sub: { one: 'قرش واحد', dual: 'قرشان', plural: 'قروش', acc: 'قرشًا', plain: 'قرش' },
      subName: 'قرش',
      subFeminine: false
    },
    SAR: {
      main: { one: 'ريال سعودي واحد', dual: 'ريالان سعوديان', plural: 'ريالات سعودية', acc: 'ريالًا سعوديًا', plain: 'ريال سعودي' },
      sub: { one: 'هللة واحدة', dual: 'هللتان', plural: 'هللات', acc: 'هللة', plain: 'هللة' },
      subName: 'هللة',
      subFeminine: true
    }
  };

  function twoDigit(n, feminine) {
    if (n === 0) return '';
    if (n < 10) return feminine ? ONES_F[n] : ONES[n];
    if (n === 10) return feminine ? 'عشر' : 'عشرة';
    if (n < 20) return feminine ? TEENS_F[n - 10] : TEENS[n - 10];
    var t = Math.floor(n / 10);
    var u = n % 10;
    if (u === 0) return TENS[t];
    return (feminine ? ONES_F[u] : ONES[u]) + ' و' + TENS[t];
  }

  function threeDigit(n, feminine) {
    var h = Math.floor(n / 100);
    var rest = n % 100;
    var parts = [];
    if (h) parts.push(HUNDREDS[h]);
    if (rest) parts.push(twoDigit(rest, feminine));
    return parts.join(' و');
  }

  function intToWords(value, feminine, useAccusative) {
    if (value === 0) return 'صفر';
    var groups = [];
    var n = value;
    while (n > 0) {
      groups.push(n % 1000);
      n = Math.floor(n / 1000);
    }
    if (groups.length > 5) return '';
    var parts = [];
    for (var i = groups.length - 1; i >= 0; i--) {
      var g = groups[i];
      if (!g) continue;
      if (i === 0) {
        parts.push(threeDigit(g, !!feminine));
        continue;
      }
      var scale = SCALES[SCALES.length - i];
      if (!scale) return '';
      var last2 = g % 100;
      if (g === 1) parts.push(scale.one);
      else if (g === 2) parts.push(scale.dual);
      else if (g === 200) parts.push('مئتا ' + scale.one);
      else if (last2 >= 3 && last2 <= 10) parts.push(threeDigit(g, false) + ' ' + scale.plural);
      else if (last2 >= 11 && last2 <= 99) parts.push(threeDigit(g, false) + ' ' + (useAccusative === false ? scale.one : scale.acc));
      else parts.push(threeDigit(g, false) + ' ' + scale.one);
    }
    return parts.join(' و');
  }

  function unitPhrase(value, forms, feminine) {
    if (value === 1) return forms.one;
    if (value === 2) return forms.dual;
    var last2 = value % 100;
    var words = intToWords(value, feminine, false);
    if (last2 >= 3 && last2 <= 10) return words + ' ' + forms.plural;
    if (last2 >= 11 && last2 <= 99) return words + ' ' + forms.acc;
    return words + ' ' + forms.plain;
  }

  function parseAmount(raw) {
    var text = K.toLatinDigits(String(raw)).replace(/[,\u066C\u060C\s]/g, '').replace(/٫/g, '.').replace(/[^\d.]/g, '');
    if (!text) return null;
    var parts = text.split('.');
    var intPart = parts[0] || '0';
    var decPart = (parts[1] || '').slice(0, 2);
    if (decPart.length === 1) decPart = decPart + '0';
    var intNum = parseInt(intPart, 10);
    var decNum = parseInt(decPart || '0', 10);
    if (isNaN(intNum)) return null;
    if (intNum > 999999999999) return null;
    return { int: intNum, dec: decNum, raw: text };
  }

  function build() {
    var parsed = parseAmount(input.value);
    if (!parsed) {
      outEl.textContent = '';
      digitsEl.textContent = '';
      return;
    }
    var key = currencySel.value;
    var result;

    if (key === 'NONE') {
      result = intToWords(parsed.int, false, true);
      if (parsed.dec) result += ' فاصلة ' + intToWords(parsed.dec, false, true);
    } else {
      var cur = CURRENCIES[key];
      result = unitPhrase(parsed.int, cur.main, false);
      if (parsed.dec) {
        result += ' و' + unitPhrase(parsed.dec, cur.sub, !!cur.subFeminine);
      }
      if (chequeBox.checked) result = 'فقط ' + result + ' لا غير';
    }

    outEl.textContent = result;
    digitsEl.textContent = 'الرقم: ' + K.formatAr(parsed.int) +
      (parsed.dec ? '.' + String(parsed.dec).padStart(2, '0').replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; }) : '') +
      (key === 'EGP' ? ' جنيه مصري' : key === 'SAR' ? ' ريال سعودي' : '');
  }

  input.addEventListener('input', build);
  currencySel.addEventListener('change', build);
  chequeBox.addEventListener('change', build);

  K.byId('taf-copy').addEventListener('click', function () {
    if (!outEl.textContent) return K.setStatus(statusEl, 'اكتب رقمًا الأول.', true);
    K.copyText(outEl.textContent).then(function () {
      K.setStatus(statusEl, 'اتنسخت الصيغة بالحروف.');
    }).catch(function () {
      K.setStatus(statusEl, 'تعذر النسخ. حدّد النص وانسخه يدويًا.', true);
    });
  });

  K.byId('taf-clear').addEventListener('click', function () {
    input.value = '';
    build();
    input.focus();
  });

  ['1234.50', '500000', '23', '1000000'].forEach(function (sample) {
    var btn = K.byId('taf-sample-' + sample.replace('.', '-'));
    if (btn) btn.addEventListener('click', function () {
      input.value = sample;
      build();
      K.setStatus(statusEl, 'جربنا ' + K.formatAr(parseFloat(sample)) + '.');
    });
  });

  build();
})();
