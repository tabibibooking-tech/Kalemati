/* imageio.js — decode an image file into a canvas with EXIF orientation applied,
   so every later step (edge detection, crop, enhancement, PDF) works on the same
   upright bitmap. Exposes window.ImageIO.loadFile(file, maxEdge) -> Promise<canvas> */
(function (global) {
  'use strict';

  // Read the EXIF Orientation tag (1-8) from a JPEG's APP1 segment. Returns 1
  // when absent or unreadable.
  function exifOrientation(buffer) {
    try {
      var view = new DataView(buffer);
      if (view.byteLength < 4 || view.getUint16(0) !== 0xFFD8) return 1;
      var offset = 2;
      while (offset + 4 <= view.byteLength) {
        var marker = view.getUint16(offset);
        var size = view.getUint16(offset + 2);
        if (marker === 0xFFE1) {
          var start = offset + 4;
          if (view.getUint32(start) !== 0x45786966) return 1; // 'Exif'
          var tiff = start + 6;
          var little = view.getUint16(tiff) === 0x4949;
          var get16 = function (o) { return view.getUint16(o, little); };
          var get32 = function (o) { return view.getUint32(o, little); };
          var ifd = tiff + get32(tiff + 4);
          var entries = get16(ifd);
          for (var i = 0; i < entries; i++) {
            var entry = ifd + 2 + i * 12;
            if (entry + 12 > view.byteLength) break;
            if (get16(entry) === 0x0112) {
              var val = get16(entry + 8);
              return (val >= 1 && val <= 8) ? val : 1;
            }
          }
          return 1;
        }
        if (marker === 0xFFDA || marker === 0xFFD9) break;
        if (size < 2) break;
        offset += 2 + size;
      }
    } catch (e) { /* fall through */ }
    return 1;
  }

  function drawOriented(bitmap, orientation, maxEdge) {
    var w = bitmap.width, h = bitmap.height;
    var swap = orientation >= 5 && orientation <= 8;
    var outW = swap ? h : w;
    var outH = swap ? w : h;
    var scale = Math.min(1, maxEdge / Math.max(outW, outH));
    var cw = Math.max(1, Math.round(outW * scale));
    var ch = Math.max(1, Math.round(outH * scale));

    var c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    var ctx = c.getContext('2d');
    ctx.save();
    ctx.translate(cw / 2, ch / 2);
    var rot = 0, flipX = 1, flipY = 1;
    switch (orientation) {
      case 2: flipX = -1; break;
      case 3: rot = Math.PI; break;
      case 4: flipY = -1; break;
      case 5: rot = Math.PI / 2; flipX = -1; break;
      case 6: rot = Math.PI / 2; break;
      case 7: rot = -Math.PI / 2; flipX = -1; break;
      case 8: rot = -Math.PI / 2; break;
      default: break;
    }
    ctx.rotate(rot);
    ctx.scale(flipX, flipY);
    var dw = w * scale, dh = h * scale;
    ctx.drawImage(bitmap, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
    return c;
  }

  function loadFile(file, maxEdge) {
    maxEdge = maxEdge || 4096;

    // Path 1: createImageBitmap with imageOrientation:'from-image' applies the
    // EXIF transform for us, in every browser that supports the option.
    if (global.createImageBitmap) {
      return file.arrayBuffer().then(function (buf) {
        var orientation = exifOrientation(buf);
        var opts = { imageOrientation: 'from-image' };
        return createImageBitmap(new Blob([buf], { type: file.type || 'image/jpeg' }), opts)
          .then(function (bitmap) {
            // The bitmap is already upright; draw it as-is.
            var c = drawOriented(bitmap, 1, maxEdge);
            if (bitmap.close) bitmap.close();
            return c;
          })
          .catch(function () {
            // Path 2: decode through an <img>. Modern browsers apply EXIF to
            // <img> by default, so we only transform when the decoder did not.
            return loadViaImg(file, orientation, maxEdge);
          });
      }).catch(function () {
        return loadViaImg(file, 1, maxEdge);
      });
    }
    return loadViaImg(file, 1, maxEdge);
  }

  function loadViaImg(file, orientation, maxEdge) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var c = drawOriented(img, 1, maxEdge);
        URL.revokeObjectURL(url);
        resolve(c);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('decode failed'));
      };
      img.src = url;
    });
  }

  global.ImageIO = { loadFile: loadFile, exifOrientation: exifOrientation };
})(window);
