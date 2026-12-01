'use strict';
// =====================================================================
// game-feel.js — "cảm giác săn đồ": thiên thạch báo trước + vòng sáng + cột sáng,
// độ hiếm (Thường → Hiếm → Sử Thi → Huyền Thoại) cho đồ rơi / rương,
// âm thanh synth (không cần file), số sát thương bay, rung nhẹ khi trúng đòn,
// tiếng "ting" khi nhặt đồ, thanh EXP có hiệu ứng khi đầy.
// Nạp SAU survival.js. Module này bọc (wrap) các hàm có sẵn, không đổi logic gốc.
// Chỉnh số liệu ở khối FX_CFG bên dưới.
// =====================================================================
(function () {
  const FX_CFG = {
    warnDelay: 3.5,                 // giây báo trước từ lúc có vòng sáng đến lúc thiên thạch bắt đầu rơi
    beaconLife: 45,                 // giây cột sáng chỗ rơi tồn tại (hoặc đến khi nhặt hết)
    meteorWeights: [58, 28, 11, 3], // tỉ lệ độ hiếm của thiên thạch: thường / hiếm / sử thi / huyền thoại
    meteorShards: [1, 2, 3, 5],     // số Mảnh Thiên Thạch theo độ hiếm (thường có 35% được +1)
    meteorBonus: [null, null, { emerald: 1, chance: 0.5 }, { emerald: 3, chance: 1 }],
    luckyDrops: true,               // đồ rơi thường (gỗ, đá, quặng...) có cơ hội rơi hiếm: nhân số lượng
    luckyRoll: [0.0025, 0.0145, 0.0645], // cộng dồn: huyền thoại x5 / sử thi x3 / hiếm x2
    chestRoll: [0.78, 0.94, 0.99],       // rương thường lúc sinh: <78% thường, <94% hiếm, <99% sử thi, còn lại huyền thoại
    showExp: false,                 // true = hiện thanh EXP phía trên thanh công cụ + biểu ngữ lên cấp
    hitShake: 0.2,                  // rung khi đánh trúng quái (0 = tắt)
    expPerPickup: [1, 4, 12, 35],   // EXP nhặt 1 món theo độ hiếm
    expPerHit: 0.5,
    expPerChest: [8, 20, 45, 100],
  };
  const RAR = [
    { n: 'Thường', c: '#e8e8e8' },
    { n: 'Hiếm', c: '#4aa8ff' },
    { n: 'Sử Thi', c: '#b46bff' },
    { n: 'Huyền Thoại', c: '#ffc233' },
  ];
  const LUCKY_IDS = new Set(['wood', 'stone', 'coal', 'ironore', 'goldore', 'iron', 'gold', 'wool', 'string', 'feather', 'cloth', 'apple', 'emerald', 'stick', 'egg']);
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; };

  // ---------------------------------------------------------------- Âm thanh (WebAudio, tôn trọng cài đặt Âm lượng / Hiệu ứng / Tắt tiếng)
  let ac = null;
  function audio() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }
  function vol() { const s = window.MC_SET; if (!s) return 1; if (s.mute) return 0; return (s.vol / 100) * (s.sfx / 100); }
  function tone(freq, at, dur, type, gain, slideTo) {
    const a = audio(), v = vol(); if (!a || v <= 0) return;
    const t0 = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const peak = Math.max(0.0002, (gain || 0.15) * v);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(a.destination); o.start(t0); o.stop(t0 + dur + 0.03);
  }
  const N = { C5: 523.25, E5: 659.25, G5: 783.99, C6: 1046.5, E6: 1318.5, G6: 1568, C7: 2093, E7: 2637 };
  function sfxWarn() { // còi báo động: bíp-bíp-bíp + tiếng rít xuống
    for (let i = 0; i < 3; i++) tone(940, i * 0.32, 0.14, 'square', 0.09);
    tone(1500, 0.95, 0.9, 'sine', 0.1, 260);
  }
  function sfxTing(r) { // tiếng "ting" khi nhặt đồ: càng hiếm càng nhiều nốt / càng vang
    if (r <= 0) tone(N.G6, 0, 0.16, 'sine', 0.1);
    else if (r === 1) { tone(N.G6, 0, 0.14, 'sine', 0.11); tone(N.C7, 0.07, 0.22, 'sine', 0.11); }
    else if (r === 2) [N.E6, N.G6, N.C7, N.E7].forEach((f, i) => tone(f, i * 0.06, 0.3, 'triangle', 0.12));
    else { [N.C6, N.E6, N.G6, N.C7, N.E7].forEach((f, i) => { tone(f, i * 0.07, 0.5, 'triangle', 0.13); tone(f * 2, i * 0.07, 0.35, 'sine', 0.05); }); }
  }
  function sfxReveal(r) { // lúc thiên thạch / rương lộ độ hiếm
    if (r <= 0) { tone(330, 0, 0.18, 'triangle', 0.1); return; }
    if (r === 1) { tone(N.E5, 0, 0.3, 'triangle', 0.12); tone(N.G5, 0.1, 0.4, 'triangle', 0.12); return; }
    if (r === 2) { [N.C5, N.E5, N.G5, N.C6].forEach((f, i) => tone(f, i * 0.09, 0.5, 'sawtooth', 0.07)); return; }
    tone(110, 0, 0.9, 'sawtooth', 0.12, 55);
    [N.C5, N.E5, N.G5, N.C6, N.E6, N.G6].forEach((f, i) => { tone(f, 0.15 + i * 0.09, 0.7, 'triangle', 0.13); tone(f * 2, 0.15 + i * 0.09, 0.5, 'sine', 0.05); });
  }
  let lastHitSfx = 0;
  function sfxHit() { const n = performance.now(); if (n - lastHitSfx < 70) return; lastHitSfx = n; tone(210, 0, 0.07, 'square', 0.06, 70); }
  function sfxLevel() { [N.C5, N.E5, N.G5, N.C6].forEach((f, i) => tone(f, i * 0.1, 0.35, 'triangle', 0.13)); [N.E6, N.G6, N.C7].forEach((f, i) => tone(f, 0.45 + i * 0.09, 0.7, 'sine', 0.12)); }

  // ---------------------------------------------------------------- EXP (chỉ để cho vui, không đổi chỉ số)
  const XP_KEY = 'mc_gamefeel_exp';
  const xp = { lv: 1, xp: 0 };
  try { const s = JSON.parse(localStorage.getItem(XP_KEY) || 'null'); if (s && s.lv >= 1) { xp.lv = s.lv | 0; xp.xp = +s.xp || 0; } } catch (e) {}
  const xpNeed = (lv) => 30 + lv * 20;
  const xpUi = { fill: 0, hold: 0, flash: 0, banner: 0, gainT: 0, gain: 0, screenFlash: 0, screenFlashC: '#ffc233' };
  xpUi.fill = xp.xp / xpNeed(xp.lv);
  let saveT = 0;
  function xpSave() { try { localStorage.setItem(XP_KEY, JSON.stringify(xp)); } catch (e) {} }
  function addXp(n) {
    if (!(n > 0)) return;
    xp.xp += n; xpUi.gain += n; xpUi.gainT = 1.2; saveT = 1;
    let up = false;
    while (xp.xp >= xpNeed(xp.lv)) { xp.xp -= xpNeed(xp.lv); xp.lv++; up = true; }
    if (up) { // thanh đầy: giữ đầy một nhịp + loé sáng + biểu ngữ + âm thanh + pháo hạt
      xpUi.hold = 0.7; xpUi.flash = 1.4; xpUi.banner = 2.4; sfxLevel();
      if (!deathScreen) { burst(player.x, player.y - 20, '#ffd34d', 30, 260); burst(player.x, player.y - 20, '#fff2b0', 16, 170); }
    }
  }

  // ---------------------------------------------------------------- Số sát thương bay + rung nhẹ khi trúng đòn
  const dmgNums = [];
  let lastShake = 0;
  const _fpush = floaters.push;
  floaters.push = function (...items) {
    const keep = [];
    for (const f of items) {
      if (f && typeof f.text === 'string' && /^-\d+$/.test(f.text) && f.color === '#ffe07a') { // sát thương người chơi gây ra cho quái
        const v = +f.text.slice(1);
        dmgNums.push({ x: f.x + (Math.random() - 0.5) * 22, y: f.y, v, t: 0 });
        if (dmgNums.length > 60) dmgNums.shift();
        addXp(FX_CFG.expPerHit); sfxHit();
        const now = performance.now();
        if (FX_CFG.hitShake > 0 && now - lastShake > 110) { lastShake = now; shake = Math.max(shake, FX_CFG.hitShake + Math.min(0.25, v / 120)); }
      } else keep.push(f);
    }
    return keep.length ? _fpush.apply(floaters, keep) : floaters.length;
  };
  function drawDmgNums(camX, camY) {
    ctx.save(); ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    for (const d of dmgNums) {
      const k = d.t / 0.9, pop = 1 + 0.9 * Math.max(0, 1 - d.t / 0.14);
      const big = d.v >= 20 ? 2 : d.v >= 8 ? 1 : 0;
      const size = [17, 22, 28][big] * pop;
      ctx.globalAlpha = Math.max(0, Math.min(1, 1.6 - k * 1.6 + 0.4));
      ctx.font = 'bold ' + size.toFixed(1) + 'px sans-serif';
      const x = d.x - camX, y = d.y - camY - 46 * (1 - (1 - Math.min(1, k)) ** 2);
      const txt = String(d.v) + (big === 2 ? '!' : '');
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.strokeText(txt, x, y);
      ctx.fillStyle = ['#ffe07a', '#ffb347', '#ff6a3d'][big]; ctx.fillText(txt, x, y);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- Độ hiếm cho đồ rơi
  let forceRar = null, beaconSeq = 1;
  const beacons = []; // { id, x, y, t, life, rar }
  const _spawnLoot = spawnLoot;
  window.spawnLoot = function (id, n, x, y) {
    if (id === 'meteorshard' && layer === 0 && n > 0) { meteorLanded(x, y, n); return; }
    let rar = 0;
    if (forceRar !== null) rar = forceRar;
    else if (FX_CFG.luckyDrops && LUCKY_IDS.has(id) && layer !== 2 && n > 0) {
      const u = Math.random(), L = FX_CFG.luckyRoll;
      if (u < L[0]) { rar = 3; n *= 5; } else if (u < L[1]) { rar = 2; n *= 3; } else if (u < L[2]) { rar = 1; n *= 2; }
    }
    const last = itemDrops[itemDrops.length - 1];
    _spawnLoot(id, n, x, y);
    const d = itemDrops[itemDrops.length - 1];
    if (d && d !== last) {
      d.rar = rar;
      if (forceRar !== null && forceBeacon) d.bk = forceBeacon.id;
      if (rar >= 2 && forceRar === null) { floaters.push({ x: d.x, y: d.y - 30, text: RAR[rar].n + '! x' + n, life: 1.8, color: RAR[rar].c }); sfxReveal(rar); burst(d.x, d.y, RAR[rar].c, 14 + rar * 6, 200); }
    }
  };
  let forceBeacon = null;
  function rollMeteorRar() {
    const w = FX_CFG.meteorWeights, tot = w.reduce((a, b) => a + b, 0);
    let u = Math.random() * tot; for (let i = 0; i < w.length; i++) { if ((u -= w[i]) < 0) return i; }
    return 0;
  }
  function meteorLanded(x, y, baseN) {
    const r = rollMeteorRar();
    const n = FX_CFG.meteorShards[r] + (r === 0 && Math.random() < 0.35 ? 1 : 0);
    const bc = { id: beaconSeq++, x, y, t: 0, life: FX_CFG.beaconLife, rar: r };
    beacons.push(bc);
    forceRar = r; forceBeacon = bc;
    try {
      for (let i = 0; i < n; i++) _spawnLoot('meteorshard', 1, x, y), tagLast(r, bc);
      const b = FX_CFG.meteorBonus[r];
      if (b && Math.random() < b.chance) { _spawnLoot('emerald', b.emerald, x, y); tagLast(r, bc); }
    } finally { forceRar = null; forceBeacon = null; }
    sfxReveal(r);
    floaters.push({ x, y: y - 40, text: 'Thiên thạch ' + RAR[r].n + '!', life: 2.4, color: RAR[r].c });
    if (r >= 1) burst(x, y - 10, RAR[r].c, 18 + r * 10, 240);
    if (r === 3) { xpUi.screenFlash = 0.5; xpUi.screenFlashC = RAR[3].c; shake = Math.max(shake, 0.5); }
  }
  function tagLast(r, bc) { const d = itemDrops[itemDrops.length - 1]; if (d && d.rar === undefined) { d.rar = r; d.bk = bc.id; } }

  // glow dưới đồ rơi
  const _drawDrop = drawDrop;
  window.drawDrop = function (d, camX, camY) {
    const r = d.rar | 0;
    if (r > 0) {
      const sx = d.x - camX, sy = d.y - camY, c = RAR[r].c, p = 0.75 + 0.25 * Math.sin(d.age * 5);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const rad = (16 + r * 7) * p, g = ctx.createRadialGradient(sx, sy - 6, 2, sx, sy - 6, rad);
      g.addColorStop(0, rgba(c, 0.55)); g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g; ctx.fillRect(sx - rad, sy - 6 - rad, rad * 2, rad * 2);
      if (r >= 2) { const h = 50 + r * 25; const g2 = ctx.createLinearGradient(0, sy, 0, sy - h); g2.addColorStop(0, rgba(c, 0.35 * p)); g2.addColorStop(1, rgba(c, 0)); ctx.fillStyle = g2; ctx.fillRect(sx - 4, sy - h, 8, h); }
      ctx.restore();
    }
    _drawDrop(d, camX, camY);
  };

  // nhặt đồ: ting + hạt + EXP
  const _updateDrops = updateDrops;
  window.updateDrops = function (dt) {
    const before = itemDrops.slice();
    _updateDrops(dt);
    if (itemDrops.length === before.length) return;
    let top = -1, gain = 0;
    for (const d of before) {
      if (d.age > DROP_LIFE || d.layer !== layer || itemDrops.includes(d)) continue;
      const r = d.rar | 0; top = Math.max(top, r);
      gain += FX_CFG.expPerPickup[r] + (d.kind === 'tool' || d.kind === 'gear' ? 3 : 0);
      burst(d.x, d.y - 8, RAR[r].c, 5 + r * 5, 120 + r * 40);
    }
    if (top >= 0) { sfxTing(top); addXp(gain); }
  };

  // ---------------------------------------------------------------- Rương có độ hiếm
  function chestRar(c) {
    if (c.legend || c.omni || c.volc) return 3;
    if (c.rare || (c.mine | 0) >= 2) return 2;
    if (c.house || c.mine === 1) return 1;
    if (c.fxr === undefined) { const u = Math.random(), L = FX_CFG.chestRoll; c.fxr = u < L[0] ? 0 : u < L[1] ? 1 : u < L[2] ? 2 : 3; c.fxb = true; } // rương thường: độ hiếm ẩn, chỉ thấy qua ánh sáng
    return c.fxr;
  }
  const _drawChest = drawChest;
  window.drawChest = function (c, camX, camY) {
    const r = chestRar(c);
    if (r > 0) {
      const p = tileCenter(c.tx, c.ty), sx = p.x - camX, sy = p.y - camY, col = RAR[r].c, t = gameTime * 2.2;
      const pu = 0.8 + 0.2 * Math.sin(t + c.tx);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const rad = (28 + r * 12) * pu, g = ctx.createRadialGradient(sx, sy, 3, sx, sy, rad);
      g.addColorStop(0, rgba(col, 0.5)); g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g; ctx.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
      ctx.fillStyle = rgba(col, 0.9);
      for (let i = 0; i < r + 1; i++) { // vài đốm sáng bay lên
        const ph = (gameTime * 0.7 + i / (r + 1) + c.tx * 0.13) % 1;
        ctx.globalAlpha = 1 - ph; ctx.fillRect(sx + Math.sin(ph * 6 + i * 2) * 14, sy - 6 - ph * 34, 2.5, 2.5);
      }
      ctx.restore();
    }
    _drawChest(c, camX, camY);
  };
  const BONUS = [null,
    () => ({ iron: rnd(1, 2) }),
    () => ({ gold: rnd(1, 2), potion: 1, emerald: 1 }),
    () => ({ diamond: 1, emerald: 3, gold: 3 }),
  ];
  const _openChest = openChest;
  window.openChest = function (c) {
    if (c === undefined) c = nearestChest(90);
    const had = c && chests.includes(c);
    const r = had ? chestRar(c) : 0, hidden = had && c.fxb, p = had ? tileCenter(c.tx, c.ty) : null;
    _openChest(c);
    if (!had || chests.includes(c)) return; // chưa mở được (còn lính canh, đang chạy hoạt ảnh...)
    if (hidden && BONUS[r]) { // chỉ rương thường có độ hiếm ẩn mới được thưởng thêm; rương boss / rương hiếm đã đủ nhiều
      Object.entries(BONUS[r]()).forEach(([k, n], i) => {
        inv[k] = (inv[k] || 0) + n;
        floaters.push({ x: p.x, y: p.y - 12 - (i + 3) * 18, text: '+' + n + ' ' + ITEMS[k].name.toLowerCase(), life: 1.6, color: RAR[r].c });
      });
    }
    sfxReveal(r); addXp(FX_CFG.expPerChest[r]);
    if (r >= 1) {
      burst(p.x, p.y - 8, RAR[r].c, 14 + r * 12, 220 + r * 40);
      if (r >= 2) floaters.push({ x: p.x, y: p.y - 80, text: 'Rương ' + RAR[r].n + '!', life: 2.2, color: RAR[r].c });
      if (r === 3) { shake = Math.max(shake, 0.4); xpUi.screenFlash = 0.45; xpUi.screenFlashC = RAR[3].c; }
    }
  };

  // ---------------------------------------------------------------- Thiên thạch: báo trước + vòng sáng + cột sáng chỗ rơi
  const _spawnMeteor = spawnMeteor;
  window.spawnMeteor = function () {
    const n0 = meteors.length, ok = _spawnMeteor();
    if (ok && meteors.length > n0) {
      const m = meteors[meteors.length - 1];
      m.delay = FX_CFG.warnDelay; m.warn = true;
      sfxWarn();
      say('Sao băng sắp rơi! Tránh xa vòng đỏ (trúng mất 50% máu), rồi chạy tới nhặt!'); msg.time = 4;
    }
    return ok;
  };
  const _updateMeteors = updateMeteors;
  let lastDt = 1 / 60;
  window.updateMeteors = function (dt) {
    lastDt = dt;
    const held = meteors.filter((m) => m.delay > 0);
    for (const m of held) m.delay -= dt;
    _updateMeteors(dt);
    for (const m of held) { m.t -= dt; if (m.delay <= 0) { m.delay = 0; m.warn = false; } } // đang báo trước thì chưa rơi
    for (let i = beacons.length - 1; i >= 0; i--) {
      const b = beacons[i]; b.t += dt;
      if (b.t > b.life || (b.t > 2.5 && !itemDrops.some((d) => d.bk === b.id))) beacons.splice(i, 1);
    }
    for (let i = dmgNums.length - 1; i >= 0; i--) { dmgNums[i].t += dt; if (dmgNums[i].t > 0.9) dmgNums.splice(i, 1); }
    // hiệu ứng thanh EXP
    if (xpUi.hold > 0) xpUi.hold -= dt;
    const target = xpUi.hold > 0 ? 1 : xp.xp / xpNeed(xp.lv);
    xpUi.fill = xpUi.hold > 0 ? Math.min(1, xpUi.fill + dt * 3) : (target < xpUi.fill ? target : xpUi.fill + (target - xpUi.fill) * Math.min(1, dt * 6));
    xpUi.flash = Math.max(0, xpUi.flash - dt); xpUi.banner = Math.max(0, xpUi.banner - dt);
    xpUi.screenFlash = Math.max(0, xpUi.screenFlash - dt);
    if (xpUi.gainT > 0) { xpUi.gainT -= dt; if (xpUi.gainT <= 0) xpUi.gain = 0; }
    if (saveT > 0) { saveT -= dt; if (saveT <= 0) xpSave(); }
  };

  let cam = { x: 0, y: 0 };
  function ring(sx, sy, rx, ry, col, a, lw) { ctx.strokeStyle = rgba(col, a); ctx.lineWidth = lw; ctx.beginPath(); ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke(); }
  function drawWarnRings(camX, camY) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const m of meteors) {
      if (m.boom) continue;
      const sx = m.x - camX, sy = m.y - camY + 2, tt = (m.delay > 0 ? FX_CFG.warnDelay - m.delay : FX_CFG.warnDelay + m.t), pace = 1.2 + tt * 0.5;
      const ph = (tt * pace) % 1, urgent = 0.6 + 0.4 * Math.abs(Math.sin(tt * 7));
      ring(sx, sy, 46, 22, '#ff5a2a', 0.55 * urgent, 3);
      ring(sx, sy, 46 * (1 - ph) + 8, 22 * (1 - ph) + 4, '#ffb347', 0.9 * ph, 2);
      const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, 46); g.addColorStop(0, 'rgba(255,120,40,' + 0.28 * urgent + ')'); g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g; ctx.fillRect(sx - 48, sy - 26, 96, 52);
    }
    ctx.restore();
    ctx.save(); ctx.textAlign = 'center'; ctx.font = 'bold 22px sans-serif';
    for (const m of meteors) {
      if (m.boom || !(m.delay > 0)) continue;
      const sx = m.x - camX, sy = m.y - camY, b = Math.sin(gameTime * 8) * 3;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.strokeText('!', sx, sy - 34 + b);
      ctx.fillStyle = '#ffd34d'; ctx.fillText('!', sx, sy - 34 + b);
    }
    ctx.restore();
  }
  function drawBeacons(camX, camY) {
    if (layer !== 0) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const b of beacons) {
      const sx = b.x - camX, sy = b.y - camY, col = RAR[b.rar].c, left = b.life - b.t;
      const fade = Math.min(1, left / 5) * Math.min(1, b.t / 0.4), blink = left < 6 ? (0.6 + 0.4 * Math.sin(b.t * 14)) : 1, p = (b.t * 0.9) % 1;
      const a = fade * blink, h = [70, 150, 260, 420][b.rar];
      const g = ctx.createLinearGradient(0, sy, 0, sy - h); g.addColorStop(0, rgba(col, 0.55 * a)); g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g; const bw = 5 + b.rar * 3 + Math.sin(b.t * 5) * 1.5; ctx.fillRect(sx - bw / 2, sy - h, bw, h);
      ring(sx, sy, 14 + 30 * p, 7 + 15 * p, col, (1 - p) * 0.9 * a, 2.5);
      ring(sx, sy, 20, 10, col, 0.6 * a, 2);
      for (let i = 0; i < 2 + b.rar; i++) { // đốm sáng bay lên
        const ph = (b.t * 0.6 + i / (2 + b.rar)) % 1; ctx.globalAlpha = (1 - ph) * a; ctx.fillStyle = col;
        ctx.fillRect(sx + Math.sin(ph * 7 + i * 2.3) * 16, sy - ph * (30 + b.rar * 14), 3, 3);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  const _drawMeteors = drawMeteors;
  window.drawMeteors = function (camX, camY) {
    cam.x = camX; cam.y = camY;
    if (layer === 0) { drawBeacons(camX, camY); drawWarnRings(camX, camY); }
    const held = [];
    for (let i = meteors.length - 1; i >= 0; i--) if (meteors[i].delay > 0) held.push(meteors.splice(i, 1)[0]); // chưa rơi: ẩn sprite
    _drawMeteors(camX, camY);
    for (const m of held) meteors.push(m);
    drawDmgNums(camX, camY);
  };

  // ---------------------------------------------------------------- HUD: mũi tên chỉ hướng, thanh EXP, biểu ngữ lên cấp, loé màn hình
  function drawArrows(W, H) {
    if (layer !== 0) return;
    const pts = [];
    for (const m of meteors) if (!m.boom) pts.push({ x: m.x, y: m.y, c: '#ff8a3a', label: 'Sao băng' });
    for (const b of beacons) pts.push({ x: b.x, y: b.y, c: RAR[b.rar].c, label: 'Thiên thạch', rar: b.rar });
    const camX = player.x - W / 2, camY = player.y - H / 2;
    ctx.save(); ctx.textAlign = 'center'; ctx.font = 'bold 11px sans-serif';
    for (const p of pts) {
      const sx = p.x - camX, sy = p.y - camY, M = 46;
      if (sx > M && sx < W - M && sy > M && sy < H - M) continue;
      const cx = W / 2, cy = H / 2, ang = Math.atan2(sy - cy, sx - cx);
      const k = Math.min((W / 2 - M) / Math.max(1e-3, Math.abs(Math.cos(ang))), (H / 2 - M) / Math.max(1e-3, Math.abs(Math.sin(ang))));
      const ax = cx + Math.cos(ang) * k, ay = cy + Math.sin(ang) * k, pul = 1 + 0.12 * Math.sin(gameTime * 6);
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang); ctx.scale(pul, pul);
      ctx.fillStyle = p.c; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-8, -11); ctx.lineTo(-3, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
      const dist = Math.round(Math.hypot(p.x - player.x, p.y - player.y) / TILE);
      shadowText(dist + ' ô', ax - Math.cos(ang) * 26, ay - Math.sin(ang) * 26 + 4, p.c);
    }
    ctx.restore();
  }
  function drawXpBar(W, H) {
    const rs = hotbarRects(W, H), x0 = rs[0].x - 6, bw = rs[8].x + SLOT - rs[0].x + 12, h = 9, y = rs[0].y - 6 - h - 6;
    const f = Math.max(0, Math.min(1, xpUi.fill)), fl = xpUi.flash > 0 ? xpUi.flash / 1.4 : 0, pulse = 0.5 + 0.5 * Math.sin(gameTime * 18);
    ctx.save();
    if (fl > 0) { ctx.shadowColor = '#ffd34d'; ctx.shadowBlur = 18 * fl * (0.6 + 0.4 * pulse); }
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x0 - 2, y - 2, bw + 4, h + 4);
    ctx.shadowBlur = 0;
    const g = ctx.createLinearGradient(x0, 0, x0 + bw, 0); g.addColorStop(0, '#47d36a'); g.addColorStop(0.7, '#b8e04a'); g.addColorStop(1, '#ffd34d');
    ctx.fillStyle = g; ctx.fillRect(x0, y, bw * f, h);
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(x0, y, bw * f, 3);
    if (f >= 0.999 || fl > 0) { // đầy: vệt sáng quét qua
      const sw = ((gameTime * 1.6) % 1) * (bw + 60) - 30;
      ctx.save(); ctx.beginPath(); ctx.rect(x0, y, bw, h); ctx.clip();
      const sg = ctx.createLinearGradient(x0 + sw - 30, 0, x0 + sw + 30, 0); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.85)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg; ctx.fillRect(x0, y, bw, h); ctx.restore();
    }
    if (fl > 0) { ctx.fillStyle = 'rgba(255,240,170,' + (0.45 * fl * pulse) + ')'; ctx.fillRect(x0, y, bw, h); }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(x0 - 0.5, y - 0.5, bw + 1, h + 1);
    ctx.textAlign = 'left'; ctx.font = 'bold 11px sans-serif'; shadowText('Lv.' + xp.lv, x0 + 4, y - 4, fl > 0 ? '#ffe98a' : '#d6f5b8');
    ctx.textAlign = 'right'; shadowText(Math.floor(xp.xp) + ' / ' + xpNeed(xp.lv) + ' EXP', x0 + bw - 4, y - 4, 'rgba(255,255,255,0.8)');
    if (xpUi.gainT > 0) { ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, xpUi.gainT); shadowText('+' + (Math.round(xpUi.gain * 10) / 10) + ' EXP', x0 + bw / 2, y - 4, '#b8f5c8'); }
    ctx.restore();
  }
  function drawBanner(W, H) {
    if (xpUi.banner <= 0) { return; }
    const t = 2.4 - xpUi.banner, pop = 1 + 0.6 * Math.max(0, 1 - t / 0.25), a = Math.min(1, xpUi.banner / 0.6, t / 0.1 + 0.2);
    ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2, H * 0.27); ctx.scale(pop, pop); ctx.textAlign = 'center';
    ctx.font = 'bold 34px sans-serif'; ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(60,30,0,0.9)';
    ctx.strokeText('LÊN CẤP!  Lv.' + xp.lv, 0, 0); ctx.shadowColor = '#ffb02e'; ctx.shadowBlur = 20; ctx.fillStyle = '#ffe98a'; ctx.fillText('LÊN CẤP!  Lv.' + xp.lv, 0, 0);
    ctx.restore();
  }
  function drawScreenFlash(W, H) {
    if (xpUi.screenFlash <= 0) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = rgba(xpUi.screenFlashC, Math.min(0.35, xpUi.screenFlash * 0.7)); ctx.fillRect(0, 0, W, H); ctx.restore();
  }
  const _drawHud = drawHud;
  window.drawHud = function (W, H) {
    _drawHud(W, H);
    if (deathScreen) return;
    drawScreenFlash(W, H); drawArrows(W, H);
    if (FX_CFG.showExp) { drawXpBar(W, H); drawBanner(W, H); }
  };

  window.GameFeel = { cfg: FX_CFG, rarities: RAR, addXp, xp, beacons, sfx: { warn: sfxWarn, ting: sfxTing, reveal: sfxReveal, level: sfxLevel } };
})();
