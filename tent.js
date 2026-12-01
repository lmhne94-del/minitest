'use strict';
// =====================================================================
// tent.js — Lều gỗ nâng cấp 6 cấp (sprite: assets/tent/tent1..6.webp).
// • Chỉ Lều Cấp 1 bán ở sạp Tạp Hoá. Cấp 2..6 chỉ có bằng cách nâng cấp.
// • Đặt lều: chọn trên thanh nhanh rồi bấm chuột trái. Đập bằng rìu để thu hồi (rơi ra đúng cấp đang có).
// • Đứng gần (hoặc trỏ chuột vào lều) bấm E: mở bảng (Vào trong / Nâng cấp). Bên trong là phòng 9×6 như nhà trong làng
//   (giường, bàn chế tạo, đặt rương / lò thoải mái, đồ đặt trong đó được lưu); bấm E ở cửa dưới để ra. Nội thất đổi theo cấp.
// Nạp SAU survival.js. Chỉnh nguyên liệu ở khối TENT_COST.
// =====================================================================
(function () {
  const T0 = 80, MAXLV = 6;                       // ô lều: 80..85 (cấp 1..6)
  const NAMES = ['Lều Gỗ', 'Lều Gỗ Gia Cố', 'Lều Chỉ Huy', 'Nhà Đá', 'Nhà Đá Hai Tầng', 'Tháp Pháp Sư'];
  // Nguyên liệu để nâng LÊN cấp [index+2]: TENT_COST[0] = cấp 1 → 2 ...
  const TENT_COST = [
    { wood: 20 },                                                          // → cấp 2
    { feather: 4, wool: 6, stick: 6, wood: 20 },                           // → cấp 3
    { stone: 40, iron: 10, wool: 6 },                                      // → cấp 4
    { stone: 60, iron: 20 },                                               // → cấp 5
    { stone: 80, iron: 30, gold: 15, wool: 10, meteorshard: 5 },           // → cấp 6 (cần Mảnh Thiên Thạch)
  ];
  const BUY_PRICE_WOOD = 40;                      // giá lều cấp 1 ở Tạp Hoá (quy ra ngọc lục bảo như mọi món khác)
  const SCALE = 0.36, FOOT = 44;
  const tileOf = (lv) => T0 + lv - 1, lvOf = (t) => t - T0 + 1;
  const isTent = (t) => t >= T0 && t < T0 + MAXLV;
  const itemOf = (lv) => 'tent' + lv;
  const isItem = (id) => typeof id === 'string' && /^tent[1-6]$/.test(id);
  const imgs = [], ready = [];
  for (let i = 1; i <= MAXLV; i++) loadImage('assets/tent/tent' + i + '.webp').then((im) => { imgs[i] = im; });

  // ---- đăng ký vật phẩm / ô / cửa hàng ----
  for (let lv = 1; lv <= MAXLV; lv++) {
    const id = itemOf(lv);
    ITEMS[id] = {
      name: NAMES[lv - 1] + ' (Cấp ' + lv + ')',
      desc: 'Chọn rồi bấm chuột trái để đặt. Đứng gần bấm E để nâng cấp (tối đa cấp ' + MAXLV + '). Đập bằng rìu để thu hồi',
      how: lv === 1 ? 'mua ở sạp Tạp Hoá' : 'nâng cấp từ Lều Cấp ' + (lv - 1),
    };
    TILE_INFO[tileOf(lv)] = { hp: 8 + lv * 3, tool: 'axe', minTier: 0, drop: id, min: 1, max: 1, chip: lv <= 3 ? '#8a5a2b' : lv <= 5 ? '#8a8f98' : '#b46bff' };
    inv[id] = inv[id] || 0;
    PLACEABLE.push(id); HOTBAR.push(id); USABLE.add(id);
  }
  const bt = CREATIVE_TABS.find((t) => t.name === 'Xây dựng'); if (bt) for (let lv = 1; lv <= MAXLV; lv++) bt.ids.push(itemOf(lv));
  MARKET_CATALOG.push(asEmeraldOffer({ give: { item: 'wood', n: BUY_PRICE_WOOD }, get: { item: 'tent1', n: 1 } }));
  MARKET_STALL_GOODS.taphoa.push('tent1');
  delete marketCatalogCache.taphoa;
  if (typeof creativeEntriesCache !== 'undefined') creativeEntriesCache = null;

  // ---- đặt lều (gọi từ placeSelectedAt) ----
  function place(id, tx, ty) {
    const lv = +id.slice(4);
    if (!(inv[id] > 0)) { say('Bạn không có lều'); return; }
    if (layer !== 0) { say('Chỉ dựng lều được trên mặt đất'); return; }
    if ((getTile(tx, ty) !== GRASS && getTile(tx, ty) !== WATER) || chests.some((c) => c.tx === tx && c.ty === ty)) { say('Không đặt được ở đây'); return; }
    changes.set(tx + ',' + ty, tileOf(lv));
    inv[id]--;
    say('Đã dựng ' + NAMES[lv - 1].toLowerCase() + ' (bấm E để nâng cấp)');
  }

  // ---- vẽ ----
  function draw(type, sx, sy) {
    const lv = lvOf(type), im = imgs[lv];
    if (!im) { ctx.fillStyle = '#8a5a2b'; ctx.fillRect(sx + 6, sy + 10, 36, 30); return; }
    const w = im.width * SCALE, h = im.height * SCALE;
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(sx + 24, sy + FOOT - 4, w * 0.42, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(im, Math.round(sx + 24 - w / 2), Math.round(sy + FOOT - h), w, h);
  }
  const _drawIcon = drawIcon;
  window.drawIcon = function (id, x, y, size, tier) {
    if (!isItem(id)) return _drawIcon(id, x, y, size, tier);
    const im = imgs[+id.slice(4)];
    ctx.save(); ctx.translate(x, y); ctx.scale(size / 32, size / 32);
    if (im) { const k = Math.min(30 / im.width, 30 / im.height), iw = im.width * k, ih = im.height * k; ctx.drawImage(im, (32 - iw) / 2, 31 - ih, iw, ih); }
    else { ctx.fillStyle = '#8a5a2b'; ctx.fillRect(4, 10, 24, 16); }
    ctx.restore();
  };

  // ---- bên trong lều (dùng lại phòng nhà tầng 2 của game) ----
  function enterTent(tx, ty) {
    const t = getTile(tx, ty); if (!isTent(t)) return;
    const lv = lvOf(t);
    let ret = { x: (tx + 0.5) * TILE, y: (ty + 1.5) * TILE };
    for (const [dx, dy] of [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1]]) { // chỗ trống gần cửa để quay ra
      if (!isSolid(tx + dx, ty + dy)) { ret = { x: (tx + dx + 0.5) * TILE, y: (ty + dy + 0.5) * TILE }; break; }
    }
    close();
    houseRet = ret;
    const o = { key: 'tent:' + tx + ',' + ty, tent: { tx, ty } };
    houseCur = { obj: o, bedTiles: lv >= 4 ? [{ x: -3, y: -4 }, { x: 3, y: -4 }] : [{ x: -3, y: -4 }], tent: lv };
    layerStore[2] = null;
    switchLayer(2);
    const hs = hstate(o);
    hs.gone.forEach((k) => changes.set(k, GRASS));
    if (hs.saved) {
      hs.saved.changes.forEach((v, k) => changes.set(k, v));
      hs.saved.rodLife.forEach((v, k) => rodLife.set(k, v));
      hs.saved.furnaces.forEach((v, k) => furnaces.set(k, { ...v }));
      hs.saved.storages.forEach((v, k) => storages.set(k, { slots: v.slots.map((x) => (x ? { ...x } : x)) }));
    }
    const c = tileCenter(0, 1); player.x = c.x; player.y = c.y; player.faceX = 0; player.faceY = -1;
    player.invuln = Math.max(player.invuln, 1);
    say('Bạn bước vào ' + NAMES[lv - 1].toLowerCase());
  }
  const THEMES = [ // 0: lều vải/gỗ (cấp 1-3), 1: nhà đá (4-5), 2: tháp pháp sư (6)
    { f1: '#a8794a', f2: '#9c6e40', line: 'rgba(0,0,0,0.15)', door: '#7a5530', mat: '#d9b26f', wall: '#e2d3a6', wallTop: '#8a5a2b', mark: 'rgba(120,90,40,0.28)', brick: false },
    { f1: '#8d8f96', f2: '#81838b', line: 'rgba(0,0,0,0.22)', door: '#5a4a38', mat: '#b9a27a', wall: '#6f7179', wallTop: '#a0a3ad', mark: 'rgba(0,0,0,0.3)', brick: true },
    { f1: '#5a3d86', f2: '#4e3378', line: 'rgba(224,184,74,0.35)', door: '#3b2a5e', mat: '#e0b84a', wall: '#3b2a5e', wallTop: '#e0b84a', mark: 'rgba(224,184,74,0.25)', brick: true },
  ];
  const themeOf = (lv) => THEMES[lv <= 3 ? 0 : lv <= 5 ? 1 : 2];
  const inTent = () => layer === 2 && houseCur && houseCur.tent;
  const _drawGround = drawGround;
  window.drawGround = function (camX, camY, tx0, ty0, tx1, ty1) {
    if (!inTent()) return _drawGround(camX, camY, tx0, ty0, tx1, ty1);
    const th = themeOf(houseCur.tent);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const sx = tx * TILE - camX, sy = ty * TILE - camY;
      const room = tx >= -4 && tx <= 4 && ty >= -4 && ty <= 1, door = tx === 0 && ty === 2;
      if (room || door) {
        ctx.fillStyle = door ? th.door : (tx + ty) % 2 ? th.f1 : th.f2; ctx.fillRect(sx, sy, TILE + 1, TILE + 1);
        ctx.fillStyle = th.line; ctx.fillRect(sx, sy + 23, TILE + 1, 2); if (th.brick) ctx.fillRect(sx + 23, sy, 2, TILE + 1);
        if (door) { ctx.fillStyle = th.mat; ctx.fillRect(sx + 6, sy + 10, TILE - 12, 20); }
      } else { ctx.fillStyle = '#120d09'; ctx.fillRect(sx, sy, TILE + 1, TILE + 1); }
    }
  };
  const _drawHouseTile = drawHouseTile;
  window.drawHouseTile = function (t, tx, ty, sx, sy) {
    if (!inTent()) return _drawHouseTile(t, tx, ty, sx, sy);
    if (t !== HWALL || Math.abs(tx) > 5 || ty < -5 || ty > 3) return;
    const th = themeOf(houseCur.tent);
    ctx.fillStyle = th.wall; ctx.fillRect(sx, sy, TILE, TILE);
    ctx.fillStyle = th.wallTop; ctx.fillRect(sx, sy, TILE, 8);
    ctx.fillStyle = th.mark;
    if (th.brick) { ctx.fillRect(sx, sy + 22, TILE, 2); ctx.fillRect(sx, sy + 36, TILE, 2); ctx.fillRect(sx + 24, sy + 10, 2, 12); ctx.fillRect(sx + 12, sy + 24, 2, 12); ctx.fillRect(sx + 36, sy + 38, 2, 10); }
    else { for (let i = 6; i < TILE; i += 12) ctx.fillRect(sx + i, sy + 8, 3, TILE - 8); } // sọc vải lều
  };

  // ---- bảng nâng cấp (DOM) ----
  let panel = null, cur = null; // cur = { tx, ty }
  const NAME_OF = (k) => (ITEMS[k] ? ITEMS[k].name : k);
  function close() { if (panel) { panel.remove(); panel = null; } cur = null; }
  function upgrade() {
    if (!cur) return;
    const t = getTile(cur.tx, cur.ty); if (!isTent(t)) { close(); return; }
    const lv = lvOf(t); if (lv >= MAXLV) return;
    const cost = TENT_COST[lv - 1];
    if (!Object.entries(cost).every(([k, n]) => (inv[k] || 0) >= n)) { say('Chưa đủ nguyên liệu'); return; }
    Object.entries(cost).forEach(([k, n]) => { inv[k] -= n; });
    changes.set(cur.tx + ',' + cur.ty, tileOf(lv + 1));
    const p = tileCenter(cur.tx, cur.ty);
    burst(p.x, p.y - 10, '#ffd34d', 26, 220); burst(p.x, p.y - 10, '#ffffff', 12, 150);
    floaters.push({ x: p.x, y: p.y - 70, text: 'Nâng cấp! ' + NAMES[lv], life: 2, color: '#ffe98a' });
    if (window.GameFeel) { GameFeel.sfx.level(); GameFeel.addXp(20 * lv); }
    say('Đã nâng cấp lên Cấp ' + (lv + 1) + ': ' + NAMES[lv]);
    render();
  }
  function render() {
    if (!cur) return;
    const t = getTile(cur.tx, cur.ty); if (!isTent(t)) { close(); return; }
    const lv = lvOf(t);
    if (!panel) {
      panel = document.createElement('div'); panel.id = 'tent-panel';
      panel.style.cssText = 'position:fixed;right:24px;top:50%;transform:translateY(-50%);z-index:60;min-width:290px;max-width:360px;padding:14px 16px;background:linear-gradient(#3a2a52,#241a38);border:2px solid #d9a441;border-radius:10px;color:#f5ecd8;font:14px/1.45 sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.6)';
      document.body.appendChild(panel);
    }
    let html = '<div style="display:flex;align-items:center;gap:10px"><canvas id="tent-ic" width="64" height="64" style="width:64px;height:64px"></canvas><div><div style="font-weight:700;font-size:16px;color:#ffe08a">' + NAMES[lv - 1] + '</div><div style="opacity:.8">Cấp ' + lv + ' / ' + MAXLV + '</div></div></div>';
    if (lv >= MAXLV) html += '<div style="margin-top:10px;color:#cfa6ff">Đã đạt cấp tối đa.</div>';
    else {
      const cost = TENT_COST[lv - 1];
      html += '<div style="margin:10px 0 4px">Nâng lên <b>Cấp ' + (lv + 1) + ' — ' + NAMES[lv] + '</b> cần:</div>';
      let ok = true;
      for (const [k, n] of Object.entries(cost)) {
        const have = inv[k] || 0, good = have >= n; ok = ok && good;
        html += '<div style="display:flex;justify-content:space-between;color:' + (good ? '#9be39b' : '#ff8a7a') + '"><span>' + NAME_OF(k) + '</span><span>' + have + ' / ' + n + '</span></div>';
      }
      html += '<button id="tent-up" style="margin-top:12px;width:100%;padding:8px;border-radius:6px;border:1px solid #d9a441;font-weight:700;cursor:' + (ok ? 'pointer' : 'not-allowed') + ';background:' + (ok ? '#d9a441' : '#4a3d5e') + ';color:' + (ok ? '#2a1a05' : '#9a8fb0') + '">Nâng cấp</button>';
    }
    html += '<button id="tent-in" style="margin-top:8px;width:100%;padding:8px;border-radius:6px;border:1px solid #9be39b;font-weight:700;cursor:pointer;background:#2f5a3a;color:#e8ffe8">Vào trong</button>';
    html += '<div style="margin-top:8px;text-align:center;font-size:12px;opacity:.65">E / Esc để đóng</div>';
    panel.innerHTML = html;
    const c = panel.querySelector('#tent-ic'), im = imgs[lv];
    if (c && im) { const g = c.getContext('2d'), k = Math.min(60 / im.width, 60 / im.height); g.drawImage(im, (64 - im.width * k) / 2, 62 - im.height * k, im.width * k, im.height * k); }
    const b = panel.querySelector('#tent-up'); if (b) b.onclick = upgrade;
    const bi = panel.querySelector('#tent-in'); if (bi) bi.onclick = () => { if (cur) enterTent(cur.tx, cur.ty); };
  }
  function open(tx, ty) { close(); cur = { tx, ty }; render(); }

  function pickTent() {
    if (ui || deathScreen || boating || layer !== 0 || window.MENU_OPEN) return null;
    const camX = player.x - canvas.width / 2, camY = player.y - canvas.height / 2;
    const hx = Math.floor((mouse.x + camX) / TILE), hy = Math.floor((mouse.y + camY) / TILE);
    if (isTent(getTile(hx, hy))) { const p = tileCenter(hx, hy); if (Math.hypot(p.x - player.x, p.y - player.y) < 130) return { tx: hx, ty: hy }; }
    if (hoverTarget()) return null;
    let best = null, bd = 115;
    for (let lv = 1; lv <= MAXLV; lv++) for (const o of findTiles(tileOf(lv), 3)) { const p = tileCenter(o.tx, o.ty), d = Math.hypot(p.x - player.x, p.y - player.y); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && panel) { close(); return; }
    if (e.code !== 'KeyE' || e.repeat) return;
    const tg = e.target && e.target.tagName; if (tg === 'INPUT' || tg === 'TEXTAREA') return;
    if (panel) { close(); e.stopImmediatePropagation(); e.preventDefault(); return; }
    const t = pickTent(); if (!t) return;
    open(t.tx, t.ty); e.stopImmediatePropagation(); e.preventDefault();
  }, true);
  setInterval(() => { // đi xa / lều bị phá / mở menu thì tự đóng; số nguyên liệu cập nhật khi đang mở
    if (!panel || !cur) return;
    const p = tileCenter(cur.tx, cur.ty);
    if (window.MENU_OPEN || ui || deathScreen || !isTent(getTile(cur.tx, cur.ty)) || Math.hypot(p.x - player.x, p.y - player.y) > 160) close(); else render();
  }, 500);

  window.Tent = { enter: enterTent, is: isTent, isItem, draw, place, open, cost: TENT_COST, names: NAMES };
})();
