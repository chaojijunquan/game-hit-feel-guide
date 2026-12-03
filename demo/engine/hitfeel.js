/*
 * HitFeel pixel engine — one deterministic 60 Hz simulation shared by
 * demo/hit-feel-lab.html (interactive) and source-notes/scenes.html (GIF recording).
 * Pure software framebuffer (no canvas anti-aliasing), Sweetie-16 palette, ordered dithering.
 */
(function (global) {
  'use strict';

  // ---------------------------------------------------------------- palette
  const HEX = ['#1a1c2c', '#5d275d', '#b13e53', '#ef7d57', '#ffcd75', '#a7f070', '#38b764', '#257179',
    '#29366f', '#3b5dc9', '#41a6f6', '#73eff7', '#f4f4f4', '#94b0c2', '#566c86', '#333c57'];
  const PACK = HEX.map((h) => {
    const n = parseInt(h.slice(1), 16);
    return ((255 << 24) | ((n & 255) << 16) | (((n >> 8) & 255) << 8) | ((n >> 16) & 255)) >>> 0;
  });
  const K = 0, PURPLE = 1, RED = 2, ORANGE = 3, YELLOW = 4, LIME = 5, GREEN = 6, TEAL = 7,
    NAVY = 8, BLUE = 9, SKY = 10, CYAN = 11, WHITE = 12, LGRAY = 13, GRAY = 14, DGRAY = 15;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

  function rng32(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  // ---------------------------------------------------------------- framebuffer
  class FB {
    constructor(w, h) {
      this.w = w; this.h = h;
      this.img = new ImageData(w, h);
      this.buf = new Uint32Array(this.img.data.buffer);
      this.ox = 0; this.oy = 0;
    }
    clear(ci) { this.buf.fill(PACK[ci]); }
    px(x, y, ci, a) {
      x = Math.floor(x + this.ox); y = Math.floor(y + this.oy);
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      if (a !== undefined && a < 1 && a <= BAYER[((y & 3) << 2) | (x & 3)]) return;
      this.buf[y * this.w + x] = PACK[ci];
    }
    rect(x, y, w, h, ci, a) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, ci, a);
    }
    line(x0, y0, x1, y1, ci, a) {
      x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (let guard = 0; guard < 2000; guard++) {
        this.px(x0, y0, ci, a);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }
    disc(cx, cy, r, ci, a) {
      const R = Math.ceil(r);
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x * x + y * y <= r * r + r * 0.6) this.px(cx + x, cy + y, ci, a);
    }
    ring(cx, cy, r0, r1, ci, a) {
      const R = Math.ceil(r1);
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d >= r0 && d <= r1) this.px(cx + x, cy + y, ci, a);
      }
    }
    ellipseDisc(cx, cy, rx, ry, ci, a) {
      if (rx <= 0 || ry <= 0) return;
      const RX = Math.ceil(rx), RY = Math.ceil(ry);
      for (let y = -RY; y <= RY; y++) for (let x = -RX; x <= RX; x++) {
        if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1.05) this.px(cx + x, cy + y, ci, a);
      }
    }
    ellipseRing(cx, cy, r0, r1, yScale, ci, a) {
      const RX = Math.ceil(r1), RY = Math.ceil(r1 * yScale) + 1;
      for (let y = -RY; y <= RY; y++) for (let x = -RX; x <= RX; x++) {
        const d = Math.hypot(x, y / yScale);
        if (d >= r0 && d <= r1) this.px(cx + x, cy + y, ci, a);
      }
    }
    // Crescent sweep between angles (degrees, 0 = right, 90 = up). colorAt(radialT, sweepT) -> [ci, alpha] | null
    crescent(cx, cy, rIn, rOut, aFrom, aTo, colorAt) {
      const lo = Math.min(aFrom, aTo), span = Math.abs(aTo - aFrom);
      if (span < 1) return;
      const R = Math.ceil(rOut);
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d < rIn || d > rOut) continue;
        const ang = Math.atan2(-y, x) * 180 / Math.PI;
        const rel = (((ang - lo) % 360) + 360) % 360;
        if (rel > span) continue;
        // sweepT: 0 at the start of the swing, 1 at the blade tip
        const sweepT = aFrom > aTo ? 1 - rel / span : rel / span;
        const c = colorAt((d - rIn) / (rOut - rIn), sweepT);
        if (c) this.px(cx + x, cy + y, c[0], c[1]);
      }
    }
    // Foreshortened tilted crescent for 2:1 isometric slash arcs
    isoCrescent(cx, cy, rIn, rOut, aFrom, aTo, tiltDeg, yScale, colorAt) {
      const lo = Math.min(aFrom, aTo), span = Math.abs(aTo - aFrom);
      if (span < 1) return;
      const rad = -tiltDeg * Math.PI / 180;
      const cs = Math.cos(rad), sn = Math.sin(rad);
      const R = Math.ceil(rOut) + 2;
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
        const rx = x * cs - y * sn;
        const ry = (x * sn + y * cs) / yScale;
        const d = Math.hypot(rx, ry);
        if (d < rIn || d > rOut) continue;
        const ang = Math.atan2(-ry, rx) * 180 / Math.PI;
        const rel = (((ang - lo) % 360) + 360) % 360;
        if (rel > span) continue;
        const sweepT = aFrom > aTo ? 1 - rel / span : rel / span;
        const c = colorAt((d - rIn) / (rOut - rIn), sweepT);
        if (c) this.px(cx + x, cy + y, c[0], c[1]);
      }
    }
    text(str, x, y, ci, scale = 1, outline = K, a) {
      str = String(str).toUpperCase();
      const draw = (ox, oy, col) => {
        let cx = x;
        for (const ch of str) {
          const g = FONT[ch];
          if (g) for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j][i] === '#') this.rect(cx + ox + i * scale, y + oy + j * scale, scale, scale, col, a);
          cx += 4 * scale;
        }
      };
      if (outline !== null && outline !== undefined) {
        for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) draw(ox, oy, outline);
      }
      draw(0, 0, ci);
    }
    static textWidth(str, scale = 1) { return String(str).length * 4 * scale - scale; }
  }

  const FONT = {
    A: ['.#.', '#.#', '###', '#.#', '#.#'], B: ['##.', '#.#', '##.', '#.#', '##.'], C: ['.##', '#..', '#..', '#..', '.##'],
    D: ['##.', '#.#', '#.#', '#.#', '##.'], E: ['###', '#..', '##.', '#..', '###'], F: ['###', '#..', '##.', '#..', '#..'],
    G: ['.##', '#..', '#.#', '#.#', '.##'], H: ['#.#', '#.#', '###', '#.#', '#.#'], I: ['###', '.#.', '.#.', '.#.', '###'],
    J: ['..#', '..#', '..#', '#.#', '.#.'], K: ['#.#', '#.#', '##.', '#.#', '#.#'], L: ['#..', '#..', '#..', '#..', '###'],
    M: ['#.#', '###', '###', '#.#', '#.#'], N: ['##.', '#.#', '#.#', '#.#', '#.#'], O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
    P: ['##.', '#.#', '##.', '#..', '#..'], Q: ['.#.', '#.#', '#.#', '##.', '.##'], R: ['##.', '#.#', '##.', '#.#', '#.#'],
    S: ['.##', '#..', '.#.', '..#', '##.'], T: ['###', '.#.', '.#.', '.#.', '.#.'], U: ['#.#', '#.#', '#.#', '#.#', '###'],
    V: ['#.#', '#.#', '#.#', '#.#', '.#.'], W: ['#.#', '#.#', '###', '###', '#.#'], X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
    Y: ['#.#', '#.#', '.#.', '.#.', '.#.'], Z: ['###', '..#', '.#.', '#..', '###'],
    0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['##.', '..#', '.#.', '#..', '###'],
    3: ['##.', '..#', '.#.', '..#', '##.'], 4: ['#.#', '#.#', '###', '..#', '..#'], 5: ['###', '#..', '##.', '..#', '##.'],
    6: ['.##', '#..', '###', '#.#', '###'], 7: ['###', '..#', '.#.', '.#.', '.#.'], 8: ['###', '#.#', '###', '#.#', '###'],
    9: ['###', '#.#', '###', '..#', '##.'], '-': ['...', '...', '###', '...', '...'], '!': ['.#.', '.#.', '.#.', '...', '.#.'],
    '+': ['...', '.#.', '###', '.#.', '...'], '/': ['..#', '..#', '.#.', '#..', '#..'], '.': ['...', '...', '...', '...', '.#.'],
    ' ': ['...', '...', '...', '...', '...'], ':': ['...', '.#.', '...', '.#.', '...'],
  };

  // ---------------------------------------------------------------- character masks (auto outline)
  function parseSprite(rows, map) {
    const h = rows.length, w = Math.max(...rows.map((r) => r.length));
    const data = new Int8Array(w * h).fill(-1);
    rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const c = map[row[x]]; if (c !== undefined) data[y * w + x] = c; } });
    return { w, h, data };
  }

  class Mask {
    constructor(w, h) { this.w = w; this.h = h; this.d = new Int8Array(w * h); this.clear(); }
    clear() { this.d.fill(-1); }
    set(x, y, ci) {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      this.d[y * this.w + x] = ci;
    }
    get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : this.d[y * this.w + x]; }
    rect(x, y, w, h, ci) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, ci); }
    ellipse(cx, cy, rx, ry, ci, shade, hi) {
      for (let y = Math.floor(cy - ry) - 1; y <= Math.ceil(cy + ry) + 1; y++) {
        for (let x = Math.floor(cx - rx) - 1; x <= Math.ceil(cx + rx) + 1; x++) {
          const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry, d = nx * nx + ny * ny;
          if (d > 1) continue;
          let c = ci;
          if (shade !== undefined && nx * 0.45 + ny * 0.9 > 0.42) c = shade;
          if (hi !== undefined && -nx * 0.6 - ny * 0.8 > 0.5 && d < 0.72) c = hi;
          this.set(x, y, c);
        }
      }
    }
    tri(ax, ay, bx, by, cx, cy, ci) {
      const minX = Math.floor(Math.min(ax, bx, cx)), maxX = Math.ceil(Math.max(ax, bx, cx));
      const minY = Math.floor(Math.min(ay, by, cy)), maxY = Math.ceil(Math.max(ay, by, cy));
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 0.01) return;
      for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
        const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 >= -0.02 && w1 >= -0.02 && w2 >= -0.02) this.set(x, y, ci);
      }
    }
    line(x0, y0, x1, y1, ci) {
      x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (let g = 0; g < 500; g++) {
        this.set(x0, y0, ci);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }
    sprite(spr, ox, oy, shear = 0, pivot = spr.h) {
      for (let y = 0; y < spr.h; y++) {
        const dx = y < pivot ? Math.round(shear * (pivot - y) / pivot) : 0;
        for (let x = 0; x < spr.w; x++) { const c = spr.data[y * spr.w + x]; if (c >= 0) this.set(ox + x + dx, oy + y, c); }
      }
    }
    outline(ci = K) {
      const out = [];
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
        if (this.d[y * this.w + x] !== -1) continue;
        for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = this.get(x + ax, y + ay);
          if (n !== -1 && n !== ci) { out.push(y * this.w + x); break; }
        }
      }
      for (const i of out) this.d[i] = ci;
    }
    blit(fb, x, y, flash = -1, alpha) {
      for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
        const c = this.d[j * this.w + i];
        if (c >= 0) fb.px(x + i, y + j, flash >= 0 ? flash : c, alpha);
      }
    }
  }

  const KMAP = { k: K, H: LGRAY, h: GRAY, V: CYAN, G: YELLOW, B: BLUE, b: NAVY, C: RED, c: PURPLE, L: DGRAY };
  const KNIGHT_TOP = [
    '.......kkkk.......',
    '......kHHHHk......',
    '.....kHHHHHHk.....',
    '.....kHHkVVVk.....',
    '.....khHHHHHk.....',
    '......khhhhk......',
    '....ckkGGGGkk.....',
    '...cCkHBBBBHk.....',
    '..cCCkHBBBBHhk....',
    '..cCCkhBGGBhhk....',
    '..cCCkhBBBBhk.....',
    '.cCCCkkbBBbkk.....',
    '.cCCCckbbbbk......',
  ];
  const KNIGHT_STAND = parseSprite(KNIGHT_TOP.concat([
    '.ccCCckLLLLk......',
    '..cCckLLkLLk......',
    '..ccckLLkLLk......',
    '...cckLk.kLk......',
    '....kHHk.kHHk.....',
    '....kkkk.kkkk.....',
  ]), KMAP);
  const KNIGHT_LUNGE = parseSprite(KNIGHT_TOP.concat([
    '.ccCCckLLLLk......',
    '..cCckLLkkLLk.....',
    '..cckLLk..kLLk....',
    '...kLLk....kLLk...',
    '..kHHk......kHHk..',
    '..kkkk......kkkk..',
  ]), KMAP);

  // knight mask layout: sprite top-left (17,30) inside a 60x58 mask, feet on mask row 48, shoulder (29,38)
  function drawKnight(mask, s) {
    mask.clear();
    const ox = 17, oy = 30;
    mask.sprite(s.pose === 'lunge' ? KNIGHT_LUNGE : KNIGHT_STAND, ox, oy, s.shear || 0, 12);
    const a = s.angle * Math.PI / 180, dx = Math.cos(a), dy = -Math.sin(a);
    const shx = ox + 11 + Math.round((s.shear || 0) * 4 / 12), shy = oy + 8;
    const hx = shx + dx * 4, hy = shy + dy * 4;
    mask.line(shx, shy, hx, hy, GRAY); mask.line(shx, shy + 1, hx, hy + 1, GRAY);
    const px = -dy, py = dx;
    mask.line(hx + dx - px * 2.4, hy + dy - py * 2.4, hx + dx + px * 2.4, hy + dy + py * 2.4, YELLOW);
    const len = s.blade || 14;
    mask.line(hx + dx * 2, hy + dy * 2, hx + dx * len, hy + dy * len, WHITE);
    mask.line(hx + dx * 2 + px, hy + dy * 2 + py, hx + dx * (len - 1) + px, hy + dy * (len - 1) + py, LGRAY);
    mask.set(hx - dx * 1.5, hy - dy * 1.5, YELLOW);
    if (s.glow) mask.set(hx + dx * len, hy + dy * len, CYAN);
    mask.outline(K);
    return { tipX: hx + dx * len - 29, tipY: hy + dy * len - 48, shX: shx - 29, shY: shy - 48 };
  }

  // brute mask: 60x56, feet on row 52, centre x 30
  function drawBrute(mask, s) {
    mask.clear();
    const fx = 30, fb = 52, sx = s.sx, sy = s.sy, lean = s.lean;
    const step = s.walk ? (Math.floor(s.walk / 6) % 2 ? 1 : -1) : 0;
    const bx = fx + lean * 0.35, by = fb - 7 - 11 * sy;
    // back arm
    mask.ellipse(bx + 11.5 * sx, by + 1, 4, 7 * sy, TEAL, DGRAY);
    // legs
    mask.rect(fx - 9, fb - 7 + (step > 0 ? -1 : 0), 5, 7, TEAL);
    mask.rect(fx + 4, fb - 7 + (step < 0 ? -1 : 0), 5, 7, TEAL);
    mask.rect(fx - 11, fb - 1, 7, 2, DGRAY);
    mask.rect(fx + 3, fb - 1, 7, 2, DGRAY);
    // body + armour plate
    mask.ellipse(bx, by, 13 * sx, 11.5 * sy, GREEN, TEAL, LIME);
    mask.ellipse(bx - 2, by + 2.5 * sy, 7.5 * sx, 6.5 * sy, GRAY, DGRAY, LGRAY);
    mask.set(bx - 4, by + 1, YELLOW); mask.set(bx + 1, by + 1, YELLOW);
    mask.rect(bx - 9 * sx, by + 7 * sy, 15 * sx, 2, DGRAY);
    mask.set(bx - 2, by + 7 * sy, YELLOW);
    // head
    const hx = bx - 6 + lean, hy = by - 11 * sy - 3;
    mask.ellipse(hx, hy, 7, 6, GREEN, TEAL, LIME);
    mask.tri(hx - 4, hy - 4, hx - 9, hy - 12, hx - 1, hy - 5, LGRAY);
    mask.tri(hx + 3, hy - 5, hx + 8, hy - 12, hx + 6, hy - 3, LGRAY);
    mask.set(hx - 8, hy - 11, WHITE); mask.set(hx + 7, hy - 11, WHITE);
    if (s.hurt) {
      mask.line(hx - 6, hy - 2, hx - 3, hy - 1, WHITE);
      mask.rect(hx - 6, hy + 2, 3, 2, K);
    } else {
      mask.rect(hx - 6, hy - 2, 2, 2, ORANGE); mask.set(hx - 6, hy - 2, YELLOW);
      mask.set(hx - 7, hy + 2, WHITE); mask.set(hx - 7, hy + 3, WHITE);
    }
    // front arm + fist (raise = wind-up, punch = strike)
    const raise = s.raise || 0, punch = s.punch || 0;
    const ax = bx - 12.5 * sx + lean * 0.5 + raise * 4 - punch * 9;
    const fy = by + 8 * sy - raise * 13 - punch * 5;
    mask.ellipse(ax, by + 1 - raise * 4 - punch * 2, 4, 7 * sy, GREEN, TEAL);
    mask.ellipse(ax - 1 - punch * 3, fy, 3.6 + punch * 0.6, 3.6 + punch * 0.6, GREEN, TEAL, LIME);
    mask.outline(K);
  }

  // ---- top-down 90° sprites (48x48 mask, centre at 24,24)
  function drawKnightTopDown(mask, s) {
    mask.clear();
    const cx = 24, cy = 24, lunge = s.pose === 'lunge' ? 2 : 0, sh = s.shear || 0;
    // flowing crimson cape trailing behind (-x)
    const capeX = cx - 10 - lunge - Math.max(0, -sh);
    mask.tri(cx - 1, cy - 5, cx - 1, cy + 5, capeX, cy - 5 + sh * 0.6, RED);
    mask.tri(cx - 1, cy + 5, capeX, cy - 5 + sh * 0.6, capeX - 1, cy + 5 + sh * 0.6, RED);
    mask.tri(cx - 2, cy - 1, capeX + 1, cy + 1 + sh * 0.5, capeX + 1, cy + 4 + sh * 0.5, PURPLE);
    // boots peeking on lunge
    if (lunge) {
      mask.rect(cx + 4, cy - 4, 3, 2, GRAY);
      mask.rect(cx - 4, cy + 3, 3, 2, DGRAY);
    }
    // armored shoulders spanning N-S
    mask.ellipse(cx + lunge * 0.4, cy, 4.6, 6.8, BLUE, NAVY);
    mask.ellipse(cx + lunge * 0.4, cy - 6.2, 3.2, 2.5, LGRAY, GRAY, WHITE);
    mask.ellipse(cx + lunge * 0.4, cy + 6.2, 3.2, 2.5, LGRAY, GRAY, WHITE);
    mask.rect(cx - 1 + lunge * 0.4, cy - 5, 2, 10, YELLOW);
    // overhead round helmet dome + east cyan visor
    const hx = cx + 1 + lunge * 0.5 + sh * 0.3;
    mask.ellipse(hx, cy, 4.3, 4.3, LGRAY, GRAY, WHITE);
    mask.line(hx + 3, cy - 2, hx + 3, cy + 2, CYAN);
    mask.set(hx + 4, cy, CYAN);
    // horizontal overhead broadsword sweep
    const a = s.angle * Math.PI / 180, dx = Math.cos(a), dy = -Math.sin(a);
    const shx = cx + 1 + lunge * 0.4, shy = cy;
    const gx = shx + dx * 6, gy = shy + dy * 6;
    const px = -dy, py = dx;
    mask.line(shx + dx * 3, shy + dy * 3, gx, gy, GRAY);
    mask.line(gx - px * 2.5, gy - py * 2.5, gx + px * 2.5, gy + py * 2.5, YELLOW);
    const len = s.blade || 15;
    mask.line(gx + dx, gy + dy, gx + dx * len, gy + dy * len, WHITE);
    mask.line(gx + dx + px, gy + dy + py, gx + dx * (len - 1) + px, gy + dy * (len - 1) + py, LGRAY);
    mask.set(gx - dx * 1.4, gy - dy * 1.4, YELLOW);
    if (s.glow) mask.set(gx + dx * len, gy + dy * len, CYAN);
    mask.outline(K);
  }

  function drawBruteTopDown(mask, s) {
    mask.clear();
    const cx = 24, cy = 24;
    const sx = 1 - s.st * 0.65, sy = 1 + s.st * 0.85;
    const lean = s.lean || 0, raise = s.raise || 0, punch = s.punch || 0;
    const step = s.walk ? (Math.floor(s.walk / 6) % 2 ? 1.5 : -1.5) : 0;
    const bx = cx + lean * 0.45;
    // north & south arms + fists (south arm winds back then punches west)
    mask.ellipse(bx - 2 + step, cy - 11.2 * sy, 4.2, 3.2, TEAL, DGRAY);
    const rx = bx - 2 + raise * 4.5 - punch * 10;
    const ry = cy + 10.5 * sy - punch * 4.5;
    mask.ellipse(rx + 2, ry + 0.5, 4.4, 3.2, GREEN, TEAL);
    mask.ellipse(rx - 2 - punch * 2, ry, 3.6 + punch * 0.6, 3.6 + punch * 0.6, GREEN, TEAL, LIME);
    // broad green back + shoulder hump
    mask.ellipse(bx, cy, 9.8 * sx, 11.5 * sy, GREEN, TEAL, LIME);
    // dorsal steel armor plate + gold spine studs
    mask.ellipse(bx + 2.2 * sx, cy, 5.8 * sx, 7.6 * sy, GRAY, DGRAY, LGRAY);
    mask.set(bx + 2 * sx, cy - 3, YELLOW);
    mask.set(bx + 2 * sx, cy, YELLOW);
    mask.set(bx + 2 * sx, cy + 3, YELLOW);
    // overhead horned head facing west (-x)
    const hx = bx - 6.8 * sx + lean * 0.45, hy = cy;
    mask.ellipse(hx, hy, 5.0, 5.4, GREEN, TEAL, LIME);
    mask.tri(hx - 1, hy - 4, hx - 7, hy - 9, hx - 4, hy - 2, LGRAY);
    mask.tri(hx - 1, hy + 4, hx - 7, hy + 9, hx - 4, hy + 2, LGRAY);
    mask.set(hx - 6, hy - 8, WHITE);
    mask.set(hx - 6, hy + 8, WHITE);
    if (s.hurt) {
      mask.line(hx - 4, hy - 2, hx - 2, hy - 1, WHITE);
      mask.line(hx - 4, hy + 2, hx - 2, hy + 1, WHITE);
    } else {
      mask.rect(hx - 4, hy - 3, 2, 2, ORANGE); mask.set(hx - 4, hy - 3, YELLOW);
      mask.rect(hx - 4, hy + 1, 2, 2, ORANGE); mask.set(hx - 4, hy + 2, YELLOW);
    }
    mask.outline(K);
  }

  // ---- isometric 45° (2:1) sprites (60x58 knight, 60x56 brute)
  function drawKnightIso(mask, s) {
    mask.clear();
    const ox = 30, oy = 47;
    const lunge = s.pose === 'lunge' ? 1 : 0, sh = s.shear || 0;
    // staggered 2:1 boots (back-left SW, front-right NE)
    mask.rect(ox - 6 - lunge, oy - 3, 4, 4, DGRAY);
    mask.rect(ox - 6 - lunge, oy, 5, 2, GRAY);
    mask.rect(ox + 1 + lunge * 2, oy - 5 - lunge, 4, 4, DGRAY);
    mask.rect(ox + 1 + lunge * 2, oy - 2 - lunge, 5, 2, LGRAY);
    // 3/4 blue armored torso facing NE
    const tx = ox + sh * 0.5, ty = oy - 9;
    mask.ellipse(tx, ty, 5.5, 6.2, BLUE, NAVY, SKY);
    mask.rect(tx - 4, ty + 2, 9, 2, DGRAY);
    mask.set(tx + 1, ty + 2, YELLOW);
    // gold pauldrons
    mask.ellipse(tx - 4, ty - 4, 2.5, 2.2, YELLOW, ORANGE);
    mask.ellipse(tx + 4, ty - 5, 2.5, 2.2, YELLOW, ORANGE);
    // red cape draped over back-left (SW)
    mask.tri(tx - 3, ty - 4, tx + 1, ty - 2, tx - 10 - lunge, ty + 8, RED);
    mask.tri(tx - 3, ty - 4, tx - 10 - lunge, ty + 8, tx - 6 - lunge, ty + 10, PURPLE);
    // elevated 3/4 helmet crown + NE cyan visor peek
    const hx = tx + 1 + sh * 0.3, hy = ty - 9;
    mask.ellipse(hx, hy, 4.6, 4.4, LGRAY, GRAY, WHITE);
    mask.line(hx + 2, hy - 1, hx + 4, hy - 2, CYAN);
    mask.set(hx + 3, hy, CYAN);
    // isometric foreshortened sword swinging from right shoulder
    const a = s.angle * Math.PI / 180;
    const dx = Math.cos(a) * 0.92, dy = -Math.sin(a) * 0.58 - Math.cos(a) * 0.32;
    const shx = tx + 3, shy = ty - 2;
    const gx = shx + dx * 4.5, gy = shy + dy * 4.5;
    const px = -dy, py = dx;
    mask.line(shx, shy, gx, gy, GRAY);
    mask.line(gx - px * 2.2, gy - py * 2.2, gx + px * 2.2, gy + py * 2.2, YELLOW);
    const len = s.blade || 14;
    mask.line(gx + dx, gy + dy, gx + dx * len, gy + dy * len, WHITE);
    mask.line(gx + dx + px, gy + dy + py, gx + dx * (len - 1) + px, gy + dy * (len - 1) + py, LGRAY);
    mask.set(gx - dx * 1.4, gy - dy * 1.4, YELLOW);
    if (s.glow) mask.set(gx + dx * len, gy + dy * len, CYAN);
    mask.outline(K);
  }

  function drawBruteIso(mask, s) {
    mask.clear();
    const fx = 30, fb = 50, sx = s.sx, sy = s.sy, lean = s.lean || 0;
    const step = s.walk ? (Math.floor(s.walk / 6) % 2 ? 1 : -1) : 0;
    const bx = fx + lean * 0.35, by = fb - 8 - 10 * sy;
    // back-right arm (NE side)
    mask.ellipse(bx + 10.5 * sx, by - 1, 4, 6.5 * sy, TEAL, DGRAY);
    // staggered 2:1 legs (back-right NE higher, front-left SW lower)
    mask.rect(fx + 3, fb - 9 + (step < 0 ? -1 : 0), 5, 7, TEAL);
    mask.rect(fx + 2, fb - 3, 7, 2, DGRAY);
    mask.rect(fx - 9, fb - 6 + (step > 0 ? -1 : 0), 5, 7, TEAL);
    mask.rect(fx - 10, fb, 7, 2, DGRAY);
    // 45° top-lit hunched body + SW armor plate
    mask.ellipse(bx, by, 13 * sx, 11 * sy, GREEN, TEAL, LIME);
    mask.ellipse(bx - 3, by + 2.5 * sy, 7.5 * sx, 6.2 * sy, GRAY, DGRAY, LGRAY);
    mask.set(bx - 5, by + 1, YELLOW); mask.set(bx, by + 1.5, YELLOW);
    mask.rect(bx - 9 * sx, by + 6.5 * sy, 14 * sx, 2, DGRAY);
    // head glaring SW down-left toward knight
    const hx = bx - 5.5 + lean, hy = by - 10 * sy - 2;
    mask.ellipse(hx, hy, 6.8, 5.8, GREEN, TEAL, LIME);
    mask.tri(hx - 4, hy - 4, hx - 9, hy - 11, hx - 1, hy - 5, LGRAY);
    mask.tri(hx + 3, hy - 5, hx + 8, hy - 11, hx + 6, hy - 3, LGRAY);
    mask.set(hx - 8, hy - 10, WHITE); mask.set(hx + 7, hy - 10, WHITE);
    if (s.hurt) {
      mask.line(hx - 6, hy - 1, hx - 3, hy, WHITE);
      mask.rect(hx - 6, hy + 2, 3, 2, K);
    } else {
      mask.rect(hx - 6, hy - 1, 2, 2, ORANGE); mask.set(hx - 6, hy - 1, YELLOW);
      mask.rect(hx - 2, hy, 2, 2, ORANGE); mask.set(hx - 2, hy, YELLOW);
    }
    // front smash arm + fist punching SW (-x, +y)
    const raise = s.raise || 0, punch = s.punch || 0;
    const ax = bx - 12 * sx + lean * 0.4 + raise * 4 - punch * 8;
    const fy = by + 7 * sy - raise * 12 + punch * 3;
    mask.ellipse(ax, by + 1 - raise * 4 + punch, 4, 6.8 * sy, GREEN, TEAL);
    mask.ellipse(ax - 1 - punch * 3, fy, 3.8 + punch * 0.6, 3.8 + punch * 0.6, GREEN, TEAL, LIME);
    mask.outline(K);
  }

  // ---------------------------------------------------------------- tuning tables
  const TIERS = {
    light: { label: 'LIGHT', windup: 4, active: 3, recover: 12, aWind: 115, aEnd: -40, lunge: 6, back: 1, reach: 60, dash: 18, dmg: 12, hitstop: 2, flash: 2, trauma: 0.22, kbx: 1.6, kby: 0, hurt: 10, sparks: 6, chunks: 0, smearR: 20, shock: false, squash: 0.12 },
    heavy: { label: 'HEAVY', windup: 9, active: 3, recover: 16, aWind: 155, aEnd: -55, lunge: 10, back: 2, reach: 56, dash: 20, dmg: 38, hitstop: 6, flash: 2, trauma: 0.55, kbx: 3.4, kby: -2.4, hurt: 18, sparks: 14, chunks: 6, smearR: 23, shock: true, squash: 0.22 },
    finisher: { label: 'FINISH', windup: 16, active: 4, recover: 24, aWind: 170, aEnd: -60, lunge: 16, back: 3, reach: 64, dash: 48, dmg: 120, hitstop: 10, flash: 3, trauma: 0.95, kbx: 5.2, kby: -3.6, hurt: 26, sparks: 26, chunks: 12, smearR: 27, shock: true, squash: 0.3, finisher: true },
  };
  const REST_ANGLE = 35;
  // the brute's counter-attack (lab key H): hits the knight with the same channel set
  const ENEMY_ATTACK = { windup: 12, strike: 4, recover: 16, reach: 48, lunge: 9, dash: 30, dmg: 0.18, shown: 54, hitstop: 5, flash: 2, trauma: 0.6, kbx: -2.0, kby: -1.4, hurt: 20, sparks: 12, chunks: 5 };

  const FX_ON = {
    smear: true, flash: true, hitstop: true, shake: 'smooth', knockback: true, spark: true, particles: true,
    numbers: true, hpGhost: true, squash: true, finisherFx: true, hurtEdge: true, buffer: 8, hitstopScale: 1, shakeScale: 1,
    flashScale: 1, hitstopBudget: 18, traumaDecay: 1.6, maxShake: [4, 3], wcag: false,
  };
  const FX_OFF = Object.assign({}, FX_ON, {
    smear: false, flash: false, hitstop: false, shake: 'none', knockback: false, spark: false, particles: false,
    numbers: false, hpGhost: false, squash: false, finisherFx: false, hurtEdge: false, buffer: 0,
  });

  // ---------------------------------------------------------------- background
  function paintBackground(fb, floorY, seed) {
    const W = fb.w, H = fb.h;
    fb.clear(K);
    const bandA = Math.round(floorY * 0.3), bandB = Math.round(floorY * 0.56);
    for (let y = 0; y < floorY; y++) {
      const row = Math.floor(y / 6), off = row % 2 ? 7 : 0;
      for (let x = 0; x < W; x++) {
        const mortar = y % 6 === 5 || (x + off) % 14 === 13;
        // three calm tone bands, one dithered row between them
        let band = y < bandA ? 0 : y < bandB ? 1 : 2;
        if ((y === bandA || y === bandB) && (x + y) % 2) band -= 1;
        let c;
        if (band === 0) c = K;
        else if (band === 1) c = mortar ? K : NAVY;
        else c = mortar ? NAVY : DGRAY;
        fb.px(x, y, c);
      }
    }
    const pillars = [];
    for (let px = 10; px < W; px += 96) pillars.push(px);
    for (const px of pillars) {
      for (let y = 0; y < floorY; y++) {
        const lit = y >= bandB, mid = y >= bandA;
        fb.rect(px, y, 12, 1, lit ? GRAY : mid ? DGRAY : NAVY);
        fb.rect(px, y, 1, 1, lit ? LGRAY : mid ? GRAY : DGRAY);
        fb.rect(px + 10, y, 2, 1, lit ? DGRAY : mid ? NAVY : K);
      }
      fb.rect(px - 2, floorY - 5, 16, 5, GRAY);
      fb.rect(px - 2, floorY - 5, 16, 1, LGRAY);
      fb.rect(px - 2, floorY - 1, 16, 1, DGRAY);
    }
    for (let i = 0; i + 1 < pillars.length; i++) {
      const cx = Math.round((pillars[i] + pillars[i + 1] + 12) / 2);
      const top = Math.round(floorY * 0.12), len = Math.round(floorY * 0.4);
      fb.rect(cx - 8, top - 2, 16, 2, GRAY);
      for (let y = 0; y < len; y++) {
        const inset = y > len - 6 ? (y - (len - 6)) : 0;
        fb.rect(cx - 7 + inset, top + y, 14 - inset * 2, 1, RED);
        const shadeW = Math.max(0, Math.min(3, 7 - inset - 4));
        if (shadeW > 0) fb.rect(cx + 7 - inset - shadeW, top + y, shadeW, 1, PURPLE);
      }
      fb.rect(cx - 3, top + 6, 5, 5, ORANGE);
      fb.rect(cx - 2, top + 7, 3, 3, YELLOW);
    }
    // floor: lit lip, tile rows, darker base
    fb.rect(0, floorY, W, H - floorY, DGRAY);
    fb.rect(0, floorY, W, 1, LGRAY);
    fb.rect(0, floorY + 1, W, 2, GRAY);
    for (let y = floorY + 3; y < H; y += 6) {
      const off = Math.floor((y - floorY) / 6) % 2 ? 12 : 0;
      fb.rect(0, y, W, 1, NAVY);
      for (let x = off; x < W; x += 24) fb.rect(x, y, 1, 6, NAVY);
    }
    return pillars.map((p) => p + 6);
  }

  function paintTopDownBackground(fb) {
    const W = fb.w, H = fb.h;
    const cx = Math.round(W * 0.52), cy = Math.round(H * 0.52);
    fb.clear(K);
    // sunken stone arena floor (14x14 tiles)
    for (let y = 12; y < H - 11; y++) {
      for (let x = 12; x < W - 13; x++) {
        const mortar = (x - 12) % 14 === 0 || (y - 12) % 14 === 0;
        const tx = Math.floor((x - 12) / 14), ty = Math.floor((y - 12) / 14);
        const checker = (tx + ty) % 2 === 0;
        let c = mortar ? NAVY : (checker ? DGRAY : ((x + y) % 4 === 0 ? NAVY : DGRAY));
        if (x < 14 || y < 14) c = K;
        else if (x === 14 || y === 14) c = NAVY;
        else if (x > W - 16 || y > H - 14) c = NAVY;
        fb.px(x, y, c);
      }
    }
    // central circular arena rune (gives strong spatial reference for X/Y planar shake & knockback)
    fb.ring(cx, cy, 24, 26, BLUE, 0.55);
    fb.ring(cx, cy, 10, 11.4, BLUE, 0.45);
    fb.line(cx - 24, cy, cx + 24, cy, NAVY, 0.65);
    fb.line(cx, cy - 24, cx, cy + 24, NAVY, 0.65);
    // surrounding beveled stone border walls
    const drawWall = (x0, y0, w, h) => {
      for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) {
          const mortar = x % 14 === 0 || y % 10 === 0;
          fb.px(x, y, mortar ? K : DGRAY);
        }
      }
    };
    drawWall(0, 0, W, 12);
    drawWall(0, H - 11, W, 11);
    drawWall(0, 12, 12, H - 23);
    drawWall(W - 13, 12, 13, H - 23);
    // crisp inner wall lip bevels
    fb.rect(11, 11, W - 23, 1, LGRAY);
    fb.rect(11, 10, W - 23, 1, GRAY);
    fb.rect(11, H - 11, W - 23, 1, GRAY);
    fb.rect(11, 11, 1, H - 22, LGRAY);
    fb.rect(W - 13, 11, 1, H - 22, GRAY);
    // four corner braziers
    return [
      { x: 20, y: 20 },
      { x: W - 21, y: 20 },
      { x: 20, y: H - 20 },
      { x: W - 21, y: H - 20 },
    ];
  }

  function isoOrigin(W, H) {
    return { ox: Math.round(W * 0.48), oy: Math.round(H * 0.70) };
  }
  function isoProject(ox, oy, u, v, z = 0) {
    return {
      x: ox + (u - 115) * 0.70 + v * 0.70,
      y: oy - (u - 115) * 0.35 + v * 0.35 - z * 0.85,
    };
  }

  function paintIsoBackground(fb) {
    const W = fb.w, H = fb.h;
    const { ox, oy } = isoOrigin(W, H);
    const uMax = 184;
    fb.clear(K);
    // front-left (SW: u=20) & front-right (SE: v=42) 3D platform cliff thickness
    for (let v = -42; v <= 42; v += 0.5) {
      const p = isoProject(ox, oy, 20, v, 0);
      for (let dz = 0; dz < 8; dz++) {
        const mortar = dz === 4 || Math.floor(v + 42) % 18 === 0;
        fb.px(p.x, p.y + dz, mortar ? K : (dz < 2 ? DGRAY : NAVY));
      }
    }
    for (let u = 20; u <= uMax; u += 0.5) {
      const p = isoProject(ox, oy, u, 42, 0);
      for (let dz = 0; dz < 8; dz++) {
        const mortar = dz === 4 || Math.floor(u - 20) % 18 === 0;
        fb.px(p.x, p.y + dz, mortar ? K : (dz < 2 ? NAVY : K));
      }
    }
    // inverse-mapped 2:1 diamond floor tiles (u in [20, uMax], v in [-42, 42])
    for (let py = 0; py < H; py++) {
      for (let px = 0; px < W; px++) {
        const dx = px - ox, dy = py - oy;
        const du = 0.5 * (dx / 0.70 - dy / 0.35);
        const dv = 0.5 * (dx / 0.70 + dy / 0.35);
        const u = 115 + du, v = dv;
        if (u < 20 || u > uMax || v < -42 || v > 42) continue;
        const mu = (u - 20) % 18, mv = (v + 42) % 18;
        const mortar = mu < 1.25 || mv < 1.25;
        const tu = Math.floor((u - 20) / 18), tv = Math.floor((v + 42) / 18);
        const rim = u < 21.8 || v > 40.2;
        const wallShade = v < -37 || u > uMax - 6;
        const manh = Math.abs(u - 104) + Math.abs(v);
        let c;
        if (rim) c = LGRAY;
        else if (mortar) c = wallShade ? K : NAVY;
        else if (manh >= 16 && manh <= 18.6) c = BLUE;
        else if (manh >= 6.5 && manh <= 8.5) c = TEAL;
        else if (wallShade) c = NAVY;
        else c = (tu + tv) % 2 === 0 ? DGRAY : ((px + py) % 3 === 0 ? GRAY : DGRAY);
        fb.px(px, py, c);
      }
    }
    // NW back-left wall (v = -42, u in [20..uMax], lit side)
    for (let u = 20; u <= uMax; u += 0.5) {
      const base = isoProject(ox, oy, u, -42, 0);
      const isPillar = Math.abs(u - 30) < 4 || Math.abs(u - 104) < 4 || Math.abs(u - (uMax - 6)) < 4;
      const inBanner = u >= 88 && u <= 100;
      const wallH = isPillar ? 24 : 21;
      for (let dz = 0; dz <= wallH; dz++) {
        const y = base.y - dz;
        let c;
        if (dz >= wallH - 1) c = LGRAY;
        else if (dz === wallH - 2) c = GRAY;
        else if (isPillar) c = (Math.abs(u - 30) < 1.5 || Math.abs(u - 104) < 1.5 || Math.abs(u - (uMax - 6)) < 1.5) ? GRAY : DGRAY;
        else if (inBanner && dz >= 5 && dz <= 17) {
          const inset = dz < 8 ? (8 - dz) * 1.4 : 0;
          if (Math.abs(u - 94) <= 6 - inset) {
            c = (dz >= 11 && dz <= 14 && Math.abs(u - 94) < 2) ? YELLOW : (u > 97 ? PURPLE : RED);
          } else c = DGRAY;
        } else {
          const course = Math.floor(dz / 5);
          const off = course % 2 ? 7 : 0;
          const mortar = dz % 5 === 0 || Math.floor(u + off) % 14 === 0;
          c = mortar ? NAVY : (dz > 12 ? GRAY : DGRAY);
        }
        fb.px(base.x, y, c);
      }
    }
    // NE back-right wall (u = uMax, v in [-42..42], shaded side — brute slams into this wall!)
    for (let v = -42; v <= 42; v += 0.5) {
      const base = isoProject(ox, oy, uMax, v, 0);
      const isPillar = Math.abs(v + 38) < 4 || Math.abs(v - 38) < 4;
      const wallH = isPillar ? 24 : 21;
      for (let dz = 0; dz <= wallH; dz++) {
        const y = base.y - dz;
        let c;
        if (dz >= wallH - 1) c = GRAY;
        else if (dz === wallH - 2) c = DGRAY;
        else if (isPillar) c = DGRAY;
        else {
          const course = Math.floor(dz / 5);
          const off = course % 2 ? 7 : 0;
          const mortar = dz % 5 === 0 || Math.floor(v + 50 + off) % 14 === 0;
          c = mortar ? K : (dz > 12 ? DGRAY : NAVY);
        }
        fb.px(base.x, y, c);
      }
    }
    return [
      isoProject(ox, oy, 62, -41, 13),
      isoProject(ox, oy, 142, -41, 13),
      isoProject(ox, oy, uMax - 1, -4, 13),
    ];
  }

  const DARKER = { [K]: K, [PURPLE]: K, [RED]: PURPLE, [ORANGE]: RED, [YELLOW]: ORANGE, [LIME]: GREEN, [GREEN]: TEAL, [TEAL]: NAVY,
    [NAVY]: K, [BLUE]: NAVY, [SKY]: BLUE, [CYAN]: SKY, [WHITE]: LGRAY, [LGRAY]: GRAY, [GRAY]: DGRAY, [DGRAY]: NAVY };
  function darkCopy(src) {
    const out = new FB(src.w, src.h);
    const lookup = new Map(PACK.map((v, i) => [v, PACK[DARKER[i]]]));
    for (let i = 0; i < src.buf.length; i++) out.buf[i] = lookup.get(src.buf[i]) ?? src.buf[i];
    return out;
  }

  // ---------------------------------------------------------------- arena
  class Arena {
    constructor(opts = {}) {
      this.W = opts.width || 256;
      this.H = opts.height || 96;
      this.view = opts.view || 'side';
      this.floorY = opts.floorY || this.H - 14;
      this.wallX = this.view === 'iso' ? this.W - 44 : (this.view === 'topdown' ? this.W - 24 : this.W - 22);
      this.fb = new FB(this.W, this.H);
      this.bg = new FB(this.W, this.H);
      if (this.view === 'topdown') this.torches = paintTopDownBackground(this.bg);
      else if (this.view === 'iso') this.torches = paintIsoBackground(this.bg);
      else this.torches = paintBackground(this.bg, this.floorY, opts.seed || 7);
      this.bgDark = darkCopy(this.bg);
      this.fx = Object.assign({}, FX_ON, opts.fx || {});
      this.rng = rng32(opts.seed || 7);
      if (this.view === 'topdown') {
        this.kMask = new Mask(48, 48);
        this.eMask = new Mask(48, 48);
      } else {
        this.kMask = new Mask(60, 58);
        this.eMask = new Mask(60, 56);
      }
      this.knightHome = opts.knightX ?? Math.round(this.W * (this.view === 'iso' ? 0.30 : 0.32));
      this.enemyHome = opts.enemyX ?? this.knightHome + 44;
      this.showHud = opts.hud !== false;
      this.approach = opts.approach !== false;
      this.onEvent = opts.onEvent || null;
      this.reset();
    }
    reset() {
      this.realFrame = 0; this.simFrame = 0;
      this.attack = null; this.buffered = null;
      this.kBase = this.knightHome; this.kWalk = 0;
      this.kHurt = 0; this.kHurtMax = 1; this.kFlash = 0; this.kH = 0; this.kVx = 0; this.kVy = 0;
      this.kHp = 1; this.kGhost = 1; this.kGhostDelay = 0; this.pendingKKB = null;
      this.enemyAtk = null; this.enemyAtkQueued = false; this.hurtEdge = 0; this.stopTarget = 'enemy';
      this.hitstop = 0; this.hitstopLog = [];
      this.pendingKB = null; this.trauma = 0; this.shakeX = 0; this.shakeY = 0;
      this.slowmo = 0; this.finFx = 0; this.finFxLen = 0; this.screenFlash = 0;
      this.impacts = []; this.particles = []; this.numbers = []; this.tags = [];
      this.combo = 0; this.comboTimer = 0; this.comboPop = 0;
      this.flashLog = [];
      this.enemy = { x: this.enemyHome, homeX: this.enemyHome, h: 0, vx: 0, vy: 0, hp: 1, ghost: 1, ghostDelay: 0, maxHp: 600, hurt: 0, hurtMax: 1, flash: 0, st: 0, stv: 0, walk: 0, respawn: 0 };
      this.stats = { lastHitstop: 0, lastFlash: 0, hits: 0 };
    }
    emit(type, data) { if (this.onEvent) this.onEvent(type, data, this); }

    // ---- input
    canAct() {
      if (this.kHurt > 0) return false;
      const a = this.attack;
      if (!a) return true;
      return this.hitstop === 0 && a.phase === 'recover' && a.t >= Math.floor(a.T.recover * 0.5);
    }
    press(tier) {
      if (this.canAct()) { this.startAttack(tier); return 'start'; }
      if (this.fx.buffer > 0) {
        this.buffered = { tier, at: this.realFrame };
        this.addTag('BUFFER', YELLOW);
        this.emit('buffered', tier);
        return 'buffered';
      }
      this.addTag('DROP', RED);
      this.emit('dropped', tier);
      return 'dropped';
    }
    addTag(text, ci) { this.tags.push({ text, ci, age: 0 }); }
    // ask the brute to attack the knight (starts as soon as it is not staggered)
    enemyAttack() { if (!this.enemyAtk) this.enemyAtkQueued = true; }
    startAttack(name) {
      const T = TIERS[name];
      const dash = this.approach ? clamp(this.enemy.x - this.kBase - 44, 0, T.dash || 0) : 0;
      this.attack = { name, T, phase: 'windup', t: 0, hit: false, from: this.kBase, dash };
      this.kBase += dash;
      this.emit('windup', name);
    }

    // ---- simulation
    update() {
      this.realFrame++;
      const e = this.enemy;
      if (e.flash > 0) e.flash--;
      if (this.kFlash > 0) this.kFlash--;
      this.updateRealtime();
      if (this.hitstop > 0) {
        this.hitstop--;
        if (this.hitstop === 0) this.releaseHitstop();
        return;
      }
      if (this.slowmo > 0) { this.slowmo--; if (this.slowmo % 2 === 1) return; }
      this.simFrame++;
      this.stepAttack();
      this.stepEnemyAttack();
      this.stepEnemy();
      this.stepKnight();
      this.stepParticles();
      if (this.buffered) {
        if (this.realFrame - this.buffered.at > this.fx.buffer) { this.buffered = null; this.addTag('LATE', RED); }
        else if (this.canAct()) { const t = this.buffered.tier; this.buffered = null; this.startAttack(t); }
      }
    }
    updateRealtime() {
      const fx = this.fx;
      this.trauma = Math.max(0, this.trauma - fx.traumaDecay / 60);
      const s = this.trauma * this.trauma;
      const f = this.realFrame;
      let rx = 0, ry = 0;
      if (fx.shake === 'random') {
        rx = fx.maxShake[0] * s * (this.rng() * 2 - 1) * 1.6;
        ry = fx.maxShake[1] * s * (this.rng() * 2 - 1) * 1.6;
      } else if (fx.shake === 'smooth') {
        rx = fx.maxShake[0] * s * (0.62 * Math.sin(f * 0.85 + 1.1) + 0.38 * Math.sin(f * 1.45 + 0.3));
        ry = fx.maxShake[1] * s * (0.62 * Math.sin(f * 1.05 + 2.0) + 0.38 * Math.sin(f * 1.7 + 0.8));
      }
      this.shakeRawX = rx; this.shakeRawY = ry;
      this.shakeX = Math.round(rx); this.shakeY = Math.round(ry);
      for (const im of this.impacts) im.age++;
      this.impacts = this.impacts.filter((im) => im.age < 14);
      for (const n of this.numbers) { n.age++; const stepY = Math.max(0.15, 1.1 - n.age * 0.07); n.y -= stepY; n.rise = (n.rise || 0) + stepY; }
      this.numbers = this.numbers.filter((n) => n.age < 46);
      for (const t of this.tags) t.age++;
      this.tags = this.tags.filter((t) => t.age < 34);
      if (this.screenFlash > 0) this.screenFlash--;
      if (this.hurtEdge > 0) this.hurtEdge = Math.max(0, this.hurtEdge - 1 / 28);
      if (this.finFx > 0) this.finFx--;
      if (this.comboPop > 0) this.comboPop--;
      if (this.comboTimer > 0 && --this.comboTimer === 0) this.combo = 0;
      this.hitstopLog = this.hitstopLog.filter((h) => f - h.at < 60);
      this.flashLog = this.flashLog.filter((t) => f - t < 60);
    }
    knightX() {
      const a = this.attack, home = this.kBase;
      if (!a) return home;
      const T = a.T;
      if (a.phase === 'windup') {
        const p = a.t / T.windup;
        return a.from + a.dash * easeInOut(p) - T.back * Math.sin(Math.PI * Math.min(1, p * 1.2));
      }
      if (a.phase === 'active') return home + T.lunge * easeOut((a.t + 1) / T.active);
      const p = a.t / T.recover;
      return p < 0.45 ? home + T.lunge : home + T.lunge * (1 - easeInOut((p - 0.45) / 0.55));
    }
    swordAngle() {
      const a = this.attack;
      if (!a) return REST_ANGLE + Math.sin(this.simFrame * 0.06) * 2;
      const T = a.T;
      if (a.phase === 'windup') return lerp(REST_ANGLE, T.aWind, easeOut(a.t / T.windup));
      if (a.phase === 'active') return lerp(T.aWind, T.aEnd, easeOut(a.t / T.active));
      const p = a.t / T.recover;
      return p < 0.4 ? T.aEnd : lerp(T.aEnd, REST_ANGLE, easeInOut((p - 0.4) / 0.6));
    }
    stepAttack() {
      const a = this.attack;
      if (!a) {
        // idle: keep a readable spacing by walking toward the enemy (and back home)
        this.kWalk = 0;
        if (this.approach && this.kHurt === 0 && this.kVx === 0 && this.kH === 0) {
          const target = clamp(this.enemy.x - 44, this.knightHome, this.W - 96);
          const d = target - this.kBase;
          if (Math.abs(d) > 0.4) { this.kBase += Math.sign(d) * Math.min(Math.abs(d), 0.9); this.kWalk = this.simFrame; }
        }
        return;
      }
      const T = a.T;
      a.t++;
      if (a.phase === 'windup') {
        if (a.name === 'finisher' && this.fx.particles && a.t % 2 === 0) this.spawnCharge();
        if (a.t >= T.windup) { a.phase = 'active'; a.t = 0; this.emit('swing', a.name); }
      } else if (a.phase === 'active') {
        if (!a.hit && this.swordAngle() <= 20) {
          a.hit = true;
          const dist = this.enemy.x - this.knightX();
          if (dist <= T.reach) this.applyHit(a.name, T); else this.emit('whiff', a.name);
        }
        if (a.t >= T.active) { a.phase = 'recover'; a.t = 0; }
      } else if (a.t >= T.recover) {
        this.attack = null;
      }
    }
    applyHit(name, T) {
      const e = this.enemy, fx = this.fx, f = this.realFrame;
      e.hp = Math.max(0, e.hp - T.dmg / e.maxHp);
      if (fx.hpGhost) e.ghostDelay = 26; else e.ghost = e.hp;
      if (fx.knockback) { e.hurt = T.hurt; e.hurtMax = T.hurt; this.pendingKB = { vx: T.kbx, vy: T.kby }; this.enemyAtk = null; }
      this.stopTarget = 'enemy';
      if (fx.flash) {
        const want = Math.max(0, Math.round(T.flash * fx.flashScale));
        const cap = fx.wcag ? 1 : 3;
        if (want > 0 && this.flashLog.length < cap) {
          e.flash = fx.wcag ? Math.min(1, want) : want;
          this.flashLog.push(f);
          this.stats.lastFlash = e.flash;
        }
      }
      if (fx.hitstop) {
        const used = this.hitstopLog.reduce((s, h) => s + h.n, 0);
        const n = Math.max(0, Math.min(Math.round(T.hitstop * fx.hitstopScale), fx.hitstopBudget - used));
        if (n > 0) { this.hitstop = n; this.hitstopLog.push({ at: f, n }); }
        this.stats.lastHitstop = n;
      } else this.stats.lastHitstop = 0;
      if (fx.squash) { e.st = T.squash; e.stv = 0; }
      if (fx.shake !== 'none') this.trauma = Math.min(1, this.trauma + T.trauma * fx.shakeScale * (fx.wcag ? 0.3 : 1));
      const cx = e.x - 13, cy = this.floorY - 19 - e.h;
      if (fx.spark) this.impacts.push({ x: cx, y: cy, u: e.x - 11, z: 14 + e.h, age: 0, tier: name });
      if (fx.particles) this.spawnHitParticles(cx, cy, T, 1, undefined, undefined, e.x - 11, 14 + e.h);
      if (fx.numbers) {
        const liveNums = this.numbers.filter((n) => n.age < 26);
        const baseY = this.floorY - 46 - e.h;
        const ny = liveNums.length ? Math.min(baseY, Math.min(...liveNums.map((n) => n.y)) - 17) : baseY;
        const slotOff = liveNums.length * 10;
        this.numbers.push({ x: e.x - 6 + (liveNums.length % 2 ? 6 : 0), y: ny, u: e.x + (liveNums.length % 2 ? 4 : -4), z: 26 + e.h, slotOff, rise: 0, text: T.finisher ? T.dmg + '!' : String(T.dmg), age: 0, ci: name === 'light' ? WHITE : YELLOW, big: name !== 'light' });
        this.combo++; this.comboTimer = 100; this.comboPop = 5;
      }
      if (T.finisher && fx.finisherFx && !fx.wcag) { this.finFx = 34; this.finFxLen = 34; this.screenFlash = 2; this.slowmo = 16; }
      this.stats.hits++;
      if (e.hp <= 0) e.respawn = 60;
      this.emit('hit', name);
    }
    releaseHitstop() {
      const e = this.enemy;
      if (this.pendingKB) {
        e.vx = this.pendingKB.vx; e.vy = this.pendingKB.vy;
        if (this.pendingKB.vy < 0) e.h = Math.max(e.h, 0.01);
        this.pendingKB = null;
        if (this.fx.particles) this.spawnDust(e.x + 6, 4, 1);
      }
      if (this.pendingKKB) {
        this.kVx = this.pendingKKB.vx; this.kVy = this.pendingKKB.vy;
        if (this.kVy < 0) this.kH = Math.max(this.kH, 0.01);
        this.pendingKKB = null;
        if (this.fx.particles) this.spawnDust(this.kBase - 4, 4, -1);
      }
      this.emit('release');
    }
    enemyAtkDx() {
      const A = this.enemyAtk, ET = ENEMY_ATTACK;
      if (!A) return 0;
      if (A.phase === 'windup') { const p = A.t / ET.windup; return -A.dash * easeInOut(p) + 3 * Math.sin(Math.PI * Math.min(1, p * 1.1)); }
      if (A.phase === 'strike') return -A.dash - ET.lunge * easeOut((A.t + 1) / ET.strike);
      const p = A.t / ET.recover;
      return p < 0.35 ? -A.dash - ET.lunge : -(A.dash + ET.lunge) * (1 - easeInOut((p - 0.35) / 0.65));
    }
    stepEnemyAttack() {
      const e = this.enemy, ET = ENEMY_ATTACK;
      if (!this.enemyAtk) {
        if (this.enemyAtkQueued && e.hurt === 0 && e.h === 0 && Math.abs(e.vx) < 0.3 && e.respawn === 0) {
          const dash = clamp(e.x - this.knightX() - 42, 0, ET.dash);
          this.enemyAtk = { phase: 'windup', t: 0, hit: false, dash };
          this.enemyAtkQueued = false;
          this.emit('enemyWindup');
        }
        return;
      }
      const A = this.enemyAtk;
      A.t++;
      if (A.phase === 'windup') {
        if (A.t >= ET.windup) { A.phase = 'strike'; A.t = 0; this.emit('enemySwing'); }
      } else if (A.phase === 'strike') {
        if (!A.hit && A.t >= 1) {
          A.hit = true;
          const dist = e.x + this.enemyAtkDx() - this.knightX();
          if (dist <= ET.reach) this.applyPlayerHit(); else this.emit('enemyWhiff');
        }
        if (A.t >= ET.strike) { A.phase = 'recover'; A.t = 0; }
      } else if (A.t >= ET.recover) {
        // fold the lunge back into a walk home
        this.enemyAtk = null;
      }
    }
    applyPlayerHit() {
      const fx = this.fx, ET = ENEMY_ATTACK, f = this.realFrame;
      const kx = this.knightX();
      this.kHp = Math.max(0, this.kHp - ET.dmg);
      if (fx.hpGhost) this.kGhostDelay = 26; else this.kGhost = this.kHp;
      this.attack = null; this.buffered = null;              // getting hit interrupts the player
      if (fx.knockback) { this.kHurt = ET.hurt; this.kHurtMax = ET.hurt; this.pendingKKB = { vx: ET.kbx, vy: ET.kby }; }
      this.stopTarget = 'player';
      if (fx.flash) {
        const want = Math.max(0, Math.round(ET.flash * fx.flashScale));
        if (want > 0 && this.flashLog.length < (fx.wcag ? 1 : 3)) { this.kFlash = fx.wcag ? Math.min(1, want) : want; this.flashLog.push(f); }
      }
      if (fx.hitstop) {
        const used = this.hitstopLog.reduce((sum, h) => sum + h.n, 0);
        const n = Math.max(0, Math.min(Math.round(ET.hitstop * fx.hitstopScale), fx.hitstopBudget - used));
        if (n > 0) { this.hitstop = n; this.hitstopLog.push({ at: f, n }); }
        this.stats.lastHitstop = n;
      }
      if (fx.shake !== 'none') this.trauma = Math.min(1, this.trauma + ET.trauma * fx.shakeScale * (fx.wcag ? 0.3 : 1));
      const cx = kx + 5, cy = this.floorY - 14 - this.kH;
      if (fx.spark) this.impacts.push({ x: cx, y: cy, u: kx + 5, z: 12 + this.kH, age: 0, tier: 'player' });
      if (fx.particles) this.spawnHitParticles(cx, cy, { sparks: ET.sparks, chunks: ET.chunks, shock: true }, -1, [WHITE, ORANGE, ORANGE, RED], [LGRAY, GRAY, BLUE, NAVY], kx + 5, 12 + this.kH);
      if (fx.numbers) {
        this.numbers.push({ x: kx - 6, y: this.floorY - 50 - this.kH, u: kx - 4, z: 24 + this.kH, slotOff: 0, rise: 0, text: '-' + ET.shown, age: 0, ci: ORANGE, big: true });
        this.combo = 0; this.comboTimer = 0;
      }
      if (fx.hurtEdge) this.hurtEdge = fx.wcag ? 0.6 : 1;
      if (this.kHp <= 0) this.kHp = this.kGhost = 1;          // demo: refill instead of game over
      this.emit('playerHit');
    }
    stepKnight() {
      if (this.kHurt > 0) this.kHurt--;
      if (this.kH > 0) {
        this.kVy += 0.32; this.kH -= this.kVy;
        if (this.kH <= 0) {
          this.kH = 0;
          if (this.kVy > 1.2 && this.fx.particles) this.spawnDust(this.kBase, 4, -1);
          this.kVy = 0;
        }
      }
      if (this.kVx !== 0) {
        this.kBase += this.kVx;
        this.kVx *= this.kH > 0 ? 0.9 : 0.78;
        if (Math.abs(this.kVx) < 0.05) this.kVx = 0;
        if (this.kBase < 14) { this.kBase = 14; this.kVx = 0; }
      }
      if (this.kGhostDelay > 0) this.kGhostDelay--; else if (this.kGhost > this.kHp) this.kGhost = Math.max(this.kHp, this.kGhost - 0.012);
    }
    stepEnemy() {
      const e = this.enemy;
      if (e.hurt > 0) e.hurt--;
      e.stv += -0.3 * e.st - 0.17 * e.stv;
      e.st += e.stv;
      if (e.h > 0) {
        e.vy += 0.32; e.h -= e.vy;
        if (e.h <= 0) {
          e.h = 0;
          if (e.vy > 1.5 && this.fx.particles) this.spawnDust(e.x, 6, -1);
          if (e.vy > 1.5 && this.fx.squash) { e.st = 0.2; e.stv = 0; }
          if (e.vy > 2.4 && this.fx.shake !== 'none') this.trauma = Math.min(1, this.trauma + 0.2 * this.fx.shakeScale);
          e.vy = 0;
        }
      }
      e.x += e.vx;
      const wall = this.wallX;
      if (e.x > wall) {
        e.x = wall;
        if (e.vx > 1.2) {
          if (this.fx.particles) this.spawnDust(e.x + 8, 5, -1);
          if (this.fx.shake !== 'none') this.trauma = Math.min(1, this.trauma + 0.25 * this.fx.shakeScale);
          if (this.fx.squash) { e.st = -0.18; e.stv = 0; }
          this.emit('wall');
        }
        e.vx = -e.vx * 0.25;
      }
      e.vx *= e.h > 0 ? 0.95 : 0.8;
      if (Math.abs(e.vx) < 0.05) e.vx = 0;
      if (e.vx < 0 && e.h === 0 && e.x < e.homeX) { e.x = e.homeX; e.vx = 0; }
      e.walk = 0;
      if (e.hurt === 0 && Math.abs(e.vx) < 0.3 && e.h === 0 && e.x > e.homeX + 0.4) { e.x = Math.max(e.homeX, e.x - 0.5); e.walk = this.simFrame; }
      if (e.ghostDelay > 0) e.ghostDelay--; else if (e.ghost > e.hp) e.ghost = Math.max(e.hp, e.ghost - 0.012);
      if (e.respawn > 0 && --e.respawn === 0) { e.hp = 1; e.ghost = 1; }
    }
    spawnHitParticles(cx, cy, T, dir = 1, sparkCols = [WHITE, YELLOW, YELLOW, ORANGE], chunkCols = [GRAY, LGRAY, GREEN, TEAL], cu = cx, cz = 14) {
      const r = this.rng;
      for (let i = 0; i < T.sparks; i++) {
        const ang = (-0.9 + r() * 1.5) + (r() < 0.25 ? Math.PI : 0) * 0.25;
        const sp = 1.6 + r() * (T.finisher ? 4.2 : 3.0);
        const life = 10 + Math.floor(r() * 14);
        const vu = Math.cos(ang) * sp * dir, vv = (r() * 2 - 1) * sp * 0.85, vz = Math.abs(Math.sin(ang)) * sp * 0.75 + 0.5;
        this.particles.push({ type: 'spark', x: cx, y: cy, px: cx, py: cy, vx: Math.cos(ang) * sp * dir, vy: -Math.sin(ang) * sp - 0.6, u: cu, v: 0, z: cz, pu: cu, pv: 0, pz: cz, vu, vv, vz, g: 0.12, life, max: life, ci: sparkCols[i % 4] });
      }
      for (let i = 0; i < T.chunks; i++) {
        const ang = 0.15 + r() * 1.2;
        const sp = 1.2 + r() * 2.4;
        const life = 40 + Math.floor(r() * 20);
        const vu = Math.cos(ang) * sp * dir, vv = (r() * 2 - 1) * sp * 0.9, vz = Math.sin(ang) * sp + 0.8;
        this.particles.push({ type: 'chunk', x: cx + 3 * dir, y: cy, vx: Math.cos(ang) * sp * dir, vy: -Math.sin(ang) * sp - 0.8, u: cu + 3 * dir, v: 0, z: cz, vu, vv, vz, g: 0.22, life, max: life, ci: chunkCols[i % 4], size: r() < 0.4 ? 2 : 1 });
      }
      if (T.shock) this.particles.push({ type: 'shock', x: cx, y: cy, u: cu, v: 0, z: 2, life: 12, max: 12, r: 3, big: !!T.finisher });
    }
    spawnCharge() {
      const r = this.rng, kx = this.knightX();
      const ang = r() * Math.PI * 2, dist = 16 + r() * 10;
      const tx = kx + 2, ty = this.floorY - 30;
      this.particles.push({ type: 'charge', x: tx + Math.cos(ang) * dist, y: ty + Math.sin(ang) * dist, tx, ty, u: tx + Math.cos(ang) * dist, v: Math.sin(ang) * dist * 0.75, z: 16 + (r() * 2 - 1) * 8, tu: tx, tv: 0, tz: 16, life: 10, max: 10, ci: r() < 0.5 ? CYAN : WHITE });
    }
    spawnDust(x, n, dir) {
      const r = this.rng;
      for (let i = 0; i < n; i++) {
        const life = 14 + Math.floor(r() * 10);
        const vx = (dir || (r() < 0.5 ? -1 : 1)) * (0.2 + r() * 0.7);
        const vv = (r() * 2 - 1) * 0.6;
        this.particles.push({ type: 'dust', x: x + (r() * 10 - 5), y: this.floorY - 1, vx, vy: -0.15 - r() * 0.3, u: x + (r() * 10 - 5), v: (r() * 2 - 1) * 6, z: 1, vu: vx, vv, vz: 0.15 + r() * 0.25, life, max: life, r: 1 + r() * 1.5 });
      }
    }
    stepParticles() {
      const fl = this.floorY;
      for (const p of this.particles) {
        p.life--;
        if (p.type === 'spark') {
          p.px = p.x; p.py = p.y; p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= 0.96;
          if (p.y > fl - 1) { p.y = fl - 1; p.vy *= -0.4; p.vx *= 0.6; }
          p.pu = p.u; p.pv = p.v; p.pz = p.z;
          p.u += p.vu; p.v += p.vv; p.z += p.vz; p.vz -= p.g; p.vu *= 0.96; p.vv *= 0.96;
          if (p.z < 0) { p.z = 0; p.vz *= -0.4; p.vu *= 0.6; p.vv *= 0.6; }
        } else if (p.type === 'chunk') {
          p.x += p.vx; p.y += p.vy; p.vy += p.g;
          if (p.y > fl - p.size) { p.y = fl - p.size; p.vy *= -0.38; p.vx *= 0.62; }
          p.u += p.vu; p.v += p.vv; p.z += p.vz; p.vz -= p.g;
          if (p.z < 0) { p.z = 0; p.vz *= -0.38; p.vu *= 0.62; p.vv *= 0.62; }
        } else if (p.type === 'dust') {
          p.x += p.vx; p.y += p.vy; p.vx *= 0.92; p.r += 0.12;
          p.u += p.vu; p.v += p.vv; p.z += p.vz; p.vu *= 0.92; p.vv *= 0.92;
        } else if (p.type === 'charge') {
          p.x = lerp(p.x, p.tx, 0.25); p.y = lerp(p.y, p.ty, 0.25);
          p.u = lerp(p.u, p.tu, 0.25); p.v = lerp(p.v, p.tv, 0.25); p.z = lerp(p.z, p.tz, 0.25);
        } else if (p.type === 'shock') {
          p.r += p.big ? 3.2 : 2.2;
        }
      }
      this.particles = this.particles.filter((p) => p.life > 0);
    }

    // ---- rendering
    render() {
      if (this.view === 'topdown') return this.renderTopDown();
      if (this.view === 'iso') return this.renderIso();
      const fb = this.fb, e = this.enemy, fx = this.fx;
      fb.ox = 0; fb.oy = 0;
      // background with integer shake
      const finK = this.finFxLen ? this.finFxEnvelope() : 0;
      const sx = this.shakeX, sy = this.shakeY, src = (finK > 0.5 ? this.bgDark : this.bg).buf, dst = fb.buf, W = this.W, H = this.H;
      dst.fill(PACK[K]);
      for (let y = 0; y < H; y++) {
        const yy = y - sy;
        if (yy < 0 || yy >= H) continue;
        const x0 = Math.max(0, sx), x1 = Math.min(W, W + sx);
        dst.set(src.subarray(yy * W + (x0 - sx), yy * W + (x1 - sx)), y * W + x0);
      }
      fb.ox = sx; fb.oy = sy;
      if (finK <= 0.5) this.renderTorches();

      const kx = this.knightX();
      // shadows
      const ex = e.x + this.enemyAtkDx();
      this.shadow(kx, Math.max(5, 9 - this.kH * 0.3));
      this.shadow(ex, Math.max(6, 13 - e.h * 0.3));
      // enemy
      const shakeOn = this.hitstop > 0 && fx.hitstop ? (this.realFrame % 2 ? 1 : -1) : 0;
      const jitter = this.stopTarget === 'enemy' ? shakeOn : 0;
      const kJitter = this.stopTarget === 'player' ? shakeOn : 0;
      const st = fx.squash ? e.st : 0;
      let lean = e.hurt > 0 ? 4 * (e.hurt / e.hurtMax) : 0, raise = 0, punch = 0;
      const EA = this.enemyAtk;
      if (EA) {
        if (EA.phase === 'windup') { const p = easeOut(EA.t / ENEMY_ATTACK.windup); raise = p; lean = 2 * p; }
        else if (EA.phase === 'strike') { punch = 1; lean = -3; }
        else { const p = EA.t / ENEMY_ATTACK.recover; punch = p < 0.35 ? 1 : 1 - easeInOut((p - 0.35) / 0.65); lean = -3 * punch; }
      }
      drawBrute(this.eMask, { sx: 1 + st, sy: 1 - st * 0.75 + (e.hurt || EA ? 0 : Math.sin(this.simFrame * 0.08) * 0.03), lean, hurt: e.hurt > 0, walk: e.walk, raise, punch });
      this.eMask.blit(fb, Math.round(ex - 30 + jitter), Math.round(this.floorY - 53 - e.h), e.flash > 0 ? WHITE : -1);
      // knight
      const a = this.attack;
      let pose = this.kWalk && Math.floor(this.simFrame / 6) % 2 ? 'lunge' : 'stand', shear = 0;
      if (a) {
        if (a.phase === 'windup') shear = -a.T.back;
        else if (a.phase === 'active' || a.t < a.T.recover * 0.5) { pose = 'lunge'; shear = 1; }
      }
      let angle = this.swordAngle();
      const reeling = this.kHurt > 0 || this.pendingKKB;
      if (reeling) { pose = this.kH > 0 ? 'lunge' : 'stand'; shear = -2; angle = 112; }
      const finCharge = a && a.name === 'finisher' && a.phase === 'windup';
      drawKnight(this.kMask, { pose, shear, angle, glow: finCharge && this.realFrame % 4 < 2 });
      const kmx = Math.round(kx - 29 + kJitter), kmy = Math.round(this.floorY - 49 - this.kH);
      this.kMask.blit(fb, kmx, kmy, this.kFlash > 0 ? WHITE : finCharge && this.realFrame % 8 < 2 ? CYAN : -1);
      // slash smear
      if (fx.smear && a && (a.phase === 'active' || (a.phase === 'recover' && a.t < 4))) {
        const alpha = a.phase === 'active' ? 1 : 1 - a.t / 4;
        const scx = kmx + 29 + 0, scy = kmy + 38;
        const to = a.phase === 'active' ? angle : a.T.aEnd;
        const R = a.T.smearR;
        fb.crescent(scx, scy, 7, R, a.T.aWind, to, (rt, sw) => {
          const tail = sw < 0.45 ? sw / 0.45 : 1;
          const al = alpha * tail;
          const edge = 0.35 + 0.45 * sw;             // the smear thickens toward the blade
          if (rt < 1 - edge) return null;
          if (rt > 0.86) return [WHITE, al];
          if (rt > 0.6) return [CYAN, al];
          return [SKY, al * 0.85];
        });
      }
      this.renderParticles();
      this.renderImpacts();
      // damage numbers
      for (const n of this.numbers) {
        const scale = n.big ? (n.age < 3 ? 3 : 2) : (n.age < 2 ? 3 : 2);
        const al = n.age > 32 ? 1 - (n.age - 32) / 14 : 1;
        fb.text(n.text, Math.round(n.x - FB.textWidth(n.text, scale) / 2 + 6), Math.round(n.y), n.ci, scale, K, al);
      }
      // floating input tags
      for (const t of this.tags) {
        const al = t.age > 24 ? 1 - (t.age - 24) / 10 : 1;
        fb.text(t.text, Math.round(kx - FB.textWidth(t.text, 1) / 2), Math.round(this.floorY - 30 - t.age * 0.35), t.ci, 1, K, al);
      }
      // knight hp bar (world space)
      const pbx = Math.round(kx - 10 + kJitter), pby = Math.round(this.floorY - 33 - this.kH);
      fb.rect(pbx - 1, pby - 1, 22, 4, K);
      fb.rect(pbx, pby, 20, 2, DGRAY);
      if (fx.hpGhost) fb.rect(pbx, pby, Math.round(20 * this.kGhost), 2, WHITE);
      fb.rect(pbx, pby, Math.round(20 * this.kHp), 2, GREEN);
      fb.rect(pbx, pby, Math.round(20 * this.kHp), 1, LIME);
      // enemy hp bar (world space)
      const bx = Math.round(ex - 14 + jitter), by = Math.round(this.floorY - 60 - e.h);
      fb.rect(bx - 1, by - 1, 30, 5, K);
      fb.rect(bx, by, 28, 3, DGRAY);
      if (fx.hpGhost) fb.rect(bx, by, Math.round(28 * e.ghost), 3, WHITE);
      fb.rect(bx, by, Math.round(28 * e.hp), 3, RED);
      fb.rect(bx, by, Math.round(28 * e.hp), 1, ORANGE);

      // ---- screen-space overlays (unshaken)
      fb.ox = 0; fb.oy = 0;
      if (finK > 0) {
        const bar = Math.round(9 * finK);
        fb.rect(0, 0, W, bar, K); fb.rect(0, H - bar, W, bar, K);
      }
      if (this.screenFlash > 0) fb.rect(0, 0, W, H, WHITE, this.screenFlash === 2 ? 0.6 : 0.3);
      if (this.hurtEdge > 0) {
        // the hit came from the right: light up that edge instead of washing the whole screen red
        for (let d = 0; d < 18; d++) fb.rect(W - 1 - d, 0, 1, H, d < 2 ? ORANGE : RED, (1 - d / 18) * 0.8 * this.hurtEdge);
      }
      if (this.showHud && fx.numbers && this.combo >= 2) {
        const sc = 2;
        fb.text(this.combo + ' HIT', 6, 6, YELLOW, sc, K);
      }
    }
    blitBgWithShake(finK) {
      const fb = this.fb, sx = this.shakeX, sy = this.shakeY, W = this.W, H = this.H;
      const src = (finK > 0.5 ? this.bgDark : this.bg).buf, dst = fb.buf;
      fb.ox = 0; fb.oy = 0;
      dst.fill(PACK[K]);
      for (let y = 0; y < H; y++) {
        const yy = y - sy;
        if (yy < 0 || yy >= H) continue;
        const x0 = Math.max(0, sx), x1 = Math.min(W, W + sx);
        dst.set(src.subarray(yy * W + (x0 - sx), yy * W + (x1 - sx)), y * W + x0);
      }
      fb.ox = sx; fb.oy = sy;
    }
    computePoseStates() {
      const e = this.enemy, fx = this.fx;
      const shakeOn = this.hitstop > 0 && fx.hitstop ? (this.realFrame % 2 ? 1 : -1) : 0;
      const jitter = this.stopTarget === 'enemy' ? shakeOn : 0;
      const kJitter = this.stopTarget === 'player' ? shakeOn : 0;
      const st = fx.squash ? e.st : 0;
      let lean = e.hurt > 0 ? 4 * (e.hurt / e.hurtMax) : 0, raise = 0, punch = 0;
      const EA = this.enemyAtk;
      if (EA) {
        if (EA.phase === 'windup') { const p = easeOut(EA.t / ENEMY_ATTACK.windup); raise = p; lean = 2 * p; }
        else if (EA.phase === 'strike') { punch = 1; lean = -3; }
        else { const p = EA.t / ENEMY_ATTACK.recover; punch = p < 0.35 ? 1 : 1 - easeInOut((p - 0.35) / 0.65); lean = -3 * punch; }
      }
      const a = this.attack;
      let pose = this.kWalk && Math.floor(this.simFrame / 6) % 2 ? 'lunge' : 'stand', shear = 0;
      if (a) {
        if (a.phase === 'windup') shear = -a.T.back;
        else if (a.phase === 'active' || a.t < a.T.recover * 0.5) { pose = 'lunge'; shear = 1; }
      }
      let angle = this.swordAngle();
      const reeling = this.kHurt > 0 || this.pendingKKB;
      if (reeling) { pose = this.kH > 0 ? 'lunge' : 'stand'; shear = -2; angle = 112; }
      const finCharge = a && a.name === 'finisher' && a.phase === 'windup';
      return { jitter, kJitter, st, lean, raise, punch, EA, a, pose, shear, angle, finCharge };
    }
    renderImpactAt(im, ix, iy) {
      const fb = this.fb, t = im.age, big = im.tier !== 'light', fin = im.tier === 'finisher';
      const c1 = im.tier === 'player' ? ORANGE : YELLOW, c2 = im.tier === 'player' ? RED : ORANGE;
      const s = fin ? 1.5 : big ? 1.2 : 0.85;
      if (t < 3) {
        fb.disc(ix, iy, (4 + t) * s, c1);
        fb.disc(ix, iy, (2.5 + t * 0.5) * s, WHITE);
        const L = (10 + t * 3) * s;
        for (const [dx, dy] of [[1, -0.35], [-1, 0.35], [0.3, -1], [-0.25, 1]]) {
          const n = Math.hypot(dx, dy);
          fb.line(ix, iy, ix + (dx / n) * L, iy + (dy / n) * L, WHITE);
          fb.line(ix + 1, iy, ix + (dx / n) * L * 0.8 + 1, iy + (dy / n) * L * 0.8, c1);
        }
      } else if (t < 8) {
        const rr = (5 + (t - 3) * 2.2) * s;
        fb.ring(ix, iy, rr - 1.6, rr, t < 5 ? c1 : c2, 1 - (t - 3) / 6);
        if (t < 5) fb.disc(ix, iy, 2 * s, WHITE);
      } else {
        const rr = (5 + (t - 3) * 2.2) * s;
        fb.ring(ix, iy, rr - 1, rr, c2, (14 - t) / 12);
      }
      if (fin && this.hitstop > 0) {
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2 + (i % 2) * 0.12;
          const r0 = 20 + (i % 3) * 5;
          fb.line(ix + Math.cos(ang) * r0, iy + Math.sin(ang) * r0 * 0.75, ix + Math.cos(ang) * 260, iy + Math.sin(ang) * 180, WHITE, 0.5);
        }
      }
    }
    renderScreenOverlays(finK, isoEdge) {
      const fb = this.fb, fx = this.fx, W = this.W, H = this.H;
      fb.ox = 0; fb.oy = 0;
      if (finK > 0) {
        const bar = Math.round(9 * finK);
        fb.rect(0, 0, W, bar, K); fb.rect(0, H - bar, W, bar, K);
      }
      if (this.screenFlash > 0) fb.rect(0, 0, W, H, WHITE, this.screenFlash === 2 ? 0.6 : 0.3);
      if (this.hurtEdge > 0) {
        if (isoEdge) {
          // NE attack direction: light up right + top-right corner gradient
          for (let d = 0; d < 18; d++) {
            const al = (1 - d / 18) * 0.8 * this.hurtEdge;
            const c = d < 2 ? ORANGE : RED;
            fb.rect(W - 1 - d, 0, 1, Math.round(H * 0.75), c, al);
            if (d < 12) fb.rect(Math.round(W * 0.4), d, Math.round(W * 0.6), 1, c, (1 - d / 12) * 0.7 * this.hurtEdge);
          }
        } else {
          for (let d = 0; d < 18; d++) fb.rect(W - 1 - d, 0, 1, H, d < 2 ? ORANGE : RED, (1 - d / 18) * 0.8 * this.hurtEdge);
        }
      }
      if (this.showHud && fx.numbers && this.combo >= 2) {
        fb.text(this.combo + ' HIT', 6, 6, YELLOW, 2, K);
      }
    }
    renderTopDown() {
      const fb = this.fb, e = this.enemy, fx = this.fx, f = this.realFrame;
      const finK = this.finFxLen ? this.finFxEnvelope() : 0;
      this.blitBgWithShake(finK);
      // flickering corner braziers
      if (finK <= 0.5) {
        for (const b of this.torches) {
          const flick = Math.sin(f * 0.45 + b.x + b.y) > 0.15 ? 1 : 0;
          fb.disc(b.x, b.y, 11 + flick, ORANGE, 0.16);
          fb.disc(b.x, b.y, 4, DGRAY);
          fb.ring(b.x, b.y, 3.2, 4.2, GRAY);
          fb.disc(b.x, b.y, 2.3 + flick * 0.5, ORANGE);
          fb.disc(b.x, b.y, 1.3, YELLOW);
          fb.px(b.x, b.y, WHITE);
        }
      }
      const cy = Math.round(this.H * 0.52);
      const kx = this.knightX(), ex = e.x + this.enemyAtkDx();
      const ps = this.computePoseStates();
      // overhead ground shadows (shrink as h rises, body lifts slightly toward camera)
      fb.disc(kx, cy + 2, Math.max(4, 7.5 - this.kH * 0.22), K, 0.55);
      fb.disc(ex, cy + 2, Math.max(6, 11.5 - e.h * 0.25), K, 0.55);
      // ground shockwaves & dust first (flat on floor)
      for (const p of this.particles) {
        const lifeT = p.life / p.max;
        if (p.type === 'shock') {
          fb.ring(p.u, cy + p.v, p.r - (p.big ? 2.4 : 1.6), p.r, p.big ? WHITE : LGRAY, lifeT * 0.85);
        } else if (p.type === 'dust') {
          fb.disc(Math.round(p.u), Math.round(cy + p.v), p.r, LGRAY, lifeT * 0.65);
        }
      }
      // brute (overhead)
      const ey = cy - e.h * 0.42;
      drawBruteTopDown(this.eMask, { st: ps.st, lean: ps.lean, hurt: e.hurt > 0, walk: e.walk, raise: ps.raise, punch: ps.punch });
      this.eMask.blit(fb, Math.round(ex - 24 + ps.jitter), Math.round(ey - 24), e.flash > 0 ? WHITE : -1);
      // knight (overhead)
      const ky = cy - this.kH * 0.42;
      drawKnightTopDown(this.kMask, { pose: ps.pose, shear: ps.shear, angle: ps.angle, glow: ps.finCharge && f % 4 < 2 });
      const kmx = Math.round(kx - 24 + ps.kJitter), kmy = Math.round(ky - 24);
      this.kMask.blit(fb, kmx, kmy, this.kFlash > 0 ? WHITE : ps.finCharge && f % 8 < 2 ? CYAN : -1);
      // wide horizontal plane slash smear
      if (fx.smear && ps.a && (ps.a.phase === 'active' || (ps.a.phase === 'recover' && ps.a.t < 4))) {
        const alpha = ps.a.phase === 'active' ? 1 : 1 - ps.a.t / 4;
        const to = ps.a.phase === 'active' ? ps.angle : ps.a.T.aEnd;
        const R = ps.a.T.smearR + 2;
        fb.crescent(Math.round(kx + 1 + ps.kJitter), Math.round(ky), 8, R, ps.a.T.aWind, to, (rt, sw) => {
          const tail = sw < 0.45 ? sw / 0.45 : 1;
          const al = alpha * tail;
          const edge = 0.38 + 0.44 * sw;
          if (rt < 1 - edge) return null;
          if (rt > 0.85) return [WHITE, al];
          if (rt > 0.58) return [CYAN, al];
          return [SKY, al * 0.85];
        });
      }
      // sparks, chunks (with floor shadow dots), charge particles
      for (const p of this.particles) {
        const lifeT = p.life / p.max;
        if (p.type === 'spark') {
          const sx0 = p.pu, sy0 = cy + p.pv - p.pz * 0.32;
          const sx1 = p.u, sy1 = cy + p.v - p.z * 0.32;
          if (this.hitstop > 0) fb.px(sx1, sy1, p.ci);
          else fb.line(sx0, sy0, sx1, sy1, p.ci, lifeT > 0.3 ? 1 : lifeT / 0.3);
        } else if (p.type === 'chunk') {
          if (p.z > 1) fb.px(Math.round(p.u), Math.round(cy + p.v + 1), K, 0.5);
          fb.rect(Math.round(p.u), Math.round(cy + p.v - p.z * 0.35), p.size, p.size, p.ci, lifeT > 0.25 ? 1 : lifeT / 0.25);
        } else if (p.type === 'charge') {
          fb.px(p.u, cy + p.v, p.ci);
        }
      }
      for (const im of this.impacts) this.renderImpactAt(im, im.u, cy - (im.z - 14) * 0.35);
      // damage numbers
      for (const n of this.numbers) {
        const sc = n.big ? (n.age < 3 ? 3 : 2) : (n.age < 2 ? 3 : 2);
        const al = n.age > 32 ? 1 - (n.age - 32) / 14 : 1;
        const ny = Math.max(4, Math.round(cy - 22 - (n.slotOff || 0) * 0.65 - (n.rise || 0)));
        fb.text(n.text, Math.round((n.u ?? n.x) - FB.textWidth(n.text, sc) / 2), ny, n.ci, sc, K, al);
      }
      // floating input tags
      for (const t of this.tags) {
        const al = t.age > 24 ? 1 - (t.age - 24) / 10 : 1;
        fb.text(t.text, Math.round(kx - FB.textWidth(t.text, 1) / 2), Math.round(cy - 18 - t.age * 0.35), t.ci, 1, K, al);
      }
      // compact world HP bars (tucked neatly below characters so horizontal arc stays clean)
      const pbx = Math.round(kx - 10 + ps.kJitter), pby = Math.round(cy + 14);
      fb.rect(pbx - 1, pby - 1, 22, 4, K);
      fb.rect(pbx, pby, 20, 2, DGRAY);
      if (fx.hpGhost) fb.rect(pbx, pby, Math.round(20 * this.kGhost), 2, WHITE);
      fb.rect(pbx, pby, Math.round(20 * this.kHp), 2, GREEN);
      fb.rect(pbx, pby, Math.round(20 * this.kHp), 1, LIME);
      const bx = Math.round(ex - 14 + ps.jitter), by = Math.round(cy + 17);
      fb.rect(bx - 1, by - 1, 30, 5, K);
      fb.rect(bx, by, 28, 3, DGRAY);
      if (fx.hpGhost) fb.rect(bx, by, Math.round(28 * e.ghost), 3, WHITE);
      fb.rect(bx, by, Math.round(28 * e.hp), 3, RED);
      fb.rect(bx, by, Math.round(28 * e.hp), 1, ORANGE);

      this.renderScreenOverlays(finK, false);
    }
    renderIso() {
      const fb = this.fb, e = this.enemy, fx = this.fx, f = this.realFrame;
      const finK = this.finFxLen ? this.finFxEnvelope() : 0;
      const { ox, oy } = isoOrigin(this.W, this.H);
      const proj = (u, v, z = 0) => isoProject(ox, oy, u, v, z);
      this.blitBgWithShake(finK);
      // flickering isometric wall torches
      if (finK <= 0.5) {
        for (const tp of this.torches) {
          const tx = Math.round(tp.x), ty = Math.round(tp.y);
          const flick = Math.sin(f * 0.5 + tx) > 0.2 ? 1 : 0;
          fb.rect(tx - 1, ty + 1, 3, 2, DGRAY);
          fb.rect(tx - 1, ty - 4 - flick, 3, 4 + flick, ORANGE);
          fb.rect(tx, ty - 3 - flick, 1, 3, YELLOW);
          fb.px(tx + (f % 7 < 3 ? 0 : 1), ty - 5 - flick, ORANGE);
        }
      }
      const kx = this.knightX(), ex = e.x + this.enemyAtkDx();
      const ps = this.computePoseStates();
      const kpGround = proj(kx, 0, 0), epGround = proj(ex, 0, 0);
      const kpAir = proj(kx, 0, this.kH), epAir = proj(ex, 0, e.h);
      // 2:1 elliptical ground shadows pinned to z=0 floor
      fb.ellipseDisc(kpGround.x, kpGround.y, Math.max(5, 8.5 - this.kH * 0.25), Math.max(2.5, 4.2 - this.kH * 0.12), K, 0.6);
      fb.ellipseDisc(epGround.x, epGround.y, Math.max(6, 12.5 - e.h * 0.28), Math.max(3, 6.2 - e.h * 0.14), K, 0.6);
      // flat floor shockwaves & dust on 2:1 isometric plane
      for (const p of this.particles) {
        const lifeT = p.life / p.max;
        if (p.type === 'shock') {
          const sp = proj(p.u, p.v, 0);
          fb.ellipseRing(sp.x, sp.y, p.r - (p.big ? 2.2 : 1.5), p.r, 0.5, p.big ? WHITE : LGRAY, lifeT * 0.85);
        } else if (p.type === 'dust') {
          const sp = proj(p.u, p.v, p.z);
          fb.ellipseDisc(Math.round(sp.x), Math.round(sp.y), p.r * 1.1, p.r * 0.55, LGRAY, lifeT * 0.68);
        }
      }
      // depth-sorted 2.5D actors (smaller groundY = farther NE -> draw first)
      const drawBruteActor = () => {
        drawBruteIso(this.eMask, { sx: 1 + ps.st, sy: 1 - ps.st * 0.75 + (e.hurt || ps.EA ? 0 : Math.sin(this.simFrame * 0.08) * 0.03), lean: ps.lean, hurt: e.hurt > 0, walk: e.walk, raise: ps.raise, punch: ps.punch });
        this.eMask.blit(fb, Math.round(epAir.x - 30 + ps.jitter), Math.round(epAir.y - 50), e.flash > 0 ? WHITE : -1);
      };
      const drawKnightActor = () => {
        drawKnightIso(this.kMask, { pose: ps.pose, shear: ps.shear, angle: ps.angle, glow: ps.finCharge && f % 4 < 2 });
        this.kMask.blit(fb, Math.round(kpAir.x - 30 + ps.kJitter), Math.round(kpAir.y - 47), this.kFlash > 0 ? WHITE : ps.finCharge && f % 8 < 2 ? CYAN : -1);
      };
      if (epGround.y <= kpGround.y) { drawBruteActor(); drawKnightActor(); }
      else { drawKnightActor(); drawBruteActor(); }
      // foreshortened 2:1 isometric slash smear
      if (fx.smear && ps.a && (ps.a.phase === 'active' || (ps.a.phase === 'recover' && ps.a.t < 4))) {
        const alpha = ps.a.phase === 'active' ? 1 : 1 - ps.a.t / 4;
        const to = ps.a.phase === 'active' ? ps.angle : ps.a.T.aEnd;
        const R = ps.a.T.smearR + 1;
        fb.isoCrescent(Math.round(kpAir.x + 2 + ps.kJitter), Math.round(kpAir.y - 11), 7, R, ps.a.T.aWind, to, -26.5, 0.55, (rt, sw) => {
          const tail = sw < 0.45 ? sw / 0.45 : 1;
          const al = alpha * tail;
          const edge = 0.35 + 0.45 * sw;
          if (rt < 1 - edge) return null;
          if (rt > 0.86) return [WHITE, al];
          if (rt > 0.6) return [CYAN, al];
          return [SKY, al * 0.85];
        });
      }
      // 3D projected sparks, chunks (with z=0 ground shadow pixels), charge
      for (const p of this.particles) {
        const lifeT = p.life / p.max;
        if (p.type === 'spark') {
          const s0 = proj(p.pu, p.pv, p.pz), s1 = proj(p.u, p.v, p.z);
          if (this.hitstop > 0) fb.px(s1.x, s1.y, p.ci);
          else fb.line(s0.x, s0.y, s1.x, s1.y, p.ci, lifeT > 0.3 ? 1 : lifeT / 0.3);
        } else if (p.type === 'chunk') {
          const sg = proj(p.u, p.v, 0), sa = proj(p.u, p.v, p.z);
          if (p.z > 1) fb.px(Math.round(sg.x), Math.round(sg.y), K, 0.55);
          fb.rect(Math.round(sa.x), Math.round(sa.y), p.size, p.size, p.ci, lifeT > 0.25 ? 1 : lifeT / 0.25);
        } else if (p.type === 'charge') {
          const sp = proj(p.u, p.v, p.z);
          fb.px(sp.x, sp.y, p.ci);
        }
      }
      for (const im of this.impacts) {
        const ip = proj(im.u, 0, im.z);
        this.renderImpactAt(im, ip.x, ip.y);
      }
      // damage numbers
      for (const n of this.numbers) {
        const sc = n.big ? (n.age < 3 ? 3 : 2) : (n.age < 2 ? 3 : 2);
        const al = n.age > 32 ? 1 - (n.age - 32) / 14 : 1;
        const np = proj(n.u ?? n.x, 0, n.z ?? 26);
        const ny = Math.max(3, Math.round(np.y - 12 - (n.slotOff || 0) * 0.7 - (n.rise || 0)));
        fb.text(n.text, Math.round(np.x - FB.textWidth(n.text, sc) / 2), ny, n.ci, sc, K, al);
      }
      // floating input tags
      for (const t of this.tags) {
        const al = t.age > 24 ? 1 - (t.age - 24) / 10 : 1;
        fb.text(t.text, Math.round(kpAir.x - FB.textWidth(t.text, 1) / 2), Math.max(4, Math.round(kpAir.y - 30 - t.age * 0.35)), t.ci, 1, K, al);
      }
      // world HP bars (clamped safely inside viewport top)
      const pbx = Math.round(kpAir.x - 10 + ps.kJitter), pby = Math.max(3, Math.round(kpAir.y - 29));
      fb.rect(pbx - 1, pby - 1, 22, 4, K);
      fb.rect(pbx, pby, 20, 2, DGRAY);
      if (fx.hpGhost) fb.rect(pbx, pby, Math.round(20 * this.kGhost), 2, WHITE);
      fb.rect(pbx, pby, Math.round(20 * this.kHp), 2, GREEN);
      fb.rect(pbx, pby, Math.round(20 * this.kHp), 1, LIME);
      const bx = Math.round(epAir.x - 14 + ps.jitter), by = Math.max(3, Math.round(epAir.y - 50));
      fb.rect(bx - 1, by - 1, 30, 5, K);
      fb.rect(bx, by, 28, 3, DGRAY);
      if (fx.hpGhost) fb.rect(bx, by, Math.round(28 * e.ghost), 3, WHITE);
      fb.rect(bx, by, Math.round(28 * e.hp), 3, RED);
      fb.rect(bx, by, Math.round(28 * e.hp), 1, ORANGE);

      this.renderScreenOverlays(finK, true);
    }
    finFxEnvelope() {
      if (this.finFx <= 0) return 0;
      const t = this.finFxLen - this.finFx;
      return Math.min(1, t / 4, this.finFx / 8);
    }
    shadow(x, rx) {
      const fb = this.fb;
      for (let i = -Math.round(rx); i <= Math.round(rx); i++) {
        fb.px(x + i, this.floorY, K, 0.7);
        if (Math.abs(i) < rx - 2) fb.px(x + i, this.floorY + 1, K, 0.45);
      }
    }
    renderTorches() {
      const fb = this.fb, f = this.realFrame;
      for (const tx of this.torches) {
        const ty = Math.round(this.floorY * 0.42);
        const flick = Math.sin(f * 0.5 + tx) > 0.2 ? 1 : 0;
        fb.rect(tx - 2, ty + 1, 5, 2, DGRAY);
        fb.rect(tx - 1, ty - 1, 3, 2, GRAY);
        fb.rect(tx - 1, ty - 5 - flick, 3, 4 + flick, ORANGE);
        fb.rect(tx, ty - 4 - flick, 1, 3, YELLOW);
        fb.px(tx + (f % 7 < 3 ? 0 : 1) - 0, ty - 6 - flick, ORANGE);
      }
    }
    renderParticles() {
      const fb = this.fb;
      for (const p of this.particles) {
        const lifeT = p.life / p.max;
        if (p.type === 'spark') {
          if (this.hitstop > 0) fb.px(p.x, p.y, p.ci);
          else { fb.line(p.px, p.py, p.x, p.y, p.ci, lifeT > 0.3 ? 1 : lifeT / 0.3); }
        } else if (p.type === 'chunk') {
          fb.rect(Math.round(p.x), Math.round(p.y), p.size, p.size, p.ci, lifeT > 0.25 ? 1 : lifeT / 0.25);
        } else if (p.type === 'dust') {
          fb.disc(Math.round(p.x), Math.round(p.y - p.r), p.r, LGRAY, lifeT * 0.7);
        } else if (p.type === 'charge') {
          fb.px(p.x, p.y, p.ci);
        } else if (p.type === 'shock') {
          fb.ring(p.x, p.y, p.r - (p.big ? 2.2 : 1.6), p.r, p.big ? WHITE : LGRAY, lifeT * 0.85);
        }
      }
    }
    renderImpacts() {
      const fb = this.fb;
      for (const im of this.impacts) {
        const t = im.age, big = im.tier !== 'light', fin = im.tier === 'finisher';
        const c1 = im.tier === 'player' ? ORANGE : YELLOW, c2 = im.tier === 'player' ? RED : ORANGE;
        const s = fin ? 1.5 : big ? 1.2 : 0.85;
        if (t < 3) {
          fb.disc(im.x, im.y, (4 + t) * s, c1);
          fb.disc(im.x, im.y, (2.5 + t * 0.5) * s, WHITE);
          const L = (10 + t * 3) * s;
          for (const [dx, dy] of [[1, -0.35], [-1, 0.35], [0.3, -1], [-0.25, 1]]) {
            const n = Math.hypot(dx, dy);
            fb.line(im.x, im.y, im.x + (dx / n) * L, im.y + (dy / n) * L, WHITE);
            fb.line(im.x + 1, im.y, im.x + (dx / n) * L * 0.8 + 1, im.y + (dy / n) * L * 0.8, c1);
          }
        } else if (t < 8) {
          const rr = (5 + (t - 3) * 2.2) * s;
          fb.ring(im.x, im.y, rr - 1.6, rr, t < 5 ? c1 : c2, 1 - (t - 3) / 6);
          if (t < 5) fb.disc(im.x, im.y, 2 * s, WHITE);
        } else {
          const rr = (5 + (t - 3) * 2.2) * s;
          fb.ring(im.x, im.y, rr - 1, rr, c2, (14 - t) / 12);
        }
        if (fin && this.hitstop > 0) {
          for (let i = 0; i < 16; i++) {
            const ang = (i / 16) * Math.PI * 2 + (i % 2) * 0.12;
            const r0 = 22 + (i % 3) * 6;
            fb.line(im.x + Math.cos(ang) * r0, im.y + Math.sin(ang) * r0 * 0.7, im.x + Math.cos(ang) * 260, im.y + Math.sin(ang) * 180, WHITE, 0.5);
          }
        }
      }
    }
    // copy framebuffer into a canvas (CSS should scale it with image-rendering: pixelated)
    present(canvas) {
      if (canvas.width !== this.W) { canvas.width = this.W; canvas.height = this.H; }
      canvas.getContext('2d').putImageData(this.fb.img, 0, 0);
    }
    phase() {
      if (this.hitstop > 0) return 'hitstop';
      const a = this.attack;
      if (!a) return this.enemy.vx !== 0 || this.enemy.h > 0 ? 'knockback' : 'idle';
      if (a.phase === 'recover' && (this.enemy.vx !== 0 || this.enemy.h > 0)) return 'knockback';
      return a.phase;
    }
  }

  // ---------------------------------------------------------------- platformer lane (coyote time)
  class CoyoteLane {
    constructor(opts = {}) {
      this.W = opts.width || 256; this.H = opts.height || 88;
      this.floorY = this.H - 22;
      this.ledge = opts.ledge || 112; this.landX = opts.landX || 158;
      this.coyote = opts.coyote ?? 6;
      this.fb = new FB(this.W, this.H);
      this.bg = new FB(this.W, this.H);
      paintBackground(this.bg, this.floorY, opts.seed || 11);
      // carve the pit
      const b = this.bg;
      b.rect(this.ledge, this.floorY, this.landX - this.ledge, this.H - this.floorY, K);
      for (let x = this.ledge + 3; x < this.landX - 3; x += 6) {
        b.rect(x, this.H - 5, 3, 5, GRAY); b.px(x + 1, this.H - 7, LGRAY); b.rect(x, this.H - 6, 3, 1, LGRAY);
      }
      for (let y = this.floorY; y < this.H; y++) { b.px(this.ledge - 1, y, LGRAY); b.px(this.landX, y, LGRAY); }
      this.mask = new Mask(60, 58);
      this.reset();
    }
    reset() {
      this.f = 0; this.x = 40; this.y = 0; this.vy = 0; this.grounded = true; this.sinceGround = 0;
      this.state = 'run'; this.dead = 0; this.trail = []; this.jumpPressed = -99; this.result = '';
    }
    pressJump() {
      this.jumpPressed = this.f;
      const canJump = this.grounded || (this.sinceGround <= this.coyote && this.vy >= 0 && this.state === 'run');
      if (canJump && this.state !== 'dead') {
        this.vy = -4.6; this.grounded = false; this.state = 'jump'; this.sinceGround = 99;
        this.result = this.y === 0 && this.x <= this.ledge ? 'JUMP' : 'COYOTE';
        return true;
      }
      this.result = 'DROP';
      return false;
    }
    update() {
      this.f++;
      if (this.state === 'dead') { if (++this.dead > 50) this.reset(); return; }
      this.x += 1.6;
      const overGround = this.x < this.ledge || this.x > this.landX + 1;
      if (this.grounded && !overGround) { this.grounded = false; this.sinceGround = 0; this.vy = 0; }
      if (!this.grounded) {
        this.sinceGround++;
        this.vy += 0.28; this.y -= this.vy;
        if (this.y <= 0 && overGround && this.vy > 0) { this.y = 0; this.vy = 0; this.grounded = true; this.state = 'run'; }
        if (this.y < -28) { this.state = 'dead'; this.dead = 0; }
      }
      if (this.f % 2 === 0) { this.trail.push({ x: this.x, y: this.y }); if (this.trail.length > 7) this.trail.shift(); }
      if (this.x > this.W + 20) this.reset();
    }
    inCoyote() { return !this.grounded && this.state === 'run' && this.sinceGround <= this.coyote; }
    render() {
      const fb = this.fb;
      fb.buf.set(this.bg.buf);
      // coyote window zone
      if (this.coyote > 0) {
        const zw = Math.round(1.6 * this.coyote);
        const on = this.inCoyote();
        fb.rect(this.ledge, this.floorY - 40, zw, 40, YELLOW, on ? 0.45 : 0.18);
        fb.rect(this.ledge, this.floorY - 40, zw, 1, YELLOW);
      }
      for (let i = 0; i < this.trail.length; i++) {
        const t = this.trail[i];
        fb.disc(Math.round(t.x), Math.round(this.floorY - 9 - t.y), 2, CYAN, (i + 1) / this.trail.length * 0.35);
      }
      if (this.state !== 'dead' || this.dead < 6) {
        const pose = this.state === 'jump' || !this.grounded ? 'lunge' : (Math.floor(this.f / 5) % 2 ? 'lunge' : 'stand');
        drawKnight(this.mask, { pose, shear: this.grounded ? 1 : 0, angle: this.state === 'jump' ? 60 : 30 });
        this.mask.blit(fb, Math.round(this.x - 29), Math.round(this.floorY - 49 - this.y), this.state === 'dead' ? RED : -1);
      }
      if (this.inCoyote()) {
        const left = this.coyote - this.sinceGround;
        for (let i = 0; i < this.coyote; i++) fb.rect(Math.round(this.x - 9 + i * 3), Math.round(this.floorY - 26 - this.y), 2, 2, i < left ? YELLOW : DGRAY);
      }
      if (this.result && this.f - this.jumpPressed < 40) {
        const c = this.result === 'DROP' ? RED : this.result === 'COYOTE' ? YELLOW : CYAN;
        fb.text(this.result, 8, 8, c, 2, K);
      }
    }
    present(canvas) {
      if (canvas.width !== this.W) { canvas.width = this.W; canvas.height = this.H; }
      canvas.getContext('2d').putImageData(this.fb.img, 0, 0);
    }
  }

  global.HitFeel = { Arena, CoyoteLane, FB, Mask, TIERS, ENEMY_ATTACK, FX_ON, FX_OFF, PALETTE: HEX, COLORS: { K, PURPLE, RED, ORANGE, YELLOW, LIME, GREEN, TEAL, NAVY, BLUE, SKY, CYAN, WHITE, LGRAY, GRAY, DGRAY } };
})(typeof window !== 'undefined' ? window : globalThis);
