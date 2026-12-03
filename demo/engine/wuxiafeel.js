/*
 * WuxiaFeel — 《鬼谷水墨 · 武侠》传统单手中国剑法 60fps 打击感渲染引擎（江湖剑客 vs 玄铁重刀统领）
 * 严格兼容 HitFeel.Arena 60Hz 确定性仿真（side / topdown / iso 三视角 + 无反馈对照画布），
 * 100% 传统武侠视觉语言（竹叶尘烟、朱红剑穗、焦墨飞白剑气、冷银寒芒、流云七绝剑「一剑惊鸿」、玄铁霸刀裂地），
 * 严禁修仙元素；内置 13 件 WebP 契约与亚像素回位零抖动机制，100% 兼容 file:// 协议双击离线打开。
 */
(function (global) {
  'use strict';

  const S = 3; // 逻辑坐标 (220×110) -> 高清画布 (660×330)
  const PING_PONG = [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1];

  const C = {
    paper0: '#f2eadc',      // 宣纸素白
    paper1: '#e3d8c4',      // 古宣微黄
    paper2: '#cfc2aa',      // 江湖暮纸
    dusk0: '#141920',       // 江湖肃杀寒夜
    dusk1: '#0b0e13',       // 寒夜玄墨
    ink0: '#0d1014',        // 焦墨
    ink1: '#1d2228',        // 浓墨
    ink2: '#374049',        // 重墨
    ink3: '#68737d',        // 淡墨
    steelDark: '#6b7a86',   // 寒铁暗银
    steel: '#cfdce6',       // 青锋冷银
    steelHi: '#f4fbff',     // 寒星锋芒
    indigoGhost: '#26485e', // 苍墨靛青轻功残影
    ironGhost: '#691d1a',   // 玄铁暗红刀客残影
    crimsonDark: '#6e1714', // 暗朱砂
    crimson: '#bd2b22',     // 江湖朱砂
    crimsonHi: '#eb4d3a',   // 锐芒朱红
    bronze: '#9c7840',      // 玄铁古铜边
    bronzeHi: '#dfc07c',    // 古铜折角高光
    sparkGold: '#ffcf70',   // 金铁交鸣橙金火星
    sparkOrange: '#f07b3a', // 锻铁火星
    bamboo0: '#2b6e62',     // 苍竹墨青（主角血槽）
    bamboo1: '#5bc4af',     // 苍竹亮青
    blade0: '#8c231c',      // 玄铁暗红（刀客血槽）
    blade1: '#e04838',      // 玄铁赤芒
    ghostHp: '#f4edd8',     // 白金延迟血槽
  };

  // 三视角角色缩放与踩地微调表（13 件武侠资产就绪后可按像素精准微调）
  const LAYOUT = {
    side: {
      heroScale: 0.82,
      bossScale: 0.84,
      heroFootYOffset: 3,
      bossFootYOffset: 4,
    },
    topdown: {
      heroScale: 0.72,
      bossScale: 0.78,
    },
    iso: {
      heroScale: 0.70,
      bossScale: 0.74,
      heroFootYOffset: -2,
      bossFootYOffset: -1,
    },
  };

  // 13 件武侠资产契约（严格匹配 @art-pipeline 规格）
  const SPRITE_SPECS = {
    hero_side_strip:    { frames: 8,  axRatio: 90 / 180,  ayRatio: 172 / 180 },
    hero_action_strip:  { frames: 12, axRatio: 104 / 240, ayRatio: 206 / 220 },
    hero_move_strip:    { frames: 8,  axRatio: 100 / 200, ayRatio: 182 / 190 },
    boss_side_strip:    { frames: 8,  axRatio: 110 / 220, ayRatio: 212 / 220 },
    boss_action_strip:  { frames: 8,  axRatio: 136 / 260, ayRatio: 226 / 240 },
    boss_move_strip:    { frames: 8,  axRatio: 115 / 230, ayRatio: 212 / 220 },
    hero_topdown:       { frames: 1,  axRatio: 0.5,       ayRatio: 0.5 },
    hero_topdown_strip: { frames: 4,  axRatio: 0.5,       ayRatio: 0.5 },
    boss_topdown:       { frames: 1,  axRatio: 0.5,       ayRatio: 0.5 },
    boss_topdown_strip: { frames: 4,  axRatio: 0.5,       ayRatio: 0.5 },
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

  // ---------------------------------------------------------------- Lazy Asset Loader (file:// safe, zero crossOrigin)
  const SCRIPT_SRC = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';
  function resolveAssetUrl(filename) {
    if (SCRIPT_SRC) {
      try { return new URL('../assets/wuxia/' + filename, SCRIPT_SRC).href; } catch (_) {}
    }
    return 'assets/wuxia/' + filename;
  }

  const ASSET_MANIFEST = {
    bg_side: 'bg_side.webp',
    bg_topdown: 'bg_topdown.webp',
    bg_iso: 'bg_iso.webp',
    hero_side_strip: 'hero_side_strip.webp',
    hero_action_strip: 'hero_action_strip.webp',
    hero_move_strip: 'hero_move_strip.webp',
    boss_side_strip: 'boss_side_strip.webp',
    boss_action_strip: 'boss_action_strip.webp',
    boss_move_strip: 'boss_move_strip.webp',
    hero_topdown: 'hero_topdown.webp',
    hero_topdown_strip: 'hero_topdown_strip.webp',
    boss_topdown: 'boss_topdown.webp',
    boss_topdown_strip: 'boss_topdown_strip.webp',
  };

  const ASSETS = {};
  const TINT_CACHE = new Map();
  let _loadStarted = false;
  let _readyPromise = null;

  // 按需触发加载：未切换武侠模式时零请求、零报错；进入武侠模式或调用 whenReady() 时立即并行加载全部 13 件 WebP
  function ensureAssetsLoaded() {
    if (_loadStarted) return _readyPromise;
    _loadStarted = true;
    if (typeof Image === 'undefined') {
      _readyPromise = Promise.resolve(ASSETS);
      return _readyPromise;
    }
    const keys = Object.keys(ASSET_MANIFEST);
    let settled = 0;
    _readyPromise = new Promise((resolve) => {
      const onDone = () => {
        settled++;
        if (settled >= keys.length) resolve(ASSETS);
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
    });
    return _readyPromise;
  }

  function isReady(img) {
    return !!(img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
  }

  // 离屏 Canvas + source-in 剪影缓存（纯白受击闪白 / 苍墨靛青残影 / 玄铁暗红残影，零像素读回）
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

  // ---------------------------------------------------------------- Pre-baked Wuxia FX Sprites
  const FX_SPRITES = {};

  function getShadowSprite() {
    if (FX_SPRITES.shadow) return FX_SPRITES.shadow;
    const cv = document.createElement('canvas');
    cv.width = 96; cv.height = 48;
    const c = cv.getContext('2d');
    const g = c.createRadialGradient(48, 24, 4, 48, 24, 44);
    g.addColorStop(0, 'rgba(12, 15, 19, 0.56)');
    g.addColorStop(0.55, 'rgba(18, 22, 26, 0.28)');
    g.addColorStop(1, 'rgba(18, 22, 26, 0)');
    c.fillStyle = g;
    c.beginPath(); c.ellipse(48, 24, 44, 20, 0, 0, Math.PI * 2); c.fill();
    FX_SPRITES.shadow = cv;
    return cv;
  }

  function getBambooLeafSprite(dark) {
    const key = dark ? 'leafDark' : 'leafLight';
    if (FX_SPRITES[key]) return FX_SPRITES[key];
    const cv = document.createElement('canvas');
    cv.width = 24; cv.height = 10;
    const c = cv.getContext('2d');
    c.fillStyle = dark ? '#7c8f96' : '#22312e';
    c.beginPath();
    c.moveTo(1, 5);
    c.quadraticCurveTo(10, 0.5, 23, 5);
    c.quadraticCurveTo(10, 9.5, 1, 5);
    c.closePath();
    c.fill();
    c.strokeStyle = dark ? 'rgba(230,242,248,0.45)' : 'rgba(242,234,220,0.35)';
    c.lineWidth = 0.7;
    c.beginPath(); c.moveTo(4, 5); c.lineTo(19, 5); c.stroke();
    FX_SPRITES[key] = cv;
    return cv;
  }

  // 古朴朱砂篆印「一剑惊鸿」（传统右起竖读：右上「一」右下「剑」左上「惊」左下「鸿」）
  function getFinisherSealSprite() {
    if (FX_SPRITES.finSeal) return FX_SPRITES.finSeal;
    const sz = 72;
    const cv = document.createElement('canvas');
    cv.width = sz; cv.height = sz;
    const c = cv.getContext('2d');
    c.fillStyle = '#ad221b';
    c.beginPath();
    c.roundRect ? c.roundRect(2, 2, sz - 4, sz - 4, 4) : c.rect(2, 2, sz - 4, sz - 4);
    c.fill();
    c.strokeStyle = '#f5eee0';
    c.lineWidth = 2.2;
    c.strokeRect(6, 6, sz - 12, sz - 12);
    c.strokeStyle = 'rgba(245, 238, 224, 0.42)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(sz / 2, 9); c.lineTo(sz / 2, sz - 9);
    c.moveTo(9, sz / 2); c.lineTo(sz - 9, sz / 2);
    c.stroke();
    c.fillStyle = '#f8f2e4';
    c.font = '900 22px "STKaiti","KaiTi","FangSong","Noto Serif SC",serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('一', sz * 0.72, sz * 0.30);
    c.fillText('剑', sz * 0.72, sz * 0.72);
    c.fillText('惊', sz * 0.28, sz * 0.30);
    c.fillText('鸿', sz * 0.28, sz * 0.72);
    FX_SPRITES.finSeal = cv;
    return cv;
  }

  // ---------------------------------------------------------------- Calligraphic Wuxia Drawing Primitives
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
    ctx.beginPath(); ctx.arc(x, y, r * 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawSmallSeal(ctx, x, y, size, ch, alpha = 0.92) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = C.crimson;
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

  // 冷银十字寒星（青锋拭剑 / 轻击命中 / 终结技抹剑蓄极）
  function drawColdStar(ctx, x, y, len, alpha = 1, tint = C.steelHi, tilt = 0) {
    if (alpha <= 0.01 || len <= 1) return;
    ctx.save();
    ctx.translate(x, y);
    if (tilt) ctx.rotate(tilt);
    ctx.globalAlpha = alpha;
    const drawRay = (a, L, W, col) => {
      const dx = Math.cos(a), dy = Math.sin(a), px = -dy * W, py = dx * W;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-dx * L, -dy * L);
      ctx.lineTo(px, py);
      ctx.lineTo(dx * L, dy * L);
      ctx.lineTo(-px, -py);
      ctx.closePath();
      ctx.fill();
    };
    drawRay(0, len * 1.15, Math.max(1.2, len * 0.09), tint);
    drawRay(Math.PI * 0.5, len * 0.82, Math.max(1.0, len * 0.08), tint);
    drawRay(Math.PI * 0.25, len * 0.42, Math.max(0.8, len * 0.05), C.steel);
    drawRay(-Math.PI * 0.25, len * 0.42, Math.max(0.8, len * 0.05), C.steel);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, 0, Math.max(1.8, len * 0.13), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 轻击「青竹点水 / 抖腕点刺」：极速冷银剑心直刺芒 + 焦墨破风细痕 + 2~3 道抖腕分叉剑花微芒
  function drawLightThrust(ctx, th) {
    const p = clamp(th.age / th.maxAge, 0, 1);
    const fade = Math.pow(1 - p, 1.35);
    if (fade <= 0.01) return;
    const head = easeOut(clamp(p * 2.5, 0, 1));
    const tail = easeOut(clamp((p - 0.18) * 1.4, 0, 1));
    const x0 = lerp(th.x0, th.x1, tail), y0 = lerp(th.y0, th.y1, tail);
    const x1 = lerp(th.x0, th.x1, head), y1 = lerp(th.y0, th.y1, head);

    // 1. 焦墨破风外痕
    taperedStroke(ctx, [[x0, y0], [x1, y1]], 0.8, 7.2 * (1 - p * 0.45), 1.0, C.ink0, fade * 0.62);
    // 2. 冷银剑心直刺主芒
    taperedStroke(ctx, [[x0, y0], [x1, y1]], 0.5, 3.8 * (1 - p * 0.35), 0.7, C.steel, fade * 0.92);
    taperedStroke(ctx, [[lerp(x0, x1, 0.25), lerp(y0, y1, 0.25)], [x1, y1]], 0.4, 2.0, 0.4, '#ffffff', fade * 0.96);

    // 3. 抖腕 3 道分叉剑花微芒（纯正传统剑法抖腕点刺韵味）
    const baseAng = Math.atan2(th.y1 - th.y0, th.x1 - th.x0);
    for (const [angOff, ratio, col] of [[-0.24, 0.62, C.steelHi], [0.22, 0.58, C.steel], [-0.08, 0.76, C.crimsonHi]]) {
      const a = baseAng + angOff;
      const dist = Math.hypot(th.x1 - th.x0, th.y1 - th.y0) * ratio * head;
      const fx = th.x0 + Math.cos(a) * dist;
      const fy = th.y0 + Math.sin(a) * dist;
      const sx = lerp(th.x0, fx, 0.36 + tail * 0.5);
      const sy = lerp(th.y0, fy, 0.36 + tail * 0.5);
      taperedStroke(ctx, [[sx, sy], [fx, fy]], 0.4, 2.1 * (1 - p * 0.4), 0.3, col, fade * 0.78);
    }
    if (p < 0.48) {
      drawColdStar(ctx, x1, y1, 18 * (1 - p * 1.4), (1 - p / 0.48) * 0.92, C.steelHi, baseAng);
    }
  }

  // 重击「白虹贯日 / 单手挂剑斜劈」：14 帧渐隐焦墨干笔飞白弧形剑气 + 冷银锋刃亮线 + 朱砂锐芒（绝无巨剑虚影）
  function drawWuxiaSlashArc(ctx, sl, isIso) {
    const p = clamp(sl.age / sl.maxAge, 0, 1);
    const fade = Math.pow(1 - p, 1.38);
    if (fade <= 0.01) return;

    const expand = 1 + easeOut(p) * 0.18;
    const rOut = sl.rOut * expand;
    const bandW = (sl.tier === 'heavy' ? 24 : 15) * (1 - p * 0.36);
    const rIn = Math.max(18, rOut - bandW);
    const span = Math.abs(sl.aTo - sl.aFrom);
    if (span < 3) return;

    ctx.save();
    ctx.translate(sl.cx, sl.cy);
    if (isIso) {
      ctx.rotate(-26.5 * Math.PI / 180);
      ctx.scale(1, 0.56);
    }

    const startRad = -sl.aFrom * Math.PI / 180;
    const endRad = -sl.aTo * Math.PI / 180;
    const tailTrim = p * 0.38;
    const effStart = startRad + (endRad - startRad) * tailTrim;
    const steps = 22;
    const rMid = (rIn + rOut) * 0.5;

    const sampleArc = (radius, t0 = 0, t1 = 1) => {
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const u = t0 + (t1 - t0) * (i / steps);
        const a = effStart + (endRad - effStart) * u;
        pts.push([Math.cos(a) * radius, Math.sin(a) * radius]);
      }
      return pts;
    };

    // 1. 淡墨扫风底带
    taperedStroke(ctx, sampleArc(rMid), 1.2, bandW * 1.05, 1.8, C.ink2, fade * 0.28);
    // 2. 焦墨狂草干笔主弧
    taperedStroke(ctx, sampleArc(rMid + bandW * 0.06, 0.04, 1), 1.0, bandW * 0.52, 1.2, C.ink0, fade * 0.78);
    // 3. 多道书法「飞白」干笔断续枯丝
    ctx.save();
    ctx.strokeStyle = C.paper0;
    ctx.globalAlpha = fade * 0.78;
    ctx.lineCap = 'round';
    const gapBoost = p * 12;
    const antiCCW = endRad < effStart;
    for (const [ratio, lw, d0, d1] of [
      [0.84, 2.0 * (1 - p * 0.4), 15, 7 + gapBoost],
      [0.60, 1.4 * (1 - p * 0.35), 10, 9 + gapBoost * 1.1],
      [0.36, 1.0 * (1 - p * 0.3), 7, 12 + gapBoost * 1.2],
    ]) {
      ctx.lineWidth = Math.max(0.5, lw);
      ctx.setLineDash([d0, d1]);
      ctx.beginPath();
      ctx.arc(0, 0, rIn + (rOut - rIn) * ratio, effStart + (endRad - effStart) * 0.12, endRad, antiCCW);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // 4. 冷银青锋刃口高光线
    taperedStroke(ctx, sampleArc(rOut - 1.2, 0.08, 1), 0.5, 3.6 * (1 - p * 0.4), 1.0, C.steelHi, fade * 0.96);
    // 5. 一缕朱砂锐芒（白虹贯日杀意收锋）
    if (sl.tier === 'heavy') {
      taperedStroke(ctx, sampleArc(rIn + (rOut - rIn) * 0.72, 0.12, 1), 0.5, 2.8 * (1 - p * 0.4), 0.8, C.crimsonHi, fade * 0.90);
    }

    ctx.restore();
  }

  // 终结技「一剑惊鸿 · 流云七绝剑」：7 道纵横交错焦墨冷银极细裂空剑痕 + 斜屏贯穿冷锋
  function drawSevenJueSlashes(ctx, state, CW, CH) {
    // 1. 贯穿斜屏的一道银白冷锋（命中刹那骤闪，16 帧渐隐）
    if (state.screenSlashAge >= 0 && state.screenSlashAge < 16) {
      const sp = state.screenSlashAge / 16;
      const sf = Math.pow(1 - sp, 1.35);
      const pts = [
        [CW * 0.04, CH * 0.78],
        [CW * 0.52, CH * 0.46],
        [CW * 0.96, CH * 0.18],
      ];
      taperedStroke(ctx, pts, 1.0, 14 * (1 - sp * 0.5), 1.0, C.ink0, sf * 0.62);
      taperedStroke(ctx, pts, 0.6, 5.5 * (1 - sp * 0.4), 0.6, C.steel, sf * 0.92);
      taperedStroke(ctx, pts, 0.4, 2.4 * (1 - sp * 0.3), 0.4, '#ffffff', sf * 0.98);
    }

    // 2. 7 道纵横交错的焦墨冷银裂空剑痕（18 帧错峰闪现）
    for (const sc of state.sevenCuts) {
      const local = sc.age - sc.delay;
      if (local < 0 || local > sc.dur) continue;
      const p = local / sc.dur;
      const fade = Math.pow(1 - p, 1.25);
      const drawT = easeOut(clamp(p * 3.8, 0, 1));
      const x1 = lerp(sc.x0, sc.x1, drawT);
      const y1 = lerp(sc.y0, sc.y1, drawT);
      const mx = (sc.x0 + x1) * 0.5 + sc.bendX * (1 - p * 0.5);
      const my = (sc.y0 + y1) * 0.5 + sc.bendY * (1 - p * 0.5);
      const pts = [[sc.x0, sc.y0], [mx, my], [x1, y1]];

      // 焦墨极细破空外锋 + 冷银主线 + 剑心亮白
      taperedStroke(ctx, pts, 0.7, sc.w * 2.2 * (1 - p * 0.45), 0.5, C.ink0, fade * 0.88);
      taperedStroke(ctx, pts, 0.5, sc.w * 1.05 * (1 - p * 0.35), 0.4, C.steel, fade * 0.95);
      taperedStroke(ctx, pts, 0.3, sc.w * 0.52, 0.2, '#ffffff', fade * 0.98);
      // 剑痕末端点缀一抹朱砂锐意
      if (sc.hasRed) {
        taperedStroke(ctx, [[mx, my], [x1, y1]], 0.4, sc.w * 0.65, 0.2, C.crimsonHi, fade * 0.82);
      }
      if (p < 0.32) {
        drawColdStar(ctx, mx, my, 16 * (1 - p * 2.2), (1 - p / 0.32) * 0.9, C.steelHi, sc.ang);
      }
    }
  }

  // 强敌反击「玄铁霸刀 · 力劈华山」：厚重焦墨赤铁裂地刀罡 + 地面碎石震裂墨纹
  function drawHeavyBladeWave(ctx, bw, isIso) {
    const p = clamp(bw.age / bw.maxAge, 0, 1);
    const fade = Math.pow(1 - p, 1.25);
    if (fade <= 0.01) return;
    const grow = easeOut(clamp(p * 3.2, 0, 1));

    ctx.save();
    ctx.translate(bw.x, bw.y);
    // 1. 厚重焦墨赤铁劈砍弧形刀罡（从右上高举重刀经头顶力劈华山砸向左下地面）
    const r = (46 + grow * 36) * (1 + p * 0.14);
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const a = lerp(-0.95, -3.55, u); // 右上 -> 头顶 -> 左胸 -> 左下砸地
      pts.push([Math.cos(a) * r, Math.sin(a) * r * (isIso ? 0.65 : 0.92)]);
    }
    taperedStroke(ctx, pts, 2.4, 18 * (1 - p * 0.4), 2.0, C.ink0, fade * 0.88);
    taperedStroke(ctx, pts, 1.4, 9.5 * (1 - p * 0.38), 1.0, C.crimsonDark, fade * 0.92);
    taperedStroke(ctx, pts, 0.8, 4.2 * (1 - p * 0.35), 0.5, C.crimsonHi, fade * 0.94);
    if (p < 0.45) {
      taperedStroke(ctx, pts, 0.5, 2.2, 0.3, C.sparkGold, (1 - p / 0.45) * 0.92);
    }
    ctx.restore();

    // 2. 地面碎石震裂墨纹（锚定在地面交锋点）
    ctx.save();
    ctx.translate(bw.gx, bw.gy);
    if (isIso) ctx.scale(1, 0.52);
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * 0.95 + (i / 5) * Math.PI * 0.95 + (i % 2 ? 0.12 : -0.1);
      const len = (22 + (i % 3) * 14) * grow;
      const mx = Math.cos(a) * len * 0.52 + (i % 2 ? 4 : -4);
      const my = Math.sin(a) * len * 0.34;
      const ex = Math.cos(a) * len;
      const ey = Math.sin(a) * len * 0.42;
      taperedStroke(ctx, [[0, 0], [mx, my], [ex, ey]], 3.2, 2.0, 0.4, C.ink0, fade * 0.84);
      if (p < 0.48) {
        taperedStroke(ctx, [[0, 0], [mx, my]], 1.4, 0.9, 0.2, C.crimsonHi, (1 - p / 0.48) * 0.72);
      }
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- Per-Arena Continuous State (WeakMap)
  function createWuxiaState() {
    // 江湖环境飘落墨竹叶（每画布独立轻盈飘舞）
    const leaves = [];
    for (let i = 0; i < 9; i++) {
      leaves.push({
        x: (i * 83 + 40) % 660,
        y: (i * 41 + 18) % 280,
        vx: -0.45 - (i % 3) * 0.18,
        vy: 0.22 + (i % 4) * 0.08,
        rot: i * 0.7,
        vrot: 0.025 + (i % 3) * 0.012,
        scale: 0.72 + (i % 3) * 0.18,
        gust: 0,
      });
    }
    return {
      lastRealFrame: -1,
      time: 0,
      heroPhase: 0,
      bossPhase: 0,
      // 完整零抖动回位机制（亚像素平滑 + 8 帧迟滞保持 + 进退平滑步态相位）
      smoothHeroX: null,
      smoothBossX: null,
      prevRawHeroX: null,
      prevRawBossX: null,
      heroWalkHold: 0,
      bossWalkHold: 0,
      heroMovePhase: 0,
      bossMovePhase: 0,
      heroMoveDir: 1,
      bossMoveDir: -1,
      heroSt: 0,
      heroStv: 0,
      lastKHurt: 0,
      lastAttackRef: null,
      lastAttackPhase: null,
      lastFinisherHit: -1,
      lastEnemyAtkRef: null,
      lastEnemyAtkPhase: null,
      // 纯正武侠特效状态
      leaves,
      tasselTrail: [], // 朱红剑穗 8 节点飘带
      ghosts: [],
      thrusts: [],     // 轻击抖腕点刺
      slashes: [],     // 重击 14 帧焦墨飞白斜劈
      sevenCuts: [],   // 终结技流云七绝 7 道裂空剑痕
      screenSlashAge: -1,
      bladeWaves: [],  // 玄铁霸刀裂地刀罡
      wuxiaMotes: [],  // 橙金火星 / 朱砂墨点 / 碎石屑
      sealAge: -1,
    };
  }

  // ---------------------------------------------------------------- WuxiaRenderer
  class WuxiaRenderer {
    constructor() {
      this.states = new WeakMap();
      this.assets = ASSETS;
    }

    preload() {
      return ensureAssetsLoaded();
    }

    getState(sim) {
      let st = this.states.get(sim);
      if (!st) {
        st = createWuxiaState();
        this.states.set(sim, st);
      }
      return st;
    }

    computeAnchors(sim, state) {
      const e = sim.enemy;
      const kx = (state && state.smoothHeroX !== null) ? state.smoothHeroX : sim.knightX();
      const ex = (state && state.smoothBossX !== null) ? state.smoothBossX : (e.x + sim.enemyAtkDx());
      if (sim.view === 'side') {
        const fy = sim.floorY * S;
        return {
          heroG: { x: kx * S, y: fy },
          heroA: { x: kx * S, y: fy - sim.kH * S },
          heroCore: { x: kx * S, y: fy - sim.kH * S - 58 },
          bossG: { x: ex * S, y: fy },
          bossA: { x: ex * S, y: fy - e.h * S },
          bossCore: { x: ex * S - 10, y: fy - e.h * S - 64 },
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
          bossG: { x: ex * S, y: cy + 6 },
          bossA: { x: ex * S, y: ey },
          bossCore: { x: ex * S - 8, y: ey },
        };
      }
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
        bossG: epG,
        bossA: epA,
        bossCore: { x: epA.x - 8, y: epA.y - 58 },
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
      let shear = 0;
      if (a) {
        if (a.phase === 'windup') shear = -a.T.back;
        else if (a.phase === 'active' || a.t < a.T.recover * 0.5) shear = 1.4;
      }
      let angle = sim.swordAngle();
      const reeling = sim.kHurt > 0 || sim.pendingKKB;
      if (reeling) { shear = -2.0; angle = 112; }
      const finCharge = !!(a && a.name === 'finisher' && a.phase === 'windup');
      return { jitter, kJitter, st, lean, raise, punch, EA, ET, a, shear, angle, finCharge, reeling };
    }

    // ---------------------------------------------------------------- 纯正传统武侠单手剑法状态机（三视角 + 无反馈对照全覆盖）
    resolveHeroPose(sim, state, ps) {
      const a = ps.a;
      if (sim.view === 'topdown') {
        const hasStrip = isReady(ASSETS.hero_topdown_strip);
        const key = hasStrip ? 'hero_topdown_strip' : 'hero_topdown';
        let frameIdx = 0;
        let rot = 0;
        let scaleMul = 1;
        let liftY = 0;

        if (ps.reeling) {
          frameIdx = hasStrip ? 3 : 0; // 单手横剑架挡
          rot = -0.26;
        } else if (a) {
          if (a.name === 'light') {
            if (a.phase === 'windup') {
              const p = easeOut(a.t / a.T.windup);
              frameIdx = hasStrip ? 1 : 0;
              rot = lerp(0, -0.44, p);
            } else if (a.phase === 'active') {
              const p = easeOut(a.t / a.T.active);
              frameIdx = hasStrip ? 2 : 0;
              rot = lerp(-0.38, 0.52, p);
            } else {
              const p = clamp(a.t / a.T.recover, 0, 1);
              frameIdx = hasStrip && p < 0.58 ? 2 : 0;
              rot = p < 0.58 ? lerp(0.52, 0.22, p / 0.58) : lerp(0.22, 0, (p - 0.58) / 0.42);
            }
          } else if (a.name === 'heavy') {
            if (a.phase === 'windup') {
              const p = clamp(a.t / a.T.windup, 0, 1);
              frameIdx = hasStrip ? 1 : 0;
              rot = lerp(0, -0.58, easeOut(p));
              liftY = -12 * Math.sin(Math.PI * p);
              scaleMul = 1 + 0.09 * Math.sin(Math.PI * p);
            } else if (a.phase === 'active') {
              const p = easeOut(a.t / a.T.active);
              frameIdx = hasStrip ? 2 : 0;
              rot = lerp(-0.55, 0.66, p);
              scaleMul = 1 + 0.04 * (1 - p);
            } else {
              const p = clamp(a.t / a.T.recover, 0, 1);
              frameIdx = hasStrip && p < 0.62 ? 2 : 0;
              rot = p < 0.62 ? lerp(0.66, 0.26, p / 0.62) : lerp(0.26, 0, (p - 0.62) / 0.38);
            }
          } else {
            // 终结技「一剑惊鸿」：贴地疾步冲刺蓄极 -> 一剑惊鸿定格（绝不浮空修仙）
            if (a.phase === 'windup') {
              const p = clamp(a.t / a.T.windup, 0, 1);
              frameIdx = hasStrip ? 1 : 0;
              rot = lerp(0, -0.46, easeInOut(p));
              scaleMul = 1 + 0.06 * Math.sin(Math.PI * p);
            } else if (a.phase === 'active') {
              const p = easeOut(a.t / a.T.active);
              frameIdx = hasStrip ? 2 : 0;
              rot = lerp(-0.42, 0.64, p);
              scaleMul = 1.05;
            } else {
              const p = clamp(a.t / a.T.recover, 0, 1);
              frameIdx = hasStrip && p < 0.72 ? 2 : 0;
              rot = lerp(0.64, 0, easeInOut(p));
            }
          }
        } else {
          // 俯视 90° 平滑步态微摆（由迟滞权重衰减驱动，零 30Hz 抽搐）
          const walkW = clamp(state.heroWalkHold / 6, 0, 1);
          rot = Math.sin(state.time * 0.08) * 0.032 * (1 - walkW) +
                Math.sin(state.heroMovePhase * 0.85) * 0.055 * walkW;
        }
        return { assetKey: key, frameIdx, liftY, rot, shear: 0, scaleMul, isAction: frameIdx !== 0 };
      }

      // side & iso 传统武侠单手剑法状态机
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
          frameIdx = 10; // F10: 单手横剑架挡滑退
          shear = -0.55;
          isAction = true;
        }
      } else if (a) {
        if (a.name === 'light') {
          if (hasAct) {
            if (a.phase === 'windup') {
              assetKey = 'hero_action_strip'; frameIdx = 0; shear = -0.3; isAction = true; // F0 引剑
            } else if (a.phase === 'active') {
              assetKey = 'hero_action_strip'; frameIdx = 1; shear = 0.45; isAction = true; // F1 大弓步单手直刺
            } else if (a.t < a.T.recover * 0.68) {
              assetKey = 'hero_action_strip'; frameIdx = 2; shear = 0.2; isAction = true; // F2 抹剑收势
            }
          }
        } else if (a.name === 'heavy') {
          if (a.phase === 'windup') {
            const p = clamp(a.t / a.T.windup, 0, 1);
            // 扎实利落的武侠轻功微跃（-12 * sin）
            liftY = -12 * Math.sin(Math.PI * p);
            if (hasAct) {
              assetKey = 'hero_action_strip';
              frameIdx = p < 0.44 ? 3 : 4; // F3 反手背剑蓄势 -> F4 微跃单手提剑高举
              shear = -0.22;
              isAction = true;
            }
          } else if (a.phase === 'active') {
            const p = clamp(a.t / a.T.active, 0, 1);
            liftY = -3.5 * (1 - p);
            if (hasAct) {
              assetKey = 'hero_action_strip'; frameIdx = 5; shear = 0.52; isAction = true; // F5 单手斜劈
            }
          } else {
            const p = clamp(a.t / a.T.recover, 0, 1);
            if (hasAct && p < 0.72) {
              assetKey = 'hero_action_strip'; frameIdx = 6; shear = 0.18; isAction = true; // F6 弓步压剑
            }
          }
        } else {
          // 终结技「一剑惊鸿」：F7 剑指抹剑起势 -> F8 疾步冲刺蓄极 -> F9 一剑惊鸿定格（贴地轻功疾掠，不御风浮空）
          if (a.phase === 'windup') {
            const p = clamp(a.t / a.T.windup, 0, 1);
            liftY = -6 * Math.sin(Math.PI * p);
            if (hasAct) {
              assetKey = 'hero_action_strip';
              frameIdx = p < 0.48 ? 7 : 8; // F7 -> F8
              shear = p < 0.48 ? -0.15 : 0.45;
              isAction = true;
            }
          } else if (a.phase === 'active') {
            if (hasAct) {
              assetKey = 'hero_action_strip'; frameIdx = 9; shear = 0.42; isAction = true; // F9 一剑惊鸿定格
            }
          } else {
            const p = clamp(a.t / a.T.recover, 0, 1);
            if (hasAct && p < 0.78) {
              assetKey = 'hero_action_strip'; frameIdx = 9; shear = 0.25 * (1 - p); isAction = true;
            }
          }
        }
      } else if (state.heroWalkHold > 0) {
        if (hasMove) {
          const idx = ((Math.floor(state.heroMovePhase) % PING_PONG.length) + PING_PONG.length) % PING_PONG.length;
          assetKey = 'hero_move_strip';
          frameIdx = PING_PONG[idx];
          shear = state.heroMoveDir * 0.13 * clamp(state.heroWalkHold / 6, 0, 1);
          isAction = true;
        }
      }

      return { assetKey, frameIdx, liftY, rot: 0, shear, scaleMul: 1, isAction };
    }

    resolveBossPose(sim, state, ps) {
      const e = sim.enemy;
      const EA = ps.EA;
      const ET = ps.ET;

      if (sim.view === 'topdown') {
        const hasStrip = isReady(ASSETS.boss_topdown_strip);
        const key = hasStrip ? 'boss_topdown_strip' : 'boss_topdown';
        let frameIdx = 0;
        let rot = 0;
        let scaleMul = 1;

        if (e.h > 2 || e.hurt > 0) {
          frameIdx = hasStrip ? 3 : 0;
          const hk = e.hurt > 0 ? e.hurt / Math.max(1, e.hurtMax) : 0;
          rot = 0.28 * hk + (e.h > 2 ? 0.16 : 0);
          scaleMul = 1 + clamp(e.h * 0.009, 0, 0.16);
        } else if (EA) {
          if (EA.phase === 'windup') {
            const p = easeOut(EA.t / ET.windup);
            frameIdx = hasStrip ? 1 : 0;
            rot = lerp(0, 0.48, p);
            scaleMul = 1 + 0.08 * p;
          } else if (EA.phase === 'strike') {
            const p = easeOut(EA.t / ET.strike);
            frameIdx = hasStrip ? 2 : 0;
            rot = lerp(0.42, -0.58, p);
            scaleMul = 1.10;
          } else {
            const p = clamp(EA.t / ET.recover, 0, 1);
            frameIdx = hasStrip && p < 0.56 ? 2 : 0;
            rot = p < 0.56 ? lerp(-0.56, -0.20, p / 0.56) : lerp(-0.20, 0, (p - 0.56) / 0.44);
            scaleMul = 1 + 0.07 * (1 - p);
          }
        } else {
          const walkW = clamp(state.bossWalkHold / 6, 0, 1);
          rot = Math.sin(state.time * 0.07) * 0.03 * (1 - walkW) +
                Math.sin(state.bossMovePhase * 0.85) * 0.05 * walkW;
        }
        return { assetKey: key, frameIdx, rot, shear: 0, scaleMul, isAction: frameIdx !== 0 };
      }

      // side & iso 玄铁重刀统领状态机
      const idleIdx = PING_PONG[Math.floor(state.bossPhase) % PING_PONG.length];
      const hasAct = isReady(ASSETS.boss_action_strip);
      const hasMove = isReady(ASSETS.boss_move_strip);
      let assetKey = 'boss_side_strip';
      let frameIdx = idleIdx;
      let rot = 0;
      let shear = ps.lean * 0.03 - ps.punch * 0.045;
      let scaleMul = 1 + ps.raise * 0.04;
      let isAction = false;

      if (e.h > 2) {
        if (hasAct) {
          assetKey = 'boss_action_strip';
          frameIdx = 5; // F5 被挑飞浮空
          isAction = true;
          shear = 0;
        }
        rot = clamp(-e.vy * 0.05, -0.20, 0.22);
      } else if (e.hurt > 0) {
        if (hasAct) {
          const p = 1 - e.hurt / Math.max(1, e.hurtMax);
          assetKey = 'boss_action_strip';
          frameIdx = p < 0.62 ? 4 : 6; // F4 中剑后仰 -> F6 落地撑刀
          isAction = true;
          shear = ps.lean * 0.012;
        }
      } else if (EA) {
        if (hasAct) {
          if (EA.phase === 'windup') {
            const p = clamp(EA.t / ET.windup, 0, 1);
            assetKey = 'boss_action_strip';
            frameIdx = p < 0.42 ? 0 : 1; // F0 蓄力 -> F1 高举鬼头重刀过顶
            isAction = true;
            shear = 0.02 * p;
            scaleMul = 1 + 0.035 * p;
          } else if (EA.phase === 'strike') {
            assetKey = 'boss_action_strip';
            frameIdx = 2; // F2 重刀裂地猛劈
            isAction = true;
            shear = -0.04;
            scaleMul = 1.04;
          } else {
            const p = clamp(EA.t / ET.recover, 0, 1);
            if (p < 0.68) {
              assetKey = 'boss_action_strip';
              frameIdx = 3; // F3 砸地余势
              isAction = true;
              shear = -0.02 * (1 - p);
              scaleMul = 1.02;
            }
          }
        }
      } else if (state.bossWalkHold > 0) {
        if (hasMove) {
          const idx = ((Math.floor(state.bossMovePhase) % PING_PONG.length) + PING_PONG.length) % PING_PONG.length;
          assetKey = 'boss_move_strip';
          frameIdx = PING_PONG[idx];
          shear = 0;
          isAction = true;
        }
      }

      return { assetKey, frameIdx, rot, shear, scaleMul, isAction };
    }

    // 阶段 1：亚像素平滑坐标 + 8 帧迟滞保持 + 步态相位（完全复用零抖动回位机制）
    stepKinematics(sim, state, ps) {
      if (sim.realFrame === state.lastRealFrame) return 0;
      const e = sim.enemy;
      const rawKx = sim.knightX();
      const rawEx = e.x + sim.enemyAtkDx();

      if (sim.realFrame < state.lastRealFrame || state.lastRealFrame < 0) {
        state.lastRealFrame = sim.realFrame;
        state.smoothHeroX = rawKx;
        state.prevRawHeroX = rawKx;
        state.smoothBossX = rawEx;
        state.prevRawBossX = rawEx;
        state.heroWalkHold = 0;
        state.bossWalkHold = 0;
        state.heroMovePhase = 0;
        state.bossMovePhase = 0;
        state.heroMoveDir = 1;
        state.bossMoveDir = -1;
        state.tasselTrail.length = 0;
        state.ghosts.length = 0;
        state.thrusts.length = 0;
        state.slashes.length = 0;
        state.sevenCuts.length = 0;
        state.screenSlashAge = -1;
        state.bladeWaves.length = 0;
        state.wuxiaMotes.length = 0;
        return 1;
      }

      const rawDt = sim.realFrame - state.lastRealFrame;
      state.lastRealFrame = sim.realFrame;
      const dt = rawDt > 0 ? rawDt : 1;

      const fx = sim.fx;
      const frozen = sim.hitstop > 0 && fx.hitstop;
      const bodyDt = frozen ? 0 : dt;

      state.time += dt;

      // 江湖剑客平滑坐标 + 迟滞保持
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

      // 玄铁重刀统领平滑坐标 + 迟滞保持
      const bossFreeWalk = !sim.enemyAtk && e.hurt === 0 && e.h === 0 && Math.abs(e.vx) < 0.08;
      if (bossFreeWalk) {
        const alphaB = 1 - Math.pow(1 - 0.28, dt);
        state.smoothBossX = lerp(state.smoothBossX, rawEx, alphaB);
        if (Math.abs(rawEx - state.smoothBossX) < 0.02) state.smoothBossX = rawEx;
        const rawDeltaB = rawEx - state.prevRawBossX;
        const lagB = rawEx - state.smoothBossX;
        if (e.walk > 0 || Math.abs(rawDeltaB) > 0.04 || Math.abs(lagB) > 0.18) {
          state.bossWalkHold = 8;
          const dirSig = Math.abs(rawDeltaB) > 0.02 ? rawDeltaB : lagB;
          if (Math.abs(dirSig) > 0.01) state.bossMoveDir = dirSig >= 0 ? 1 : -1;
        } else if (state.bossWalkHold > 0) {
          state.bossWalkHold = Math.max(0, state.bossWalkHold - dt);
        }
      } else {
        state.smoothBossX = rawEx;
        state.bossWalkHold = 0;
      }
      state.prevRawBossX = rawEx;

      // 待机与步态相位推进（前进正播、后退倒播，顿帧定格）
      const heroSpeed = ps.a ? (ps.a.phase === 'active' ? 0.34 : 0.25) : 0.185;
      const bossSpeed = ps.EA ? 0.30 : (e.hurt > 0 ? 0.24 : 0.17);
      state.heroPhase = (state.heroPhase + bodyDt * heroSpeed) % PING_PONG.length;
      state.bossPhase = (state.bossPhase + bodyDt * bossSpeed) % PING_PONG.length;

      if (state.heroWalkHold > 0) {
        const stepH = state.heroMoveDir >= 0 ? 0.24 : -0.22;
        state.heroMovePhase = ((state.heroMovePhase + bodyDt * stepH) % PING_PONG.length + PING_PONG.length) % PING_PONG.length;
      }
      if (state.bossWalkHold > 0) {
        const stepB = state.bossMoveDir <= 0 ? 0.23 : -0.21;
        state.bossMovePhase = ((state.bossMovePhase + bodyDt * stepB) % PING_PONG.length + PING_PONG.length) % PING_PONG.length;
      }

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

    // 剑风掀动竹叶
    gustLeaves(state, dirX, power) {
      for (const lf of state.leaves) {
        lf.gust = Math.max(lf.gust, power);
        lf.vx = dirX * (2.6 + (lf.scale * 1.4));
        lf.vy -= 0.45 * power;
      }
    }

    spawnSevenJue(state, anc, initAge = 0) {
      state.sevenCuts.length = 0;
      state.screenSlashAge = initAge;
      const tx = anc.bossCore.x;
      const ty = anc.bossCore.y;
      // 7 道纵横交错的焦墨冷银极细裂空剑痕（错峰闪现，18 帧生命周期）
      const patterns = [
        [-78, -56,  86,  44,  -8, -10, 2.8, true],
        [ 72, -62, -74,  52,  10,  -6, 2.4, false],
        [-92,   8,  94, -18,   0, -14, 3.0, true],
        [-58,  62,  68, -64,  -6,   8, 2.2, false],
        [ 84,  28, -82, -34,   6,  10, 2.6, false],
        [-28, -74,  38,  68,  12,   0, 2.4, true],
        [-105, 42, 112, -46,  -8,  -8, 3.4, true],
      ];
      for (let i = 0; i < patterns.length; i++) {
        const [dx0, dy0, dx1, dy1, bx, by, w, hasRed] = patterns[i];
        state.sevenCuts.push({
          x0: tx + dx0, y0: ty + dy0,
          x1: tx + dx1, y1: ty + dy1,
          bendX: bx, bendY: by,
          w, hasRed,
          ang: Math.atan2(dy1 - dy0, dx1 - dx0),
          delay: i * 1.55,
          dur: 16,
          age: initAge,
        });
      }
    }

    spawnWuxiaMotes(state, cx, cy, count, kind) {
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + (state.time * 0.41 + i * 1.27);
        const sp = 1.4 + ((i * 31) % 10) * 0.36;
        let col = C.ink1;
        if (kind === 'light' || kind === 'parry') col = i % 2 === 0 ? C.sparkGold : C.sparkOrange;
        else if (kind === 'heavy') col = i % 3 === 0 ? C.crimsonHi : (i % 2 === 0 ? C.steelHi : C.ink1);
        else if (kind === 'finisher') col = i % 2 === 0 ? C.crimson : C.steelHi;
        else if (kind === 'blade') col = i % 2 === 0 ? C.crimsonHi : C.ink0;
        state.wuxiaMotes.push({
          x: cx + Math.cos(ang) * (5 + (i % 4) * 5),
          y: cy + Math.sin(ang) * (5 + (i % 3) * 5),
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp - 0.65,
          r: kind === 'blade' ? (1.8 + (i % 3) * 1.3) : (1.3 + (i % 3) * 1.0),
          col,
          isSpark: kind === 'light' || kind === 'parry' || (kind === 'finisher' && i % 3 === 0),
          age: 0,
          maxAge: 14 + (i % 5) * 3,
        });
      }
      if (state.wuxiaMotes.length > 56) state.wuxiaMotes.splice(0, state.wuxiaMotes.length - 56);
    }

    // 阶段 2：推进纯正武侠特效与竹叶尘烟
    stepVfx(sim, state, dt, anc, ps, heroPose, bossPose) {
      if (dt <= 0) return;
      const fx = sim.fx;
      const fxActive = !!(fx.smear || fx.particles || fx.spark || fx.finisherFx);
      const frozen = sim.hitstop > 0 && fx.hitstop;
      const vfxDt = frozen ? dt * 0.35 : dt;
      const CW = sim.W * S, CH = sim.H * S;

      // 1. 飘落墨竹叶更新
      if (fxActive) {
        for (const lf of state.leaves) {
          lf.x += lf.vx * vfxDt;
          lf.y += (lf.vy + Math.sin(state.time * 0.05 + lf.rot) * 0.16) * vfxDt;
          lf.rot += lf.vrot * (1 + lf.gust * 2.5) * vfxDt;
          lf.vx = lerp(lf.vx, -0.52, 0.06 * vfxDt);
          lf.vy = lerp(lf.vy, 0.28, 0.06 * vfxDt);
          lf.gust = Math.max(0, lf.gust - 0.04 * vfxDt);
          if (lf.x < -20) { lf.x = CW + 16; lf.y = (lf.y + 73) % (CH - 40); }
          if (lf.x > CW + 24) { lf.x = -12; lf.y = (lf.y + 57) % (CH - 40); }
          if (lf.y > CH + 12) { lf.y = -10; lf.x = (lf.x + 190) % CW; }
          if (lf.y < -20) { lf.y = CH * 0.2; }
        }
      }

      // 2. 朱红剑穗 8 节点丝带（跟随剑手随风飘拂）
      if (fxActive) {
        const hLift = sim.view === 'topdown' ? 0 : heroPose.liftY;
        const handX = anc.heroCore.x + (sim.view === 'topdown' ? 12 : 16) + ps.kJitter;
        const handY = anc.heroCore.y + hLift + (sim.view === 'topdown' ? 6 : 8);
        if (!frozen) {
          // 已有节点微受江湖风后飘
          for (let i = 0; i < state.tasselTrail.length; i++) {
            state.tasselTrail[i].x -= (1.5 + i * 0.25) * dt;
            state.tasselTrail[i].y += (0.45 + Math.sin(state.time * 0.22 + i * 0.6) * 0.65) * dt;
          }
          state.tasselTrail.unshift({ x: handX, y: handY });
          if (state.tasselTrail.length > 8) state.tasselTrail.length = 8;
        }
      }

      // 3. 监听剑招切入 active
      const a = sim.attack;
      const aPhase = a ? a.phase : null;
      const enteredActive = a && aPhase === 'active' && (a !== state.lastAttackRef || state.lastAttackPhase !== 'active');
      const missedActiveIntoRecover = a && aPhase === 'recover' && a !== state.lastAttackRef && a.t < 10;
      if ((enteredActive || missedActiveIntoRecover) && fx.smear) {
        const initAge = missedActiveIntoRecover ? (a.T.active + a.t) : 0;
        const hLift = sim.view === 'topdown' ? 0 : heroPose.liftY;
        if (a.name === 'light') {
          // 轻击 J：青竹点水 / 抖腕点刺
          state.thrusts.push({
            x0: anc.heroCore.x + 10,
            y0: anc.heroCore.y + hLift + (sim.view === 'side' ? 4 : 0),
            x1: anc.bossCore.x + 18,
            y1: anc.bossCore.y + (state.time % 2 ? -5 : 5),
            age: initAge,
            maxAge: 12,
          });
          this.spawnWuxiaMotes(state, anc.bossCore.x, anc.bossCore.y, 10, 'light');
          this.gustLeaves(state, 1, 0.7);
        } else if (a.name === 'heavy') {
          // 重击 K：白虹贯日 / 14 帧焦墨干笔飞白弧形剑气 + 冷银锋刃 + 朱砂锐芒
          state.slashes.push({
            cx: anc.heroCore.x + (sim.view === 'topdown' ? 6 : 12),
            cy: anc.heroCore.y + hLift + (sim.view === 'side' ? 4 : 0),
            rOut: a.T.smearR * S + 18,
            aFrom: a.T.aWind,
            aTo: a.T.aEnd,
            age: initAge,
            maxAge: 14,
            tier: 'heavy',
          });
          this.spawnWuxiaMotes(state, anc.bossCore.x - 8, anc.bossCore.y, 18, 'heavy');
          this.gustLeaves(state, 1, 1.3);
        } else if (a.name === 'finisher') {
          // 终结技 L：一剑惊鸿 · 流云七绝剑
          this.spawnSevenJue(state, anc, initAge);
          state.lastFinisherHit = sim.stats.hits + (a.hit ? 0 : 1);
          this.spawnWuxiaMotes(state, anc.bossCore.x, anc.bossCore.y, 26, 'finisher');
          this.gustLeaves(state, 1, 1.8);
          state.sealAge = initAge;
        }
      }
      if (sim.finFx > 0 && fx.smear && state.sevenCuts.length === 0 && state.lastFinisherHit !== sim.stats.hits) {
        const elapsed = Math.max(0, (sim.finFxLen || 34) - sim.finFx);
        this.spawnSevenJue(state, anc, elapsed * 0.7);
        state.lastFinisherHit = sim.stats.hits;
        state.sealAge = elapsed;
      }
      state.lastAttackRef = a;
      state.lastAttackPhase = aPhase;

      // 4. 监听玄铁重刀统领反击 strike -> 厚重焦墨赤铁裂地刀罡 + 格挡火星
      const EA = sim.enemyAtk;
      const eaPhase = EA ? EA.phase : null;
      const eaEnteredStrike = EA && eaPhase === 'strike' && (EA !== state.lastEnemyAtkRef || state.lastEnemyAtkPhase !== 'strike');
      const eaMissedStrike = EA && eaPhase === 'recover' && EA !== state.lastEnemyAtkRef && EA.t < 10;
      if ((eaEnteredStrike || eaMissedStrike) && fx.smear) {
        state.bladeWaves.push({
          x: anc.heroCore.x + 12,
          y: anc.heroCore.y + (sim.view === 'side' ? 4 : 0),
          gx: anc.heroG.x + 8,
          gy: anc.heroG.y,
          age: eaMissedStrike ? (4 + EA.t) : 0,
          maxAge: 14,
        });
        this.spawnWuxiaMotes(state, anc.heroCore.x + 8, anc.heroCore.y, 16, 'parry');
        this.spawnWuxiaMotes(state, anc.heroG.x + 8, anc.heroG.y - 6, 10, 'blade');
        this.gustLeaves(state, -1, 1.4);
      }
      state.lastEnemyAtkRef = EA;
      state.lastEnemyAtkPhase = eaPhase;

      // 5. 身法残影采样（主角苍墨靛青轻功残影 / 刀客玄铁暗红残影）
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
        const bossMovingFast =
          (EA && (EA.phase === 'strike' || (EA.phase === 'windup' && (EA.dash > 4 || EA.t > 5)))) ||
          Math.abs(sim.enemy.vx) > 1.0 || sim.enemy.h > 2;
        if (bossMovingFast && sim.realFrame % 2 === 0) {
          state.ghosts.push({
            actor: 'boss',
            assetKey: bossPose.assetKey,
            frameIdx: bossPose.frameIdx,
            x: anc.bossA.x + ps.jitter,
            y: anc.bossA.y,
            shear: bossPose.shear,
            rot: bossPose.rot,
            scaleMul: bossPose.scaleMul,
            st: ps.st,
            age: 0,
            maxAge: 9,
          });
        }
        if (state.ghosts.length > 10) state.ghosts.splice(0, state.ghosts.length - 10);
      }

      // 6. 推进所有特效生命周期
      for (let i = state.ghosts.length - 1; i >= 0; i--) {
        state.ghosts[i].age += dt;
        if (state.ghosts[i].age >= state.ghosts[i].maxAge) state.ghosts.splice(i, 1);
      }
      for (let i = state.thrusts.length - 1; i >= 0; i--) {
        state.thrusts[i].age += vfxDt;
        if (state.thrusts[i].age >= state.thrusts[i].maxAge) state.thrusts.splice(i, 1);
      }
      for (let i = state.slashes.length - 1; i >= 0; i--) {
        state.slashes[i].age += vfxDt;
        if (state.slashes[i].age >= state.slashes[i].maxAge) state.slashes.splice(i, 1);
      }
      for (let i = state.sevenCuts.length - 1; i >= 0; i--) {
        const sc = state.sevenCuts[i];
        sc.age += (frozen ? dt * 0.48 : dt);
        if (sc.age >= sc.delay + sc.dur) state.sevenCuts.splice(i, 1);
      }
      if (state.screenSlashAge >= 0) {
        state.screenSlashAge += dt;
        if (state.screenSlashAge > 16) state.screenSlashAge = -1;
      }
      for (let i = state.bladeWaves.length - 1; i >= 0; i--) {
        state.bladeWaves[i].age += vfxDt;
        if (state.bladeWaves[i].age >= state.bladeWaves[i].maxAge) state.bladeWaves.splice(i, 1);
      }
      for (let i = state.wuxiaMotes.length - 1; i >= 0; i--) {
        const m = state.wuxiaMotes[i];
        m.age += vfxDt;
        m.x += m.vx * vfxDt;
        m.y += m.vy * vfxDt;
        m.vx *= 0.93;
        m.vy = m.vy * 0.93 + 0.08 * vfxDt;
        if (m.age >= m.maxAge) state.wuxiaMotes.splice(i, 1);
      }
      if (state.sealAge >= 0) {
        state.sealAge += dt;
        if (sim.finFx <= 0 && state.sealAge > 38) state.sealAge = -1;
      }
    }

    // ---------------------------------------------------------------- Unified Character Renderer
    drawHeroFrame(ctx, view, assetKey, frameIdx, x, y, opts) {
      const { scaleMul = 1, shear = 0, rot = 0, st = 0, flash = false, ghostAlpha = 0, time = 0, isAction = false } = opts;
      const spec = SPRITE_SPECS[assetKey];
      if (!spec) return;

      let src = ASSETS[assetKey];
      if (ghostAlpha > 0) src = getTintedAsset(assetKey, C.indigoGhost, 'ghost');
      else if (flash) src = getTintedAsset(assetKey, '#ffffff', 'white');
      if (!src || (src instanceof HTMLImageElement && !isReady(src))) return;

      const totalW = src.naturalWidth || src.width;
      const fh = src.naturalHeight || src.height;
      const fw = totalW / spec.frames;
      const clampedIdx = clamp(frameIdx, 0, spec.frames - 1);
      const ax = fw * spec.axRatio;
      const ay = fh * spec.ayRatio;

      if (view === 'topdown') {
        const breath = ghostAlpha > 0 || isAction ? 1 : 1 + Math.sin(time * 0.09) * 0.016;
        const sc = LAYOUT.topdown.heroScale * scaleMul;
        ctx.save();
        if (ghostAlpha > 0) ctx.globalAlpha = ghostAlpha;
        ctx.translate(x, y);
        if (rot) ctx.rotate(rot);
        ctx.scale(sc * breath * (1 - st * 0.45), sc * breath * (1 + st * 0.55));
        ctx.drawImage(src, clampedIdx * fw, 0, fw, fh, -ax, -ay, fw, fh);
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
      ctx.restore();
    }

    drawBossFrame(ctx, view, assetKey, frameIdx, x, y, opts) {
      const { scaleMul = 1, shear = 0, rot = 0, st = 0, flash = false, ghostAlpha = 0, time = 0, isAction = false } = opts;
      const spec = SPRITE_SPECS[assetKey];
      if (!spec) return;

      let src = ASSETS[assetKey];
      if (ghostAlpha > 0) src = getTintedAsset(assetKey, C.ironGhost, 'ghost');
      else if (flash) src = getTintedAsset(assetKey, '#fffef8', 'white');
      if (!src || (src instanceof HTMLImageElement && !isReady(src))) return;

      const totalW = src.naturalWidth || src.width;
      const fh = src.naturalHeight || src.height;
      const fw = totalW / spec.frames;
      const clampedIdx = clamp(frameIdx, 0, spec.frames - 1);
      const ax = fw * spec.axRatio;
      const ay = fh * spec.ayRatio;

      if (view === 'topdown') {
        const breath = ghostAlpha > 0 || isAction ? 1 : 1 + Math.sin(time * 0.075) * 0.018;
        const sc = LAYOUT.topdown.bossScale * scaleMul;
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
      const sc = cfg.bossScale * scaleMul;
      const breath = ghostAlpha > 0 || isAction ? 0 : Math.sin(time * 0.075) * 0.016;
      const sx = sc * (1 + st * 0.56 - breath * 0.6);
      const sy = sc * (1 - st * 0.44 + breath);

      ctx.save();
      if (ghostAlpha > 0) ctx.globalAlpha = ghostAlpha;
      ctx.translate(x, y + cfg.bossFootYOffset);
      if (shear) ctx.transform(1, 0, shear, 1, 0, 0);
      if (rot) {
        const pivotY = -fh * 0.42 * sy;
        ctx.translate(0, pivotY);
        ctx.rotate(rot);
        ctx.translate(0, -pivotY);
      }
      ctx.scale(sx, sy);
      ctx.drawImage(src, clampedIdx * fw, 0, fw, fh, -ax, -ay, fw, fh);
      ctx.restore();
    }

    // ---------------------------------------------------------------- Wuxia Impact, Bamboo-Joint HP Bar & HUD
    renderImpact(ctx, sim, im, ix, iy) {
      const t = im.age, big = im.tier !== 'light', fin = im.tier === 'finisher';
      const isPlayer = im.tier === 'player';
      const s = fin ? 1.42 : big ? 1.15 : 0.88;

      if (t < 4) {
        // 清脆金铁交鸣橙金火星 + 冷银十字寒星
        const L = (24 + t * 8.5) * s;
        for (const [dx, dy, col] of [
          [1, -0.32, C.ink0], [-1, 0.32, C.ink0],
          [0.25, -1, isPlayer ? C.sparkGold : C.steelHi], [-0.25, 1, isPlayer ? C.sparkOrange : C.steel],
          [0.72, 0.68, C.sparkGold], [-0.72, -0.68, C.crimsonHi],
        ]) {
          const n = Math.hypot(dx, dy);
          taperedStroke(ctx, [
            [ix, iy],
            [ix + (dx / n) * L * 0.5, iy + (dy / n) * L * 0.5],
            [ix + (dx / n) * L, iy + (dy / n) * L],
          ], 4.6 * s, 2.5 * s, 0.3, col, 0.94);
        }
        drawColdStar(ctx, ix, iy, (18 + t * 4) * s, 0.95, isPlayer ? C.sparkGold : C.steelHi, 0.18);
      } else {
        const rr = (14 + (t - 3) * 6.2) * s;
        const al = Math.max(0, (14 - t) / 11);
        ctx.save();
        ctx.globalAlpha = al * 0.78;
        ctx.strokeStyle = t < 7 ? (isPlayer ? C.sparkGold : C.steel) : C.ink1;
        ctx.lineWidth = Math.max(1.1, 3.6 * al);
        ctx.beginPath(); ctx.arc(ix, iy, rr, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
    }

    // 玄铁古铜竹节折角武侠血槽（清晰呈现白金 hpGhost 延迟残影）
    renderWuxiaHpBar(ctx, x, y, w, h, hp, ghost, fx, fill0, fill1) {
      ctx.save();
      // 玄铁底托
      ctx.fillStyle = 'rgba(11, 14, 19, 0.90)';
      ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
      ctx.fillStyle = '#181c20';
      ctx.fillRect(x, y, w, h);

      // 白金延迟残影
      if (fx.hpGhost && ghost > hp) {
        const gw = Math.max(1, Math.round(w * clamp(ghost, 0, 1)));
        ctx.fillStyle = C.ghostHp;
        ctx.fillRect(x, y, gw, h);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + gw - 2, y, 2, h);
      }

      // 主血槽填充
      const fw = Math.round(w * clamp(hp, 0, 1));
      if (fw > 0) {
        ctx.fillStyle = fill0;
        ctx.fillRect(x, y, fw, h);
        ctx.fillStyle = fill1;
        ctx.fillRect(x, y, fw, Math.max(2, Math.floor(h * 0.42)));
      }

      // 古铜框线 + 竹节折角包边
      ctx.strokeStyle = C.bronze;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x - 1.5, y - 1.5, w + 3, h + 3);
      ctx.strokeStyle = C.bronzeHi;
      ctx.lineWidth = 1.8;
      const cLen = 5;
      // 四角竹节折角
      ctx.beginPath();
      ctx.moveTo(x - 3, y - 3 + cLen); ctx.lineTo(x - 3, y - 3); ctx.lineTo(x - 3 + cLen, y - 3);
      ctx.moveTo(x + w + 3 - cLen, y - 3); ctx.lineTo(x + w + 3, y - 3); ctx.lineTo(x + w + 3, y - 3 + cLen);
      ctx.moveTo(x - 3, y + h + 3 - cLen); ctx.lineTo(x - 3, y + h + 3); ctx.lineTo(x - 3 + cLen, y + h + 3);
      ctx.moveTo(x + w + 3 - cLen, y + h + 3); ctx.lineTo(x + w + 3, y + h + 3); ctx.lineTo(x + w + 3, y + h + 3 - cLen);
      ctx.stroke();
      // 中段竹节微刻
      ctx.fillStyle = C.bronze;
      ctx.fillRect(x + Math.round(w * 0.5) - 0.5, y - 2.5, 1, 2);
      ctx.fillRect(x + Math.round(w * 0.5) - 0.5, y + h + 0.5, 1, 2);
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
        ctx.fillStyle = C.crimsonHi;
        ctx.fillText(text, x, y);
      } else if (isCrit) {
        ctx.strokeStyle = '#111418';
        ctx.strokeText(text, x, y);
        ctx.fillStyle = text.endsWith('!') ? C.sparkGold : C.crimson;
        ctx.fillText(text, x, y);
      } else {
        ctx.strokeStyle = dark ? C.ink0 : C.paper0;
        ctx.strokeText(text, x, y);
        ctx.fillStyle = dark ? C.steelHi : C.ink0;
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
      ctx.fillStyle = 'rgba(14, 18, 22, 0.90)';
      ctx.fillRect(x - tw * 0.5, y - 9, tw, 18);
      ctx.strokeStyle = text === 'BUFFER' ? C.bronzeHi : C.crimsonHi;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - tw * 0.5, y - 9, tw, 18);
      ctx.fillStyle = text === 'BUFFER' ? C.sparkGold : '#ff8e7e';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 0.5);
      ctx.restore();
    }

    renderLeaves(ctx, state, dark) {
      const leafImg = getBambooLeafSprite(dark);
      ctx.save();
      for (const lf of state.leaves) {
        ctx.save();
        ctx.translate(lf.x, lf.y);
        ctx.rotate(lf.rot);
        ctx.globalAlpha = dark ? 0.55 : 0.62;
        const w = 18 * lf.scale, h = 7.5 * lf.scale;
        ctx.drawImage(leafImg, -w * 0.5, -h * 0.5, w, h);
        ctx.restore();
      }
      ctx.restore();
    }

    renderOverlays(ctx, sim, state, CW, CH, finK, isoEdge) {
      const fx = sim.fx;
      if (finK > 0) {
        const bar = Math.round(22 * finK);
        ctx.fillStyle = '#090b0f';
        ctx.fillRect(0, 0, CW, bar);
        ctx.fillRect(0, CH - bar, CW, bar);
        // 玄铁古铜映画细线
        ctx.fillStyle = `rgba(223, 192, 124, ${(0.45 * finK).toFixed(3)})`;
        ctx.fillRect(0, bar, CW, 1.5);
        ctx.fillRect(0, CH - bar - 1.5, CW, 1.5);

        // 古朴朱砂篆印「一剑惊鸿」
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
        ctx.fillStyle = '#f4fbff';
        ctx.globalAlpha = sim.screenFlash === 2 ? 0.50 : 0.22;
        ctx.fillRect(0, 0, CW, CH);
        ctx.restore();
      }
      if (sim.hurtEdge > 0) {
        ctx.save();
        if (isoEdge) {
          const gr = ctx.createLinearGradient(CW, 0, CW - 66, 0);
          gr.addColorStop(0, `rgba(189, 43, 34, ${(0.82 * sim.hurtEdge).toFixed(3)})`);
          gr.addColorStop(1, 'rgba(189, 43, 34, 0)');
          ctx.fillStyle = gr;
          ctx.fillRect(CW - 66, 0, 66, CH * 0.78);
          const gt = ctx.createLinearGradient(0, 0, 0, 42);
          gt.addColorStop(0, `rgba(140, 26, 20, ${(0.72 * sim.hurtEdge).toFixed(3)})`);
          gt.addColorStop(1, 'rgba(140, 26, 20, 0)');
          ctx.fillStyle = gt;
          ctx.fillRect(CW * 0.38, 0, CW * 0.62, 42);
        } else {
          const gr = ctx.createLinearGradient(CW, 0, CW - 62, 0);
          gr.addColorStop(0, `rgba(189, 43, 34, ${(0.82 * sim.hurtEdge).toFixed(3)})`);
          gr.addColorStop(1, 'rgba(189, 43, 34, 0)');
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
        const txt = `${sim.combo} 连剑`;
        ctx.lineWidth = 4;
        ctx.strokeStyle = dark ? C.ink0 : C.paper0;
        ctx.strokeText(txt, 16, 12);
        ctx.fillStyle = dark ? C.steelHi : C.ink0;
        ctx.fillText(txt, 16, 12);
        const tw = ctx.measureText(txt).width;
        drawSmallSeal(ctx, 22 + tw, 14, 22, '剑', 0.94);
        ctx.restore();
      }
    }

    // ---------------------------------------------------------------- Main Render Entry
    present(sim, canvas) {
      ensureAssetsLoaded();
      const CW = sim.W * S, CH = sim.H * S;
      if (canvas.width !== CW || canvas.height !== CH) {
        canvas.width = CW; canvas.height = CH;
      }
      const ctx = canvas.getContext('2d');
      const e = sim.enemy, fx = sim.fx;
      const finK = sim.finFxLen ? sim.finFxEnvelope() : 0;
      const fxActive = !!(fx.smear || fx.particles || fx.spark || fx.finisherFx);
      const sx = (sim.shakeRawX || 0) * S, sy = (sim.shakeRawY || 0) * S;

      const state = this.getState(sim);
      const ps = this.computePoseStates(sim);
      const dt = this.stepKinematics(sim, state, ps);
      const anc = this.computeAnchors(sim, state);
      const finalHeroPose = this.resolveHeroPose(sim, state, ps);
      const finalBossPose = this.resolveBossPose(sim, state, ps);
      this.stepVfx(sim, state, dt, anc, ps, finalHeroPose, finalBossPose);

      const heroLiftY = sim.view === 'topdown' ? 0 : finalHeroPose.liftY;
      // 终结技蓄力肃杀寒调 + 爆发暗夜寒锋
      const windupDim = (ps.finCharge && fx.finisherFx) ? clamp(ps.a.t / ps.a.T.windup, 0, 1) * 0.34 : 0;
      const skyDim = Math.max(windupDim, 0.68 * finK);
      const dark = skyDim > 0.32;

      ctx.save();
      ctx.fillStyle = dark ? C.dusk1 : C.paper2;
      ctx.fillRect(0, 0, CW, CH);
      ctx.translate(sx, sy);

      // 1. 三视角江湖武侠工笔水墨底图（未落盘时优雅宣纸底兜底）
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

      // 2. 江湖肃杀水墨寒调压暗（终结技蓄力与「一剑惊鸿」爆发）
      if (skyDim > 0.01) {
        ctx.fillStyle = `rgba(12, 16, 22, ${skyDim.toFixed(3)})`;
        ctx.fillRect(-20, -20, CW + 40, CH + 40);
      }

      // 3. 接地水墨投影（随轻功微跃/挑飞高度动态缩放）
      const shadowImg = getShadowSprite();
      const totalHeroAir = sim.kH + Math.max(0, -finalHeroPose.liftY) / S;
      const kShScale = clamp(1 - totalHeroAir * 0.015, 0.44, 1);
      const eShScale = clamp(1 - e.h * 0.014, 0.45, 1);
      ctx.save();
      ctx.globalAlpha = dark ? 0.85 : 0.72;
      if (sim.view === 'topdown') {
        ctx.drawImage(shadowImg, anc.heroG.x - 36 * kShScale, anc.heroG.y - 20 * kShScale, 72 * kShScale, 40 * kShScale);
        ctx.drawImage(shadowImg, anc.bossG.x - 52 * eShScale, anc.bossG.y - 28 * eShScale, 104 * eShScale, 56 * eShScale);
      } else {
        ctx.drawImage(shadowImg, anc.heroG.x - 40 * kShScale, anc.heroG.y - 10 * kShScale, 80 * kShScale, 24 * kShScale);
        ctx.drawImage(shadowImg, anc.bossG.x - 56 * eShScale, anc.bossG.y - 14 * eShScale, 112 * eShScale, 32 * eShScale);
      }
      ctx.restore();

      // 4. 青石踏步尘烟与气浪（位于脚底）
      if (fx.particles) {
        const cy = Math.round(sim.H * 0.52) * S;
        for (const p of sim.particles) {
          const lt = p.life / p.max;
          if (p.type === 'shock') {
            ctx.save();
            ctx.globalAlpha = lt * 0.76;
            ctx.strokeStyle = dark ? C.steel : C.ink1;
            ctx.lineWidth = p.big ? 4.0 : 2.4;
            if (sim.view === 'iso') {
              const sp = isoProj(anc.ox, anc.oy, p.u, p.v, 0);
              ctx.beginPath(); ctx.ellipse(sp.x, sp.y, p.r * S, p.r * S * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
            } else if (sim.view === 'topdown') {
              ctx.beginPath(); ctx.arc(p.u * S, cy + p.v * S, p.r * S, 0, Math.PI * 2); ctx.stroke();
            } else {
              ctx.beginPath(); ctx.ellipse(p.x * S, sim.floorY * S, p.r * S, p.r * S * 0.30, 0, 0, Math.PI * 2); ctx.stroke();
            }
            ctx.restore();
          } else if (p.type === 'dust') {
            if (sim.view === 'iso') {
              const sp = isoProj(anc.ox, anc.oy, p.u, p.v, p.z);
              inkBlob(ctx, sp.x, sp.y, p.r * 3.0, dark ? '#8d9aa4' : C.ink3, lt * 0.38);
            } else if (sim.view === 'topdown') {
              inkBlob(ctx, p.u * S, cy + p.v * S, p.r * 2.8, dark ? '#8d9aa4' : C.ink3, lt * 0.38);
            } else {
              inkBlob(ctx, p.x * S, (p.y - p.r) * S, p.r * 3.0, dark ? '#8d9aa4' : C.ink3, lt * 0.40);
            }
          }
        }
      }

      // 5. 轻功身法残影（主角苍墨靛青 / 刀客玄铁暗红，精确跟随当帧动作图集）
      if (fx.smear) {
        for (const g of state.ghosts) {
          const gp = g.age / g.maxAge;
          const ga = Math.pow(1 - gp, 1.5) * 0.44;
          if (g.actor === 'hero') {
            this.drawHeroFrame(ctx, sim.view, g.assetKey, g.frameIdx, g.x - gp * 10, g.y, {
              shear: g.shear, rot: g.rot, scaleMul: g.scaleMul || 1, ghostAlpha: ga, time: state.time, isAction: true,
            });
          } else {
            this.drawBossFrame(ctx, sim.view, g.assetKey, g.frameIdx, g.x + gp * 8, g.y, {
              shear: g.shear, rot: g.rot, scaleMul: g.scaleMul || 1, st: g.st || 0, ghostAlpha: ga * 0.85, time: state.time, isAction: true,
            });
          }
        }
      }

      // 6. 角色本体渲染（三视角与无反馈对照画布全动作、全步态同步；斜 45° 深度排序）
      const drawBossActor = () => {
        this.drawBossFrame(ctx, sim.view, finalBossPose.assetKey, finalBossPose.frameIdx, anc.bossA.x + ps.jitter, anc.bossA.y, {
          shear: finalBossPose.shear,
          rot: finalBossPose.rot,
          scaleMul: finalBossPose.scaleMul,
          st: ps.st,
          flash: e.flash > 0 && fx.flash,
          time: state.time,
          isAction: finalBossPose.isAction,
        });
      };
      const drawHeroActor = () => {
        this.drawHeroFrame(ctx, sim.view, finalHeroPose.assetKey, finalHeroPose.frameIdx, anc.heroA.x + ps.kJitter, anc.heroA.y + heroLiftY, {
          shear: finalHeroPose.shear,
          rot: finalHeroPose.rot,
          scaleMul: finalHeroPose.scaleMul,
          st: fx.squash ? state.heroSt : 0,
          flash: sim.kFlash > 0 && fx.flash,
          time: state.time,
          isAction: finalHeroPose.isAction,
        });
      };

      if (sim.view === 'iso') {
        if (anc.bossG.y <= anc.heroG.y) { drawBossActor(); drawHeroActor(); }
        else { drawHeroActor(); drawBossActor(); }
      } else {
        drawBossActor();
        drawHeroActor();
      }

      // 7. 朱红剑穗细腻飘带与青锋拭剑十字寒星
      if (fxActive && state.tasselTrail.length >= 2) {
        const pts = state.tasselTrail.map((pt) => [pt.x, pt.y]);
        taperedStroke(ctx, pts, 2.4, 1.8, 0.35, C.crimson, 0.86);
        taperedStroke(ctx, pts, 1.0, 0.8, 0.2, C.crimsonHi, 0.65);
      }
      if (ps.finCharge && fx.smear) {
        // 终结技「剑指抹剑」刺目冷银十字寒星（绝不画八卦法阵！）
        const p = clamp(ps.a.t / ps.a.T.windup, 0, 1);
        const starX = anc.heroCore.x + 28 + ps.kJitter;
        const starY = anc.heroCore.y + heroLiftY - 6;
        drawColdStar(ctx, starX, starY, 16 + easeOut(p) * 34, 0.72 + p * 0.28, C.steelHi, p * 0.5);
      }

      // 8. 轻击「青竹点水」极速冷银直刺 + 抖腕剑花
      if (fx.smear) {
        for (const th of state.thrusts) drawLightThrust(ctx, th);
      }

      // 9. 重击「白虹贯日」14 帧焦墨干笔飞白弧形剑气 + 冷银锋刃 + 朱砂锐芒
      if (fx.smear) {
        for (const sl of state.slashes) drawWuxiaSlashArc(ctx, sl, sim.view === 'iso');
      }

      // 10. 终结技「一剑惊鸿 · 流云七绝剑」7 道裂空剑痕 + 贯穿斜屏冷锋
      if (fx.smear && (state.sevenCuts.length > 0 || state.screenSlashAge >= 0)) {
        drawSevenJueSlashes(ctx, state, CW, CH);
      }

      // 11. 强敌反击「玄铁霸刀」焦墨赤铁裂地刀罡 + 碎石震裂墨纹
      if (fx.smear) {
        for (const bw of state.bladeWaves) drawHeavyBladeWave(ctx, bw, sim.view === 'iso');
      }

      // 12. 江湖飘落墨竹叶（顺剑势飞舞）
      if (fxActive) {
        this.renderLeaves(ctx, state, dark);
      }

      // 13. 橙金火星 / 朱砂墨点 / 碎石屑粒子
      if (fxActive) {
        for (const m of state.wuxiaMotes) {
          const lt = 1 - m.age / m.maxAge;
          if (m.isSpark) {
            taperedStroke(ctx, [[m.x - m.vx * 2.2, m.y - m.vy * 2.2], [m.x, m.y]], 2.2, 1.4, 0.3, m.col, lt * 0.94);
          } else {
            inkBlob(ctx, m.x, m.y, m.r * (0.65 + lt * 0.45), m.col, lt * 0.85);
          }
        }
      }
      if (fx.particles) {
        const cy = Math.round(sim.H * 0.52) * S;
        for (const p of sim.particles) {
          const lt = p.life / p.max;
          if (p.type === 'spark') {
            const col = (p.life % 3 === 0) ? C.sparkGold : (p.life % 2 === 0 ? C.steelHi : C.ink0);
            if (sim.view === 'iso') {
              const s0 = isoProj(anc.ox, anc.oy, p.pu, p.pv, p.pz);
              const s1 = isoProj(anc.ox, anc.oy, p.u, p.v, p.z);
              taperedStroke(ctx, [[s0.x, s0.y], [s1.x, s1.y]], 2.6, 1.8, 0.35, col, Math.min(1, lt * 2));
            } else if (sim.view === 'topdown') {
              taperedStroke(ctx, [[p.pu * S, cy + (p.pv - p.pz * 0.32) * S], [p.u * S, cy + (p.v - p.z * 0.32) * S]], 2.6, 1.8, 0.35, col, Math.min(1, lt * 2));
            } else {
              taperedStroke(ctx, [[p.px * S, p.py * S], [p.x * S, p.y * S]], 2.6, 1.8, 0.35, col, Math.min(1, lt * 2));
            }
          } else if (p.type === 'chunk') {
            const col = (p.size > 1) ? C.ink0 : C.ink2;
            if (sim.view === 'iso') {
              const sa = isoProj(anc.ox, anc.oy, p.u, p.v, p.z);
              inkBlob(ctx, sa.x, sa.y, (p.size + 1) * 1.5, col, Math.min(1, lt * 2));
            } else if (sim.view === 'topdown') {
              inkBlob(ctx, p.u * S, cy + (p.v - p.z * 0.35) * S, (p.size + 1) * 1.5, col, Math.min(1, lt * 2));
            } else {
              inkBlob(ctx, p.x * S, p.y * S, (p.size + 1) * 1.5, col, Math.min(1, lt * 2));
            }
          }
        }
      }

      // 14. 金铁交鸣命中寒星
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

      // 15. 玄铁古铜竹节折角武侠血槽（高举重刀时自动上抬避让）
      const cyTop = Math.round(sim.H * 0.52) * S;
      const bossRaiseLift = (finalBossPose.assetKey === 'boss_action_strip' && finalBossPose.frameIdx === 1) ? 24 : 0;
      if (sim.view === 'topdown') {
        this.renderWuxiaHpBar(ctx, Math.round(anc.heroA.x - 32 + ps.kJitter), Math.min(CH - 22, Math.round(cyTop + 56)), 64, 7, sim.kHp, sim.kGhost, fx, C.bamboo0, C.bamboo1);
        this.renderWuxiaHpBar(ctx, Math.round(anc.bossA.x - 44 + ps.jitter), Math.min(CH - 22, Math.round(cyTop + 68)), 88, 9, e.hp, e.ghost, fx, C.blade0, C.blade1);
      } else if (sim.view === 'iso') {
        this.renderWuxiaHpBar(ctx, Math.round(anc.heroA.x - 32 + ps.kJitter), Math.max(10, Math.round(anc.heroA.y + heroLiftY - 138)), 64, 7, sim.kHp, sim.kGhost, fx, C.bamboo0, C.bamboo1);
        this.renderWuxiaHpBar(ctx, Math.round(anc.bossA.x - 44 + ps.jitter), Math.max(10, Math.round(anc.bossA.y - 142 - bossRaiseLift)), 88, 9, e.hp, e.ghost, fx, C.blade0, C.blade1);
      } else {
        this.renderWuxiaHpBar(ctx, Math.round(anc.heroA.x - 32 + ps.kJitter), Math.max(10, Math.round(anc.heroA.y + heroLiftY - 150)), 64, 7, sim.kHp, sim.kGhost, fx, C.bamboo0, C.bamboo1);
        this.renderWuxiaHpBar(ctx, Math.round(anc.bossA.x - 44 + ps.jitter), Math.max(10, Math.round(anc.bossA.y - 158 - bossRaiseLift)), 88, 9, e.hp, e.ghost, fx, C.blade0, C.blade1);
      }

      // 16. 伤害数字与输入缓冲标签（置于血槽之上）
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

      // 17. 屏幕覆盖层（玄铁古铜黑边 + 古朴朱砂篆印「一剑惊鸿」+ 闪白 + 受击边缘 + 连剑）
      this.renderOverlays(ctx, sim, state, CW, CH, finK, sim.view === 'iso');
    }
  }

  global.WuxiaFeel = {
    WuxiaRenderer,
    PALETTE: C,
    LAYOUT,
    SPRITE_SPECS,
    assets: ASSETS,
    whenReady: () => ensureAssetsLoaded(),
  };
})(typeof window !== 'undefined' ? window : globalThis);
