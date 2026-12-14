/* i18n.js — interface language. English is the default; Arabic is one tap away.
   Only the chrome is translated. Scanned content stays in whatever language it
   was photographed in. */
(function (global) {
  'use strict';

  var DICT = {
    en: {
      appName: 'DocuSmart',
      torch: 'Flash',
      switchCam: 'Switch camera',
      close: 'Close',
      gallery: 'Gallery',
      auto: 'Auto-detect',
      hint: 'Point at the page',
      pagesPill: 'pages',
      cropTitle: 'Adjust corners',
      done: 'Confirm',
      redetect: 'Auto-detect',
      reset: 'Reset',
      cropHint: 'Drag a corner to fix the edges',
      fullFrame: 'Full frame',
      flip: 'Flip',
      rotate: 'Rotate',
      reviewTitle: 'Review',
      savePdf: 'Save PDF',
      addPage: 'Add page',
      jpg: 'JPG',
      more: 'More',
      styleOriginal: 'Original',
      styleColor: 'Color',
      styleGray: 'Gray',
      styleBW: 'B&W',
      pagesTitle: 'Pages',
      emptyTitle: 'No pages yet',
      emptyHint: 'Tap + and scan your first page',
      exportPdf: 'Create PDF',
      saveImages: 'Save images',
      kalematiTools: 'Kalemati PDF tools',
      pdfSettings: 'PDF settings',
      pageSize: 'Page size',
      sizeA4: 'A4',
      sizeLetter: 'Letter',
      sizeFit: 'Image size',
      quality: 'Quality',
      qHigh: 'High (larger file)',
      qMed: 'Medium (recommended)',
      qSmall: 'Small (WhatsApp)',
      cancel: 'Cancel',
      create: 'Create',
      processing: 'Processing…',
      tTorchOff: 'Flash not available',
      tTorchNo: 'No flash on this camera',
      tTorchFail: 'Could not control the flash',
      tAutoOn: 'Auto-detect on',
      tAutoOff: 'Auto-detect off',
      tNoCam: 'Camera not available — use Gallery',
      tCamDenied: 'Allow camera access to scan',
      tCamNone: 'No camera found — use Gallery',
      tNoBound: 'No clear page edge — adjust the corners',
      tFound: 'Page detected',
      tNotFound: 'No clear page edge found',
      tWarpFail: 'Could not correct this crop, try again',
      tSaved: 'Page saved',
      tNoPages: 'No pages yet',
      tBuilding: 'Building the PDF…',
      tPdfFail: 'Could not build the PDF',
      tShared: 'Share sheet opened',
      tDownloaded: 'Downloaded',
      tImagesDone: 'All images saved',
      tClear: 'Delete all saved pages?',
      tRestored: 'Restored pages from your last session',
      tDecodeFail: 'Could not open this image',
      guides: 'Guides'
    },
    ar: {
      appName: 'DocuSmart',
      torch: 'الفلاش',
      switchCam: 'تبديل الكاميرا',
      close: 'رجوع',
      gallery: 'من المعرض',
      auto: 'كشف تلقائي',
      hint: 'وجّه الكاميرا ناحية الورقة',
      pagesPill: 'صفحة',
      cropTitle: 'تعديل الحدود',
      done: 'تم',
      redetect: 'كشف تلقائي',
      reset: 'إعادة ضبط',
      cropHint: 'اسحب أي ركن عشان تظبط الحدود',
      fullFrame: 'كل الصورة',
      flip: 'اقلب',
      rotate: 'تدوير',
      reviewTitle: 'المراجعة',
      savePdf: 'حفظ PDF',
      addPage: 'صفحة جديدة',
      jpg: 'JPG',
      more: 'المزيد',
      styleOriginal: 'أصلي',
      styleColor: 'ملوّن',
      styleGray: 'رمادي',
      styleBW: 'أبيض وأسود',
      pagesTitle: 'الصفحات',
      emptyTitle: 'مفيش صفحات لسه',
      emptyHint: 'اضغط + وصوّر أول ورقة',
      exportPdf: 'إنشاء PDF',
      saveImages: 'حفظ صور',
      kalematiTools: 'أدوات كلماتي',
      pdfSettings: 'إعدادات الـPDF',
      pageSize: 'مقاس الصفحة',
      sizeA4: 'A4',
      sizeLetter: 'Letter',
      sizeFit: 'بمقاس الصورة',
      quality: 'الجودة',
      qHigh: 'عالية (ملف أكبر)',
      qMed: 'متوسطة (موصى بها)',
      qSmall: 'صغيرة (واتساب)',
      cancel: 'إلغاء',
      create: 'إنشاء',
      processing: 'جاري المعالجة…',
      tTorchOff: 'الفلاش مش متاح',
      tTorchNo: 'الفلاش مش متاح على الكاميرا دي',
      tTorchFail: 'مش قادر أتحكم في الفلاش',
      tAutoOn: 'الكشف التلقائي شغال',
      tAutoOff: 'الكشف التلقائي مقفول',
      tNoCam: 'مفيش كاميرا متاحة — استخدم "من المعرض"',
      tCamDenied: 'لازم تسمح للمتصفح بالكاميرا',
      tCamNone: 'مفيش كاميرا متاحة — استخدم "من المعرض"',
      tNoBound: 'مش لاقي حدود واضحة — عدّل الأركان بنفسك',
      tFound: 'تم كشف الحدود',
      tNotFound: 'مش لاقي حدود واضحة',
      tWarpFail: 'مش قادر أعدّل الحدود دي، جرّب تاني',
      tSaved: 'اتحفظت الصفحة',
      tNoPages: 'مفيش صفحات',
      tBuilding: 'بجهّز الـPDF…',
      tPdfFail: 'فشل إنشاء الـPDF',
      tShared: 'اتفتح قائمة المشاركة',
      tDownloaded: 'تم التنزيل',
      tImagesDone: 'خلصت الصور',
      tClear: 'أمسح كل الصفحات المحفوظة؟',
      tRestored: 'رجّعت الصفحات المحفوظة',
      tDecodeFail: 'مش قادر أفتح الصورة دي',
      guides: 'شروحات'
    }
  };

  var current = 'en';

  function t(key) {
    var d = DICT[current] || DICT.en;
    return d[key] !== undefined ? d[key] : (DICT.en[key] !== undefined ? DICT.en[key] : key);
  }

  function apply(lang) {
    current = lang === 'ar' ? 'ar' : 'en';
    try { localStorage.setItem('ds-lang', current); } catch (e) {}
    document.documentElement.lang = current;
    document.documentElement.dir = current === 'ar' ? 'rtl' : 'ltr';
    var nodes = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute('data-i18n');
      var val = t(key);
      if (nodes[i].tagName === 'INPUT' || nodes[i].tagName === 'TEXTAREA') {
        nodes[i].placeholder = val;
      } else if (nodes[i].tagName === 'OPTION') {
        nodes[i].textContent = val;
      } else {
        nodes[i].textContent = val;
      }
    }
    var labels = document.querySelectorAll('[data-i18n-title]');
    for (var j = 0; j < labels.length; j++) {
      labels[j].setAttribute('title', t(labels[j].getAttribute('data-i18n-title')));
      labels[j].setAttribute('aria-label', t(labels[j].getAttribute('data-i18n-title')));
    }
    var toggle = document.getElementById('btn-lang');
    if (toggle) toggle.textContent = current === 'ar' ? 'EN' : 'ع';
    if (global.DS && global.DS.onLanguageChange) global.DS.onLanguageChange();
  }

  function init() {
    var saved = null;
    try { saved = localStorage.getItem('ds-lang'); } catch (e) {}
    apply(saved || 'en');
  }

  function toggle() {
    apply(current === 'ar' ? 'en' : 'ar');
  }

  global.I18N = { t: t, apply: apply, init: init, toggle: toggle, get lang() { return current; } };
})(window);
