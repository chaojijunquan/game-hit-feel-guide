/*
 * InkFeel — 中国武侠 · 水墨风格高分渲染器（白衣佩剑侠客 vs 《山海经》凶兽·饕餮）
 * 直接读取 HitFeel.Arena 的 60Hz 确定性状态（side / topdown / iso 三视角全覆盖），
 * 以 3× 高清 Canvas 2D 宣纸水墨画风呈现：宣纸肌理、飞白剑气、泼墨飞溅、朱砂印章、苍劲毛笔字。
 */
(function (global) {
  'use strict';

  const S = 3; // 逻辑坐标 (220x110) -> 高清画布 (660x330)
  const C = {
    paper0: '#f4eee1',
    paper1: '#e6dec9',
    paper2: '#d5cab0',
    night0: '#272a30',
    night1: '#15171b',
    ink0: '#101215', // 焦墨
    ink1: '#1e2227', // 浓墨
    ink2: '#353c44', // 重墨
    ink3: '#68727c', // 淡墨
    ink4: '#a3acb3', // 清墨
    robe: '#f1f3ef',
    robeShade: '#cdd6d8',
    cyan: '#2c5868',
    cyanHi: '#5a8fa0',
    red: '#c42b22',
    redHi: '#e04235',
    redDark: '#7d1914',
    bronze: '#35524a',
    gold: '#c89a3c',
    bamboo: '#2e6e53',
    bambooHi: '#4f9c79',
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  function rng32(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 与 hitfeel.js 严格对齐的 2:1 等轴投影（乘以 S=3）
  function isoOrigin(W, H) {
    return { ox: Math.round(W * 0.48) * S, oy: Math.round(H * 0.70) * S };
  }
  function isoProj(ox, oy, u, v, z = 0) {
    return {
      x: ox + ((u - 115) * 0.70 + v * 0.70) * S,
      y: oy + (-(u - 115) * 0.35 + v * 0.35 - z * 0.85) * S,
    };
  }

  // ---------------------------------------------------------------- calligraphic primitives
  function taperedStroke(ctx, pts, wStart, wMid, wEnd, color, alpha = 1) {
    if (pts.length < 2) return;
    const left = [], right = [];
    for (let i = 0; i < pts.length; i++) {
      const t = i / (pts.length - 1);
      const w = t < 0.5 ? wStart + (wMid - wStart) * (t * 2) : wMid + (wEnd - wMid) * ((t - 0.5) * 2);
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
      let dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      const nx = -dy * w * 0.5, ny = dx * w * 0.5;
      left.push([pts[i][0] + nx, pts[i][1] + ny]);
      right.push([pts[i][0] - nx, pts[i][1] - ny]);
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i < left.length; i++) ctx.lineTo(left[i][0], left[i][1]);
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function inkBlob(ctx, x, y, r, color, alpha = 1) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha * 0.25;
    ctx.beginPath(); ctx.arc(x, y, r * 1.45, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawSeal(ctx, x, y, size, ch, alpha = 0.85) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = C.red;
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = C.paper0;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x + 2, y + 2, size - 4, size - 4);
    ctx.fillStyle = C.paper0;
    ctx.font = `900 ${Math.round(size * 0.62)}px "STKaiti","KaiTi","FangSong","Noto Serif SC",serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, x + size / 2, y + size / 2 + 1);
    ctx.restore();
  }

  // ---------------------------------------------------------------- Xuan paper & perspective background baking
  function paintXuanBase(ctx, CW, CH, dark, seed) {
    const r = rng32(seed);
    const g = ctx.createRadialGradient(CW * 0.5, CH * 0.45, CW * 0.08, CW * 0.5, CH * 0.5, CW * 0.65);
    if (dark) {
      g.addColorStop(0, C.night0);
      g.addColorStop(1, C.night1);
    } else {
      g.addColorStop(0, C.paper0);
      g.addColorStop(0.7, C.paper1);
      g.addColorStop(1, C.paper2);
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CW, CH);
    // 宣纸细纤维纹理与微斑
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(220,226,232,0.035)' : 'rgba(95,82,64,0.055)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 420; i++) {
      const x = r() * CW, y = r() * CH, l = 4 + r() * 14, ang = (r() - 0.5) * 0.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * l, y + Math.sin(ang) * l);
      ctx.stroke();
    }
    ctx.fillStyle = dark ? 'rgba(200,210,220,0.04)' : 'rgba(80,68,52,0.05)';
    for (let i = 0; i < 360; i++) {
      ctx.fillRect(r() * CW, r() * CH, 1 + r() * 1.5, 1 + r() * 1.5);
    }
    ctx.restore();
  }

  function bakeSideInkBg(W, H, dark) {
    const CW = W * S, CH = H * S, fy = (H - 14) * S;
    const cv = document.createElement('canvas');
    cv.width = CW; cv.height = CH;
    const ctx = cv.getContext('2d');
    paintXuanBase(ctx, CW, CH, dark, 101);

    // 淡墨红日/寒月意境
    ctx.save();
    ctx.fillStyle = dark ? 'rgba(236,230,216,0.14)' : 'rgba(196,43,34,0.11)';
    ctx.beginPath(); ctx.arc(CW * 0.72, CH * 0.25, 34, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // 三层远山晕染
    const drawMountain = (pts, col, a) => {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, fy);
      for (const [px, py] of pts) ctx.lineTo(px * CW, py * CH);
      ctx.lineTo(CW, fy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    const mCol = dark ? '#7e8994' : C.ink2;
    drawMountain([[0, 0.58], [0.16, 0.34], [0.33, 0.48], [0.54, 0.26], [0.76, 0.45], [0.92, 0.30], [1, 0.42]], mCol, dark ? 0.14 : 0.11);
    drawMountain([[0, 0.68], [0.12, 0.48], [0.28, 0.58], [0.46, 0.42], [0.68, 0.56], [0.85, 0.40], [1, 0.54]], mCol, dark ? 0.20 : 0.17);
    drawMountain([[0, 0.78], [0.20, 0.62], [0.42, 0.72], [0.64, 0.60], [0.88, 0.70], [1, 0.64]], dark ? '#4c545e' : C.ink1, dark ? 0.25 : 0.14);

    // 山脚留白云雾渐变
    const mist = ctx.createLinearGradient(0, fy - 76, 0, fy);
    mist.addColorStop(0, dark ? 'rgba(39,42,48,0)' : 'rgba(244,238,225,0)');
    mist.addColorStop(1, dark ? 'rgba(39,42,48,0.65)' : 'rgba(244,238,225,0.72)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, fy - 76, CW, 76);

    // 右侧远山飞檐古亭剪影
    ctx.save();
    ctx.fillStyle = dark ? 'rgba(180,190,200,0.22)' : 'rgba(35,40,46,0.24)';
    const px = CW * 0.84, py = fy - 118;
    ctx.beginPath();
    ctx.moveTo(px - 28, py + 12); ctx.quadraticCurveTo(px, py - 2, px + 28, py + 12);
    ctx.lineTo(px + 20, py + 16); ctx.lineTo(px - 20, py + 16); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(px - 20, py + 2); ctx.quadraticCurveTo(px, py - 12, px + 20, py + 2);
    ctx.lineTo(px + 12, py + 5); ctx.lineTo(px - 12, py + 5); ctx.closePath(); ctx.fill();
    ctx.fillRect(px - 12, py + 16, 3, 22);
    ctx.fillRect(px + 9, py + 16, 3, 22);
    ctx.restore();

    // 左侧墨竹竿
    const bCol = dark ? 'rgba(160,175,185,0.28)' : 'rgba(24,28,32,0.34)';
    for (const [bx, lean, w] of [[42, -8, 4.5], [64, 5, 3.4], [82, -4, 2.5]]) {
      taperedStroke(ctx, [[bx, fy], [bx + lean * 0.5, fy - 110], [bx + lean, 16]], w, w * 0.85, w * 0.5, bCol, 1);
      ctx.fillStyle = dark ? 'rgba(210,220,225,0.2)' : 'rgba(244,238,225,0.55)';
      for (let ny = fy - 42; ny > 30; ny -= 46) ctx.fillRect(bx + lean * ((fy - ny) / fy) - w * 0.7, ny, w * 1.4, 1.5);
    }

    // 枯笔横扫地面石岸
    const grd = ctx.createLinearGradient(0, fy, 0, CH);
    grd.addColorStop(0, dark ? '#1a1d22' : '#c8beaa');
    grd.addColorStop(1, dark ? '#0d0f12' : '#968b76');
    ctx.fillStyle = grd;
    ctx.fillRect(0, fy, CW, CH - fy);
    taperedStroke(ctx, [[0, fy], [CW * 0.35, fy - 1.5], [CW * 0.7, fy + 1], [CW, fy - 0.5]], 4, 6, 3.5, dark ? '#6d7782' : C.ink1, 0.85);
    taperedStroke(ctx, [[16, fy + 5], [CW * 0.5, fy + 4], [CW - 20, fy + 6]], 1.5, 2.5, 1, dark ? '#454d56' : C.ink2, 0.45);
    // 岸边墨草
    for (let x = 22; x < CW - 20; x += 68) {
      taperedStroke(ctx, [[x, fy + 1], [x - 5, fy - 7], [x - 9, fy - 13]], 2, 1.2, 0.3, dark ? '#7e8892' : C.ink2, 0.45);
      taperedStroke(ctx, [[x + 4, fy + 1], [x + 9, fy - 6], [x + 13, fy - 11]], 1.8, 1, 0.3, dark ? '#7e8892' : C.ink2, 0.4);
    }
    if (!dark) drawSeal(ctx, 18, CH - 28, 20, '武', 0.72);
    return cv;
  }

  function bakeTopDownInkBg(W, H, dark) {
    const CW = W * S, CH = H * S;
    const cv = document.createElement('canvas');
    cv.width = CW; cv.height = CH;
    const ctx = cv.getContext('2d');
    paintXuanBase(ctx, CW, CH, dark, 202);

    const padL = 36, padR = 39, padT = 36, padB = 33;
    const cx = Math.round(W * 0.52) * S, cy = Math.round(H * 0.52) * S;

    // 演武石坪淡墨方砖缝
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(150,165,178,0.12)' : 'rgba(40,46,52,0.11)';
    ctx.lineWidth = 1;
    for (let x = padL; x <= CW - padR; x += 42) {
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, CH - padB); ctx.stroke();
    }
    for (let y = padT; y <= CH - padB; y += 42) {
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(CW - padR, y); ctx.stroke();
    }

    // 中央水墨太极阴阳双鱼图 + 八卦方位环
    const tr = 62;
    ctx.strokeStyle = dark ? 'rgba(180,192,204,0.22)' : 'rgba(28,32,38,0.18)';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(cx, cy, tr + 14, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(cx, cy, tr, 0, Math.PI * 2); ctx.stroke();

    // 阴半鱼（淡墨填充）
    ctx.fillStyle = dark ? 'rgba(180,192,204,0.12)' : 'rgba(26,30,36,0.12)';
    ctx.beginPath();
    ctx.arc(cx, cy, tr, -Math.PI / 2, Math.PI / 2);
    ctx.arc(cx, cy + tr / 2, tr / 2, Math.PI / 2, -Math.PI / 2, true);
    ctx.arc(cx, cy - tr / 2, tr / 2, Math.PI / 2, -Math.PI / 2, false);
    ctx.closePath();
    ctx.fill();
    // 阴阳眼
    ctx.beginPath(); ctx.arc(cx, cy - tr / 2, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark ? C.night0 : C.paper0;
    ctx.beginPath(); ctx.arc(cx, cy + tr / 2, 7.5, 0, Math.PI * 2); ctx.fill();

    // 八卦八方位三爻纹
    const trigrams = [[1,1,1],[0,1,1],[1,0,1],[0,0,1],[1,1,0],[0,1,0],[1,0,0],[0,0,0]];
    ctx.strokeStyle = dark ? 'rgba(180,192,204,0.22)' : 'rgba(30,34,40,0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      for (let b = 0; b < 3; b++) {
        const rr = tr + 20 + b * 4.5;
        if (trigrams[i][b]) {
          ctx.beginPath(); ctx.moveTo(-10, -rr); ctx.lineTo(10, -rr); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.moveTo(-10, -rr); ctx.lineTo(-2.5, -rr); ctx.moveTo(2.5, -rr); ctx.lineTo(10, -rr); ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.restore();

    // 四周水墨青石围墙 + 内凹阴影
    const wallFill = dark ? '#101216' : '#323840';
    ctx.fillStyle = wallFill;
    ctx.fillRect(0, 0, CW, padT);
    ctx.fillRect(0, CH - padB, CW, padB);
    ctx.fillRect(0, padT, padL, CH - padT - padB);
    ctx.fillRect(CW - padR, padT, padR, CH - padT - padB);
    // 宣纸内缘墨晕阴影
    ctx.strokeStyle = dark ? 'rgba(0,0,0,0.5)' : 'rgba(16,18,22,0.28)';
    ctx.lineWidth = 6;
    ctx.strokeRect(padL + 3, padT + 3, CW - padL - padR - 6, CH - padT - padB - 6);
    ctx.strokeStyle = dark ? '#5b6470' : '#c6bca6';
    ctx.lineWidth = 2;
    ctx.strokeRect(padL, padT, CW - padL - padR, CH - padT - padB);

    if (!dark) drawSeal(ctx, 10, CH - 27, 19, '阵', 0.8);
    return cv;
  }

  function bakeIsoInkBg(W, H, dark) {
    const CW = W * S, CH = H * S;
    const cv = document.createElement('canvas');
    cv.width = CW; cv.height = CH;
    const ctx = cv.getContext('2d');
    paintXuanBase(ctx, CW, CH, dark, 303);

    const { ox, oy } = isoOrigin(W, H);
    const P = (u, v, z = 0) => isoProj(ox, oy, u, v, z);
    const uMin = 20, uMax = 184, vMin = -42, vMax = 42;

    // 四周云海留白淡墨涡卷
    ctx.save();
    for (const [mx, my, rx, ry] of [[80, 62, 72, 24], [580, 270, 88, 28], [560, 58, 66, 20], [90, 290, 82, 24]]) {
      const mg = ctx.createRadialGradient(mx, my, 4, mx, my, rx);
      mg.addColorStop(0, dark ? 'rgba(160,175,190,0.14)' : 'rgba(46,56,66,0.11)');
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.ellipse(mx, my, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // 西南 & 东南悬崖厚石台（斧劈皴质感）
    const cW = P(uMin, vMin, 0), cS = P(uMin, vMax, 0), cE = P(uMax, vMax, 0), cN = P(uMax, vMin, 0);
    const drop = 36;
    ctx.fillStyle = dark ? '#1a1e24' : '#4a525b';
    ctx.beginPath();
    ctx.moveTo(cW.x, cW.y); ctx.lineTo(cS.x, cS.y); ctx.lineTo(cS.x, cS.y + drop); ctx.lineTo(cW.x, cW.y + drop);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = dark ? '#111419' : '#2a3037';
    ctx.beginPath();
    ctx.moveTo(cS.x, cS.y); ctx.lineTo(cE.x, cE.y); ctx.lineTo(cE.x, cE.y + drop); ctx.lineTo(cS.x, cS.y + drop);
    ctx.closePath(); ctx.fill();
    // 斧劈皴垂线墨笔
    for (let t = 0.06; t < 0.96; t += 0.08) {
      const a = P(uMin, vMin + (vMax - vMin) * t, 0);
      taperedStroke(ctx, [[a.x, a.y + 1], [a.x - 1, a.y + 14], [a.x + 1, a.y + 28]], 3.2, 2.2, 0.4, C.ink0, 0.42);
      const b = P(uMin + (uMax - uMin) * t, vMax, 0);
      taperedStroke(ctx, [[b.x, b.y + 1], [b.x + 1, b.y + 15], [b.x - 1, b.y + 29]], 3, 2, 0.4, C.ink0, 0.5);
    }

    // 2:1 菱形青崖演武石台面
    const floorGrad = ctx.createLinearGradient(cN.x, cN.y, cS.x, cS.y);
    floorGrad.addColorStop(0, dark ? '#2d323b' : '#ddd4c1');
    floorGrad.addColorStop(1, dark ? '#22262e' : '#eee7d6');
    ctx.fillStyle = floorGrad;
    ctx.beginPath();
    ctx.moveTo(cN.x, cN.y); ctx.lineTo(cE.x, cE.y); ctx.lineTo(cS.x, cS.y); ctx.lineTo(cW.x, cW.y);
    ctx.closePath(); ctx.fill();

    // 台面淡墨菱形石砖线 + 中心剑阵菱形纹
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(175,188,200,0.16)' : 'rgba(34,40,46,0.16)';
    ctx.lineWidth = 1.2;
    for (let u = uMin + 18; u < uMax; u += 18) {
      const p0 = P(u, vMin, 0), p1 = P(u, vMax, 0);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }
    for (let v = vMin + 18; v < vMax; v += 18) {
      const p0 = P(uMin, v, 0), p1 = P(uMax, v, 0);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }
    // 剑阵纹
    ctx.strokeStyle = dark ? 'rgba(90,143,160,0.4)' : 'rgba(44,88,104,0.34)';
    ctx.lineWidth = 2.2;
    const dm = [P(104 + 22, 0), P(104, 22), P(104 - 22, 0), P(104, -22)];
    ctx.beginPath(); ctx.moveTo(dm[0].x, dm[0].y); dm.slice(1).forEach((q) => ctx.lineTo(q.x, q.y)); ctx.closePath(); ctx.stroke();
    ctx.lineWidth = 1.3;
    const dm2 = [P(104 + 11, 0), P(104, 11), P(104 - 11, 0), P(104, -11)];
    ctx.beginPath(); ctx.moveTo(dm2[0].x, dm2[0].y); dm2.slice(1).forEach((q) => ctx.lineTo(q.x, q.y)); ctx.closePath(); ctx.stroke();
    ctx.restore();

    // 西北后左石垣（受光面）+ 「剑」字朱砂挂旗
    const wallZ = 21;
    const nw0 = P(uMin, vMin, 0), nw1 = P(uMax, vMin, 0), nw1t = P(uMax, vMin, wallZ), nw0t = P(uMin, vMin, wallZ);
    ctx.fillStyle = dark ? '#2a3038' : '#737c84';
    ctx.beginPath();
    ctx.moveTo(nw0.x, nw0.y); ctx.lineTo(nw1.x, nw1.y); ctx.lineTo(nw1t.x, nw1t.y); ctx.lineTo(nw0t.x, nw0t.y);
    ctx.closePath(); ctx.fill();
    // 墙顶浓墨瓦沿
    taperedStroke(ctx, [[nw0t.x, nw0t.y], [nw1t.x, nw1t.y]], 5, 5.5, 5, dark ? '#8a95a0' : C.ink1, 0.9);
    // 墙身砖纹
    ctx.strokeStyle = dark ? 'rgba(10,12,16,0.45)' : 'rgba(20,24,28,0.28)';
    ctx.lineWidth = 1.2;
    for (const z of [6, 12, 17]) {
      const a = P(uMin, vMin, z), b = P(uMax, vMin, z);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // 挂旗（朱砂旗面 + 宣纸白边 + 「剑」字）
    const bf0 = P(86, vMin, 19), bf1 = P(102, vMin, 19), bf2 = P(102, vMin, 5), bf3 = P(94, vMin, 1), bf4 = P(86, vMin, 5);
    ctx.fillStyle = C.red;
    ctx.beginPath(); ctx.moveTo(bf0.x, bf0.y); ctx.lineTo(bf1.x, bf1.y); ctx.lineTo(bf2.x, bf2.y); ctx.lineTo(bf3.x, bf3.y); ctx.lineTo(bf4.x, bf4.y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = C.ink0; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = C.paper0;
    ctx.font = '900 13px "STKaiti","KaiTi","Noto Serif SC",serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('剑', (bf0.x + bf1.x) / 2, (bf0.y + bf2.y) / 2 + 2);

    // 东北后右山岩墨壁（背光面，饕餮被击退撞击这面墙！）
    const ne0 = P(uMax, vMin, 0), ne1 = P(uMax, vMax, 0), ne1t = P(uMax, vMax, wallZ), ne0t = P(uMax, vMin, wallZ);
    ctx.fillStyle = dark ? '#181c22' : '#404850';
    ctx.beginPath();
    ctx.moveTo(ne0.x, ne0.y); ctx.lineTo(ne1.x, ne1.y); ctx.lineTo(ne1t.x, ne1t.y); ctx.lineTo(ne0t.x, ne0t.y);
    ctx.closePath(); ctx.fill();
    taperedStroke(ctx, [[ne0t.x, ne0t.y], [ne1t.x, ne1t.y]], 5, 5.5, 5, C.ink0, 0.9);
    ctx.strokeStyle = 'rgba(10,12,16,0.42)';
    ctx.lineWidth = 1.2;
    for (const z of [6, 12, 17]) {
      const a = P(uMax, vMin, z), b = P(uMax, vMax, z);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // 边缘墨线勾勒石台
    taperedStroke(ctx, [[cW.x, cW.y], [cS.x, cS.y], [cE.x, cE.y]], 3, 3.5, 3, C.ink0, 0.78);
    if (!dark) drawSeal(ctx, 16, CH - 28, 20, '剑', 0.78);
    return cv;
  }

  // ---------------------------------------------------------------- Wuxia Swordsman (白衣斗笠侠客)
  function drawSwordBlade(ctx, hx, hy, dx, dy, len, glow, flash) {
    const px = -dy, py = dx;
    const tipX = hx + dx * len, tipY = hy + dy * len;
    // 朱红飘逸剑穗
    const pomX = hx - dx * 7, pomY = hy - dy * 7;
    if (!flash) {
      taperedStroke(ctx, [
        [pomX, pomY],
        [pomX - dx * 5 - 4, pomY + 6],
        [pomX - dx * 8 - 10, pomY + 12],
      ], 3.2, 2.2, 0.5, C.red, 0.92);
    }
    // 剑格（护手）
    ctx.save();
    ctx.strokeStyle = flash ? '#ffffff' : C.ink0;
    ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(hx - px * 6, hy - py * 6); ctx.lineTo(hx + px * 6, hy + py * 6); ctx.stroke();
    // 剑身（寒光青锋）
    if (glow && !flash) {
      ctx.strokeStyle = 'rgba(90, 143, 160, 0.65)';
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tipX, tipY); ctx.stroke();
    }
    ctx.fillStyle = flash ? '#ffffff' : '#f7f9fa';
    ctx.strokeStyle = flash ? C.red : C.ink0;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(hx - px * 2.4, hy - py * 2.4);
    ctx.lineTo(hx + dx * (len - 8) - px * 1.8, hy + dy * (len - 8) - py * 1.8);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(hx + dx * (len - 8) + px * 1.8, hy + dy * (len - 8) + py * 1.8);
    ctx.lineTo(hx + px * 2.4, hy + py * 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 剑脊中线
    if (!flash) {
      ctx.strokeStyle = C.cyan;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(hx + dx * 2, hy + dy * 2); ctx.lineTo(tipX - dx * 5, tipY - dy * 5); ctx.stroke();
    }
    ctx.restore();
  }

  function drawSwordsmanSide(ctx, x, y, st) {
    const { pose, shear, angle, glow, flash, f } = st;
    const lunge = pose === 'lunge' ? 1 : 0;
    const wave = Math.sin(f * 0.14) * 3;
    ctx.save();
    ctx.translate(x, y);
    if (shear) ctx.transform(1, 0, -shear * 0.06, 1, 0, 0);

    const fillRobe = flash ? '#ffffff' : C.robe;
    const fillInk = flash ? '#ffffff' : C.ink1;
    const strokeCol = flash ? C.red : C.ink0;

    // 随风飞扬的墨发 + 朱砂抹额双飘带（脑后 -x 侧）
    const ribLen = 28 + lunge * 14;
    taperedStroke(ctx, [
      [-6, -46],
      [-6 - ribLen * 0.55, -45 + wave * 0.8],
      [-6 - ribLen, -40 + wave * 1.4],
    ], 5.5, 4, 0.6, flash ? '#ffffff' : C.ink0, 0.92);
    taperedStroke(ctx, [
      [-5, -47],
      [-5 - ribLen * 0.65, -50 - wave * 0.7],
      [-5 - ribLen * 1.15, -44 + wave],
    ], 3.2, 2.6, 0.5, flash ? '#ffffff' : C.red, 0.95);
    taperedStroke(ctx, [
      [-4, -44],
      [-4 - ribLen * 0.5, -41 + wave],
      [-4 - ribLen * 0.9, -34 + wave * 0.5],
    ], 2.6, 2.0, 0.4, flash ? '#ffffff' : C.redHi, 0.88);

    // 潇洒白衣下摆（后飘）
    ctx.fillStyle = fillRobe;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-8, -32);
    ctx.lineTo(10, -32);
    ctx.quadraticCurveTo(15 + lunge * 8, -14, 13 + lunge * 10, -3);
    ctx.lineTo(-16 - lunge * 10, -4);
    ctx.quadraticCurveTo(-18 - lunge * 8, -18, -8, -32);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // 苍青衣摆阴影与浓墨腰封
    if (!flash) {
      ctx.fillStyle = C.robeShade;
      ctx.beginPath();
      ctx.moveTo(-8, -22); ctx.lineTo(-15 - lunge * 9, -4); ctx.lineTo(-3, -4); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = flash ? '#ffffff' : C.cyan;
    ctx.fillRect(-9, -29, 19, 5);
    ctx.strokeStyle = strokeCol; ctx.lineWidth = 1.6;
    ctx.strokeRect(-9, -29, 19, 5);

    // 步履墨靴
    ctx.fillStyle = fillInk;
    ctx.fillRect(-10 - lunge * 5, -5, 8, 5);
    ctx.fillRect(4 + lunge * 7, -5, 9, 5);

    // 上身白衣广袖 + 交领
    ctx.fillStyle = fillRobe;
    ctx.beginPath();
    ctx.moveTo(-9, -42); ctx.lineTo(10, -42); ctx.lineTo(11, -28); ctx.lineTo(-10, -28); ctx.closePath();
    ctx.fill(); ctx.stroke();
    if (!flash) {
      ctx.strokeStyle = C.cyan; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-4, -41); ctx.lineTo(4, -30); ctx.moveTo(5, -41); ctx.lineTo(-1, -33); ctx.stroke();
    }

    // 头颅与压低的水墨竹斗笠
    ctx.fillStyle = flash ? '#ffffff' : '#ede4d5';
    ctx.strokeStyle = strokeCol; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(1, -47, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // 斗笠锥帽（标志性侠客轮廓）
    ctx.fillStyle = flash ? '#ffffff' : C.ink2;
    ctx.beginPath();
    ctx.moveTo(-21, -48);
    ctx.quadraticCurveTo(0, -61, 22, -48);
    ctx.quadraticCurveTo(1, -44, -21, -48);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = strokeCol; ctx.lineWidth = 2.2; ctx.stroke();
    if (!flash) {
      ctx.strokeStyle = '#c8bea8'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-14, -49); ctx.quadraticCurveTo(0, -56, 15, -49); ctx.stroke();
      // 斗笠顶结朱点
      ctx.fillStyle = C.red; ctx.beginPath(); ctx.arc(0.5, -55.5, 2.2, 0, Math.PI * 2); ctx.fill();
    }

    // 执剑手与青锋长剑
    const rad = angle * Math.PI / 180;
    const dx = Math.cos(rad), dy = -Math.sin(rad);
    const shx = 5, shy = -36;
    const hx = shx + dx * 12, hy = shy + dy * 12;
    // 广袖随剑臂挥出
    taperedStroke(ctx, [[shx - 2, shy], [hx - dx * 2, hy - dy * 2]], 11, 9, 5, fillRobe, 0.95);
    taperedStroke(ctx, [[shx - 2, shy + 4], [hx - dx * 2, hy - dy * 2 + 4]], 2.2, 2.0, 1.0, strokeCol, 0.9);
    drawSwordBlade(ctx, hx, hy, dx, dy, 44, glow, flash);
    ctx.restore();
  }

  function drawSwordsmanTopDown(ctx, x, y, st) {
    const { pose, shear, angle, glow, flash, f } = st;
    const lunge = pose === 'lunge' ? 1 : 0;
    const wave = Math.sin(f * 0.16) * 4;
    ctx.save();
    ctx.translate(x, y);
    const strokeCol = flash ? C.red : C.ink0;
    const fillRobe = flash ? '#ffffff' : C.robe;

    // 向西飘拂的浓墨披风尾 + 双朱砂长带
    const tail = 30 + lunge * 12;
    ctx.fillStyle = fillRobe;
    ctx.strokeStyle = strokeCol; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-2, -14); ctx.quadraticCurveTo(-tail * 0.6, -16 + wave * 0.4, -tail, -10 + wave);
    ctx.lineTo(-tail - 4, 8 + wave); ctx.quadraticCurveTo(-tail * 0.5, 16 + wave * 0.4, -2, 14);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    taperedStroke(ctx, [[-4, -5], [-tail * 0.65, -8 + wave * 0.6], [-tail * 1.25, -4 + wave * 1.2]], 3.6, 2.8, 0.5, flash ? '#ffffff' : C.red, 0.92);
    taperedStroke(ctx, [[-4, 5], [-tail * 0.6, 8 + wave * 0.5], [-tail * 1.1, 11 + wave]], 3.0, 2.2, 0.5, flash ? '#ffffff' : C.ink0, 0.85);

    // 南北展开的广袖双肩
    ctx.fillStyle = fillRobe;
    ctx.beginPath(); ctx.ellipse(2 + lunge * 3, 0, 12, 19, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // 水平面执剑挥斩
    const rad = angle * Math.PI / 180;
    const dx = Math.cos(rad), dy = -Math.sin(rad);
    drawSwordBlade(ctx, 4 + dx * 15, dy * 15, dx, dy, 46, glow, flash);

    // 头顶标志性俯视圆竹斗笠（放射竹篾纹 + 朱砂顶结）
    const hx = 2 + lunge * 3 + (shear || 0);
    ctx.fillStyle = flash ? '#ffffff' : C.ink2;
    ctx.beginPath(); ctx.arc(hx, 0, 14.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = strokeCol; ctx.lineWidth = 2.4; ctx.stroke();
    if (!flash) {
      ctx.strokeStyle = 'rgba(220, 210, 190, 0.45)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(hx, 0); ctx.lineTo(hx + Math.cos(a) * 13.5, Math.sin(a) * 13.5); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(hx, 0, 8, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = C.red;
      ctx.beginPath(); ctx.arc(hx, 0, 2.8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawSwordsmanIso(ctx, x, y, st) {
    // 3/4 背侧朝东北的青崖剑客
    const { pose, shear, angle, glow, flash, f } = st;
    const lunge = pose === 'lunge' ? 1 : 0;
    const wave = Math.sin(f * 0.14) * 3;
    ctx.save();
    ctx.translate(x, y);
    const strokeCol = flash ? C.red : C.ink0;
    const fillRobe = flash ? '#ffffff' : C.robe;

    // 2:1 错位步履
    ctx.fillStyle = flash ? '#ffffff' : C.ink1;
    ctx.fillRect(-13 - lunge * 4, -3, 8, 4);
    ctx.fillRect(6 + lunge * 6, -9 - lunge * 3, 8, 4);

    // 向西南飘逸的长衫后摆与朱砂丝带
    ctx.fillStyle = fillRobe;
    ctx.strokeStyle = strokeCol; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-7, -38); ctx.lineTo(10, -40);
    ctx.quadraticCurveTo(15 + lunge * 6, -22, 12 + lunge * 8, -8);
    ctx.lineTo(-16 - lunge * 8, -2);
    ctx.quadraticCurveTo(-20 - lunge * 6, -18, -7, -38);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (!flash) {
      ctx.fillStyle = C.cyan;
      ctx.beginPath(); ctx.moveTo(-8, -28); ctx.lineTo(11, -31); ctx.lineTo(10, -25); ctx.lineTo(-9, -22); ctx.closePath(); ctx.fill();
    }
    // 西南飘带与墨发
    taperedStroke(ctx, [[-3, -46], [-18, -40 + wave], [-34 - lunge * 8, -30 + wave * 1.4]], 4.2, 3, 0.5, flash ? '#ffffff' : C.red, 0.94);
    taperedStroke(ctx, [[-5, -45], [-16, -34 + wave * 0.6], [-28 - lunge * 6, -24 + wave]], 5, 3.8, 0.6, flash ? '#ffffff' : C.ink0, 0.88);

    // 东北向透视青锋剑
    const rad = angle * Math.PI / 180;
    const dx = Math.cos(rad) * 0.92, dy = -Math.sin(rad) * 0.58 - Math.cos(rad) * 0.32;
    const nlen = Math.hypot(dx, dy) || 1;
    drawSwordBlade(ctx, 9 + (dx / nlen) * 10, -34 + (dy / nlen) * 10, dx / nlen, dy / nlen, 42, glow, flash);

    // 斜戴水墨斗笠（略露顶面竹纹）
    ctx.fillStyle = flash ? '#ffffff' : C.ink2;
    ctx.beginPath();
    ctx.ellipse(1 + (shear || 0), -50, 18, 9, -0.18, 0, Math.PI * 2);
    ctx.fill(); ctx.strokeStyle = strokeCol; ctx.lineWidth = 2.2; ctx.stroke();
    if (!flash) {
      ctx.strokeStyle = 'rgba(225,216,196,0.45)'; ctx.lineWidth = 1;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(1, -53); ctx.lineTo(1 + Math.cos(a) * 16, -50 + Math.sin(a) * 8); ctx.stroke();
      }
      ctx.fillStyle = C.red; ctx.beginPath(); ctx.arc(1, -53.5, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- Shan Hai Jing Beast: 饕餮 (Taotie)
  function drawTaotieSide(ctx, x, y, st) {
    const { sx, sy, lean, hurt, walk, raise, punch, flash, f } = st;
    const step = walk ? (Math.floor(walk / 6) % 2 ? 3 : -3) : 0;
    const bx = lean * 1.1, by = -20 - 30 * sy;
    ctx.save();
    ctx.translate(x, y);

    const bodyCol = flash ? '#faf6ed' : C.ink1;
    const strokeCol = flash ? C.ink0 : C.ink0;

    // 妖气墨烟环绕（反扑蓄力时混入朱砂血气）
    if (!flash) {
      for (let i = 0; i < 4; i++) {
        const a = f * 0.08 + i * 1.6;
        const mx = bx + Math.cos(a) * 34 * sx, my = by + Math.sin(a * 1.3) * 20;
        inkBlob(ctx, mx, my, 7 + (raise ? 5 : 0), raise ? C.redDark : C.ink2, raise ? 0.32 : 0.16);
      }
    }

    // 粗壮兽腿（弧形兽股 + 利爪脚掌，拒绝方块腿）
    const drawLeg = (lx, lift) => {
      ctx.fillStyle = bodyCol; ctx.strokeStyle = strokeCol; ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(lx - 6, -24 + lift);
      ctx.quadraticCurveTo(lx - 10, -12 + lift, lx - 8, -2 + lift);
      ctx.lineTo(lx + 8, -2 + lift);
      ctx.quadraticCurveTo(lx + 10, -12 + lift, lx + 7, -24 + lift);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      for (const co of [-7, -2, 3]) {
        taperedStroke(ctx, [[lx + co, -2 + lift], [lx + co - 5, 0 + lift]], 3.2, 2, 0.4, flash ? C.ink0 : '#e6decb', 1);
      }
    };
    drawLeg(-18, step > 0 ? -3 : 0);
    drawLeg(16, step < 0 ? -3 : 0);

    // 背脊狂草飞白鬃毛（向右上怒张的锋利墨刺）
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const mx = bx - 8 + t * 38 * sx, my = by - 26 * sy + t * 28 * sy;
      const flutter = Math.sin(f * 0.2 + i) * 3;
      taperedStroke(ctx, [
        [mx, my],
        [mx + 12 + t * 8, my - 10 + flutter],
        [mx + 22 + t * 10, my - 15 + flutter * 1.3],
      ], 6.5, 4, 0.5, flash ? '#faf6ed' : (i % 2 ? C.ink0 : C.ink2), 0.92);
    }

    // 庞大焦墨兽躯
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.ellipse(bx, by, 36 * sx, 31 * sy, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = strokeCol; ctx.lineWidth = 2.8; ctx.stroke();

    // 青铜饕餮兽面纹腹胸（「目在腋下」山海经意象）
    ctx.fillStyle = flash ? '#e8dfc8' : C.bronze;
    ctx.beginPath();
    ctx.ellipse(bx - 6, by + 6 * sy, 21 * sx, 17 * sy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flash ? C.ink0 : C.gold;
    ctx.lineWidth = 2;
    ctx.stroke();
    // 对称古饕餮纹眼与云雷卷纹
    ctx.strokeStyle = flash ? C.ink1 : C.gold;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(bx - 13, by + 3 * sy, 4, 0, Math.PI * 2);
    ctx.arc(bx + 1, by + 3 * sy, 4, 0, Math.PI * 2);
    ctx.moveTo(bx - 19, by + 11 * sy); ctx.quadraticCurveTo(bx - 6, by + 16 * sy, bx + 7, by + 11 * sy);
    ctx.stroke();
    if (!flash) {
      ctx.fillStyle = C.redHi;
      ctx.beginPath(); ctx.arc(bx - 13, by + 3 * sy, 1.8, 0, Math.PI * 2); ctx.arc(bx + 1, by + 3 * sy, 1.8, 0, Math.PI * 2); ctx.fill();
    }

    // 饕餮兽首（盘曲双巨角 + 虎齿獠牙 + 猩红凶目）
    const hx = bx - 18 + lean * 2.2, hy = by - 30 * sy - 6;
    // 盘曲双巨角（青铜骨白）
    taperedStroke(ctx, [[hx - 6, hy - 10], [hx - 22, hy - 28], [hx - 14, hy - 42]], 9, 6, 1, flash ? '#ffffff' : '#dfd6c2', 1);
    taperedStroke(ctx, [[hx + 8, hy - 12], [hx + 24, hy - 30], [hx + 16, hy - 44]], 9, 6, 1, flash ? '#ffffff' : '#dfd6c2', 1);
    if (!flash) {
      taperedStroke(ctx, [[hx - 6, hy - 10], [hx - 22, hy - 28], [hx - 14, hy - 42]], 2, 1.5, 0.5, C.ink0, 0.65);
      taperedStroke(ctx, [[hx + 8, hy - 12], [hx + 24, hy - 30], [hx + 16, hy - 44]], 2, 1.5, 0.5, C.ink0, 0.65);
    }
    ctx.fillStyle = bodyCol;
    ctx.beginPath(); ctx.ellipse(hx, hy, 20, 16, -0.1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = strokeCol; ctx.lineWidth = 2.4; ctx.stroke();
    // 凶目与森白虎齿
    if (hurt) {
      ctx.strokeStyle = flash ? C.ink0 : '#ffffff'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(hx - 15, hy - 5); ctx.lineTo(hx - 6, hy - 1); ctx.stroke();
    } else {
      ctx.fillStyle = flash ? C.ink0 : C.redHi;
      ctx.beginPath(); ctx.ellipse(hx - 11, hy - 3, 4.5, 2.6, -0.2, 0, Math.PI * 2); ctx.fill();
      if (!flash) {
        ctx.fillStyle = '#ffcd75';
        ctx.beginPath(); ctx.arc(hx - 12, hy - 3, 1.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    // 獠牙
    ctx.fillStyle = flash ? C.ink0 : '#f4eee1';
    for (const tx of [-16, -10, -4]) {
      ctx.beginPath(); ctx.moveTo(hx + tx, hy + 7); ctx.lineTo(hx + tx + 2.5, hy + 14); ctx.lineTo(hx + tx + 5, hy + 7); ctx.closePath(); ctx.fill();
    }

    // 巨爪前肢（反扑挥爪 + 黑红抓痕弧）
    const ax = bx - 34 * sx + lean + raise * 12 - punch * 26;
    const ay = by + 18 * sy - raise * 36 - punch * 14;
    taperedStroke(ctx, [[bx - 22 * sx, by - 4], [ax + 8, ay + 4], [ax - 4, ay]], 18, 16, 13, bodyCol, 1);
    // 三根锋利骨爪
    for (const cyOff of [-6, 0, 6]) {
      taperedStroke(ctx, [[ax - 4, ay + cyOff], [ax - 15 - punch * 8, ay + cyOff + 3]], 4, 2.4, 0.4, flash ? C.ink0 : '#eae2d0', 1);
    }
    if (punch > 0.35 && !flash) {
      for (const off of [-10, 0, 10]) {
        taperedStroke(ctx, [[ax + 24, ay - 22 + off], [ax - 12, ay + off], [ax - 30, ay + 18 + off]], 2, 5, 0.5, off === 0 ? C.red : C.ink0, punch * 0.85);
      }
    }
    ctx.restore();
  }

  function drawTaotieTopDown(ctx, x, y, st) {
    const { sx, sy, lean, hurt, walk, raise, punch, flash, f } = st;
    const step = walk ? (Math.floor(walk / 6) % 2 ? 4 : -4) : 0;
    const bx = lean * 1.2;
    const bodyCol = flash ? '#faf6ed' : C.ink1;
    const strokeCol = C.ink0;
    ctx.save();
    ctx.translate(x, y);

    // 南北双巨爪（南侧前爪反扑向西猛挥）
    taperedStroke(ctx, [[bx - 4, -26 * sy], [bx - 16 + step, -32 * sy]], 14, 12, 9, bodyCol, 1);
    const rx = bx - 8 + raise * 14 - punch * 30;
    const ry = 28 * sy - punch * 14;
    taperedStroke(ctx, [[bx - 2, 24 * sy], [rx + 6, ry], [rx - 8, ry - 2]], 15, 13, 10, bodyCol, 1);
    for (const o of [-5, 0, 5]) taperedStroke(ctx, [[rx - 8, ry + o], [rx - 19 - punch * 6, ry + o]], 3.5, 2, 0.4, flash ? C.ink0 : '#eae2d0', 1);
    if (punch > 0.35 && !flash) {
      for (const o of [-9, 0, 9]) taperedStroke(ctx, [[rx + 18, ry + 18 + o], [rx - 14, ry + o], [rx - 34, ry - 14 + o]], 2, 4.5, 0.5, o === 0 ? C.red : C.ink0, punch * 0.85);
    }

    // 放射飞白背鬃
    for (let i = 0; i < 10; i++) {
      const ang = -1.2 + (i / 9) * 2.4;
      const fl = Math.sin(f * 0.22 + i) * 3;
      const x0 = bx + Math.cos(ang) * 22 * sx, y0 = Math.sin(ang) * 28 * sy;
      taperedStroke(ctx, [[x0, y0], [x0 + Math.cos(ang) * 16 + fl, y0 + Math.sin(ang) * 16]], 6, 3.5, 0.5, flash ? '#faf6ed' : C.ink0, 0.9);
    }

    // 焦墨巨背 + 青铜饕餮纹脊甲
    ctx.fillStyle = bodyCol; ctx.strokeStyle = strokeCol; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(bx, 0, 28 * sx, 33 * sy, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = flash ? '#e8dfc8' : C.bronze;
    ctx.beginPath(); ctx.ellipse(bx + 6 * sx, 0, 16 * sx, 21 * sy, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = flash ? C.ink0 : C.gold; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx + 6 * sx, -14 * sy); ctx.lineTo(bx + 6 * sx, 14 * sy); ctx.stroke();

    // 西侧兽首 + 盘曲双巨角 + 赤目
    const hx = bx - 22 * sx + lean, hy = 0;
    taperedStroke(ctx, [[hx - 2, -10], [hx - 18, -26], [hx - 26, -18]], 8, 5.5, 1, flash ? '#ffffff' : '#dfd6c2', 1);
    taperedStroke(ctx, [[hx - 2, 10], [hx - 18, 26], [hx - 26, 18]], 8, 5.5, 1, flash ? '#ffffff' : '#dfd6c2', 1);
    ctx.fillStyle = bodyCol; ctx.strokeStyle = strokeCol; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(hx, hy, 15, 16, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (!hurt) {
      ctx.fillStyle = flash ? C.ink0 : C.redHi;
      ctx.beginPath(); ctx.arc(hx - 10, -6, 3.2, 0, Math.PI * 2); ctx.arc(hx - 10, 6, 3.2, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = flash ? C.ink0 : '#ffffff'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(hx - 12, -8); ctx.lineTo(hx - 6, -4); ctx.moveTo(hx - 12, 8); ctx.lineTo(hx - 6, 4); ctx.stroke();
    }
    ctx.restore();
  }

  function drawTaotieIso(ctx, x, y, st) {
    // 复用侧视丰富饕餮细节，略作 3/4 东北俯瞰透视偏移与西南向爪痕
    ctx.save();
    ctx.translate(x, y);
    ctx.transform(1, 0.08, -0.06, 0.96, 0, 0);
    drawTaotieSide(ctx, 0, 0, st);
    ctx.restore();
  }

  // ---------------------------------------------------------------- Calligraphic Sword Arc (飞白水墨剑气拖尾)
  function drawInkSwordArc(ctx, cx, cy, rIn, rOut, aFromDeg, aToDeg, alpha, tier, isIso) {
    const span = Math.abs(aToDeg - aFromDeg);
    if (span < 2) return;
    ctx.save();
    ctx.translate(cx, cy);
    if (isIso) {
      ctx.rotate(-26.5 * Math.PI / 180);
      ctx.scale(1, 0.55);
    }
    // Canvas arc 顺时针为正，数学角 (0=右, +90=上) 取负
    const startRad = -aFromDeg * Math.PI / 180;
    const endRad = -aToDeg * Math.PI / 180;
    const steps = 22;
    const rMid = (rIn + rOut) * 0.5;
    const thick = (rOut - rIn) * (tier === 'finisher' ? 1.15 : 1.0);

    const sampleArc = (radius) => {
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const a = startRad + (endRad - startRad) * t;
        pts.push([Math.cos(a) * radius, Math.sin(a) * radius]);
      }
      return pts;
    };

    // 1. 苍青水墨晕染外带
    taperedStroke(ctx, sampleArc(rMid), 2, thick * 1.15, thick * 0.9, C.cyan, alpha * 0.34);
    // 2. 焦墨主弧锋（起笔细、中后段厚重有力、刃尖收锋）
    taperedStroke(ctx, sampleArc(rMid + thick * 0.06), 1.5, thick * 0.72, thick * 0.52, C.ink0, alpha * 0.92);
    // 3. 多道「飞白」干笔断续丝线
    ctx.save();
    ctx.strokeStyle = C.paper0;
    ctx.globalAlpha = alpha * 0.75;
    ctx.lineCap = 'round';
    for (const [ratio, lw, dash] of [[0.84, 2.2, [14, 7]], [0.64, 1.5, [10, 9]], [0.46, 1.1, [8, 12]]]) {
      ctx.lineWidth = lw;
      ctx.setLineDash(dash);
      const rr = rIn + (rOut - rIn) * ratio;
      ctx.beginPath();
      ctx.arc(0, 0, rr, startRad + (endRad - startRad) * 0.14, endRad, endRad < startRad);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // 4. 锋利留白剑脊高光线
    taperedStroke(ctx, sampleArc(rOut - 1.5), 0.5, 3.6, 2.4, '#fbf9f2', alpha * 0.96);

    // 5. 重击/终结技叠加朱砂红破煞剑丝
    if (tier !== 'light') {
      taperedStroke(ctx, sampleArc(rIn + (rOut - rIn) * 0.74), 0.6, tier === 'finisher' ? 4.8 : 2.8, 1.8, C.redHi, alpha * 0.92);
    }
    // 6. 尾端飞溅墨珠
    for (let k = 0; k < 5; k++) {
      const t = 0.25 + k * 0.16;
      const a = startRad + (endRad - startRad) * t;
      const rr = rOut + 3 + (k % 2) * 5;
      inkBlob(ctx, Math.cos(a) * rr, Math.sin(a) * rr, 1.5 + (k % 3) * 0.7, k === 4 && tier !== 'light' ? C.red : C.ink1, alpha * 0.75);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- InkRenderer
  class InkRenderer {
    constructor() {
      this.bgCache = new Map();
    }

    getBg(view, W, H, dark) {
      const key = `${view}:${W}x${H}:${dark ? 1 : 0}`;
      if (this.bgCache.has(key)) return this.bgCache.get(key);
      let cv;
      if (view === 'topdown') cv = bakeTopDownInkBg(W, H, dark);
      else if (view === 'iso') cv = bakeIsoInkBg(W, H, dark);
      else cv = bakeSideInkBg(W, H, dark);
      this.bgCache.set(key, cv);
      return cv;
    }

    computeStates(sim) {
      const e = sim.enemy, fx = sim.fx, ET = global.HitFeel.ENEMY_ATTACK || { windup: 12, strike: 4, recover: 16 };
      const shakeOn = sim.hitstop > 0 && fx.hitstop ? (sim.realFrame % 2 ? 1 : -1) : 0;
      const jitter = sim.stopTarget === 'enemy' ? shakeOn * S : 0;
      const kJitter = sim.stopTarget === 'player' ? shakeOn * S : 0;
      const st = fx.squash ? e.st : 0;
      let lean = e.hurt > 0 ? 4 * (e.hurt / e.hurtMax) : 0, raise = 0, punch = 0;
      const EA = sim.enemyAtk;
      if (EA) {
        if (EA.phase === 'windup') { const p = easeOut(EA.t / ET.windup); raise = p; lean = 2 * p; }
        else if (EA.phase === 'strike') { punch = 1; lean = -3; }
        else { const p = EA.t / ET.recover; punch = p < 0.35 ? 1 : 1 - easeInOut((p - 0.35) / 0.65); lean = -3 * punch; }
      }
      const a = sim.attack;
      let pose = sim.kWalk && Math.floor(sim.simFrame / 6) % 2 ? 'lunge' : 'stand', shear = 0;
      if (a) {
        if (a.phase === 'windup') shear = -a.T.back;
        else if (a.phase === 'active' || a.t < a.T.recover * 0.5) { pose = 'lunge'; shear = 1; }
      }
      let angle = sim.swordAngle();
      const reeling = sim.kHurt > 0 || sim.pendingKKB;
      if (reeling) { pose = sim.kH > 0 ? 'lunge' : 'stand'; shear = -2; angle = 112; }
      const finCharge = a && a.name === 'finisher' && a.phase === 'windup';
      return { jitter, kJitter, st, lean, raise, punch, EA, a, pose, shear, angle, finCharge };
    }

    renderImpact(ctx, sim, im, ix, iy) {
      const t = im.age, big = im.tier !== 'light', fin = im.tier === 'finisher';
      const s = fin ? 1.45 : big ? 1.15 : 0.85;
      const colCore = im.tier === 'player' ? C.redHi : C.red;
      if (t < 4) {
        // 十字柳叶水墨破空斩痕
        const L = (28 + t * 9) * s;
        for (const [dx, dy, col] of [[1, -0.35, C.ink0], [-1, 0.35, C.ink0], [0.3, -1, colCore], [-0.25, 1, colCore]]) {
          const n = Math.hypot(dx, dy);
          taperedStroke(ctx, [[ix, iy], [ix + (dx / n) * L * 0.5, iy + (dy / n) * L * 0.5], [ix + (dx / n) * L, iy + (dy / n) * L]], 6 * s, 3.5 * s, 0.4, col, 0.92);
        }
        inkBlob(ctx, ix, iy, (9 + t * 2) * s, colCore, 0.85);
        inkBlob(ctx, ix, iy, (4 + t) * s, '#fbf9f2', 0.95);
      } else {
        // 湿墨扩散晕环
        const rr = (16 + (t - 3) * 6.5) * s;
        const al = Math.max(0, (14 - t) / 11);
        ctx.save();
        ctx.globalAlpha = al * 0.78;
        ctx.strokeStyle = t < 7 ? colCore : C.ink1;
        ctx.lineWidth = Math.max(1.2, 4.5 * al);
        ctx.beginPath(); ctx.arc(ix, iy, rr, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      if (fin && sim.hitstop > 0) {
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2 + (i % 2) * 0.12;
          const r0 = 56 + (i % 3) * 16;
          taperedStroke(ctx, [
            [ix + Math.cos(ang) * r0, iy + Math.sin(ang) * r0 * 0.75],
            [ix + Math.cos(ang) * 420, iy + Math.sin(ang) * 280],
          ], 1.2, 3.2, 5.5, i % 3 === 0 ? C.redHi : '#f4eee1', 0.65);
        }
      }
    }

    renderHpBar(ctx, x, y, w, h, hp, ghost, fx, fill0, fill1) {
      ctx.save();
      ctx.fillStyle = C.ink0;
      ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
      ctx.fillStyle = '#26292e';
      ctx.fillRect(x, y, w, h);
      if (fx.hpGhost && ghost > hp) {
        ctx.fillStyle = '#f4eee1';
        ctx.fillRect(x, y, Math.round(w * ghost), h);
      }
      const fw = Math.round(w * hp);
      ctx.fillStyle = fill0;
      ctx.fillRect(x, y, fw, h);
      ctx.fillStyle = fill1;
      ctx.fillRect(x, y, fw, Math.max(2, Math.floor(h * 0.4)));
      ctx.restore();
    }

    renderNumber(ctx, x, y, text, isCrit, isPlayerHurt, age, dark) {
      const al = age > 32 ? Math.max(0, 1 - (age - 32) / 14) : 1;
      const pop = age < 3 ? 1.25 : 1;
      const sz = Math.round((isCrit ? 30 : 21) * pop);
      ctx.save();
      ctx.globalAlpha = al;
      ctx.font = `900 ${sz}px "STKaiti","KaiTi","FangSong","Noto Serif SC",serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = isCrit ? 4.5 : 3.5;
      ctx.lineJoin = 'round';
      if (isPlayerHurt || isCrit) {
        ctx.strokeStyle = dark ? '#0b0c0e' : C.paper0;
        ctx.strokeText(text, x, y);
        ctx.fillStyle = isPlayerHurt ? C.redHi : C.red;
        ctx.fillText(text, x, y);
      } else {
        ctx.strokeStyle = dark ? C.ink0 : C.paper0;
        ctx.strokeText(text, x, y);
        ctx.fillStyle = dark ? C.paper0 : C.ink0;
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
      ctx.fillStyle = 'rgba(18, 20, 24, 0.88)';
      ctx.fillRect(x - tw / 2, y - 9, tw, 18);
      ctx.strokeStyle = text === 'BUFFER' ? '#ffcd75' : C.redHi;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - tw / 2, y - 9, tw, 18);
      ctx.fillStyle = text === 'BUFFER' ? '#ffcd75' : '#ff8a7a';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 0.5);
      ctx.restore();
    }

    renderOverlays(ctx, sim, CW, CH, finK, isoEdge) {
      const fx = sim.fx;
      if (finK > 0) {
        const bar = Math.round(26 * finK);
        ctx.fillStyle = '#0e1014';
        ctx.fillRect(0, 0, CW, bar);
        ctx.fillRect(0, CH - bar, CW, bar);
        // 终结技朱砂印章「破」
        drawSeal(ctx, CW - 48, CH - bar - 38, 28, '破', finK * 0.9);
      }
      if (sim.screenFlash > 0) {
        ctx.save();
        ctx.fillStyle = '#fbf9f2';
        ctx.globalAlpha = sim.screenFlash === 2 ? 0.55 : 0.25;
        ctx.fillRect(0, 0, CW, CH);
        ctx.restore();
      }
      if (sim.hurtEdge > 0) {
        ctx.save();
        if (isoEdge) {
          const gr = ctx.createLinearGradient(CW, 0, CW - 66, 0);
          gr.addColorStop(0, `rgba(196, 43, 34, ${(0.82 * sim.hurtEdge).toFixed(3)})`);
          gr.addColorStop(1, 'rgba(196, 43, 34, 0)');
          ctx.fillStyle = gr;
          ctx.fillRect(CW - 66, 0, 66, CH * 0.78);
          const gt = ctx.createLinearGradient(0, 0, 0, 42);
          gt.addColorStop(0, `rgba(155, 28, 22, ${(0.72 * sim.hurtEdge).toFixed(3)})`);
          gt.addColorStop(1, 'rgba(155, 28, 22, 0)');
          ctx.fillStyle = gt;
          ctx.fillRect(CW * 0.38, 0, CW * 0.62, 42);
        } else {
          const gr = ctx.createLinearGradient(CW, 0, CW - 62, 0);
          gr.addColorStop(0, `rgba(196, 43, 34, ${(0.82 * sim.hurtEdge).toFixed(3)})`);
          gr.addColorStop(1, 'rgba(196, 43, 34, 0)');
          ctx.fillStyle = gr;
          ctx.fillRect(CW - 62, 0, 62, CH);
        }
        ctx.restore();
      }
      if (sim.showHud && fx.numbers && sim.combo >= 2) {
        const dark = finK > 0.5;
        ctx.save();
        ctx.font = '900 28px "STKaiti","KaiTi","FangSong","Noto Serif SC",serif';
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        const txt = `${sim.combo} 连斩`;
        ctx.lineWidth = 4;
        ctx.strokeStyle = dark ? C.ink0 : C.paper0;
        ctx.strokeText(txt, 16, 12);
        ctx.fillStyle = dark ? C.paper0 : C.ink0;
        ctx.fillText(txt, 16, 12);
        const tw = ctx.measureText(txt).width;
        drawSeal(ctx, 22 + tw, 14, 22, '斩', 0.92);
        ctx.restore();
      }
    }

    present(sim, canvas) {
      const CW = sim.W * S, CH = sim.H * S;
      if (canvas.width !== CW || canvas.height !== CH) { canvas.width = CW; canvas.height = CH; }
      const ctx = canvas.getContext('2d');
      const e = sim.enemy, fx = sim.fx, f = sim.realFrame;
      const finK = sim.finFxLen ? sim.finFxEnvelope() : 0;
      const dark = finK > 0.5;
      const sx = (sim.shakeRawX || 0) * S, sy = (sim.shakeRawY || 0) * S;
      const ps = this.computeStates(sim);
      const kx = sim.knightX(), ex = e.x + sim.enemyAtkDx();

      ctx.save();
      ctx.fillStyle = dark ? C.night1 : C.paper2;
      ctx.fillRect(0, 0, CW, CH);
      ctx.translate(sx, sy);

      const bg = this.getBg(sim.view, sim.W, sim.H, dark);
      ctx.drawImage(bg, 0, 0);

      if (sim.view === 'side') {
        const fy = sim.floorY * S;
        // 摇曳墨竹叶（动态）
        if (!dark) {
          const sw = Math.sin(f * 0.05) * 3;
          for (const [bx, by] of [[42, 72], [64, 108], [82, 56]]) {
            taperedStroke(ctx, [[bx, by], [bx + 14 + sw, by + 6], [bx + 26 + sw * 1.4, by + 13]], 2, 3.5, 0.3, 'rgba(24,28,32,0.34)', 1);
            taperedStroke(ctx, [[bx, by + 4], [bx - 12 + sw, by + 10], [bx - 22 + sw, by + 16]], 1.8, 3, 0.3, 'rgba(24,28,32,0.28)', 1);
          }
        }
        // 水墨地面投影
        ctx.fillStyle = dark ? 'rgba(0,0,0,0.5)' : 'rgba(18,22,26,0.25)';
        ctx.beginPath(); ctx.ellipse(kx * S, fy + 2, Math.max(12, (9.5 - sim.kH * 0.25) * S), 4.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(ex * S, fy + 2, Math.max(18, (14.5 - e.h * 0.25) * S), 6, 0, 0, Math.PI * 2); ctx.fill();

        // 饕餮 & 侠客
        drawTaotieSide(ctx, ex * S + ps.jitter, fy - e.h * S, { sx: 1 + ps.st, sy: 1 - ps.st * 0.75 + (e.hurt || ps.EA ? 0 : Math.sin(sim.simFrame * 0.08) * 0.03), lean: ps.lean, hurt: e.hurt > 0, walk: e.walk, raise: ps.raise, punch: ps.punch, flash: e.flash > 0, f });
        drawSwordsmanSide(ctx, kx * S + ps.kJitter, fy - sim.kH * S, { pose: ps.pose, shear: ps.shear, angle: ps.angle, glow: ps.finCharge && f % 4 < 2, flash: sim.kFlash > 0, f });

        // 飞白水墨剑气拖尾
        if (fx.smear && ps.a && (ps.a.phase === 'active' || (ps.a.phase === 'recover' && ps.a.t < 4))) {
          const alpha = ps.a.phase === 'active' ? 1 : 1 - ps.a.t / 4;
          const to = ps.a.phase === 'active' ? ps.angle : ps.a.T.aEnd;
          drawInkSwordArc(ctx, kx * S + ps.kJitter + 4, fy - sim.kH * S - 36, 20, ps.a.T.smearR * S + 6, ps.a.T.aWind, to, alpha, ps.a.name, false);
        }

        // 水墨粒子（飞墨 / 泼墨团 / 云烟 / 气浪）
        for (const p of sim.particles) {
          const lt = p.life / p.max;
          if (p.type === 'spark') {
            taperedStroke(ctx, [[p.px * S, p.py * S], [p.x * S, p.y * S]], 2.6, 2, 0.4, (p.life % 4 === 0) ? C.red : (dark ? C.paper0 : C.ink0), Math.min(1, lt * 2));
          } else if (p.type === 'chunk') {
            inkBlob(ctx, p.x * S, p.y * S, (p.size + 1) * 1.6, (p.size > 1) ? C.ink0 : C.ink2, Math.min(1, lt * 2));
          } else if (p.type === 'dust') {
            inkBlob(ctx, p.x * S, (p.y - p.r) * S, p.r * 3.2, dark ? '#8d97a2' : C.ink3, lt * 0.38);
          } else if (p.type === 'charge') {
            inkBlob(ctx, p.x * S, p.y * S, 2.5, C.cyanHi, 0.85);
          } else if (p.type === 'shock') {
            ctx.save(); ctx.globalAlpha = lt * 0.72; ctx.strokeStyle = dark ? C.paper0 : C.ink1; ctx.lineWidth = p.big ? 4.5 : 2.8;
            ctx.beginPath(); ctx.arc(p.x * S, p.y * S, p.r * S, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
          }
        }
        for (const im of sim.impacts) this.renderImpact(ctx, sim, im, im.x * S, im.y * S);
        for (const n of sim.numbers) this.renderNumber(ctx, (n.x + 6) * S, n.y * S + 6, n.text, n.big, n.text.startsWith('-'), n.age, dark);
        for (const t of sim.tags) this.renderTag(ctx, kx * S, (sim.floorY - 31 - t.age * 0.35) * S, t.text, t.age);

        this.renderHpBar(ctx, Math.round(kx * S - 30 + ps.kJitter), Math.round((sim.floorY - 34 - sim.kH) * S), 60, 7, sim.kHp, sim.kGhost, fx, C.bamboo, C.bambooHi);
        this.renderHpBar(ctx, Math.round(ex * S - 42 + ps.jitter), Math.round((sim.floorY - 60 - e.h) * S), 84, 9, e.hp, e.ghost, fx, C.red, C.redHi);
      } else if (sim.view === 'topdown') {
        const cy = Math.round(sim.H * 0.52) * S;
        // 四角古铜香炉与袅袅青烟朱砂火芯
        if (!dark) {
          for (const b of sim.torches) {
            const bx = b.x * S, by = b.y * S, fl = Math.sin(f * 0.14 + bx) * 3;
            inkBlob(ctx, bx, by, 13, C.ink2, 0.3);
            ctx.fillStyle = C.bronze; ctx.beginPath(); ctx.arc(bx, by, 10, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = C.ink0; ctx.lineWidth = 2; ctx.stroke();
            inkBlob(ctx, bx, by, 4.5, C.redHi, 0.85);
            taperedStroke(ctx, [[bx, by - 3], [bx + fl, by - 14], [bx - fl * 0.7, by - 26]], 4, 2.5, 0.4, C.ink3, 0.28);
          }
        }
        // 地面墨影
        ctx.fillStyle = dark ? 'rgba(0,0,0,0.5)' : 'rgba(18,22,26,0.24)';
        ctx.beginPath(); ctx.arc(kx * S, cy + 5, Math.max(12, (8 - sim.kH * 0.22) * S), 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(ex * S, cy + 5, Math.max(18, (12.5 - e.h * 0.25) * S), 0, Math.PI * 2); ctx.fill();

        for (const p of sim.particles) {
          const lt = p.life / p.max;
          if (p.type === 'shock') {
            ctx.save(); ctx.globalAlpha = lt * 0.72; ctx.strokeStyle = dark ? C.paper0 : C.ink1; ctx.lineWidth = p.big ? 4.5 : 2.8;
            ctx.beginPath(); ctx.arc(p.u * S, cy + p.v * S, p.r * S, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
          } else if (p.type === 'dust') {
            inkBlob(ctx, p.u * S, cy + p.v * S, p.r * 3.0, dark ? '#8d97a2' : C.ink3, lt * 0.35);
          }
        }
        const ey = cy - e.h * 0.42 * S, ky = cy - sim.kH * 0.42 * S;
        drawTaotieTopDown(ctx, ex * S + ps.jitter, ey, { sx: 1 - ps.st * 0.65, sy: 1 + ps.st * 0.85, lean: ps.lean, hurt: e.hurt > 0, walk: e.walk, raise: ps.raise, punch: ps.punch, flash: e.flash > 0, f });
        drawSwordsmanTopDown(ctx, kx * S + ps.kJitter, ky, { pose: ps.pose, shear: ps.shear, angle: ps.angle, glow: ps.finCharge && f % 4 < 2, flash: sim.kFlash > 0, f });

        if (fx.smear && ps.a && (ps.a.phase === 'active' || (ps.a.phase === 'recover' && ps.a.t < 4))) {
          const alpha = ps.a.phase === 'active' ? 1 : 1 - ps.a.t / 4;
          const to = ps.a.phase === 'active' ? ps.angle : ps.a.T.aEnd;
          drawInkSwordArc(ctx, kx * S + ps.kJitter + 3, ky, 22, (ps.a.T.smearR + 3) * S, ps.a.T.aWind, to, alpha, ps.a.name, false);
        }

        for (const p of sim.particles) {
          const lt = p.life / p.max;
          if (p.type === 'spark') {
            taperedStroke(ctx, [[p.pu * S, cy + (p.pv - p.pz * 0.32) * S], [p.u * S, cy + (p.v - p.z * 0.32) * S]], 2.6, 2, 0.4, (p.life % 4 === 0) ? C.red : (dark ? C.paper0 : C.ink0), Math.min(1, lt * 2));
          } else if (p.type === 'chunk') {
            if (p.z > 1) inkBlob(ctx, p.u * S, cy + p.v * S + 3, 2, C.ink0, 0.25);
            inkBlob(ctx, p.u * S, cy + (p.v - p.z * 0.35) * S, (p.size + 1) * 1.6, C.ink1, Math.min(1, lt * 2));
          } else if (p.type === 'charge') {
            inkBlob(ctx, p.u * S, cy + p.v * S, 2.5, C.cyanHi, 0.85);
          }
        }
        for (const im of sim.impacts) this.renderImpact(ctx, sim, im, im.u * S, cy - (im.z - 14) * 0.35 * S);
        for (const n of sim.numbers) {
          const ny = Math.max(18, Math.round(cy - 68 - (n.slotOff || 0) * 1.8 - (n.rise || 0) * S));
          this.renderNumber(ctx, (n.u ?? n.x) * S, ny, n.text, n.big, n.text.startsWith('-'), n.age, dark);
        }
        for (const t of sim.tags) this.renderTag(ctx, kx * S, cy - 54 - t.age * 1.0, t.text, t.age);

        this.renderHpBar(ctx, Math.round(kx * S - 30 + ps.kJitter), Math.round(cy + 42), 60, 7, sim.kHp, sim.kGhost, fx, C.bamboo, C.bambooHi);
        this.renderHpBar(ctx, Math.round(ex * S - 42 + ps.jitter), Math.round(cy + 50), 84, 9, e.hp, e.ghost, fx, C.red, C.redHi);
      } else {
        // 斜 45° 云海青崖论剑台
        const { ox, oy } = isoOrigin(sim.W, sim.H);
        const P = (u, v, z = 0) => isoProj(ox, oy, u, v, z);
        const kpG = P(kx, 0, 0), epG = P(ex, 0, 0);
        const kpA = P(kx, 0, sim.kH), epA = P(ex, 0, e.h);

        // 2:1 椭圆地面墨影
        ctx.fillStyle = dark ? 'rgba(0,0,0,0.52)' : 'rgba(18,22,26,0.28)';
        ctx.beginPath(); ctx.ellipse(kpG.x, kpG.y, Math.max(14, (9 - sim.kH * 0.24) * S), Math.max(7, (4.5 - sim.kH * 0.12) * S), 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(epG.x, epG.y, Math.max(18, (13.5 - e.h * 0.26) * S), Math.max(9, (6.8 - e.h * 0.13) * S), 0, 0, Math.PI * 2); ctx.fill();

        // 2:1 平面气浪与烟尘
        for (const p of sim.particles) {
          const lt = p.life / p.max;
          if (p.type === 'shock') {
            const sp = P(p.u, p.v, 0);
            ctx.save(); ctx.globalAlpha = lt * 0.72; ctx.strokeStyle = dark ? C.paper0 : C.ink1; ctx.lineWidth = p.big ? 4 : 2.5;
            ctx.beginPath(); ctx.ellipse(sp.x, sp.y, p.r * S, p.r * S * 0.5, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
          } else if (p.type === 'dust') {
            const sp = P(p.u, p.v, p.z);
            ctx.save(); ctx.globalAlpha = lt * 0.36; ctx.fillStyle = dark ? '#8d97a2' : C.ink3;
            ctx.beginPath(); ctx.ellipse(sp.x, sp.y, p.r * 3.4, p.r * 1.7, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
          }
        }

        // 深度排序：远处东北侧先画，近处西南侧后画
        const drawBeast = () => drawTaotieIso(ctx, epA.x + ps.jitter, epA.y, { sx: 1 + ps.st, sy: 1 - ps.st * 0.75 + (e.hurt || ps.EA ? 0 : Math.sin(sim.simFrame * 0.08) * 0.03), lean: ps.lean, hurt: e.hurt > 0, walk: e.walk, raise: ps.raise, punch: ps.punch, flash: e.flash > 0, f });
        const drawHero = () => drawSwordsmanIso(ctx, kpA.x + ps.kJitter, kpA.y, { pose: ps.pose, shear: ps.shear, angle: ps.angle, glow: ps.finCharge && f % 4 < 2, flash: sim.kFlash > 0, f });
        if (epG.y <= kpG.y) { drawBeast(); drawHero(); } else { drawHero(); drawBeast(); }

        // 倾斜 2:1 透视飞白剑气
        if (fx.smear && ps.a && (ps.a.phase === 'active' || (ps.a.phase === 'recover' && ps.a.t < 4))) {
          const alpha = ps.a.phase === 'active' ? 1 : 1 - ps.a.t / 4;
          const to = ps.a.phase === 'active' ? ps.angle : ps.a.T.aEnd;
          drawInkSwordArc(ctx, kpA.x + ps.kJitter + 6, kpA.y - 33, 20, (ps.a.T.smearR + 2) * S, ps.a.T.aWind, to, alpha, ps.a.name, true);
        }

        for (const p of sim.particles) {
          const lt = p.life / p.max;
          if (p.type === 'spark') {
            const s0 = P(p.pu, p.pv, p.pz), s1 = P(p.u, p.v, p.z);
            taperedStroke(ctx, [[s0.x, s0.y], [s1.x, s1.y]], 2.6, 2, 0.4, (p.life % 4 === 0) ? C.red : (dark ? C.paper0 : C.ink0), Math.min(1, lt * 2));
          } else if (p.type === 'chunk') {
            const sg = P(p.u, p.v, 0), sa = P(p.u, p.v, p.z);
            if (p.z > 1) inkBlob(ctx, sg.x, sg.y, 2, C.ink0, 0.28);
            inkBlob(ctx, sa.x, sa.y, (p.size + 1) * 1.6, C.ink1, Math.min(1, lt * 2));
          } else if (p.type === 'charge') {
            const sp = P(p.u, p.v, p.z);
            inkBlob(ctx, sp.x, sp.y, 2.5, C.cyanHi, 0.85);
          }
        }
        for (const im of sim.impacts) {
          const ip = P(im.u, 0, im.z);
          this.renderImpact(ctx, sim, im, ip.x, ip.y);
        }
        for (const n of sim.numbers) {
          const np = P(n.u ?? n.x, 0, n.z ?? 26);
          const ny = Math.max(18, Math.round(np.y - 34 - (n.slotOff || 0) * 1.8 - (n.rise || 0) * S));
          this.renderNumber(ctx, np.x, ny, n.text, n.big, n.text.startsWith('-'), n.age, dark);
        }
        for (const t of sim.tags) this.renderTag(ctx, kpA.x, Math.max(16, kpA.y - 84 - t.age * 1.0), t.text, t.age);

        this.renderHpBar(ctx, Math.round(kpA.x - 30 + ps.kJitter), Math.max(8, Math.round(kpA.y - 84)), 60, 7, sim.kHp, sim.kGhost, fx, C.bamboo, C.bambooHi);
        this.renderHpBar(ctx, Math.round(epA.x - 42 + ps.jitter), Math.max(8, Math.round(epA.y - 144)), 84, 9, e.hp, e.ghost, fx, C.red, C.redHi);
      }

      ctx.restore();
      this.renderOverlays(ctx, sim, CW, CH, finK, sim.view === 'iso');
    }
  }

  global.InkFeel = { InkRenderer, PALETTE: C };
})(typeof window !== 'undefined' ? window : globalThis);
