/* كلماتي — دوال مشتركة لكل الأدوات. كل شيء يعمل داخل المتصفح. */
(function () {
  'use strict';

  var nfAr = new Intl.NumberFormat('ar-EG-u-nu-arab');
  var nfLat = new Intl.NumberFormat('en-US');

  function byId(id) { return document.getElementById(id); }

  function formatAr(n) { return nfAr.format(n); }
  function formatLat(n) { return nfLat.format(n); }

  /* أرقام عربية-هندية وفارسية إلى أرقام لاتينية */
  function toLatinDigits(value) {
    return String(value)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
  }

  function countGraphemes(value) {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      return Array.from(new Intl.Segmenter('ar', { granularity: 'grapheme' }).segment(value)).length;
    }
    return Array.from(value).length;
  }

  function countWords(value) {
    var matches = value.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu);
    return matches ? matches.length : 0;
  }

  function countParagraphs(value) {
    var blocks = value.trim().split(/\n\s*\n+/u).filter(function (part) { return /[\p{L}\p{N}]/u.test(part); });
    return blocks.length;
  }

  function countSentences(value) {
    var parts = value.replace(/\s+/g, ' ').split(/[.!؟?…]+|\u061F/g).filter(function (s) { return /[\p{L}\p{N}]/u.test(s); });
    return parts.length;
  }

  function setStatus(el, message, isError) {
    if (!el) return;
    el.textContent = message || '';
    el.className = 'status' + (isError ? ' error' : '');
    if (el._timer) window.clearTimeout(el._timer);
    if (message) {
      el._timer = window.setTimeout(function () {
        el.textContent = '';
        el.className = 'status';
      }, 4200);
    }
  }

  function copyText(value) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(value);
    }
    return new Promise(function (resolve, reject) {
      var temporary = document.createElement('textarea');
      temporary.value = value;
      temporary.setAttribute('readonly', '');
      temporary.style.position = 'fixed';
      temporary.style.opacity = '0';
      document.body.appendChild(temporary);
      temporary.select();
      var copied = document.execCommand('copy');
      temporary.remove();
      if (copied) resolve(); else reject(new Error('copy unavailable'));
    });
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function downloadText(text, filename) {
    downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), filename);
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return '—';
    if (bytes < 1024) return bytes + ' بايت';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' ك.ب';
    return (bytes / (1024 * 1024)).toFixed(2) + ' م.ب';
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  window.K = {
    byId: byId,
    formatAr: formatAr,
    formatLat: formatLat,
    toLatinDigits: toLatinDigits,
    countGraphemes: countGraphemes,
    countWords: countWords,
    countParagraphs: countParagraphs,
    countSentences: countSentences,
    setStatus: setStatus,
    copyText: copyText,
    downloadBlob: downloadBlob,
    downloadText: downloadText,
    formatBytes: formatBytes,
    escapeHtml: escapeHtml
  };
})();
