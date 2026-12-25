// A photo of a paper becomes a clean scan (owner 25.12.2026: clean it, straighten it, like a scanner): the sheet is
// found, cut out and straightened, shadows are taken out and the paper turns white. Nothing on the paper is changed
// and nothing is drawn. When the sheet cannot be found for sure, the photo is not cut, only brightened. Any failure
// gives back the photo as it was. All work happens on this device.
(function (W) {
  const WP = W.WP = W.WP || {};
  // Luma of an RGBA picture.
  function gray(rgba, n) {
    const out = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) out[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    return out;
  }
  function otsu(g) {
    const hist = new Uint32Array(256);
    for (const v of g) hist[v]++;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let below = 0, count = 0, best = 0, cut = 127;
    for (let i = 0; i < 256; i++) {
      count += hist[i];
      if (!count || count === g.length) continue;
      below += i * hist[i];
      const a = below / count, b = (sum - below) / (g.length - count), between = count * (g.length - count) * (a - b) * (a - b);
      if (between > best) {
        best = between;
        cut = i;
      }
    }
    return cut;
  }
  // The four corners of the sheet in a small gray picture, or null when no sheet stands out clearly. A sheet is the
  // largest bright area; it must look like a four-sided shape and leave some background around it.
  function corners(g, w, h) {
    const cut = otsu(g), seen = new Uint8Array(w * h), stack = new Int32Array(w * h);
    let best = null;
    for (let start = 0; start < w * h; start++) {
      if (seen[start] || g[start] <= cut) continue;
      let top = 0, size = 0, edge = 0;
      const ext = { tl: [Infinity, 0, 0], br: [-Infinity, 0, 0], tr: [-Infinity, 0, 0], bl: [Infinity, 0, 0] };
      stack[top++] = start;
      seen[start] = 1;
      while (top) {
        const p = stack[--top], x = p % w, y = (p - x) / w;
        size++;
        if (!x || !y || x === w - 1 || y === h - 1) edge++;
        if (x + y < ext.tl[0]) ext.tl = [x + y, x, y];
        if (x + y > ext.br[0]) ext.br = [x + y, x, y];
        if (x - y > ext.tr[0]) ext.tr = [x - y, x, y];
        if (x - y < ext.bl[0]) ext.bl = [x - y, x, y];
        for (const q of [x && p - 1, x < w - 1 && p + 1, y && p - w, y < h - 1 && p + w]) {
          if (q !== false && q !== 0 && !seen[q] && g[q] > cut) {
            seen[q] = 1;
            stack[top++] = q;
          }
        }
      }
      if (!best || size > best.size) best = { size, edge, ext };
    }
    if (!best || best.size < w * h * 0.06) return null;
    const q = ['tl', 'tr', 'br', 'bl'].map((k) => [best.ext[k][1], best.ext[k][2]]);
    const area = Math.abs(q.reduce((s, a, i) => s + a[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * a[1], 0)) / 2;
    // The bright area fills its four-sided outline, the sheet is not cut off by the picture on a long stretch, and it is
    // no thin strip. Otherwise it is a bright table, a window or a sheet that fills the photo: not cut.
    const sides = q.map((a, i) => Math.hypot(a[0] - q[(i + 1) % 4][0], a[1] - q[(i + 1) % 4][1]));
    if (area < w * h * 0.06 || best.size / area < 0.88 || best.size / area > 1.08 || best.edge > (w + h) * 0.5 || Math.min(...sides) < Math.max(...sides) * 0.2) return null;
    return q;
  }
  // Solves the eight equations of a perspective map (unit square corners -> four points).
  function homography(from, to) {
    const m = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = from[i], [u, v] = to[i];
      m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
      if (Math.abs(m[p][c]) < 1e-9) return null;
      [m[c], m[p]] = [m[p], m[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = m[r][c] / m[c][c];
        for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k];
      }
    }
    return m.map((row, i) => row[8] / row[i]);
  }
  // Cuts the four-sided sheet out of the picture and makes it a rectangle.
  function warp(src, w, h, quad, outW, outH) {
    const k = homography([[0, 0], [outW, 0], [outW, outH], [0, outH]], quad);
    if (!k) return null;
    const out = new Uint8ClampedArray(outW * outH * 4);
    for (let y = 0, o = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++, o += 4) {
        const d = k[6] * x + k[7] * y + 1, sx = Math.min(w - 1.001, Math.max(0, (k[0] * x + k[1] * y + k[2]) / d)), sy = Math.min(h - 1.001, Math.max(0, (k[3] * x + k[4] * y + k[5]) / d));
        const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, a = (y0 * w + x0) * 4, b = a + 4, c = a + w * 4, e = c + 4;
        for (let ch = 0; ch < 3; ch++) out[o + ch] = (src[a + ch] * (1 - fx) + src[b + ch] * fx) * (1 - fy) + (src[c + ch] * (1 - fx) + src[e + ch] * fx) * fy;
        out[o + 3] = 255;
      }
    }
    return out;
  }
  // Shadows out, paper white: every spot is lifted by how dark the paper around it is. Ink and colours stay.
  function whiten(px, w, h) {
    const cell = Math.max(8, Math.round(Math.max(w, h) / 48)), cw = Math.ceil(w / cell), chh = Math.ceil(h / cell);
    let back = new Float32Array(cw * chh);
    const hist = new Uint16Array(256);
    for (let cy = 0; cy < chh; cy++) {
      for (let cx = 0; cx < cw; cx++) {
        hist.fill(0);
        let n = 0;
        for (let y = cy * cell; y < Math.min(h, (cy + 1) * cell); y += 2) {
          for (let x = cx * cell; x < Math.min(w, (cx + 1) * cell); x += 2) {
            const i = (y * w + x) * 4;
            hist[(px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8]++;
            n++;
          }
        }
        // The paper of a cell is its brighter part: the value that 80 % of it stay below.
        let v = 255;
        for (let seen = 0; v > 0 && (seen += hist[v]) < n * 0.2; v--);
        back[cy * cw + cx] = v;
      }
    }
    // A cell full of print or a picture takes the paper of its neighbours.
    for (let round = 0; round < 2; round++) {
      const next = new Float32Array(back.length);
      for (let cy = 0; cy < chh; cy++) {
        for (let cx = 0; cx < cw; cx++) {
          let most = 0, sum = 0, n = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const x = cx + dx, y = cy + dy;
              if (x < 0 || y < 0 || x >= cw || y >= chh) continue;
              const v = back[y * cw + x];
              most = Math.max(most, v);
              sum += v;
              n++;
            }
          }
          next[cy * cw + cx] = round ? sum / n : most;
        }
      }
      back = next;
    }
    for (let y = 0; y < h; y++) {
      const gy = Math.min(chh - 1.001, Math.max(0, y / cell - 0.5)), y0 = gy | 0, fy = gy - y0;
      for (let x = 0; x < w; x++) {
        const gx = Math.min(cw - 1.001, Math.max(0, x / cell - 0.5)), x0 = gx | 0, fx = gx - x0, a = y0 * cw + x0;
        const paper = (back[a] * (1 - fx) + back[a + 1 < back.length && x0 + 1 < cw ? a + 1 : a] * fx) * (1 - fy) +
          (back[y0 + 1 < chh ? a + cw : a] * (1 - fx) + back[y0 + 1 < chh && x0 + 1 < cw ? a + cw + 1 : a] * fx) * fy;
        const gain = Math.min(3.2, 262 / Math.max(60, paper)), i = (y * w + x) * 4;
        for (let ch = 0; ch < 3; ch++) {
          // The paper tone and a little below it turn white; more contrast below keeps thin print dark.
          const v = px[i + ch] * gain;
          px[i + ch] = v >= 250 ? 255 : v * (0.82 + 0.18 * v / 250);
        }
      }
    }
    return px;
  }
  // file: a photo. Gives { blob, cut } - cut tells whether the sheet was found and cut out.
  async function clean(file, side = 2200) {
    try {
      const picture = await W.createImageBitmap(file, { imageOrientation: 'from-image' });
      const scale = Math.min(1, side / Math.max(picture.width, picture.height)), w = Math.round(picture.width * scale), h = Math.round(picture.height * scale);
      const canvas = W.document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, h);
      g.drawImage(picture, 0, 0, w, h);
      picture.close();
      // Finding the sheet needs only a small copy.
      const sw = Math.round(w * Math.min(1, 320 / Math.max(w, h))), sh = Math.round(h * sw / w), tiny = W.document.createElement('canvas');
      tiny.width = sw;
      tiny.height = sh;
      const tg = tiny.getContext('2d', { willReadFrequently: true });
      tg.filter = 'blur(1px)';
      tg.drawImage(canvas, 0, 0, sw, sh);
      const found = corners(gray(tg.getImageData(0, 0, sw, sh).data, sw * sh), sw, sh);
      let data = g.getImageData(0, 0, w, h), cut = false;
      if (found) {
        // A hair inside the edge, so that no rim of the table stays.
        const mx = found.reduce((s, p) => s + p[0], 0) / 4, my = found.reduce((s, p) => s + p[1], 0) / 4;
        const quad = found.map(([x, y]) => [(x + Math.sign(mx - x) * 1.5 + 0.5) * w / sw, (y + Math.sign(my - y) * 1.5 + 0.5) * h / sh]);
        const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
        const outW = Math.round(Math.max(len(quad[0], quad[1]), len(quad[3], quad[2]))), outH = Math.round(Math.max(len(quad[0], quad[3]), len(quad[1], quad[2])));
        const flat = outW > 200 && outH > 200 ? warp(data.data, w, h, quad, outW, outH) : null;
        if (flat) {
          canvas.width = outW;
          canvas.height = outH;
          data = new W.ImageData(flat, outW, outH);
          cut = true;
        }
      }
      whiten(data.data, data.width, data.height);
      g.putImageData(data, 0, 0);
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.88));
      if (!blob) return { blob: file, cut: false };
      return { blob: new W.File([blob], String(file.name || 'scan').replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' }), cut };
    } catch {
      return { blob: file, cut: false };
    }
  }
  WP.ScanClean = { clean, corners, warp, whiten, homography, gray, otsu };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.ScanClean;
})(typeof window !== 'undefined' ? window : globalThis);
