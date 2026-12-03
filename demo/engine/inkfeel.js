/*
 * InkFeel — 《鬼谷八荒》正统国风工笔水墨 · 60fps 真武侠动作与御剑特效引擎（白衣青金剑修 vs 洪荒凶兽·饕餮）
 * 严格兼容 HitFeel.Arena 60Hz 确定性仿真（side / topdown / iso 三视角 + 无反馈对照画布），
 * 支持 11 件工笔水墨与真 Seedance 2.5 Flash 动作图集（含回退保护），
 * 100% 兼容 file:// 协议双击离线打开（零 crossOrigin / 零 getImageData / 零 toDataURL）。
 */
(function (global) {
  'use strict';

  const S = 3; // 逻辑坐标 (220×110) -> 高清画布 (660×330)
  // Seedance 2.5 Flash 真视频 8 帧待机图集：14 步 Ping-Pong 无缝往返循环，消除首尾跳切
  const PING_PONG = [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1];

  const C = {
    paper0: '#f3ece0',
    paper1: '#e6dec9',
    paper2: '#d5cab0',
    night0: '#10151f',
    night1: '#0a0e16',
    ink0: '#0f1318',       // 焦墨
    ink1: '#1d242c',       // 浓墨
    ink2: '#333e48',       // 重墨
    ink3: '#687580',       // 淡墨
    qingDark: '#1b5766',   // 深苍青
    qing: '#3498a8',       // 苍青灵气
    qingHi: '#7ee6ee',     // 青冥剑芒
    qingCore: '#ebfcff',   // 剑心高光
    goldDark: '#7d5e24',   // 古暗金
    gold: '#cfa64e',       // 青金
    goldHi: '#f7e5a8',     // 金芒
    redDark: '#6b1414',    // 煞血暗红
    red: '#bf2822',        // 朱砂印红
    redHi: '#eb4b3c',      // 赤煞裂芒
    jade0: '#1f6b60',      // 墨玉青
    jade1: '#4dc7b4',      // 灵玉亮青
    ghostHp: '#f3ead2',    // 白金延迟血槽
  };

  // 三视角角色缩放与踩地微调表（动作图集与待机图集躯干 1:1 比例对齐，联调时可精准微调）
  const LAYOUT = {
    side: {
      heroScale: 0.82,
      taotieScale: 0.84,
      heroFootYOffset: 3,
      taotieFootYOffset: 4,
    },
    topdown: {
      heroScale: 0.72,
      taotieScale: 0.78,
    },
    iso: {
      heroScale: 0.70,
      taotieScale: 0.74,
      heroFootYOffset: -2,
      taotieFootYOffset: -1,
    },
  };

  // 全部角色图集帧数与精准锚点契约（待机/动作/移动步态图集严格 1:1 身高比例对齐）
  const SPRITE_SPECS = {
    hero_side_strip:     { frames: 8,  axRatio: 90 / 180,  ayRatio: 172 / 180 },
    hero_action_strip:   { frames: 12, axRatio: 104 / 240, ayRatio: 206 / 220 },
    hero_move_strip:     { frames: 8,  axRatio: 100 / 200, ayRatio: 182 / 190 },
    taotie_side_strip:   { frames: 8,  axRatio: 110 / 220, ayRatio: 212 / 220 },
    taotie_action_strip: { frames: 8,  axRatio: 136 / 260, ayRatio: 226 / 240 },
    taotie_move_strip:   { frames: 8,  axRatio: 115 / 230, ayRatio: 212 / 220 },
    hero_topdown:        { frames: 1,  axRatio: 0.5,       ayRatio: 0.5 },
    hero_topdown_strip:  { frames: 4,  axRatio: 0.5,       ayRatio: 0.5 },
    taotie_topdown:      { frames: 1,  axRatio: 0.5,       ayRatio: 0.5 },
    taotie_topdown_strip:{ frames: 4,  axRatio: 0.5,       ayRatio: 0.5 },
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOut = (t) => {
    t = clamp(t, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };

  // 严格对齐 hitfeel.js 的 2:1 等轴投影（乘以 S=3）
  function isoOrigin(W, H) {
    return { ox: Math.round(W * 0.48) * S, oy: Math.round(H * 0.70) * S };
  }
  function isoProj(ox, oy, u, v, z = 0) {
    return {
      x: ox + ((u - 115) * 0.70 + v * 0.70) * S,
      y: oy + (-(u - 115) * 0.35 + v * 0.35 - z * 0.85) * S,
    };
  }

  // ---------------------------------------------------------------- Asset Loader (file:// safe, zero crossOrigin)
  const SCRIPT_SRC = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';
  function resolveAssetUrl(filename) {
    if (SCRIPT_SRC) {
      try { return new URL('../assets/ink/' + filename, SCRIPT_SRC).href; } catch (_) {}
    }
    return 'assets/ink/' + filename;
  }

  const ASSET_MANIFEST = {
    bg_side: 'bg_side.webp',
    bg_topdown: 'bg_topdown.webp',
    bg_iso: 'bg_iso.webp',
    hero_side_strip: 'hero_side_strip.webp',
    taotie_side_strip: 'taotie_side_strip.webp',
    hero_topdown: 'hero_topdown.webp',
    taotie_topdown: 'taotie_topdown.webp',
    // 新增 4 条真武侠战斗动作图集 + 2 条专属移动步态图集（未落盘时自动平滑回退至待机图集）
    hero_action_strip: 'hero_action_strip.webp',
    taotie_action_strip: 'taotie_action_strip.webp',
    hero_topdown_strip: 'hero_topdown_strip.webp',
    taotie_topdown_strip: 'taotie_topdown_strip.webp',
    hero_move_strip: 'hero_move_strip.webp',
    taotie_move_strip: 'taotie_move_strip.webp',
  };

  const ASSETS = {};
  const TINT_CACHE = new Map();
  let _readyResolve = null;
  const READY_PROMISE = new Promise((res) => { _readyResolve = res; });

  function initAssets() {
    if (typeof Image === 'undefined') {
      if (_readyResolve) _readyResolve(ASSETS);
      return;
    }
    const keys = Object.keys(ASSET_MANIFEST);
    let settled = 0;
    const onDone = () => {
      settled++;
      if (settled >= keys.length && _readyResolve) _readyResolve(ASSETS);
    };
    for (const key of keys) {
      const img = new Image();
      // 严禁设置 img.crossOrigin，确保 file:// 协议双击零 CORS 报错
      img.decoding = 'async';
      img.addEventListener('load', onDone, { once: true });
      img.addEventListener('error', onDone, { once: true });
      img.src = resolveAssetUrl(ASSET_MANIFEST[key]);
      ASSETS[key] = img;
    }
  }
  initAssets();

  function isReady(img) {
    return !!(img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
  }

  // 离屏 Canvas + source-in 剪影缓存（受击纯白闪白 / 苍青身法残影 / 蓄力青光，零像素读回）
  function getTintedAsset(key, color, tag) {
    const img = ASSETS[key];
    if (!isReady(img)) return null;
    const cacheKey = key + ':' + tag;
    let cv = TINT_CACHE.get(cacheKey);
    if (cv) return cv;
    cv = document.createElement('canvas');
    cv.width = img.naturalWidth;
    cv.height = img.naturalHeight;
    const octx = cv.getContext('2d');
    octx.drawImage(img, 0, 0);
    octx.globalCompositeOperation = 'source-in';
    octx.fillStyle = color;
    octx.fillRect(0, 0, cv.width, cv.height);
    octx.globalCompositeOperation = 'source-over';
    TINT_CACHE.set(cacheKey, cv);
    return cv;
  }

  // ---------------------------------------------------------------- Pre-baked lightweight procedural FX sprites
  const FX_SPRITES = {};

  function getShadowSprite() {
    if (FX_SPRITES.shadow) return FX_SPRITES.shadow;
    const cv = document.createElement('canvas');
    cv.width = 96; cv.height = 48;
    const c = cv.getContext('2d');
    const g = c.createRadialGradient(48, 24, 4, 48, 24, 44);
    g.addColorStop(0, 'rgba(12, 16, 20, 0.56)');
    g.addColorStop(0.55, 'rgba(18, 22, 28, 0.28)');
    g.addColorStop(1, 'rgba(18, 22, 28, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(48, 24, 44, 20, 0, 0, Math.PI * 2);
    c.fill();
    FX_SPRITES.shadow = cv;
    return cv;
  }

  function getMistSprite(dark) {
    const key = dark ? 'mistDark' : 'mistLight';
    if (FX_SPRITES[key]) return FX_SPRITES[key];
    const cv = document.createElement('canvas');
    cv.width = 240; cv.height = 84;
    const c = cv.getContext('2d');
    const g = c.createRadialGradient(120, 42, 8, 120, 42, 114);
    if (dark) {
      g.addColorStop(0, 'rgba(126, 230, 238, 0.22)');
      g.addColorStop(0.55, 'rgba(52, 152, 168, 0.09)');
      g.addColorStop(1, 'rgba(10, 14, 22, 0)');
    } else {
      g.addColorStop(0, 'rgba(248, 244, 234, 0.52)');
      g.addColorStop(0.55, 'rgba(220, 232, 234, 0.22)');
      g.addColorStop(1, 'rgba(243, 236, 224, 0)');
    }
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(120, 42, 112, 36, 0, 0, Math.PI * 2);
    c.fill();
    FX_SPRITES[key] = cv;
    return cv;
  }

  function getRuneRingSprite() {
    if (FX_SPRITES.runeRing) return FX_SPRITES.runeRing;
    const sz = 220, half = sz / 2;
    const cv = document.createElement('canvas');
    cv.width = sz; cv.height = sz;
    const c = cv.getContext('2d');
    c.translate(half, half);

    // 淡青金外灵晕
    const g = c.createRadialGradient(0, 0, 56, 0, 0, 106);
    g.addColorStop(0, 'rgba(52, 152, 168, 0)');
    g.addColorStop(0.65, 'rgba(207, 166, 78, 0.14)');
    g.addColorStop(0.85, 'rgba(126, 230, 238, 0.20)');
    g.addColorStop(1, 'rgba(52, 152, 168, 0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, 106, 0, Math.PI * 2); c.fill();

    // 双层暗金古法阵环
    c.strokeStyle = 'rgba(207, 166, 78, 0.85)';
    c.lineWidth = 2.4;
    c.beginPath(); c.arc(0, 0, 88, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 1.4;
    c.strokeStyle = 'rgba(126, 230, 238, 0.72)';
    c.beginPath(); c.arc(0, 0, 74, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(207, 166, 78, 0.52)';
    c.beginPath(); c.arc(0, 0, 56, 0, Math.PI * 2); c.stroke();

    // 八卦三爻符纹 + 十二地支星点
    const trigrams = [[1,1,1],[0,1,1],[1,0,1],[0,0,1],[1,1,0],[0,1,0],[1,0,0],[0,0,0]];
    c.strokeStyle = 'rgba(247, 229, 168, 0.88)';
    c.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      c.save();
      c.rotate((i / 8) * Math.PI * 2);
      for (let b = 0; b < 3; b++) {
        const rr = 60 + b * 4.5;
        if (trigrams[i][b]) {
          c.beginPath(); c.moveTo(-8, -rr); c.lineTo(8, -rr); c.stroke();
        } else {
          c.beginPath();
          c.moveTo(-8, -rr); c.lineTo(-2, -rr);
          c.moveTo(2, -rr); c.lineTo(8, -rr);
          c.stroke();
        }
      }
      c.restore();
    }
    // 十二剑阵刻度
    c.fillStyle = 'rgba(126, 230, 238, 0.9)';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      c.beginPath(); c.arc(Math.cos(a) * 81, Math.sin(a) * 81, 2.2, 0, Math.PI * 2); c.fill();
    }
    FX_SPRITES.runeRing = cv;
    return cv;
  }

  function getFinisherSealSprite() {
    if (FX_SPRITES.finSeal) return FX_SPRITES.finSeal;
    const sz = 72;
    const cv = document.createElement('canvas');
    cv.width = sz; cv.height = sz;
    const c = cv.getContext('2d');
    c.fillStyle = '#b7231d';
    c.beginPath();
    c.roundRect ? c.roundRect(2, 2, sz - 4, sz - 4, 4) : c.rect(2, 2, sz - 4, sz - 4);
    c.fill();
    c.strokeStyle = '#f6efe0';
    c.lineWidth = 2.2;
    c.strokeRect(6, 6, sz - 12, sz - 12);
    c.strokeStyle = 'rgba(246, 239, 224, 0.45)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(sz / 2, 9); c.lineTo(sz / 2, sz - 9);
    c.moveTo(9, sz / 2); c.lineTo(sz - 9, sz / 2);
    c.stroke();
    // 传统朱印右起竖读：右上「万」右下「剑」左上「归」左下「宗」
    c.fillStyle = '#f9f3e6';
    c.font = '900 22px "STKaiti","KaiTi","FangSong","Noto Serif SC",serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('万', sz * 0.72, sz * 0.30);
    c.fillText('剑', sz * 0.72, sz * 0.72);
    c.fillText('归', sz * 0.28, sz * 0.30);
    c.fillText('宗', sz * 0.28, sz * 0.72);
    FX_SPRITES.finSeal = cv;
    return cv;
  }

  // ---------------------------------------------------------------- Calligraphic Drawing Helpers
  function taperedStroke(ctx, pts, wStart, wMid, wEnd, color, alpha = 1) {
    const n = pts.length;
    if (n < 2 || alpha <= 0.004) return;
    const lx = new Float32Array(n), ly = new Float32Array(n);
    const rx = new Float32Array(n), ry = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const w = t < 0.5 ? wStart + (wMid - wStart) * (t * 2) : wMid + (wEnd - wMid) * ((t - 0.5) * 2);
      const p0 = pts[i > 0 ? i - 1 : 0];
      const p1 = pts[i < n - 1 ? i + 1 : n - 1];
      let dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      const nx = -dy * w * 0.5, ny = dx * w * 0.5;
      lx[i] = pts[i][0] + nx; ly[i] = pts[i][1] + ny;
      rx[i] = pts[i][0] - nx; ry[i] = pts[i][1] - ny;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(lx[0], ly[0]);
    for (let i = 1; i < n; i++) ctx.lineTo(lx[i], ly[i]);
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(rx[i], ry[i]);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function inkBlob(ctx, x, y, r, color, alpha = 1) {
    if (alpha <= 0.005 || r <= 0.2) return;
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha * 0.26;
    ctx.beginPath(); ctx.arc(x, y, r * 1.55, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawSmallSeal(ctx, x, y, size, ch, alpha = 0.9) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = C.red;
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = C.paper0;
    ctx.lineWidth = 1.3;
    ctx.strokeRect(x + 2, y + 2, size - 4, size - 4);
    ctx.fillStyle = C.paper0;
    ctx.font = `900 ${Math.round(size * 0.62)}px "STKaiti","KaiTi","FangSong","Noto Serif SC",serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, x + size * 0.5, y + size * 0.5 + 1);
    ctx.restore();
  }

  // 绘制一柄水墨青金飞剑（原点在剑心，剑尖朝 +x）
  function drawSpiritSword(ctx, x, y, angle, length, width, alpha = 1, giant = false) {
    if (alpha <= 0.01) return;
    const half = length * 0.5;
    const hilt = -half * 0.65;
    const tip = half * 1.1;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;

    // 1. 青金灵气外晕（巨剑虚影叠双层玉青辉光）
    if (giant) {
      ctx.fillStyle = 'rgba(52, 152, 168, 0.24)';
      ctx.beginPath();
      ctx.moveTo(hilt - 10, 0);
      ctx.lineTo(hilt + 8, -width * 2.15);
      ctx.lineTo(tip + 14, 0);
      ctx.lineTo(hilt + 8, width * 2.15);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = giant ? 'rgba(126, 230, 238, 0.36)' : 'rgba(52, 152, 168, 0.34)';
    ctx.beginPath();
    ctx.moveTo(hilt - 6, 0);
    ctx.lineTo(hilt + 4, -width * 1.45);
    ctx.lineTo(tip + 6, 0);
    ctx.lineTo(hilt + 4, width * 1.45);
    ctx.closePath();
    ctx.fill();

    // 2. 剑身（苍青玉锋 + 焦墨刃边）
    ctx.fillStyle = giant ? 'rgba(176, 245, 252, 0.88)' : '#d8f6f9';
    ctx.strokeStyle = giant ? C.qingDark : C.ink0;
    ctx.lineWidth = giant ? 2.0 : 1.1;
    ctx.beginPath();
    ctx.moveTo(hilt, -width * 0.58);
    ctx.lineTo(tip - length * 0.22, -width * 0.44);
    ctx.lineTo(tip, 0);
    ctx.lineTo(tip - length * 0.22, width * 0.44);
    ctx.lineTo(hilt, width * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 3. 青金剑脊高光（巨剑附古金符纹刻节）
    ctx.strokeStyle = giant ? C.goldHi : C.qingHi;
    ctx.lineWidth = giant ? 2.4 : 1.3;
    ctx.beginPath();
    ctx.moveTo(hilt + 2, 0);
    ctx.lineTo(tip - 4, 0);
    ctx.stroke();
    if (giant) {
      ctx.strokeStyle = 'rgba(207, 166, 78, 0.85)';
      ctx.lineWidth = 1.3;
      for (let k = 1; k <= 4; k++) {
        const rx = lerp(hilt + 10, tip - length * 0.28, k / 5);
        ctx.beginPath();
        ctx.moveTo(rx - 3, -width * 0.26);
        ctx.lineTo(rx + 2, 0);
        ctx.lineTo(rx - 3, width * 0.26);
        ctx.stroke();
      }
    }

    // 4. 古青金云纹剑格（护手）与剑柄
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = giant ? 3.4 : 2.1;
    ctx.beginPath();
    ctx.moveTo(hilt, -width * 1.55);
    ctx.lineTo(hilt + 3, 0);
    ctx.lineTo(hilt, width * 1.55);
    ctx.stroke();

    ctx.strokeStyle = C.ink1;
    ctx.lineWidth = giant ? 3.2 : 2.0;
    ctx.beginPath();
    ctx.moveTo(hilt, 0);
    ctx.lineTo(hilt - length * 0.24, 0);
    ctx.stroke();

    ctx.fillStyle = C.goldHi;
    ctx.beginPath();
    ctx.arc(hilt - length * 0.24, 0, giant ? 3.4 : 1.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // 绘制 12 节点平滑青金灵气丝带（护体四灵剑实时尾迹）
  function drawQiRibbon(ctx, trail, alpha = 1, widthScale = 1) {
    const n = trail.length;
    if (n < 2 || alpha <= 0.01) return;
    const pts = [];
    for (let i = 0; i < n; i++) pts.push([trail[i].x, trail[i].y]);
    taperedStroke(ctx, pts, 5.8 * widthScale, 3.6 * widthScale, 0.4, C.qing, alpha * 0.56);
    taperedStroke(ctx, pts, 2.6 * widthScale, 1.6 * widthScale, 0.2, C.goldHi, alpha * 0.86);
  }

  // 绘制 14 帧丝滑渐隐飞白剑罡（多层水墨飞白 + 青金月牙剑罡 + 巨剑虚影）
  function drawSilkSwordQi(ctx, sl, isIso) {
    const p = clamp(sl.age / sl.maxAge, 0, 1);
    const fade = Math.pow(1 - p, 1.38);
    if (fade <= 0.01) return;

    const expand = 1 + easeOut(p) * 0.20;
    const rOut = sl.rOut * expand;
    const bandW = (sl.tier === 'finisher' ? 30 : sl.tier === 'heavy' ? 26 : 16) * (1 - p * 0.36);
    const rIn = Math.max(18, rOut - bandW);
    const aFrom = sl.aFrom;
    const aTo = sl.aTo;
    const span = Math.abs(aTo - aFrom);
    if (span < 3) return;

    ctx.save();
    ctx.translate(sl.cx, sl.cy);
    if (isIso) {
      ctx.rotate(-26.5 * Math.PI / 180);
      ctx.scale(1, 0.56);
    }

    const startRad = -aFrom * Math.PI / 180;
    const endRad = -aTo * Math.PI / 180;
    const tailTrim = p * 0.36;
    const effStart = startRad + (endRad - startRad) * tailTrim;
    const steps = 22;
    const rMid = (rIn + rOut) * 0.5;
    const thick = bandW;

    const sampleArc = (radius, t0 = 0, t1 = 1) => {
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const u = t0 + (t1 - t0) * (i / steps);
        const a = effStart + (endRad - effStart) * u;
        pts.push([Math.cos(a) * radius, Math.sin(a) * radius]);
      }
      return pts;
    };

    // 1. 苍青水墨广域晕染底带（通透不糊人）
    taperedStroke(ctx, sampleArc(rMid), 1.5, thick * 1.12, 2.0, C.qing, fade * 0.30);
    // 2. 焦墨狂草主剑弧（纤锐有力）
    taperedStroke(ctx, sampleArc(rMid + thick * 0.06, 0.04, 1), 1.2, thick * 0.48, 1.4, C.ink0, fade * 0.70);
    // 3. 青金灵气月牙主锋
    taperedStroke(ctx, sampleArc(rOut - thick * 0.14, 0.06, 1), 1.0, thick * 0.38, 1.2, C.qingHi, fade * 0.86);
    // 4. 多道「飞白」干笔断续丝线（随消散拉长间隙）
    ctx.save();
    ctx.strokeStyle = C.qingCore;
    ctx.globalAlpha = fade * 0.82;
    ctx.lineCap = 'round';
    const gapBoost = p * 12;
    const antiCCW = endRad < effStart;
    for (const [ratio, lw, d0, d1] of [
      [0.88, 2.2 * (1 - p * 0.4), 16, 7 + gapBoost],
      [0.64, 1.5 * (1 - p * 0.35), 11, 9 + gapBoost * 1.1],
      [0.38, 1.1 * (1 - p * 0.3), 8, 12 + gapBoost * 1.2],
    ]) {
      ctx.lineWidth = Math.max(0.6, lw);
      ctx.setLineDash([d0, d1]);
      ctx.beginPath();
      ctx.arc(0, 0, rIn + (rOut - rIn) * ratio, effStart + (endRad - effStart) * 0.10, endRad, antiCCW);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // 5. 锋利金白剑脊高光线
    taperedStroke(ctx, sampleArc(rOut - 1.2, 0.10, 1), 0.5, 3.6 * (1 - p * 0.45), 1.2, C.goldHi, fade * 0.96);

    // 6. 重击/终结技叠入暗金破煞丝
    if (sl.tier !== 'light') {
      taperedStroke(ctx, sampleArc(rIn + (rOut - rIn) * 0.74, 0.10, 1), 0.6, (sl.tier === 'finisher' ? 3.8 : 2.6) * (1 - p * 0.4), 1.0, C.gold, fade * 0.90);
    }

    // 7. 重击 / 终结技：凝结半透明青金巨剑虚影劈落（置于飞白剑罡上层，晶莹通透）
    if (sl.tier === 'heavy' || sl.tier === 'finisher') {
      const bladeP = clamp(sl.age / 13, 0, 1);
      const bladeAlpha = Math.pow(1 - bladeP, 1.15) * (sl.tier === 'finisher' ? 0.82 : 0.76);
      if (bladeAlpha > 0.02) {
        const swingProg = easeOut(clamp(sl.age / 3.5, 0, 1));
        const curRad = startRad + (endRad - startRad) * (0.34 + swingProg * 0.52);
        const bLen = sl.tier === 'finisher' ? 168 : 142;
        const bW = sl.tier === 'finisher' ? 16 : 13;
        drawSpiritSword(
          ctx,
          Math.cos(curRad) * (bLen * 0.48),
          Math.sin(curRad) * (bLen * 0.48),
          curRad,
          bLen,
          bW,
          bladeAlpha,
          true
        );
      }
    }

    ctx.restore();
  }

  // 绘制饕餮反扑黑红煞气漩涡
  function drawTaotieVortex(ctx, cx, cy, intensity, time, isIso) {
    if (intensity <= 0.02) return;
    ctx.save();
    ctx.translate(cx, cy);
    if (isIso) ctx.scale(1, 0.78);
    const arms = 6;
    for (let i = 0; i < arms; i++) {
      const baseA = time * 0.19 + (i / arms) * Math.PI * 2;
      const pts = [];
      const maxR = 26 + intensity * 46;
      for (let k = 0; k <= 7; k++) {
        const t = k / 7;
        const r = maxR * (1 - t * 0.78);
        const a = baseA + t * 1.45;
        pts.push([Math.cos(a) * r, Math.sin(a) * r * 0.85]);
      }
      taperedStroke(ctx, pts, 1.4, 5.2 * intensity, 0.8, i % 2 === 0 ? C.ink0 : C.redDark, intensity * 0.72);
      if (i % 2 === 1) {
        taperedStroke(ctx, pts, 0.6, 2.2 * intensity, 0.3, C.redHi, intensity * 0.82);
      }
    }
    inkBlob(ctx, 0, 0, 14 + intensity * 14, C.redDark, intensity * 0.34);
    ctx.restore();
  }

  // 绘制饕餮裂空三道黑红水墨妖爪痕（14 帧丝滑消散）
  function drawClawMarks(ctx, cm) {
    const p = clamp(cm.age / cm.maxAge, 0, 1);
    const fade = Math.pow(1 - p, 1.25);
    if (fade <= 0.01) return;
    const grow = easeOut(clamp(cm.age / 3.0, 0, 1));
    ctx.save();
    ctx.translate(cm.x, cm.y);
    ctx.rotate(cm.angle);
    for (let i = -1; i <= 1; i++) {
      const oy = i * 19;
      const len = (82 - Math.abs(i) * 10) * grow * (1 + p * 0.16);
      const pts = [
        [-len * 0.58, oy - 11],
        [-len * 0.15, oy - 3],
        [len * 0.25, oy + 3],
        [len * 0.66, oy + 12],
      ];
      taperedStroke(ctx, pts, 1.8, 12.5 * (1 - p * 0.42), 0.8, C.ink0, fade * 0.94);
      taperedStroke(ctx, pts, 1.2, 6.8 * (1 - p * 0.38), 0.5, C.redHi, fade * 0.95);
      if (p < 0.52) {
        taperedStroke(ctx, pts, 0.5, 2.8, 0.2, '#fff0e0', (1 - p / 0.52) * 0.92);
      }
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- Per-Arena Continuous State (WeakMap)
  function createInkState() {
    const spiritSwords = [];
    for (let i = 0; i < 4; i++) {
      spiritSwords.push({
        idx: i,
        x: 0, y: 0, ang: 0, depth: 0,
        trail: [],
        dartActive: false,
        dartAge: 0,
        dartMax: 14,
        dartStart: { x: 0, y: 0 },
        dartTarget: { x: 0, y: 0 },
        dartCtrl: { x: 0, y: 0 },
      });
    }
    return {
      lastRealFrame: -1,
      time: 0,
      heroPhase: 0,
      taotiePhase: 0,
      // 回位零抖动：亚像素平滑逻辑坐标 + 迟滞保持计时 + 连续移动步态相位
      smoothHeroX: null,
      smoothTaotieX: null,
      prevRawHeroX: null,
      prevRawTaotieX: null,
      heroWalkHold: 0,
      taotieWalkHold: 0,
      heroMovePhase: 0,
      taotieMovePhase: 0,
      heroMoveDir: 1,
      taotieMoveDir: -1,
      heroSt: 0,
      heroStv: 0,
      lastKHurt: 0,
      lastAttackRef: null,
      lastAttackPhase: null,
      lastFinisherHit: -1,
      lastEnemyAtkRef: null,
      lastEnemyAtkPhase: null,
      nextDartIdx: 0,
      spiritSwords,
      ghosts: [],
      slashes: [],
      pierces: [],
      clawMarks: [],
      finisherSwords: [],
      inkMotes: [],
      ringAngle: 0,
      sealAge: -1,
    };
  }

  // ---------------------------------------------------------------- InkRenderer
  class InkRenderer {
    constructor() {
      this.states = new WeakMap();
      this.assets = ASSETS;
    }

    getState(sim) {
      let st = this.states.get(sim);
      if (!st) {
        st = createInkState();
        this.states.set(sim, st);
      }
      return st;
    }

    // 计算当前帧三视角下的角色屏幕锚点坐标（使用亚像素平滑逻辑坐标消除 30Hz 阶梯回位抖动）
    computeAnchors(sim, state) {
      const e = sim.enemy;
      const kx = (state && state.smoothHeroX !== null) ? state.smoothHeroX : sim.knightX();
      const ex = (state && state.smoothTaotieX !== null) ? state.smoothTaotieX : (e.x + sim.enemyAtkDx());
      if (sim.view === 'side') {
        const fy = sim.floorY * S;
        return {
          heroG: { x: kx * S, y: fy },
          heroA: { x: kx * S, y: fy - sim.kH * S },
          heroCore: { x: kx * S, y: fy - sim.kH * S - 58 },
          taotieG: { x: ex * S, y: fy },
          taotieA: { x: ex * S, y: fy - e.h * S },
          taotieCore: { x: ex * S - 10, y: fy - e.h * S - 64 },
        };
      }
      if (sim.view === 'topdown') {
        const cy = Math.round(sim.H * 0.52) * S;
        const ky = cy - sim.kH * 0.42 * S;
        const ey = cy - e.h * 0.42 * S;
        return {
          heroG: { x: kx * S, y: cy + 6 },
          heroA: { x: kx * S, y: ky },
          heroCore: { x: kx * S, y: ky },
          taotieG: { x: ex * S, y: cy + 6 },
          taotieA: { x: ex * S, y: ey },
          taotieCore: { x: ex * S - 8, y: ey },
        };
      }
      // iso 2:1 严格对齐公式
      const { ox, oy } = isoOrigin(sim.W, sim.H);
      const kpG = isoProj(ox, oy, kx, 0, 0);
      const epG = isoProj(ox, oy, ex, 0, 0);
      const kpA = isoProj(ox, oy, kx, 0, sim.kH);
      const epA = isoProj(ox, oy, ex, 0, e.h);
      return {
        ox, oy,
        heroG: kpG,
        heroA: kpA,
        heroCore: { x: kpA.x, y: kpA.y - 52 },
        taotieG: epG,
        taotieA: epA,
        taotieCore: { x: epA.x - 8, y: epA.y - 58 },
      };
    }

    computePoseStates(sim) {
      const e = sim.enemy, fx = sim.fx;
      const ET = (global.HitFeel && global.HitFeel.ENEMY_ATTACK) || { windup: 12, strike: 4, recover: 16 };
      const shakeOn = sim.hitstop > 0 && fx.hitstop ? (sim.realFrame % 2 ? 1 : -1) : 0;
      const jitter = sim.stopTarget === 'enemy' ? shakeOn * S : 0;
      const kJitter = sim.stopTarget === 'player' ? shakeOn * S : 0;
      const st = fx.squash ? e.st : 0;
      let lean = e.hurt > 0 ? 4 * (e.hurt / e.hurtMax) : 0, raise = 0, punch = 0;
      const EA = sim.enemyAtk;
      if (EA) {
        if (EA.phase === 'windup') { const p = easeOut(EA.t / ET.windup); raise = p; lean = 2 * p; }
        else if (EA.phase === 'strike') { punch = 1; lean = -3.2; }
        else { const p = EA.t / ET.recover; punch = p < 0.35 ? 1 : 1 - easeInOut((p - 0.35) / 0.65); lean = -3 * punch; }
      }
      const a = sim.attack;
      let pose = sim.kWalk && Math.floor(sim.simFrame / 6) % 2 ? 'lunge' : 'stand', shear = 0;
      if (a) {
        if (a.phase === 'windup') shear = -a.T.back;
        else if (a.phase === 'active' || a.t < a.T.recover * 0.5) { pose = 'lunge'; shear = 1.4; }
      }
      let angle = sim.swordAngle();
      const reeling = sim.kHurt > 0 || sim.pendingKKB;
      if (reeling) { pose = sim.kH > 0 ? 'lunge' : 'stand'; shear = -2.2; angle = 112; }
      const finCharge = !!(a && a.name === 'finisher' && a.phase === 'windup');
      return { jitter, kJitter, st, lean, raise, punch, EA, ET, a, pose, shear, angle, finCharge, reeling };
    }

    // ---------------------------------------------------------------- 真武侠招式状态机（三视角 + 无反馈对照全覆盖）
    resolveHeroPose(sim, state, ps) {
      const a = ps.a;
      if (sim.view === 'topdown') {
        const hasStrip = isReady(ASSETS.hero_topdown_strip);
        const key = hasStrip ? 'hero_topdown_strip' : 'hero_topdown';
        let frameIdx = 0;
        let rot = Math.sin(state.time * 0.08) * 0.04;
        let scaleMul = 1;
        let liftY = 0;

        if (ps.reeling) {
          frameIdx = hasStrip ? 3 : 0;
          rot = -0.28;
        } else if (a) {
          if (a.name === 'light') {
            if (a.phase === 'windup') {
              const p = easeOut(a.t / a.T.windup);
              frameIdx = hasStrip ? 1 : 0;
              rot = lerp(0, -0.46, p);
            } else if (a.phase === 'active') {
              const p = easeOut(a.t / a.T.active);
              frameIdx = hasStrip ? 2 : 0;
              rot = lerp(-0.42, 0.56, p);
            } else {
              const p = clamp(a.t / a.T.recover, 0, 1);
              frameIdx = hasStrip && p < 0.58 ? 2 : 0;
              rot = p < 0.58 ? lerp(0.56, 0.24, p / 0.58) : lerp(0.24, 0, (p - 0.58) / 0.42);
            }
          } else if (a.name === 'heavy') {
            if (a.phase === 'windup') {
              const p = clamp(a.t / a.T.windup, 0, 1);
              frameIdx = hasStrip ? 1 : 0;
              rot = lerp(0, -0.58, easeOut(p));
              liftY = -14 * Math.sin(Math.PI * p);
              scaleMul = 1 + 0.11 * Math.sin(Math.PI * p);
            } else if (a.phase === 'active') {
              const p = easeOut(a.t / a.T.active);
              frameIdx = hasStrip ? 2 : 0;
              rot = lerp(-0.55, 0.66, p);
              scaleMul = 1 + 0.05 * (1 - p);
            } else {
              const p = clamp(a.t / a.T.recover, 0, 1);
              frameIdx = hasStrip && p < 0.62 ? 2 : 0;
              rot = p < 0.62 ? lerp(0.66, 0.28, p / 0.62) : lerp(0.28, 0, (p - 0.62) / 0.38);
            }
          } else {
            // finisher
            if (a.phase === 'windup') {
              const p = clamp(a.t / a.T.windup, 0, 1);
              frameIdx = hasStrip ? 1 : 0;
              rot = lerp(0, -0.48, easeInOut(p));
              liftY = -22 * easeInOut(p);
              scaleMul = 1 + 0.14 * easeInOut(p);
            } else if (a.phase === 'active') {
              const p = easeOut(a.t / a.T.active);
              frameIdx = hasStrip ? 2 : 0;
              rot = lerp(-0.44, 0.62, p);
              liftY = -22;
              scaleMul = 1.14;
            } else {
              const p = clamp(a.t / a.T.recover, 0, 1);
              const desc = 1 - easeInOut(clamp((p - 0.18) / 0.62, 0, 1));
              frameIdx = hasStrip && p < 0.68 ? 2 : 0;
              rot = lerp(0.60, 0, easeInOut(p));
              liftY = -22 * desc;
              scaleMul = 1 + 0.14 * desc;
            }
          }
        } else {
          // 俯视 90° 行走/待机微摆：由迟滞权重平滑衰减驱动，根除 30Hz 旋转抽搐
          const walkW = clamp(state.heroWalkHold / 6, 0, 1);
          rot = Math.sin(state.time * 0.08) * 0.035 * (1 - walkW) +
                Math.sin(state.heroMovePhase * 0.85) * 0.055 * walkW;
        }
        return { assetKey: key, frameIdx, liftY, rot, shear: 0, scaleMul, isAction: frameIdx !== 0 };
      }

      // side & iso 侧视/斜45°动作状态机
      const idleIdx = PING_PONG[Math.floor(state.heroPhase) % PING_PONG.length];
      const hasAct = isReady(ASSETS.hero_action_strip);
      const hasMove = isReady(ASSETS.hero_move_strip);
      let assetKey = 'hero_side_strip';
      let frameIdx = idleIdx;
      let liftY = 0;
      let shear = ps.shear;
      let isAction = false;

      if (ps.reeling) {
        if (hasAct && (sim.kHurt > 3 || sim.pendingKKB || sim.kH > 1)) {
          assetKey = 'hero_action_strip';
          frameIdx = 10; // F10: hurt_guard
          shear = -0.6;
          isAction = true;
        }
      } else if (a) {
        if (a.name === 'light') {
          if (hasAct) {
            if (a.phase === 'windup') {
              assetKey = 'hero_action_strip'; frameIdx = 0; shear = -0.35; isAction = true;
            } else if (a.phase === 'active') {
              assetKey = 'hero_action_strip'; frameIdx = 1; shear = 0.45; isAction = true;
            } else if (a.t < a.T.recover * 0.68) {
              assetKey = 'hero_action_strip'; frameIdx = 2; shear = 0.25; isAction = true;
            }
          }
        } else if (a.name === 'heavy') {
          if (a.phase === 'windup') {
            const p = clamp(a.t / a.T.windup, 0, 1);
            liftY = -14 * Math.sin(Math.PI * p);
            if (hasAct) {
              assetKey = 'hero_action_strip';
              frameIdx = p < 0.44 ? 3 : 4; // F3 heavy_windup_1 -> F4 heavy_windup_peak
              shear = -0.25;
              isAction = true;
            }
          } else if (a.phase === 'active') {
            const p = clamp(a.t / a.T.active, 0, 1);
            liftY = -4 * (1 - p);
            if (hasAct) {
              assetKey = 'hero_action_strip'; frameIdx = 5; shear = 0.55; isAction = true; // F5 heavy_active
            }
          } else {
            const p = clamp(a.t / a.T.recover, 0, 1);
            if (hasAct && p < 0.72) {
              assetKey = 'hero_action_strip'; frameIdx = 6; shear = 0.2; isAction = true; // F6 heavy_follow
            }
          }
        } else {
          // finisher: 掐诀指天凌空御风 -> 凌空前倾号令万剑齐发 -> 落地回稳
          if (a.phase === 'windup') {
            const p = clamp(a.t / a.T.windup, 0, 1);
            liftY = -22 * easeInOut(p);
            if (hasAct) {
              assetKey = 'hero_action_strip';
              frameIdx = p < 0.42 ? 7 : 8; // F7 finisher_windup_1 -> F8 finisher_windup_peak
              shear = -0.15;
              isAction = true;
            }
          } else if (a.phase === 'active') {
            liftY = -22;
            if (hasAct) {
              assetKey = 'hero_action_strip'; frameIdx = 9; shear = 0.35; isAction = true; // F9 finisher_active
            }
          } else {
            const p = clamp(a.t / a.T.recover, 0, 1);
            const desc = 1 - easeInOut(clamp((p - 0.18) / 0.62, 0, 1));
            liftY = -22 * desc;
            if (hasAct && p < 0.78) {
              assetKey = 'hero_action_strip'; frameIdx = 9; shear = 0.2 * desc; isAction = true;
            }
          }
        }
      } else if (state.heroWalkHold > 0) {
        // 专属移动步态图集 + 迟滞保持连续播放（未落盘时平滑回退待机图集，绝不隔帧硬切）
        if (hasMove) {
          const idx = ((Math.floor(state.heroMovePhase) % PING_PONG.length) + PING_PONG.length) % PING_PONG.length;
          assetKey = 'hero_move_strip';
          frameIdx = PING_PONG[idx];
          shear = state.heroMoveDir * 0.14 * clamp(state.heroWalkHold / 6, 0, 1);
          isAction = true;
        }
      }

      return { assetKey, frameIdx, liftY, rot: 0, shear, scaleMul: 1, isAction };
    }

    resolveTaotiePose(sim, state, ps) {
      const e = sim.enemy;
      const EA = ps.EA;
      const ET = ps.ET;

      if (sim.view === 'topdown') {
        const hasStrip = isReady(ASSETS.taotie_topdown_strip);
        const key = hasStrip ? 'taotie_topdown_strip' : 'taotie_topdown';
        let frameIdx = 0;
        let rot = Math.sin(state.time * 0.07) * 0.035;
        let scaleMul = 1;

        if (e.h > 2 || e.hurt > 0) {
          frameIdx = hasStrip ? 3 : 0;
          const hk = e.hurt > 0 ? e.hurt / Math.max(1, e.hurtMax) : 0;
          rot = 0.28 * hk + (e.h > 2 ? 0.18 : 0);
          scaleMul = 1 + clamp(e.h * 0.009, 0, 0.16);
        } else if (EA) {
          if (EA.phase === 'windup') {
            const p = easeOut(EA.t / ET.windup);
            frameIdx = hasStrip ? 1 : 0;
            rot = lerp(0, 0.44, p);
            scaleMul = 1 + 0.08 * p;
          } else if (EA.phase === 'strike') {
            const p = easeOut(EA.t / ET.strike);
            frameIdx = hasStrip ? 2 : 0;
            rot = lerp(0.38, -0.56, p);
            scaleMul = 1.10;
          } else {
            const p = clamp(EA.t / ET.recover, 0, 1);
            frameIdx = hasStrip && p < 0.56 ? 2 : 0;
            rot = p < 0.56 ? lerp(-0.54, -0.20, p / 0.56) : lerp(-0.20, 0, (p - 0.56) / 0.44);
            scaleMul = 1 + 0.08 * (1 - p);
          }
        } else {
          // 俯视 90° 饕餮行走/待机微摆：由迟滞权重平滑衰减驱动，根除回位抽搐
          const walkW = clamp(state.taotieWalkHold / 6, 0, 1);
          rot = Math.sin(state.time * 0.07) * 0.03 * (1 - walkW) +
                Math.sin(state.taotieMovePhase * 0.85) * 0.05 * walkW;
        }
        return { assetKey: key, frameIdx, rot, shear: 0, scaleMul, isAction: frameIdx !== 0 };
      }

      // side & iso 饕餮动作状态机
      const idleIdx = PING_PONG[Math.floor(state.taotiePhase) % PING_PONG.length];
      const hasAct = isReady(ASSETS.taotie_action_strip);
      const hasMove = isReady(ASSETS.taotie_move_strip);
      let assetKey = 'taotie_side_strip';
      let frameIdx = idleIdx;
      let rot = 0;
      let shear = ps.lean * 0.032 - ps.punch * 0.05;
      let scaleMul = 1 + ps.raise * 0.045;
      let isAction = false;

      if (e.h > 2) {
        if (hasAct) {
          assetKey = 'taotie_action_strip';
          frameIdx = 5; // F5: hurt_airborne
          isAction = true;
          shear = 0;
        }
        // 击飞浮空时随 vy 呈现自然仰倾翻转感
        rot = clamp(-e.vy * 0.052, -0.20, 0.22);
      } else if (e.hurt > 0) {
        if (hasAct) {
          const p = 1 - e.hurt / Math.max(1, e.hurtMax);
          assetKey = 'taotie_action_strip';
          frameIdx = p < 0.62 ? 4 : 6; // F4 hurt_hit -> F6 hurt_recover
          isAction = true;
          shear = ps.lean * 0.012;
        }
      } else if (EA) {
        if (hasAct) {
          if (EA.phase === 'windup') {
            const p = clamp(EA.t / ET.windup, 0, 1);
            assetKey = 'taotie_action_strip';
            frameIdx = p < 0.44 ? 0 : 1; // F0 atk_windup_1 -> F1 atk_windup_peak (人立扬爪)
            isAction = true;
            shear = 0.02 * p;
            scaleMul = 1 + 0.035 * p;
          } else if (EA.phase === 'strike') {
            assetKey = 'taotie_action_strip';
            frameIdx = 2; // F2 atk_strike (全身向左前猛扑挥爪)
            isAction = true;
            shear = -0.04;
            scaleMul = 1.04;
          } else {
            const p = clamp(EA.t / ET.recover, 0, 1);
            if (p < 0.68) {
              assetKey = 'taotie_action_strip';
              frameIdx = 3; // F3 atk_follow (巨爪重拍落地)
              isAction = true;
              shear = -0.02 * (1 - p);
              scaleMul = 1.02;
            }
          }
        }
      } else if (state.taotieWalkHold > 0) {
        // 专属移动步态图集 + 迟滞保持连续播放（未落盘时平滑回退待机图集，绝不隔帧硬切）
        if (hasMove) {
          const idx = ((Math.floor(state.taotieMovePhase) % PING_PONG.length) + PING_PONG.length) % PING_PONG.length;
          assetKey = 'taotie_move_strip';
          frameIdx = PING_PONG[idx];
          shear = 0;
          isAction = true;
        }
      }

      return { assetKey, frameIdx, rot, shear, scaleMul, isAction };
    }

    // 阶段 1：推进亚像素平滑坐标、迟滞移动保持、帧相位与受击弹簧（在 computeAnchors/resolvePose 之前执行，确保零延迟）
    stepKinematics(sim, state, ps) {
      if (sim.realFrame === state.lastRealFrame) return 0;
      const e = sim.enemy;
      const rawKx = sim.knightX();
      const rawEx = e.x + sim.enemyAtkDx();

      if (sim.realFrame < state.lastRealFrame || state.lastRealFrame < 0) {
        state.lastRealFrame = sim.realFrame;
        state.smoothHeroX = rawKx;
        state.prevRawHeroX = rawKx;
        state.smoothTaotieX = rawEx;
        state.prevRawTaotieX = rawEx;
        state.heroWalkHold = 0;
        state.taotieWalkHold = 0;
        state.heroMovePhase = 0;
        state.taotieMovePhase = 0;
        state.heroMoveDir = 1;
        state.taotieMoveDir = -1;
        state.ghosts.length = 0;
        state.slashes.length = 0;
        state.pierces.length = 0;
        state.clawMarks.length = 0;
        state.finisherSwords.length = 0;
        state.inkMotes.length = 0;
        for (const sw of state.spiritSwords) { sw.trail.length = 0; sw.dartActive = false; }
        return 1;
      }

      const rawDt = sim.realFrame - state.lastRealFrame;
      state.lastRealFrame = sim.realFrame;
      const dt = rawDt > 0 ? rawDt : 1;

      const fx = sim.fx;
      const frozen = sim.hitstop > 0 && fx.hitstop;
      const bodyDt = frozen ? 0 : dt;

      state.time += dt;
      state.ringAngle += dt * 0.045;

      // 剑修亚像素平滑坐标 + 迟滞保持（自由行走回位平滑消抖；出招/受击/击退紧跟零延迟）
      const heroFreeWalk = !sim.attack && sim.kHurt === 0 && !sim.pendingKKB && sim.kH === 0 && Math.abs(sim.kVx) < 0.08;
      if (heroFreeWalk) {
        const alphaH = 1 - Math.pow(1 - 0.26, dt);
        state.smoothHeroX = lerp(state.smoothHeroX, rawKx, alphaH);
        if (Math.abs(rawKx - state.smoothHeroX) < 0.02) state.smoothHeroX = rawKx;
        const rawDeltaH = rawKx - state.prevRawHeroX;
        const lagH = rawKx - state.smoothHeroX;
        if (sim.kWalk > 0 || Math.abs(rawDeltaH) > 0.04 || Math.abs(lagH) > 0.18) {
          state.heroWalkHold = 8;
          const dirSig = Math.abs(rawDeltaH) > 0.02 ? rawDeltaH : lagH;
          if (Math.abs(dirSig) > 0.01) state.heroMoveDir = dirSig >= 0 ? 1 : -1;
        } else if (state.heroWalkHold > 0) {
          state.heroWalkHold = Math.max(0, state.heroWalkHold - dt);
        }
      } else {
        state.smoothHeroX = rawKx;
        state.heroWalkHold = 0;
      }
      state.prevRawHeroX = rawKx;

      // 饕餮亚像素平滑坐标 + 迟滞保持
      const taotieFreeWalk = !sim.enemyAtk && e.hurt === 0 && e.h === 0 && Math.abs(e.vx) < 0.08;
      if (taotieFreeWalk) {
        const alphaT = 1 - Math.pow(1 - 0.28, dt);
        state.smoothTaotieX = lerp(state.smoothTaotieX, rawEx, alphaT);
        if (Math.abs(rawEx - state.smoothTaotieX) < 0.02) state.smoothTaotieX = rawEx;
        const rawDeltaT = rawEx - state.prevRawTaotieX;
        const lagT = rawEx - state.smoothTaotieX;
        if (e.walk > 0 || Math.abs(rawDeltaT) > 0.04 || Math.abs(lagT) > 0.18) {
          state.taotieWalkHold = 8;
          const dirSig = Math.abs(rawDeltaT) > 0.02 ? rawDeltaT : lagT;
          if (Math.abs(dirSig) > 0.01) state.taotieMoveDir = dirSig >= 0 ? 1 : -1;
        } else if (state.taotieWalkHold > 0) {
          state.taotieWalkHold = Math.max(0, state.taotieWalkHold - dt);
        }
      } else {
        state.smoothTaotieX = rawEx;
        state.taotieWalkHold = 0;
      }
      state.prevRawTaotieX = rawEx;

      // 待机 Ping-Pong 相位 + 移动步态相位（前进正播、后退回位倒播，顿帧定格）
      const heroSpeed = ps.a ? (ps.a.phase === 'active' ? 0.34 : 0.25) : 0.185;
      const taotieSpeed = ps.EA ? 0.30 : (e.hurt > 0 ? 0.24 : 0.17);
      state.heroPhase = (state.heroPhase + bodyDt * heroSpeed) % PING_PONG.length;
      state.taotiePhase = (state.taotiePhase + bodyDt * taotieSpeed) % PING_PONG.length;

      if (state.heroWalkHold > 0) {
        const stepH = state.heroMoveDir >= 0 ? 0.24 : -0.22;
        state.heroMovePhase = ((state.heroMovePhase + bodyDt * stepH) % PING_PONG.length + PING_PONG.length) % PING_PONG.length;
      }
      if (state.taotieWalkHold > 0) {
        // 饕餮朝左，向左回位/逼近（dir <= 0）为正向步态
        const stepT = state.taotieMoveDir <= 0 ? 0.23 : -0.21;
        state.taotieMovePhase = ((state.taotieMovePhase + bodyDt * stepT) % PING_PONG.length + PING_PONG.length) % PING_PONG.length;
      }

      // 剑修受击弹簧挤压回弹
      if (sim.kHurt > state.lastKHurt && fx.squash) {
        state.heroSt = 0.22;
        state.heroStv = 0;
      }
      state.lastKHurt = sim.kHurt;
      if (!frozen) {
        state.heroStv += -0.32 * state.heroSt - 0.19 * state.heroStv;
        state.heroSt += state.heroStv;
        if (Math.abs(state.heroSt) < 0.001 && Math.abs(state.heroStv) < 0.001) {
          state.heroSt = 0; state.heroStv = 0;
        }
      }

      return dt;
    }

    // 阶段 2：推进特效与残影生命周期（基于平滑后锚点与真实招式帧）
    stepVfx(sim, state, dt, anc, ps, heroPose, taotiePose) {
      if (dt <= 0) return;

      const fx = sim.fx;
      const fxActive = !!(fx.smear || fx.particles || fx.spark || fx.finisherFx);
      const frozen = sim.hitstop > 0 && fx.hitstop;
      const vfxDt = frozen ? dt * 0.35 : dt;

      // 2. 监听招式切入 active -> 派发飞剑穿刺 / 14 帧飞白剑罡 / 巨剑虚影 / 万剑归宗
      const a = sim.attack;
      const aPhase = a ? a.phase : null;
      const enteredActive = a && aPhase === 'active' && (a !== state.lastAttackRef || state.lastAttackPhase !== 'active');
      const missedActiveIntoRecover = a && aPhase === 'recover' && a !== state.lastAttackRef && a.t < 10;
      if ((enteredActive || missedActiveIntoRecover) && fx.smear) {
        const initAge = missedActiveIntoRecover ? (a.T.active + a.t) : 0;
        const hLift = sim.view === 'topdown' ? 0 : heroPose.liftY;
        if (a.name === 'light') {
          const sw = state.spiritSwords[state.nextDartIdx % 4];
          state.nextDartIdx++;
          sw.dartActive = true;
          sw.dartAge = initAge;
          sw.dartMax = 14;
          sw.dartStart = { x: sw.x || anc.heroCore.x - 16, y: sw.y || anc.heroCore.y + hLift - 12 };
          sw.dartTarget = { x: anc.taotieCore.x + 12, y: anc.taotieCore.y + (state.nextDartIdx % 2 ? -8 : 8) };
          sw.dartCtrl = {
            x: (sw.dartStart.x + sw.dartTarget.x) * 0.5,
            y: Math.min(sw.dartStart.y, sw.dartTarget.y) - (sim.view === 'topdown' ? 28 : 34),
          };
          state.pierces.push({
            x0: anc.heroCore.x + 8,
            y0: anc.heroCore.y + hLift,
            x1: anc.taotieCore.x + 16,
            y1: anc.taotieCore.y + (state.nextDartIdx % 2 ? -6 : 6),
            age: initAge,
            maxAge: 14,
          });
          state.slashes.push({
            cx: anc.heroCore.x + (sim.view === 'topdown' ? 4 : 8),
            cy: anc.heroCore.y + hLift + (sim.view === 'side' ? 6 : 0),
            rIn: 24,
            rOut: a.T.smearR * S + 10,
            aFrom: a.T.aWind,
            aTo: a.T.aEnd,
            age: initAge,
            maxAge: 14,
            tier: 'light',
          });
          this.spawnInkMotes(state, anc.taotieCore.x, anc.taotieCore.y, 8, 'light');
        } else if (a.name === 'heavy') {
          state.slashes.push({
            cx: anc.heroCore.x + (sim.view === 'topdown' ? 6 : 12),
            cy: anc.heroCore.y + hLift + (sim.view === 'side' ? 4 : 0),
            rIn: 22,
            rOut: a.T.smearR * S + 20,
            aFrom: a.T.aWind,
            aTo: a.T.aEnd,
            age: initAge,
            maxAge: 14,
            tier: 'heavy',
          });
          this.spawnInkMotes(state, anc.heroCore.x + 48, anc.heroCore.y - 6, 18, 'heavy');
        } else if (a.name === 'finisher') {
          state.slashes.push({
            cx: anc.heroCore.x + 12,
            cy: anc.heroCore.y + hLift + (sim.view === 'side' ? 2 : 0),
            rIn: 20,
            rOut: a.T.smearR * S + 28,
            aFrom: a.T.aWind,
            aTo: a.T.aEnd,
            age: initAge,
            maxAge: 16,
            tier: 'finisher',
          });
          this.spawnWanJianBarrage(state, sim, anc, initAge);
          state.lastFinisherHit = sim.stats.hits + (a.hit ? 0 : 1);
          this.spawnInkMotes(state, anc.taotieCore.x, anc.taotieCore.y, 26, 'finisher');
          state.sealAge = initAge;
        }
      }
      if (sim.finFx > 0 && fx.smear && state.finisherSwords.length === 0 && state.lastFinisherHit !== sim.stats.hits) {
        const elapsed = Math.max(0, (sim.finFxLen || 34) - sim.finFx);
        this.spawnWanJianBarrage(state, sim, anc, elapsed * 0.75);
        state.lastFinisherHit = sim.stats.hits;
        state.sealAge = elapsed;
      }
      state.lastAttackRef = a;
      state.lastAttackPhase = aPhase;

      // 3. 监听饕餮反扑 strike -> 裂空三道黑红妖爪痕
      const EA = sim.enemyAtk;
      const eaPhase = EA ? EA.phase : null;
      const eaEnteredStrike = EA && eaPhase === 'strike' && (EA !== state.lastEnemyAtkRef || state.lastEnemyAtkPhase !== 'strike');
      const eaMissedStrike = EA && eaPhase === 'recover' && EA !== state.lastEnemyAtkRef && EA.t < 10;
      if ((eaEnteredStrike || eaMissedStrike) && fx.smear) {
        state.clawMarks.push({
          x: anc.heroCore.x + 4,
          y: anc.heroCore.y + (sim.view === 'side' ? 4 : 0),
          angle: sim.view === 'topdown' ? -0.45 : (sim.view === 'iso' ? -0.58 : -0.72),
          age: eaMissedStrike ? (4 + EA.t) : 0,
          maxAge: 14,
        });
        this.spawnInkMotes(state, anc.heroCore.x, anc.heroCore.y, 12, 'claw');
      }
      state.lastEnemyAtkRef = EA;
      state.lastEnemyAtkPhase = eaPhase;

      // 4. 护体四灵剑轨道与 12 节点尾迹更新（跟随凌空高度起伏）
      if (fxActive) {
        const t = state.time * 0.044;
        const hLift = sim.view === 'topdown' ? 0 : heroPose.liftY;
        const heroFrame = { x: anc.heroCore.x, y: anc.heroCore.y + hLift };
        for (let i = 0; i < 4; i++) {
          const sw = state.spiritSwords[i];
          const phase = t + i * (Math.PI * 0.5);
          let tx, ty, tang, depth;
          if (sim.view === 'side') {
            tx = heroFrame.x - 16 + Math.cos(phase) * 34;
            ty = heroFrame.y - 16 + Math.sin(phase) * 14 + Math.cos(phase * 2) * 3;
            depth = Math.sin(phase);
            tang = -0.18 + Math.cos(phase) * 0.14;
          } else if (sim.view === 'topdown') {
            tx = heroFrame.x - 4 + Math.cos(phase) * 40;
            ty = heroFrame.y + Math.sin(phase) * 34;
            depth = Math.sin(phase) >= 0 ? 0.5 : -0.5;
            tang = Math.atan2(Math.cos(phase) * 34, -Math.sin(phase) * 40) * 0.35;
          } else {
            const rx = Math.cos(phase) * 34;
            const ry = Math.sin(phase) * 18;
            tx = heroFrame.x - 10 + rx * 0.92 + ry * 0.35;
            ty = heroFrame.y - 12 - rx * 0.34 + ry * 0.65;
            depth = Math.sin(phase);
            tang = -0.42 + Math.cos(phase) * 0.14;
          }

          if (sw.dartActive) {
            sw.dartAge += vfxDt;
            const u = clamp(sw.dartAge / sw.dartMax, 0, 1);
            if (u < 0.52) {
              const k = easeOut(u / 0.52);
              const inv = 1 - k;
              const nx = inv * inv * sw.dartStart.x + 2 * inv * k * sw.dartCtrl.x + k * k * sw.dartTarget.x;
              const ny = inv * inv * sw.dartStart.y + 2 * inv * k * sw.dartCtrl.y + k * k * sw.dartTarget.y;
              tang = Math.atan2(ny - sw.y, nx - sw.x);
              tx = nx; ty = ny;
              depth = 1;
            } else {
              const k = easeInOut((u - 0.52) / 0.48);
              const midX = (sw.dartTarget.x + tx) * 0.5;
              const midY = Math.max(sw.dartTarget.y, ty) + 28;
              const inv = 1 - k;
              const nx = inv * inv * sw.dartTarget.x + 2 * inv * k * midX + k * k * tx;
              const ny = inv * inv * sw.dartTarget.y + 2 * inv * k * midY + k * k * ty;
              tang = Math.atan2(ny - sw.y, nx - sw.x);
              tx = nx; ty = ny;
              depth = 0.8;
            }
            if (sw.dartAge >= sw.dartMax) sw.dartActive = false;
          }

          if (sw.trail.length === 0) {
            sw.x = tx; sw.y = ty; sw.ang = tang; sw.depth = depth;
          } else {
            sw.x = lerp(sw.x, tx, sw.dartActive ? 0.88 : 0.42);
            sw.y = lerp(sw.y, ty, sw.dartActive ? 0.88 : 0.42);
            sw.ang = tang;
            sw.depth = depth;
          }
          if (!frozen || sw.dartActive) {
            sw.trail.unshift({ x: sw.x - Math.cos(sw.ang) * 10, y: sw.y - Math.sin(sw.ang) * 10 });
            if (sw.trail.length > 12) sw.trail.length = 12;
          }
        }
      }

      // 5. 身法水墨残影采样（精确记录真实动作图集 assetKey + frameIdx + 腾跃/旋转姿态！）
      if (fx.smear && !frozen) {
        const heroMovingFast =
          (a && (a.phase === 'active' || (a.phase === 'windup' && (a.dash > 2 || a.name === 'heavy' || a.name === 'finisher')) || (a.phase === 'recover' && a.t < 7))) ||
          Math.abs(sim.kVx) > 0.45 || sim.kHurt > 0;
        if (heroMovingFast && sim.realFrame % 2 === 0) {
          state.ghosts.push({
            actor: 'hero',
            assetKey: heroPose.assetKey,
            frameIdx: heroPose.frameIdx,
            x: anc.heroA.x + ps.kJitter,
            y: anc.heroA.y + (sim.view === 'topdown' ? 0 : heroPose.liftY),
            shear: heroPose.shear,
            rot: heroPose.rot,
            scaleMul: heroPose.scaleMul,
            age: 0,
            maxAge: a && a.name === 'finisher' ? 13 : 10,
          });
        }
        const taotieMovingFast =
          (EA && (EA.phase === 'strike' || (EA.phase === 'windup' && (EA.dash > 4 || EA.t > 5)))) ||
          Math.abs(sim.enemy.vx) > 1.0 || sim.enemy.h > 2;
        if (taotieMovingFast && sim.realFrame % 2 === 0) {
          state.ghosts.push({
            actor: 'taotie',
            assetKey: taotiePose.assetKey,
            frameIdx: taotiePose.frameIdx,
            x: anc.taotieA.x + ps.jitter,
            y: anc.taotieA.y,
            shear: taotiePose.shear,
            rot: taotiePose.rot,
            scaleMul: taotiePose.scaleMul,
            st: ps.st,
            age: 0,
            maxAge: 9,
          });
        }
        if (state.ghosts.length > 10) state.ghosts.splice(0, state.ghosts.length - 10);
      }

      // 6. 推进各类渐隐特效生命周期
      for (let i = state.ghosts.length - 1; i >= 0; i--) {
        state.ghosts[i].age += dt;
        if (state.ghosts[i].age >= state.ghosts[i].maxAge) state.ghosts.splice(i, 1);
      }
      for (let i = state.slashes.length - 1; i >= 0; i--) {
        state.slashes[i].age += vfxDt;
        if (state.slashes[i].age >= state.slashes[i].maxAge) state.slashes.splice(i, 1);
      }
      for (let i = state.pierces.length - 1; i >= 0; i--) {
        state.pierces[i].age += vfxDt;
        if (state.pierces[i].age >= state.pierces[i].maxAge) state.pierces.splice(i, 1);
      }
      for (let i = state.clawMarks.length - 1; i >= 0; i--) {
        state.clawMarks[i].age += vfxDt;
        if (state.clawMarks[i].age >= state.clawMarks[i].maxAge) state.clawMarks.splice(i, 1);
      }
      for (let i = state.finisherSwords.length - 1; i >= 0; i--) {
        const fs = state.finisherSwords[i];
        fs.age += (frozen ? dt * 0.45 : dt);
        if (fs.age >= fs.delay + fs.dur) state.finisherSwords.splice(i, 1);
      }
      for (let i = state.inkMotes.length - 1; i >= 0; i--) {
        const m = state.inkMotes[i];
        m.age += vfxDt;
        m.x += m.vx * vfxDt;
        m.y += m.vy * vfxDt;
        m.vx *= 0.94;
        m.vy = m.vy * 0.94 - 0.04;
        if (m.age >= m.maxAge) state.inkMotes.splice(i, 1);
      }
      if (state.sealAge >= 0) {
        state.sealAge += dt;
        if (sim.finFx <= 0 && state.sealAge > 38) state.sealAge = -1;
      }
    }

    spawnInkMotes(state, cx, cy, count, kind) {
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + (state.time * 0.37 + i * 1.13);
        const sp = 1.2 + ((i * 37) % 10) * 0.35;
        state.inkMotes.push({
          x: cx + Math.cos(ang) * (6 + (i % 4) * 5),
          y: cy + Math.sin(ang) * (6 + (i % 3) * 5),
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp - 0.5,
          r: 1.5 + (i % 3) * 1.1,
          col: kind === 'claw' ? (i % 2 ? C.redHi : C.ink0) : (i % 3 === 0 ? C.goldHi : (i % 2 === 0 ? C.qingHi : C.ink1)),
          age: 0,
          maxAge: 14 + (i % 5) * 3,
        });
      }
      if (state.inkMotes.length > 52) state.inkMotes.splice(0, state.inkMotes.length - 52);
    }

    spawnWanJianBarrage(state, sim, anc, initAge = 0) {
      state.finisherSwords.length = 0;
      const tx = anc.taotieCore.x;
      const ty = anc.taotieCore.y;
      for (let i = 0; i < 12; i++) {
        const u = i / 11;
        let sx, sy, ex, ey;
        if (sim.view === 'side') {
          sx = anc.heroCore.x - 125 + (i % 4) * 32;
          sy = 46 + u * 165;
          ex = tx + 215 + (i % 3) * 26;
          ey = ty + (u - 0.5) * 86;
        } else if (sim.view === 'topdown') {
          const fanA = -0.92 + u * 1.84;
          sx = anc.heroCore.x - 115 * Math.cos(fanA * 0.45);
          sy = anc.heroCore.y + Math.sin(fanA) * 124;
          ex = tx + 205;
          ey = ty - Math.sin(fanA) * 58;
        } else {
          sx = anc.heroCore.x - 125 + u * 52;
          sy = anc.heroCore.y - 96 + u * 140;
          ex = tx + 190;
          ey = ty - 78 + (u - 0.5) * 68;
        }
        state.finisherSwords.push({
          sx, sy, ex, ey,
          delay: i * 1.25,
          dur: 22,
          age: initAge,
          len: 86 + (i % 3) * 16,
          width: 7.4 + (i % 2) * 1.8,
        });
      }
    }

    // ---------------------------------------------------------------- Unified Character Renderer (Idle + Action + Flash + Ghost)
    drawHeroFrame(ctx, view, assetKey, frameIdx, x, y, opts) {
      const { scaleMul = 1, shear = 0, rot = 0, st = 0, flash = false, charge = false, ghostAlpha = 0, time = 0, isAction = false } = opts;
      const spec = SPRITE_SPECS[assetKey];
      if (!spec) return;

      let src = ASSETS[assetKey];
      if (ghostAlpha > 0) src = getTintedAsset(assetKey, C.qing, 'ghost');
      else if (flash) src = getTintedAsset(assetKey, '#ffffff', 'white');
      if (!src || (src instanceof HTMLImageElement && !isReady(src))) return;
      const chargeOverlay = (!ghostAlpha && !flash && charge) ? getTintedAsset(assetKey, '#a8f6ff', 'charge') : null;

      const totalW = src.naturalWidth || src.width;
      const fh = src.naturalHeight || src.height;
      const fw = totalW / spec.frames;
      const clampedIdx = clamp(frameIdx, 0, spec.frames - 1);
      const ax = fw * spec.axRatio;
      const ay = fh * spec.ayRatio;

      if (view === 'topdown') {
        const breath = ghostAlpha > 0 || isAction ? 1 : 1 + Math.sin(time * 0.09) * 0.018;
        const sc = LAYOUT.topdown.heroScale * scaleMul;
        ctx.save();
        if (ghostAlpha > 0) ctx.globalAlpha = ghostAlpha;
        ctx.translate(x, y);
        if (rot) ctx.rotate(rot);
        ctx.scale(sc * breath * (1 - st * 0.45), sc * breath * (1 + st * 0.55));
        ctx.drawImage(src, clampedIdx * fw, 0, fw, fh, -ax, -ay, fw, fh);
        if (chargeOverlay) {
          ctx.globalAlpha = 0.36;
          ctx.drawImage(chargeOverlay, clampedIdx * fw, 0, fw, fh, -ax, -ay, fw, fh);
        }
        ctx.restore();
        return;
      }

      const cfg = view === 'iso' ? LAYOUT.iso : LAYOUT.side;
      const sc = cfg.heroScale * scaleMul;
      const breath = ghostAlpha > 0 || isAction ? 1 : 1 + Math.sin(time * 0.085) * 0.012;
      const sx = sc * (1 + st * 0.55);
      const sy = sc * breath * (1 - st * 0.42);

      ctx.save();
      if (ghostAlpha > 0) ctx.globalAlpha = ghostAlpha;
      ctx.translate(x, y + cfg.heroFootYOffset);
      if (shear) ctx.transform(1, 0, -shear * 0.048, 1, 0, 0);
      if (rot) ctx.rotate(rot);
      ctx.scale(sx, sy);
      ctx.drawImage(src, clampedIdx * fw, 0, fw, fh, -ax, -ay, fw, fh);
      if (chargeOverlay) {
        ctx.globalAlpha = 0.36;
        ctx.drawImage(chargeOverlay, clampedIdx * fw, 0, fw, fh, -ax, -ay, fw, fh);
      }
      ctx.restore();
    }

    drawTaotieFrame(ctx, view, assetKey, frameIdx, x, y, opts) {
      const { scaleMul = 1, shear = 0, rot = 0, st = 0, flash = false, ghostAlpha = 0, time = 0, isAction = false } = opts;
      const spec = SPRITE_SPECS[assetKey];
      if (!spec) return;

      let src = ASSETS[assetKey];
      if (ghostAlpha > 0) src = getTintedAsset(assetKey, '#6e1f24', 'ghost');
      else if (flash) src = getTintedAsset(assetKey, '#fffef8', 'white');
      if (!src || (src instanceof HTMLImageElement && !isReady(src))) return;

      const totalW = src.naturalWidth || src.width;
      const fh = src.naturalHeight || src.height;
      const fw = totalW / spec.frames;
      const clampedIdx = clamp(frameIdx, 0, spec.frames - 1);
      const ax = fw * spec.axRatio;
      const ay = fh * spec.ayRatio;

      if (view === 'topdown') {
        const breath = ghostAlpha > 0 || isAction ? 1 : 1 + Math.sin(time * 0.075) * 0.02;
        const sc = LAYOUT.topdown.taotieScale * scaleMul;
        ctx.save();
        if (ghostAlpha > 0) ctx.globalAlpha = ghostAlpha;
        ctx.translate(x, y);
        if (rot) ctx.rotate(rot);
        ctx.scale(sc * breath * (1 - st * 0.48), sc * breath * (1 + st * 0.62));
        ctx.drawImage(src, clampedIdx * fw, 0, fw, fh, -ax, -ay, fw, fh);
        ctx.restore();
        return;
      }

      const cfg = view === 'iso' ? LAYOUT.iso : LAYOUT.side;
      const sc = cfg.taotieScale * scaleMul;
      const breath = ghostAlpha > 0 || isAction ? 0 : Math.sin(time * 0.075) * 0.018;
      const sx = sc * (1 + st * 0.56 - breath * 0.6);
      const sy = sc * (1 - st * 0.44 + breath);

      ctx.save();
      if (ghostAlpha > 0) ctx.globalAlpha = ghostAlpha;
      ctx.translate(x, y + cfg.taotieFootYOffset);
      if (shear) ctx.transform(1, 0, shear, 1, 0, 0);
      if (rot) {
        // 击飞浮空时围绕躯干中段轻旋，避免绕脚底大摆动
        const pivotY = -fh * 0.42 * sy;
        ctx.translate(0, pivotY);
        ctx.rotate(rot);
        ctx.translate(0, -pivotY);
      }
      ctx.scale(sx, sy);
      ctx.drawImage(src, clampedIdx * fw, 0, fw, fh, -ax, -ay, fw, fh);
      ctx.restore();
    }

    // ---------------------------------------------------------------- HUD & Impact FX
    renderImpact(ctx, sim, im, ix, iy) {
      const t = im.age, big = im.tier !== 'light', fin = im.tier === 'finisher';
      const s = fin ? 1.48 : big ? 1.15 : 0.85;
      const isPlayer = im.tier === 'player';
      const colMain = isPlayer ? C.redHi : (fin ? C.goldHi : C.qingHi);
      const colEdge = isPlayer ? C.ink0 : (fin ? C.red : C.ink0);

      if (t < 4) {
        const L = (26 + t * 9.5) * s;
        for (const [dx, dy, col] of [
          [1, -0.35, colEdge], [-1, 0.35, colEdge],
          [0.3, -1, colMain], [-0.25, 1, colMain],
          [0.75, 0.68, C.gold], [-0.75, -0.68, C.gold],
        ]) {
          const n = Math.hypot(dx, dy);
          taperedStroke(ctx, [
            [ix, iy],
            [ix + (dx / n) * L * 0.5, iy + (dy / n) * L * 0.5],
            [ix + (dx / n) * L, iy + (dy / n) * L],
          ], 5.4 * s, 3.0 * s, 0.35, col, 0.92);
        }
        inkBlob(ctx, ix, iy, (8 + t * 2) * s, colMain, 0.82);
        inkBlob(ctx, ix, iy, (4 + t * 0.8) * s, '#ffffff', 0.96);
      } else {
        const rr = (15 + (t - 3) * 6.8) * s;
        const al = Math.max(0, (14 - t) / 11);
        ctx.save();
        ctx.globalAlpha = al * 0.82;
        ctx.strokeStyle = t < 7 ? colMain : colEdge;
        ctx.lineWidth = Math.max(1.2, 4.2 * al);
        ctx.beginPath(); ctx.arc(ix, iy, rr, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      if (fin && sim.hitstop > 0) {
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2 + (i % 2) * 0.12;
          const r0 = 58 + (i % 3) * 16;
          taperedStroke(ctx, [
            [ix + Math.cos(ang) * r0, iy + Math.sin(ang) * r0 * 0.72],
            [ix + Math.cos(ang) * 410, iy + Math.sin(ang) * 270],
          ], 0.8, 1.8, 2.6, i % 3 === 0 ? C.goldHi : C.qingHi, 0.52);
        }
      }
    }

    // 古风墨玉暗金血槽（清晰呈现白金延迟血条残影 hpGhost）
    renderJadeHpBar(ctx, x, y, w, h, hp, ghost, fx, fill0, fill1) {
      ctx.save();
      ctx.fillStyle = 'rgba(10, 14, 20, 0.88)';
      ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
      ctx.fillStyle = '#151e22';
      ctx.fillRect(x, y, w, h);
      if (fx.hpGhost && ghost > hp) {
        const gw = Math.max(1, Math.round(w * clamp(ghost, 0, 1)));
        ctx.fillStyle = C.ghostHp;
        ctx.fillRect(x, y, gw, h);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + gw - 2, y, 2, h);
      }
      const fw = Math.round(w * clamp(hp, 0, 1));
      if (fw > 0) {
        ctx.fillStyle = fill0;
        ctx.fillRect(x, y, fw, h);
        ctx.fillStyle = fill1;
        ctx.fillRect(x, y, fw, Math.max(2, Math.floor(h * 0.42)));
      }
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x - 1.5, y - 1.5, w + 3, h + 3);
      ctx.fillStyle = C.goldHi;
      const my = y + h * 0.5;
      for (const ex of [x - 3, x + w + 3]) {
        ctx.beginPath();
        ctx.moveTo(ex, my - 3); ctx.lineTo(ex + 3, my);
        ctx.lineTo(ex, my + 3); ctx.lineTo(ex - 3, my);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    renderNumber(ctx, x, y, text, isCrit, isPlayerHurt, age, dark) {
      const al = age > 32 ? Math.max(0, 1 - (age - 32) / 14) : 1;
      const pop = age < 3 ? 1.28 : 1;
      const sz = Math.round((isCrit ? 30 : 21) * pop);
      ctx.save();
      ctx.globalAlpha = al;
      ctx.font = `900 ${sz}px "STKaiti","KaiTi","FangSong","Noto Serif SC",serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = isCrit ? 4.5 : 3.5;
      ctx.lineJoin = 'round';
      if (isPlayerHurt) {
        ctx.strokeStyle = dark ? '#090b0f' : C.paper0;
        ctx.strokeText(text, x, y);
        ctx.fillStyle = C.redHi;
        ctx.fillText(text, x, y);
      } else if (isCrit) {
        ctx.strokeStyle = '#12161d';
        ctx.strokeText(text, x, y);
        ctx.fillStyle = text.endsWith('!') ? C.goldHi : C.red;
        ctx.fillText(text, x, y);
      } else {
        ctx.strokeStyle = dark ? C.ink0 : C.paper0;
        ctx.strokeText(text, x, y);
        ctx.fillStyle = dark ? C.qingCore : C.ink0;
        ctx.fillText(text, x, y);
      }
      ctx.restore();
    }

    renderTag(ctx, x, y, text, age) {
      const al = age > 24 ? Math.max(0, 1 - (age - 24) / 10) : 1;
      ctx.save();
      ctx.globalAlpha = al;
      ctx.font = '900 13px "Noto Sans SC",sans-serif';
      const tw = ctx.measureText(text).width + 12;
      ctx.fillStyle = 'rgba(14, 18, 24, 0.90)';
      ctx.fillRect(x - tw * 0.5, y - 9, tw, 18);
      ctx.strokeStyle = text === 'BUFFER' ? C.gold : C.redHi;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - tw * 0.5, y - 9, tw, 18);
      ctx.fillStyle = text === 'BUFFER' ? C.goldHi : '#ff8e7e';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 0.5);
      ctx.restore();
    }

    renderMistLayer(ctx, CW, CH, time, dark) {
      const mist = getMistSprite(dark);
      ctx.save();
      const baseA = dark ? 0.34 : 0.28;
      for (let i = 0; i < 3; i++) {
        const speed = 0.24 + i * 0.11;
        const mx = ((time * speed + i * 240) % (CW + 260)) - 250;
        const my = CH - 72 - i * 24 + Math.sin(time * 0.02 + i * 2.1) * 6;
        ctx.globalAlpha = baseA * (1 - i * 0.18);
        ctx.drawImage(mist, mx, my, 250, 74);
      }
      ctx.restore();
    }

    // 蓄力剑阵（12 柄悬浮剑阵 + 旋转暗金符环）
    renderFinisherWindupAura(ctx, cx, cy, p, ringAngle, isIso) {
      const ease = easeOut(p);
      const ring = getRuneRingSprite();
      const sz = 118 + ease * 62;
      ctx.save();
      ctx.translate(cx, cy);
      if (isIso) ctx.scale(1, 0.72);
      ctx.globalAlpha = clamp(ease * 0.92, 0, 0.92);
      ctx.rotate(ringAngle);
      ctx.drawImage(ring, -sz * 0.5, -sz * 0.5, sz, sz);
      ctx.restore();

      for (let i = 0; i < 12; i++) {
        const u = i / 11;
        const a = -Math.PI * 0.85 + u * Math.PI * 1.15;
        const r = (46 + ease * 42) + (i % 2) * 8;
        const sx = cx + Math.cos(a) * r;
        const sy = cy + Math.sin(a) * r * (isIso ? 0.65 : 0.88) - 8;
        const aim = isIso ? -0.45 : 0.06 * (u - 0.5);
        drawSpiritSword(ctx, sx, sy, aim, 34 + ease * 14, 3.6, ease * 0.92, false);
      }
    }

    // 终结技「万剑归宗」12 道巨型飞剑流光贯穿 + 贯穿震波
    renderWanJianBarrage(ctx, state, anc, view) {
      let maxHitGlow = 0;
      for (const fs of state.finisherSwords) {
        const local = fs.age - fs.delay;
        if (local < 0 || local > fs.dur) continue;
        const p = local / fs.dur;
        if (p > 0.32 && p < 0.72) maxHitGlow = Math.max(maxHitGlow, 1 - Math.abs(p - 0.52) / 0.2);
        const headP = easeOut(clamp(p * 1.15, 0, 1));
        const tailP = easeOut(clamp((p - 0.18) * 1.22, 0, 1));
        const xHead = lerp(fs.sx, fs.ex, headP);
        const yHead = lerp(fs.sy, fs.ey, headP);
        const xTail = lerp(fs.sx, fs.ex, tailP);
        const yTail = lerp(fs.sy, fs.ey, tailP);
        const ang = Math.atan2(fs.ey - fs.sy, fs.ex - fs.sx);
        const alpha = p > 0.72 ? (1 - p) / 0.28 : Math.min(1, p * 4.5);

        taperedStroke(ctx, [[xTail, yTail], [xHead, yHead]], 0.8, fs.width * 2.5, fs.width * 1.15, C.qing, alpha * 0.58);
        taperedStroke(ctx, [[xTail, yTail], [xHead, yHead]], 0.5, fs.width * 1.15, fs.width * 0.62, C.goldHi, alpha * 0.88);
        taperedStroke(ctx, [[lerp(xTail, xHead, 0.35), lerp(yTail, yHead, 0.35)], [xHead, yHead]], 0.4, fs.width * 0.65, 1.2, '#ffffff', alpha * 0.96);
        drawSpiritSword(ctx, xHead, yHead, ang, fs.len, fs.width, alpha * 0.98, true);
      }
      if (maxHitGlow > 0.05 && anc) {
        ctx.save();
        ctx.translate(anc.taotieCore.x, anc.taotieCore.y);
        if (view === 'iso') ctx.scale(1, 0.6);
        ctx.globalAlpha = maxHitGlow * 0.68;
        ctx.strokeStyle = C.qingHi;
        ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.arc(0, 0, 32 + (1 - maxHitGlow) * 52, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = C.goldHi;
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(0, 0, 18 + (1 - maxHitGlow) * 76, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
    }

    renderOverlays(ctx, sim, state, CW, CH, finK, isoEdge) {
      const fx = sim.fx;
      if (finK > 0) {
        const bar = Math.round(22 * finK);
        ctx.fillStyle = '#090c12';
        ctx.fillRect(0, 0, CW, bar);
        ctx.fillRect(0, CH - bar, CW, bar);
        ctx.fillStyle = `rgba(207, 166, 78, ${(0.5 * finK).toFixed(3)})`;
        ctx.fillRect(0, bar, CW, 1.5);
        ctx.fillRect(0, CH - bar - 1.5, CW, 1.5);

        const seal = getFinisherSealSprite();
        const age = state.sealAge >= 0 ? state.sealAge : 8;
        const stampScale = age < 4 ? lerp(1.36, 1.0, easeOut(age / 4)) : 1.0;
        const sz = 58 * stampScale;
        ctx.save();
        ctx.globalAlpha = clamp(finK * 0.95, 0, 0.95);
        ctx.drawImage(seal, CW - 44 - sz * 0.5, CH - bar - 38 - sz * 0.5, sz, sz);
        ctx.restore();
      }
      if (sim.screenFlash > 0) {
        ctx.save();
        ctx.fillStyle = '#f6fcff';
        ctx.globalAlpha = sim.screenFlash === 2 ? 0.52 : 0.24;
        ctx.fillRect(0, 0, CW, CH);
        ctx.restore();
      }
      if (sim.hurtEdge > 0) {
        ctx.save();
        if (isoEdge) {
          const gr = ctx.createLinearGradient(CW, 0, CW - 66, 0);
          gr.addColorStop(0, `rgba(191, 40, 34, ${(0.82 * sim.hurtEdge).toFixed(3)})`);
          gr.addColorStop(1, 'rgba(191, 40, 34, 0)');
          ctx.fillStyle = gr;
          ctx.fillRect(CW - 66, 0, 66, CH * 0.78);
          const gt = ctx.createLinearGradient(0, 0, 0, 42);
          gt.addColorStop(0, `rgba(145, 24, 20, ${(0.72 * sim.hurtEdge).toFixed(3)})`);
          gt.addColorStop(1, 'rgba(145, 24, 20, 0)');
          ctx.fillStyle = gt;
          ctx.fillRect(CW * 0.38, 0, CW * 0.62, 42);
        } else {
          const gr = ctx.createLinearGradient(CW, 0, CW - 62, 0);
          gr.addColorStop(0, `rgba(191, 40, 34, ${(0.82 * sim.hurtEdge).toFixed(3)})`);
          gr.addColorStop(1, 'rgba(191, 40, 34, 0)');
          ctx.fillStyle = gr;
          ctx.fillRect(CW - 62, 0, 62, CH);
        }
        ctx.restore();
      }
      if (sim.showHud && fx.numbers && sim.combo >= 2) {
        const dark = finK > 0.35;
        ctx.save();
        ctx.font = '900 28px "STKaiti","KaiTi","FangSong","Noto Serif SC",serif';
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        const txt = `${sim.combo} 连斩`;
        ctx.lineWidth = 4;
        ctx.strokeStyle = dark ? C.ink0 : C.paper0;
        ctx.strokeText(txt, 16, 12);
        ctx.fillStyle = dark ? C.goldHi : C.ink0;
        ctx.fillText(txt, 16, 12);
        const tw = ctx.measureText(txt).width;
        drawSmallSeal(ctx, 22 + tw, 14, 22, '斩', 0.94);
        ctx.restore();
      }
    }

    // ---------------------------------------------------------------- Main Render Entry
    present(sim, canvas) {
      const CW = sim.W * S, CH = sim.H * S;
      if (canvas.width !== CW || canvas.height !== CH) {
        canvas.width = CW; canvas.height = CH;
      }
      const ctx = canvas.getContext('2d');
      const e = sim.enemy, fx = sim.fx, f = sim.realFrame;
      const finK = sim.finFxLen ? sim.finFxEnvelope() : 0;
      const dark = finK > 0.35;
      const fxActive = !!(fx.smear || fx.particles || fx.spark || fx.finisherFx);
      const sx = (sim.shakeRawX || 0) * S, sy = (sim.shakeRawY || 0) * S;

      const state = this.getState(sim);
      const ps = this.computePoseStates(sim);
      const dt = this.stepKinematics(sim, state, ps);
      const anc = this.computeAnchors(sim, state);
      const finalHeroPose = this.resolveHeroPose(sim, state, ps);
      const finalTaotiePose = this.resolveTaotiePose(sim, state, ps);
      this.stepVfx(sim, state, dt, anc, ps, finalHeroPose, finalTaotiePose);
      const heroLiftY = sim.view === 'topdown' ? 0 : finalHeroPose.liftY;

      ctx.save();
      ctx.fillStyle = dark ? C.night1 : C.paper2;
      ctx.fillRect(0, 0, CW, CH);
      ctx.translate(sx, sy);

      // 1. 底图（三视角 660×330 工笔水墨 WebP；未加载完成前以宣纸底色兜底）
      const bgKey = sim.view === 'topdown' ? 'bg_topdown' : (sim.view === 'iso' ? 'bg_iso' : 'bg_side');
      const bgImg = ASSETS[bgKey];
      if (isReady(bgImg)) {
        if (sim.view === 'iso') {
          ctx.drawImage(bgImg, -18, -10, CW + 36, CH + 44);
        } else {
          ctx.drawImage(bgImg, -14, -10, CW + 28, CH + 20);
        }
      } else {
        ctx.fillStyle = C.paper0;
        ctx.fillRect(-14, -10, CW + 28, CH + 20);
      }

      // 2. 终结技「万剑归宗」丝滑切入暗夜破境天象（精准公式 rgba(10,14,22,0.72*finK)）
      if (finK > 0.01) {
        ctx.fillStyle = `rgba(10, 14, 22, ${(0.72 * finK).toFixed(3)})`;
        ctx.fillRect(-20, -20, CW + 40, CH + 40);
      }

      // 3. 轻盈飘动的水墨山岚灵雾（背景层）
      if (fxActive) {
        this.renderMistLayer(ctx, CW, CH, state.time, dark);
      }

      // 4. 接地水墨投影（随击飞/腾跃/御风凌空高度动态收缩变淡，稳固空间感）
      const shadowImg = getShadowSprite();
      const totalHeroAir = sim.kH + Math.max(0, -finalHeroPose.liftY) / S;
      const kShScale = clamp(1 - totalHeroAir * 0.015, 0.42, 1);
      const eShScale = clamp(1 - e.h * 0.014, 0.45, 1);
      ctx.save();
      ctx.globalAlpha = dark ? 0.85 : 0.72;
      if (sim.view === 'topdown') {
        ctx.drawImage(shadowImg, anc.heroG.x - 36 * kShScale, anc.heroG.y - 20 * kShScale, 72 * kShScale, 40 * kShScale);
        ctx.drawImage(shadowImg, anc.taotieG.x - 52 * eShScale, anc.taotieG.y - 28 * eShScale, 104 * eShScale, 56 * eShScale);
      } else {
        ctx.drawImage(shadowImg, anc.heroG.x - 40 * kShScale, anc.heroG.y - 10 * kShScale, 80 * kShScale, 24 * kShScale);
        ctx.drawImage(shadowImg, anc.taotieG.x - 58 * eShScale, anc.taotieG.y - 14 * eShScale, 116 * eShScale, 32 * eShScale);
      }
      ctx.restore();

      // 5. 地面水墨震波与尘雾（位于角色脚下）
      if (fx.particles) {
        for (const p of sim.particles) {
          const lt = p.life / p.max;
          if (p.type === 'shock') {
            ctx.save();
            ctx.globalAlpha = lt * 0.78;
            ctx.strokeStyle = dark ? C.qingHi : (p.big ? C.qingDark : C.ink1);
            ctx.lineWidth = p.big ? 4.4 : 2.6;
            if (sim.view === 'iso') {
              const sp = isoProj(anc.ox, anc.oy, p.u, p.v, 0);
              ctx.beginPath(); ctx.ellipse(sp.x, sp.y, p.r * S, p.r * S * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
            } else if (sim.view === 'topdown') {
              const cy = Math.round(sim.H * 0.52) * S;
              ctx.beginPath(); ctx.arc(p.u * S, cy + p.v * S, p.r * S, 0, Math.PI * 2); ctx.stroke();
            } else {
              ctx.beginPath(); ctx.ellipse(p.x * S, sim.floorY * S, p.r * S, p.r * S * 0.32, 0, 0, Math.PI * 2); ctx.stroke();
            }
            ctx.restore();
          } else if (p.type === 'dust') {
            if (sim.view === 'iso') {
              const sp = isoProj(anc.ox, anc.oy, p.u, p.v, p.z);
              inkBlob(ctx, sp.x, sp.y, p.r * 3.0, dark ? '#8ca8b4' : C.ink3, lt * 0.34);
            } else if (sim.view === 'topdown') {
              const cy = Math.round(sim.H * 0.52) * S;
              inkBlob(ctx, p.u * S, cy + p.v * S, p.r * 2.8, dark ? '#8ca8b4' : C.ink3, lt * 0.34);
            } else {
              inkBlob(ctx, p.x * S, (p.y - p.r) * S, p.r * 3.0, dark ? '#8ca8b4' : C.ink3, lt * 0.36);
            }
          }
        }
      }

      // 6. 终结技蓄力剑阵 + 暗金旋转符环（位于角色后层，随御风凌空上移）
      if (ps.finCharge && fx.smear) {
        const p = ps.a.t / ps.a.T.windup;
        this.renderFinisherWindupAura(ctx, anc.heroCore.x, anc.heroCore.y + heroLiftY, p, state.ringAngle, sim.view === 'iso');
      }

      // 7. 饕餮反扑黑红煞气漩涡（蓄力与出爪前段）
      const vortexK = Math.max(ps.raise, ps.punch * 0.72);
      if (vortexK > 0.05 && fxActive) {
        drawTaotieVortex(ctx, anc.taotieCore.x, anc.taotieCore.y, vortexK, state.time, sim.view === 'iso');
      }

      // 8. 护体四灵剑（后景半轨，depth < 0）
      if (fxActive) {
        for (const sw of state.spiritSwords) {
          if (sw.depth < 0 && !sw.dartActive) {
            drawQiRibbon(ctx, sw.trail, 0.72, 0.9);
            drawSpiritSword(ctx, sw.x, sw.y, sw.ang, 32, 3.0, 0.85, false);
          }
        }
      }

      // 9. 身法水墨残影（跟随真实动作图集 assetKey + frameIdx 的苍青 / 黑红剪影）
      if (fx.smear) {
        for (const g of state.ghosts) {
          const gp = g.age / g.maxAge;
          const ga = Math.pow(1 - gp, 1.5) * 0.44;
          if (g.actor === 'hero') {
            this.drawHeroFrame(ctx, sim.view, g.assetKey, g.frameIdx, g.x - gp * 10, g.y, {
              shear: g.shear, rot: g.rot, scaleMul: g.scaleMul || 1, ghostAlpha: ga, time: state.time, isAction: true,
            });
          } else {
            this.drawTaotieFrame(ctx, sim.view, g.assetKey, g.frameIdx, g.x + gp * 8, g.y, {
              shear: g.shear, rot: g.rot, scaleMul: g.scaleMul || 1, st: g.st || 0, ghostAlpha: ga * 0.85, time: state.time, isAction: true,
            });
          }
        }
      }

      // 10. 角色本体渲染（三视角与无反馈对照画布均完整播放真实动作帧；斜 45° 深度排序）
      const drawTaotieActor = () => {
        this.drawTaotieFrame(ctx, sim.view, finalTaotiePose.assetKey, finalTaotiePose.frameIdx, anc.taotieA.x + ps.jitter, anc.taotieA.y, {
          shear: finalTaotiePose.shear,
          rot: finalTaotiePose.rot,
          scaleMul: finalTaotiePose.scaleMul,
          st: ps.st,
          flash: e.flash > 0 && fx.flash,
          time: state.time,
          isAction: finalTaotiePose.isAction,
        });
      };
      const drawHeroActor = () => {
        this.drawHeroFrame(ctx, sim.view, finalHeroPose.assetKey, finalHeroPose.frameIdx, anc.heroA.x + ps.kJitter, anc.heroA.y + heroLiftY, {
          shear: finalHeroPose.shear,
          rot: finalHeroPose.rot,
          scaleMul: finalHeroPose.scaleMul,
          st: fx.squash ? state.heroSt : 0,
          flash: sim.kFlash > 0 && fx.flash,
          charge: ps.finCharge && fx.flash && (f % 8 < 2),
          time: state.time,
          isAction: finalHeroPose.isAction,
        });
      };

      if (sim.view === 'iso') {
        if (anc.taotieG.y <= anc.heroG.y) { drawTaotieActor(); drawHeroActor(); }
        else { drawHeroActor(); drawTaotieActor(); }
      } else {
        drawTaotieActor();
        drawHeroActor();
      }

      // 11. 护体四灵剑（前景半轨 + 轻击派出的穿刺飞剑）
      if (fxActive) {
        for (const sw of state.spiritSwords) {
          if (sw.depth >= 0 || sw.dartActive) {
            drawQiRibbon(ctx, sw.trail, sw.dartActive ? 1.0 : 0.92, sw.dartActive ? 1.35 : 1.0);
            drawSpiritSword(ctx, sw.x, sw.y, sw.ang, sw.dartActive ? 42 : 34, sw.dartActive ? 3.8 : 3.2, 0.96, false);
          }
        }
      }

      // 12. 轻击青金穿刺流光束
      if (fx.smear) {
        for (const pr of state.pierces) {
          const p = pr.age / pr.maxAge;
          const fade = Math.pow(1 - p, 1.35);
          const head = easeOut(clamp(p * 2.2, 0, 1));
          const xh = lerp(pr.x0, pr.x1, head);
          const yh = lerp(pr.y0, pr.y1, head);
          taperedStroke(ctx, [[pr.x0, pr.y0], [xh, yh]], 1.2, 8.5 * (1 - p * 0.5), 1.6, C.qing, fade * 0.55);
          taperedStroke(ctx, [[pr.x0, pr.y0], [xh, yh]], 0.8, 3.6 * (1 - p * 0.4), 0.8, C.goldHi, fade * 0.92);
          taperedStroke(ctx, [[lerp(pr.x0, xh, 0.3), lerp(pr.y0, yh, 0.3)], [xh, yh]], 0.5, 2.0, 0.5, '#ffffff', fade * 0.95);
        }
      }

      // 13. 14 帧丝滑渐隐飞白剑罡 + 重击青金巨剑虚影
      if (fx.smear) {
        for (const sl of state.slashes) {
          drawSilkSwordQi(ctx, sl, sim.view === 'iso');
        }
      }

      // 14. 终结技「万剑归宗」12 道巨型飞剑错峰贯穿
      if (fx.smear && state.finisherSwords.length > 0) {
        this.renderWanJianBarrage(ctx, state, anc, sim.view);
      }

      // 15. 饕餮反扑裂空三道黑红水墨妖爪痕
      if (fx.smear) {
        for (const cm of state.clawMarks) {
          drawClawMarks(ctx, cm);
        }
      }

      // 16. 飘散灵气墨点 + 仿真层水墨飞溅粒子（火花 / 墨团 / 聚气）
      if (fxActive) {
        for (const m of state.inkMotes) {
          const lt = 1 - m.age / m.maxAge;
          inkBlob(ctx, m.x, m.y, m.r * (0.6 + lt * 0.5), m.col, lt * 0.85);
        }
      }
      if (fx.particles) {
        const cy = Math.round(sim.H * 0.52) * S;
        for (const p of sim.particles) {
          const lt = p.life / p.max;
          if (p.type === 'spark') {
            const col = (p.life % 4 === 0) ? C.goldHi : (p.life % 3 === 0 ? C.qingHi : (dark ? C.paper0 : C.ink0));
            if (sim.view === 'iso') {
              const s0 = isoProj(anc.ox, anc.oy, p.pu, p.pv, p.pz);
              const s1 = isoProj(anc.ox, anc.oy, p.u, p.v, p.z);
              taperedStroke(ctx, [[s0.x, s0.y], [s1.x, s1.y]], 2.8, 2.0, 0.4, col, Math.min(1, lt * 2));
            } else if (sim.view === 'topdown') {
              taperedStroke(ctx, [[p.pu * S, cy + (p.pv - p.pz * 0.32) * S], [p.u * S, cy + (p.v - p.z * 0.32) * S]], 2.8, 2.0, 0.4, col, Math.min(1, lt * 2));
            } else {
              taperedStroke(ctx, [[p.px * S, p.py * S], [p.x * S, p.y * S]], 2.8, 2.0, 0.4, col, Math.min(1, lt * 2));
            }
          } else if (p.type === 'chunk') {
            const col = (p.size > 1) ? C.ink0 : C.qingDark;
            if (sim.view === 'iso') {
              const sa = isoProj(anc.ox, anc.oy, p.u, p.v, p.z);
              inkBlob(ctx, sa.x, sa.y, (p.size + 1) * 1.6, col, Math.min(1, lt * 2));
            } else if (sim.view === 'topdown') {
              inkBlob(ctx, p.u * S, cy + (p.v - p.z * 0.35) * S, (p.size + 1) * 1.6, col, Math.min(1, lt * 2));
            } else {
              inkBlob(ctx, p.x * S, p.y * S, (p.size + 1) * 1.6, col, Math.min(1, lt * 2));
            }
          } else if (p.type === 'charge') {
            if (sim.view === 'iso') {
              const sp = isoProj(anc.ox, anc.oy, p.u, p.v, p.z);
              inkBlob(ctx, sp.x, sp.y, 2.6, C.qingHi, 0.9);
            } else if (sim.view === 'topdown') {
              inkBlob(ctx, p.u * S, cy + p.v * S, 2.6, C.qingHi, 0.9);
            } else {
              inkBlob(ctx, p.x * S, p.y * S, 2.6, C.qingHi, 0.9);
            }
          }
        }
      }

      // 17. 水墨击花与十字破空斩痕
      if (fx.spark) {
        const cy = Math.round(sim.H * 0.52) * S;
        for (const im of sim.impacts) {
          if (sim.view === 'iso') {
            const ip = isoProj(anc.ox, anc.oy, im.u, 0, im.z);
            this.renderImpact(ctx, sim, im, ip.x, ip.y);
          } else if (sim.view === 'topdown') {
            this.renderImpact(ctx, sim, im, im.u * S, cy - (im.z - 14) * 0.35 * S);
          } else {
            this.renderImpact(ctx, sim, im, im.x * S, im.y * S);
          }
        }
      }

      // 18. 古风墨玉暗金血槽（清晰呈现 hpGhost 白金延迟残影，置于伤害数字之下防遮挡）
      const cyTop = Math.round(sim.H * 0.52) * S;
      const taotieRearLift = (finalTaotiePose.assetKey === 'taotie_action_strip' && finalTaotiePose.frameIdx === 1) ? 26 : 0;
      if (sim.view === 'topdown') {
        this.renderJadeHpBar(ctx, Math.round(anc.heroA.x - 32 + ps.kJitter), Math.min(CH - 22, Math.round(cyTop + 56)), 64, 7, sim.kHp, sim.kGhost, fx, C.jade0, C.jade1);
        this.renderJadeHpBar(ctx, Math.round(anc.taotieA.x - 44 + ps.jitter), Math.min(CH - 22, Math.round(cyTop + 68)), 88, 9, e.hp, e.ghost, fx, C.red, C.redHi);
      } else if (sim.view === 'iso') {
        this.renderJadeHpBar(ctx, Math.round(anc.heroA.x - 32 + ps.kJitter), Math.max(10, Math.round(anc.heroA.y + heroLiftY - 138)), 64, 7, sim.kHp, sim.kGhost, fx, C.jade0, C.jade1);
        this.renderJadeHpBar(ctx, Math.round(anc.taotieA.x - 44 + ps.jitter), Math.max(10, Math.round(anc.taotieA.y - 142 - taotieRearLift)), 88, 9, e.hp, e.ghost, fx, C.red, C.redHi);
      } else {
        this.renderJadeHpBar(ctx, Math.round(anc.heroA.x - 32 + ps.kJitter), Math.max(10, Math.round(anc.heroA.y + heroLiftY - 150)), 64, 7, sim.kHp, sim.kGhost, fx, C.jade0, C.jade1);
        this.renderJadeHpBar(ctx, Math.round(anc.taotieA.x - 44 + ps.jitter), Math.max(10, Math.round(anc.taotieA.y - 158 - taotieRearLift)), 88, 9, e.hp, e.ghost, fx, C.red, C.redHi);
      }

      // 19. 伤害数字与输入缓冲标签（置于血槽之上保证清晰可读）
      for (const n of sim.numbers) {
        if (sim.view === 'iso') {
          const np = isoProj(anc.ox, anc.oy, n.u ?? n.x, 0, n.z ?? 26);
          const ny = Math.max(20, Math.round(np.y - 46 - (n.slotOff || 0) * 1.8 - (n.rise || 0) * S));
          this.renderNumber(ctx, np.x, ny, n.text, n.big, n.text.startsWith('-'), n.age, dark);
        } else if (sim.view === 'topdown') {
          const ny = Math.max(20, Math.round(cyTop - 68 - (n.slotOff || 0) * 1.8 - (n.rise || 0) * S));
          this.renderNumber(ctx, (n.u ?? n.x) * S, ny, n.text, n.big, n.text.startsWith('-'), n.age, dark);
        } else {
          this.renderNumber(ctx, (n.x + 6) * S, Math.max(20, n.y * S - 6), n.text, n.big, n.text.startsWith('-'), n.age, dark);
        }
      }
      for (const t of sim.tags) {
        if (sim.view === 'iso') {
          this.renderTag(ctx, anc.heroA.x, Math.max(18, anc.heroA.y + heroLiftY - 122 - t.age), t.text, t.age);
        } else if (sim.view === 'topdown') {
          this.renderTag(ctx, anc.heroA.x, Math.max(18, cyTop - 62 - t.age), t.text, t.age);
        } else {
          this.renderTag(ctx, anc.heroA.x, Math.max(18, anc.heroA.y + heroLiftY - 134 - t.age), t.text, t.age);
        }
      }

      ctx.restore();

      // 20. 屏幕空间覆盖层（电影黑边 + 古篆朱印「万剑归宗」+ 闪白 + 受击边缘红晕 + 连斩）
      this.renderOverlays(ctx, sim, state, CW, CH, finK, sim.view === 'iso');
    }
  }

  global.InkFeel = {
    InkRenderer,
    PALETTE: C,
    LAYOUT,
    SPRITE_SPECS,
    assets: ASSETS,
    whenReady: () => READY_PROMISE,
  };
})(typeof window !== 'undefined' ? window : globalThis);
