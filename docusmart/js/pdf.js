/* pdf.js — minimal PDF writer that embeds JPEG pages with no dependencies.
   Produces a real PDF 1.4 file (DCTDecode images, one page per scan).
   Exposes window.ScanPDF.build(pages, opts) -> Blob
   pages: [{ dataUrl: 'data:image/jpeg;base64,...', width, height }] */
(function (global) {
  'use strict';

  var A4 = { w: 595.276, h: 841.89 };
  var LETTER = { w: 612, h: 792 };

  function b64ToBytes(b64) {
    var bin = atob(b64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function jpegFromDataUrl(dataUrl) {
    var idx = dataUrl.indexOf('base64,');
    if (idx === -1) throw new Error('not a base64 data URL');
    return b64ToBytes(dataUrl.slice(idx + 7));
  }

  function Builder() {
    this.chunks = [];
    this.len = 0;
    this.offsets = [];
  }
  Builder.prototype.raw = function (bytes) {
    this.chunks.push(bytes);
    this.len += bytes.length;
  };
  Builder.prototype.str = function (s) {
    var bytes = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i) & 0xff;
    this.raw(bytes);
  };
  Builder.prototype.startObject = function (num) {
    this.offsets[num] = this.len;
    this.str(num + ' 0 obj\n');
  };
  Builder.prototype.endObject = function () {
    this.str('endobj\n');
  };
  Builder.prototype.blob = function () {
    return new Blob(this.chunks, { type: 'application/pdf' });
  };

  // opts: { pageSize: 'fit'|'a4'|'letter', margin: pt, jpegQuality }
  function build(pages, opts) {
    opts = opts || {};
    var pageSize = opts.pageSize || 'a4';
    var margin = opts.margin === undefined ? 0 : opts.margin;
    var b = new Builder();

    // Object numbering:
    // 1 = Catalog, 2 = Pages, then per page: page obj, content obj, image obj
    var n = pages.length;
    var pageObj = [], contentObj = [], imageObj = [];
    for (var i = 0; i < n; i++) {
      pageObj.push(3 + i * 3);
      contentObj.push(4 + i * 3);
      imageObj.push(5 + i * 3);
    }

    b.str('%PDF-1.4\n%\u00E2\u00E3\u00CF\u00D3\n');

    b.startObject(1);
    b.str('<< /Type /Catalog /Pages 2 0 R >>\n');
    b.endObject();

    b.startObject(2);
    var kids = pageObj.map(function (o) { return o + ' 0 R'; }).join(' ');
    b.str('<< /Type /Pages /Kids [' + kids + '] /Count ' + n + ' >>\n');
    b.endObject();

    var images = pages.map(function (p) { return jpegFromDataUrl(p.dataUrl); });

    for (var k = 0; k < n; k++) {
      var img = images[k];
      var iw = pages[k].width, ih = pages[k].height;

      var pw, ph, dw, dh, dx, dy;
      if (pageSize === 'fit') {
        pw = iw * 0.75; ph = ih * 0.75;  // 96dpi image -> 72dpi points
        dx = 0; dy = 0; dw = pw; dh = ph;
      } else {
        var ps = pageSize === 'letter' ? LETTER : A4;
        pw = ps.w; ph = ps.h;
        var availW = pw - margin * 2;
        var availH = ph - margin * 2;
        var scale = Math.min(availW / iw, availH / ih);
        dw = iw * scale; dh = ih * scale;
        dx = (pw - dw) / 2; dy = (ph - dh) / 2;
      }

      b.startObject(pageObj[k]);
      b.str('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + fmt(pw) + ' ' + fmt(ph) + '] ' +
        '/Resources << /XObject << /Im0 ' + imageObj[k] + ' 0 R >> /ProcSet [/PDF /ImageC] >> ' +
        '/Contents ' + contentObj[k] + ' 0 R >>\n');
      b.endObject();

      var content = 'q\n' + fmt(dw) + ' 0 0 ' + fmt(dh) + ' ' + fmt(dx) + ' ' + fmt(dy) + ' cm\n/Im0 Do\nQ\n';
      b.startObject(contentObj[k]);
      b.str('<< /Length ' + content.length + ' >>\nstream\n');
      b.str(content);
      b.str('endstream\n');
      b.endObject();

      b.startObject(imageObj[k]);
      b.str('<< /Type /XObject /Subtype /Image /Width ' + iw + ' /Height ' + ih +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + img.length + ' >>\nstream\n');
      b.raw(img);
      b.str('\nendstream\n');
      b.endObject();
    }

    // cross-reference table
    var xrefStart = b.len;
    var total = 3 + n * 3;
    var xref = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
    for (var o = 1; o < total; o++) {
      var off = b.offsets[o] || 0;
      xref += pad10(off) + ' 00000 n \n';
    }
    b.str(xref);
    b.str('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xrefStart + '\n%%EOF\n');
    return b.blob();
  }

  function pad10(n) {
    var s = String(n);
    while (s.length < 10) s = '0' + s;
    return s;
  }

  function fmt(v) {
    return (Math.round(v * 100) / 100).toString();
  }

  global.ScanPDF = { build: build };
})(window);
