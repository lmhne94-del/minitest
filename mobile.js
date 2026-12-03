'use strict';
/* mobile.js — điều khiển cảm ứng cho điện thoại / máy tính bảng.
   Không sửa logic game: chỉ chuyển cảm ứng thành sự kiện chuột + phím mà game vốn đã xử lý.
   - Chạm / kéo trên màn hình game  = chuột trái (đánh, đặt đồ, kéo thả trong túi, kéo bản đồ)
   - Joystick trái                  = W A S D
   - Nút phải                       = Space (đánh), E, Shift (chạy), Z X C V (phép)
   - Nút ☰                          = B M H T R K, 🖐 (chuột phải: nhổ cây / lấp đất), toàn màn hình, tạm dừng */
(function () {
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  let built = false;
  if (coarse || navigator.maxTouchPoints > 0) build();
  else window.addEventListener('touchstart', build, { once: true, passive: true });

  function build() {
    if (built) return; built = true;
    document.documentElement.classList.add('touch');
    const canvas = document.getElementById('game');

    // ---------- phím ảo ----------
    const down = new Set();
    function key(type, code) {
      const e = new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true });
      if (code !== 'Escape') e.__mc = true; // bỏ qua bảng đổi phím của menu.js
      document.body.dispatchEvent(e); // gửi vào body (như phím thật) để menu.js bắt Esc ở pha capture TRƯỚC game
    }
    function press(code) { if (!down.has(code)) { down.add(code); key('keydown', code); } }
    function release(code) { if (down.has(code)) { down.delete(code); key('keyup', code); } }
    function tap(code) { key('keydown', code); key('keyup', code); }

    // ---------- chạm màn hình game -> chuột ----------
    let canvasTouch = null;
    function onMinimap(t) {
      try {
        if (window.MENU_OPEN || ui || deathScreen) return false;
        const W = canvas.width;
        if (!mmActive(W)) return false;
        const g = mmGeom(W);
        const z = window.MC_Z || 1; return Math.hypot(t.clientX * z - g.cx, t.clientY * z - g.cy) <= g.r;
      } catch (err) { return false; }
    }
    function mouseEv(type, t, button) {
      canvas.dispatchEvent(new MouseEvent(type, { clientX: t.clientX, clientY: t.clientY, button, buttons: type === 'mouseup' ? 0 : 1 << button, bubbles: true, cancelable: true }));
    }
    function findTouch(list, id) { for (const t of list) if (t.identifier === id) return t; return null; }
    canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (canvasTouch !== null) return;
      const t = e.changedTouches[0];
      if (onMinimap(t)) { tap('KeyM'); return; } // chạm vào mini map = mở bản đồ lớn
      canvasTouch = { id: t.identifier, button: 0 };
      mouseEv('mousemove', t, 0);
      mouseEv('mousedown', t, canvasTouch.button);
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      if (!canvasTouch) return;
      const t = findTouch(e.changedTouches, canvasTouch.id);
      if (t) mouseEv('mousemove', t, 0);
    }, { passive: false });
    function endCanvas(e) {
      e.preventDefault();
      if (!canvasTouch) return;
      const t = findTouch(e.changedTouches, canvasTouch.id);
      if (!t) return;
      mouseEv('mouseup', t, canvasTouch.button);
      canvasTouch = null;
    }
    canvas.addEventListener('touchend', endCanvas, { passive: false });
    canvas.addEventListener('touchcancel', endCanvas, { passive: false });

    // ---------- giao diện ----------
    const root = document.createElement('div');
    root.id = 'mob';
    root.innerHTML = `
      <div id="mob-rot"><div>📱↻<br>Xoay ngang thiết bị để chơi<br><small>Rotate your device to landscape</small></div></div>
      <div class="mob-play">
        <div id="mob-aim"></div>
        <canvas id="mob-aimfx"></canvas>
        <div id="mob-cancel">✕<small>Hủy</small></div>
        <div id="mob-joy" data-tid="joy"><img id="mob-knob" src="assets/mobile/joy_knob.webp" alt="" draggable="false"></div>
        <div id="mob-spells">
          <button data-spell="KeyZ" data-tid="spell-z">Z</button><button data-spell="KeyX" data-tid="spell-x">X</button><button data-spell="KeyC" data-tid="spell-c">C</button><button data-spell="KeyV" data-tid="spell-v">V</button>
        </div>
        <button id="mob-run" class="tog" data-tid="run">Chạy</button>
        <button id="mob-e" class="img" data-tap="KeyE" data-tid="use"><img src="assets/mobile/btn_use.webp" alt="E" draggable="false"></button>
        <button id="mob-atk" class="img" data-tid="atk"><img id="mob-atk-img" src="assets/mobile/atk_hand.webp" alt="⚔" draggable="false"></button>
        <div id="mob-menu">
          <button data-tap="KeyB" data-tid="bag">🎒</button><button data-tap="KeyH" data-tid="dig">⛏</button>
          <button id="mob-book" data-tap="KeyK" data-tid="book">📖</button><button id="mob-fs" data-tid="fs">⛶</button><button id="mob-cheat" data-tid="cheat">✨</button>
          <button id="mob-pause" class="img" data-tap="Escape" data-tid="pause"><img src="assets/mobile/btn_menu.webp" alt="⏸" draggable="false"></button>
        </div>
      </div>
      <div id="mob-editbar">
        <div class="t">🎛 Điều chỉnh giao diện<small>Kéo từng nút tới vị trí bạn muốn</small></div>
        <div class="b"><button data-ed="reset">Mặc định</button><button data-ed="cancel">Hủy</button><button data-ed="save" class="ok">Lưu</button></div>
      </div>
      <div class="mob-panel">
        <button id="mob-close" data-tap="Escape">✕</button>
        <div id="mob-zoom"><button id="mob-zin">＋</button><button id="mob-zout">－</button></div>
      </div>`;
    document.body.appendChild(root);
    if (window.MC_applyTouch) window.MC_applyTouch(); // áp dụng tuỳ chỉnh cảm ứng đã lưu trong Cài đặt
    const $ = (s) => root.querySelector(s);

    // nút giữ / nút bấm
    root.querySelectorAll('[data-hold]').forEach((b) => {
      const c = b.dataset.hold;
      b.addEventListener('touchstart', (e) => { e.preventDefault(); b.classList.add('on'); press(c); }, { passive: false });
      const up = (e) => { e.preventDefault(); b.classList.remove('on'); release(c); };
      b.addEventListener('touchend', up, { passive: false });
      b.addEventListener('touchcancel', up, { passive: false });
    });
    root.querySelectorAll('[data-tap]').forEach((b) => {
      b.addEventListener('touchstart', (e) => { e.preventDefault(); b.classList.add('on'); tap(b.dataset.tap); }, { passive: false });
      const up = (e) => { e.preventDefault(); b.classList.remove('on'); };
      b.addEventListener('touchend', up, { passive: false });
      b.addEventListener('touchcancel', up, { passive: false });
    });
    // ⚔: cầm món đặt được (block, bàn, hạt giống...) = ĐẶT vào ô trước mặt; còn lại = đánh / chặt / đào ô trước mặt (giữ để lặp)
    const atkBtn = $('#mob-atk');
    let atkSpace = false;
    function placeableHeld() {
      try {
        const id = slotList()[hotbarSel];
        return PLACEABLE.includes(id) || (typeof id === 'string' && id.startsWith('seed_')) || id === 'treeseed';
      } catch (e) { return false; }
    }
    function facingScreen() {
      const f = facingTile();
      const camX = Math.floor(player.x - canvas.width / 2), camY = Math.floor(player.y - canvas.height / 2);
      return { x: f.tx * TILE - camX, y: f.ty * TILE - camY };
    }
    function placeAtFacing() {
      try {
        const z = window.MC_Z || 1, p = facingScreen(), t = { clientX: (p.x + TILE / 2) / z, clientY: (p.y + TILE / 2) / z };
        mouseEv('mousemove', t, 0); mouseEv('mousedown', t, 0); mouseEv('mouseup', t, 0);
      } catch (e) { /* bỏ qua */ }
    }
    atkBtn.addEventListener('touchstart', (e) => {
      e.preventDefault(); atkBtn.classList.add('on');
      if (placeableHeld()) placeAtFacing(); else { atkSpace = true; press('Space'); }
    }, { passive: false });
    const atkUp = (e) => { e.preventDefault(); atkBtn.classList.remove('on'); if (atkSpace) { atkSpace = false; release('Space'); } };
    atkBtn.addEventListener('touchend', atkUp, { passive: false });
    atkBtn.addEventListener('touchcancel', atkUp, { passive: false });

    // khung vàng báo ô sẽ bị tác động (ô trước mặt) khi đang cầm món đặt được hoặc dụng cụ
    const aim = $('#mob-aim');
    function updateAim() {
      let show = false;
      try {
        if (last.startsWith('play') && (placeableHeld() || heldTool())) {
          const p = facingScreen();
          const z = window.MC_Z || 1; aim.style.width = aim.style.height = (TILE / z) + 'px';
          aim.style.transform = `translate(${p.x / z}px,${p.y / z}px)`;
          show = true;
        }
      } catch (e) { /* chưa tải */ }
      aim.style.display = show ? 'block' : 'none';
    }
    setInterval(updateAim, 50);

    // ---------- Nút phép: chạm = tự ngắm, giữ + kéo = ngắm tay (hướng + khoảng cách), thả = tung chiêu ----------
    // Kéo ngón tay tới nút ✕ Hủy rồi thả để huỷ. Phép quanh người (hồi máu, khiên...) tung ngay khi chạm.
    const fx = $('#mob-aimfx'), fctx = fx.getContext('2d'), cancelEl = $('#mob-cancel');
    const AIM_KEYWORDS = /chuột|trỏ|hướng|trước mặt|phía trước/i;
    const DRAG_FULL = 90;   // kéo bao nhiêu px (CSS) thì đạt tầm tối đa
    const TAP_SLOP = 14;    // kéo ít hơn mức này = coi như chạm (tự ngắm)
    const DEFAULT_RANGE_TILES = 6;
    let aiming = null;      // { code, btn, id, sx, sy, dx, dy, range, dragged, cancel }

    function activeSkill(code) { // phép đang gắn với phím Z/X/C/V theo hệ đang bật
      try {
        const k = code.slice(3);
        let el = null;
        if (window.FireMagic && FireMagic.mode) el = 'fire';
        else if (window.IceMagic && IceMagic.mode) el = 'ice';
        else if (window.ArcaneMagic && ArcaneMagic.mode) el = 'arcane';
        else if (window.ExtraMagic && ExtraMagic.mode) el = ExtraMagic.el;
        return WITCH.skills.find((sk) => sk.key === k && (el ? sk.el === el : !sk.el)) || null;
      } catch (e) { return null; }
    }
    const needsAim = (sk) => !!sk && AIM_KEYWORDS.test(sk.desc || '');
    function rangePx(sk) {
      const r = sk && sk.range;
      if (!r) return DEFAULT_RANGE_TILES * TILE;
      return r >= 60 ? r : r * TILE; // hệ Lửa / Băng ghi tầm bằng pixel, các hệ khác bằng ô
    }
    const camXY = () => ({ x: Math.floor(player.x - canvas.width / 2), y: Math.floor(player.y - canvas.height / 2) });

    function nearestFoe(maxD) {
      let best = null, bd = maxD;
      const test = (m) => { if (!m || m.dead) return; const d = Math.hypot(m.x - player.x, m.y - player.y); if (d < bd) { bd = d; best = m; } };
      try { zombies.forEach(test); } catch (e) { /* chưa có */ }
      try { spiders.forEach(test); } catch (e) { /* chưa có */ }
      return best;
    }
    // Điểm mặt đất (toạ độ thế giới) mà phép sẽ nhắm tới
    function aimTarget(a) {
      if (a.dragged) {
        const len = Math.hypot(a.dx, a.dy) || 1, k = Math.min(1, len / DRAG_FULL) * a.range;
        return { x: player.x + a.dx / len * k, y: player.y + a.dy / len * k };
      }
      const foe = nearestFoe(a.range * 1.1);
      if (foe) return { x: foe.x, y: foe.y };
      const fxd = player.faceX || 0, fyd = player.faceY || (fxd ? 0 : 1);
      return { x: player.x + fxd * a.range * 0.6, y: player.y + fyd * a.range * 0.6 };
    }
    function pointMouseAt(t) { // đặt con trỏ sao cho aim() của các hệ phép trả về đúng điểm t
      const c = camXY();
      mouse.x = t.x - c.x; mouse.y = t.y - c.y - ARROW_H;
    }
    function overCancel(t) {
      const r = cancelEl.getBoundingClientRect();
      return t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom;
    }
    function drawAim() {
      const W = innerWidth, H = innerHeight, dpr = devicePixelRatio || 1;
      if (fx.width !== Math.round(W * dpr) || fx.height !== Math.round(H * dpr)) { fx.width = Math.round(W * dpr); fx.height = Math.round(H * dpr); }
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fctx.clearRect(0, 0, W, H);
      if (!aiming) return;
      let t;
      try { t = aimTarget(aiming); pointMouseAt(t); } catch (e) { return; }
      const z = window.MC_Z || 1, c = camXY();
      const px = (player.x - c.x) / z, py = (player.y - c.y) / z;
      const tx = (t.x - c.x) / z, ty = (t.y - c.y) / z, R = aiming.range / z;
      const col = aiming.cancel ? '255,90,90' : '255,211,77';
      // vòng tầm đánh
      fctx.lineWidth = 2; fctx.setLineDash([8, 6]);
      fctx.strokeStyle = 'rgba(' + col + ',.55)'; fctx.fillStyle = 'rgba(' + col + ',.07)';
      fctx.beginPath(); fctx.arc(px, py, R, 0, Math.PI * 2); fctx.fill(); fctx.stroke();
      // đường ngắm + điểm rơi
      fctx.setLineDash([]); fctx.lineWidth = 4; fctx.strokeStyle = 'rgba(' + col + ',.85)';
      fctx.beginPath(); fctx.moveTo(px, py); fctx.lineTo(tx, ty); fctx.stroke();
      fctx.fillStyle = 'rgba(' + col + ',.3)';
      fctx.beginPath(); fctx.arc(tx, ty, Math.max(12, TILE * 0.6 / z), 0, Math.PI * 2); fctx.fill(); fctx.stroke();
    }
    function aimLoop() { drawAim(); if (aiming) requestAnimationFrame(aimLoop); }

    function spellDown(b, e) {
      e.preventDefault();
      if (aiming) return;
      const code = b.dataset.spell, t = e.changedTouches[0], sk = activeSkill(code);
      b.classList.add('on');
      if (!needsAim(sk)) { tap(code); return; } // phép quanh người / tự ngắm: tung ngay
      aiming = { code, btn: b, id: t.identifier, sx: t.clientX, sy: t.clientY, dx: 0, dy: 0, range: rangePx(sk), dragged: false, cancel: false };
      root.classList.add('aiming');
      requestAnimationFrame(aimLoop);
    }
    function spellMove(e) {
      if (!aiming) return;
      const t = findTouch(e.changedTouches, aiming.id); if (!t) return;
      e.preventDefault();
      aiming.dx = t.clientX - aiming.sx; aiming.dy = t.clientY - aiming.sy;
      if (Math.hypot(aiming.dx, aiming.dy) > TAP_SLOP) aiming.dragged = true;
      aiming.cancel = overCancel(t);
      cancelEl.classList.toggle('hot', aiming.cancel);
    }
    function spellUp(e) {
      const a = aiming; if (!a) return;
      const t = findTouch(e.changedTouches, a.id); if (!t) return;
      e.preventDefault();
      aiming = null;
      a.btn.classList.remove('on'); root.classList.remove('aiming'); cancelEl.classList.remove('hot');
      drawAim(); // xoá hình ngắm
      if (a.cancel || e.type === 'touchcancel') return;
      try { pointMouseAt(aimTarget(a)); } catch (err) { /* bỏ qua */ }
      tap(a.code);
    }
    root.querySelectorAll('[data-spell]').forEach((b) => {
      b.addEventListener('touchstart', (e) => spellDown(b, e), { passive: false });
      b.addEventListener('touchend', (e) => { if (!aiming) b.classList.remove('on'); }, { passive: false });
    });
    addEventListener('touchmove', spellMove, { passive: false });
    addEventListener('touchend', spellUp, { passive: false });
    addEventListener('touchcancel', spellUp, { passive: false });

    // nút bật / tắt
    function bindToggle(el, fn) {
      el.addEventListener('touchstart', (e) => { e.preventDefault(); fn(); }, { passive: false });
      el.addEventListener('click', (e) => { e.preventDefault(); });
    }
    let running = false;
    bindToggle($('#mob-run'), () => { running = !running; $('#mob-run').classList.toggle('on', running); running ? press('ShiftLeft') : release('ShiftLeft'); });
    const fsOK = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
    if (!fsOK) $('#mob-fs').style.display = 'none';
    bindToggle($('#mob-fs'), () => {
      try {
        if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen).call(document.documentElement);
      } catch (err) { /* bỏ qua */ }
    });
    // ✨ = cheat mở khoá FULL hệ + FULL chiêu (chạy lệnh /skills của cheat.js). Không muốn nút này: xoá dòng chứa mob-cheat.
    bindToggle($('#mob-cheat'), () => {
      try {
        const msg = window.CHEAT_RUN ? CHEAT_RUN('/skills all') : 'Chưa tải cheat.js';
        if (typeof say === 'function') say(msg);
      } catch (err) { /* bỏ qua */ }
    });
    bindToggle($('#mob-zin'), () => { try { mapZoom(1); } catch (e) { /* bỏ qua */ } });
    bindToggle($('#mob-zout'), () => { try { mapZoom(-1); } catch (e) { /* bỏ qua */ } });

    // ---------- joystick ----------
    const joy = $('#mob-joy'), knob = $('#mob-knob');
    let joyId = null;
    const DIRS = { KeyW: false, KeyA: false, KeyS: false, KeyD: false };
    function setDirs(w, a, s, d) {
      const want = { KeyW: w, KeyA: a, KeyS: s, KeyD: d };
      for (const k in want) { if (want[k]) press(k); else release(k); }
    }
    function joyMove(t) {
      const r = joy.getBoundingClientRect();
      const R = r.width / 2, cx = r.left + R, cy = r.top + R;
      let dx = t.clientX - cx, dy = t.clientY - cy;
      const len = Math.hypot(dx, dy), max = R * 0.62;
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      const th = R * 0.2;
      setDirs(dy < -th, dx < -th, dy > th, dx > th);
    }
    function joyEnd() {
      joyId = null; knob.style.transform = '';
      setDirs(false, false, false, false);
    }
    joy.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (joyId !== null) return;
      const t = e.changedTouches[0]; joyId = t.identifier; joyMove(t);
    }, { passive: false });
    joy.addEventListener('touchmove', (e) => {
      e.preventDefault();
      const t = findTouch(e.changedTouches, joyId); if (t) joyMove(t);
    }, { passive: false });
    const joyUp = (e) => { e.preventDefault(); if (findTouch(e.changedTouches, joyId)) joyEnd(); };
    joy.addEventListener('touchend', joyUp, { passive: false });
    joy.addEventListener('touchcancel', joyUp, { passive: false });

    // ---------- chặn cuộn / thu phóng của trình duyệt ----------
    document.addEventListener('touchmove', (e) => { if (e.target === canvas || root.contains(e.target)) e.preventDefault(); }, { passive: false });
    ['gesturestart', 'gesturechange', 'dblclick'].forEach((n) => document.addEventListener(n, (e) => e.preventDefault()));

    // ---------- hiện / ẩn theo trạng thái game ----------
    // icon nút tấn công đổi theo dụng cụ đang cầm (không cầm gì = tay không)
    const atkImg = $('#mob-atk-img');
    const ATK_ICON = { sword: 'atk_sword', axe: 'atk_axe', pickaxe: 'atk_pick', hoe: 'atk_pick' };
    let atkKey = 'atk_hand';
    function updateAtk() {
      let k = null;
      try { k = heldTool(); } catch (e) { /* chưa tải */ }
      const want = (k && ATK_ICON[k]) || 'atk_hand';
      if (want !== atkKey) { atkKey = want; atkImg.src = 'assets/mobile/' + want + '.webp'; }
    }

    // ---------- Điều chỉnh giao diện: kéo từng nút tới vị trí tuỳ ý (mở từ Cài đặt → Cảm ứng) ----------
    const tEls = () => Array.from(root.querySelectorAll('[data-tid]')), tIds = () => tEls().map((e) => e.dataset.tid); // mỗi nút là một món kéo riêng
    let edit = null; // { cur: {id:[dx,dy]}, backup, drag }
    const dragEl = (id) => root.querySelector('[data-tid="' + id + '"]');
    function moveEl(id, dx, dy) { // dịch bằng thuộc tính `translate` (không đụng transform của nút), giữ nút trong màn hình
      const el = dragEl(id); if (!el) return [0, 0];
      el.style.translate = dx + 'px ' + dy + 'px';
      const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight;
      let fx = 0, fy = 0;
      if (r.left < 0) fx = -r.left; else if (r.right > W) fx = W - r.right;
      if (r.top < 0) fy = -r.top; else if (r.bottom > H) fy = H - r.bottom;
      if (fx || fy) { dx += fx; dy += fy; el.style.translate = dx + 'px ' + dy + 'px'; }
      return [dx, dy];
    }
    function editBegin() {
      if (edit) return;
      const pos = (window.MC_SET && MC_SET.tPos) || {}, cur = {};
      tIds().forEach((id) => { const p = pos[id]; cur[id] = p ? [p[0] * innerWidth, p[1] * innerHeight] : [0, 0]; });
      edit = { cur, backup: JSON.parse(JSON.stringify(pos)), drag: null };
      root.dataset.edit = '1'; root.className = 'play book'; // hiện đủ mọi nút để kéo
      tEls().forEach((e) => e.setAttribute('data-drag', e.dataset.tid));
    }
    function editEnd(save) {
      if (!edit) return;
      if (window.MC_SET) {
        if (save) { const o = {}; tIds().forEach((id) => { const c = edit.cur[id]; if (c[0] || c[1]) o[id] = [c[0] / innerWidth, c[1] / innerHeight]; }); MC_SET.tPos = o; if (window.MC_saveSet) MC_saveSet(); }
        else MC_SET.tPos = edit.backup;
      }
      tEls().forEach((e) => e.removeAttribute('data-drag'));
      edit = null; delete root.dataset.edit; last = ''; // gameState() sẽ đặt lại class ở lần quét kế tiếp
      if (window.MC_applyTouch) window.MC_applyTouch();
    }
    window.MC_editLayout = editBegin;
    root.addEventListener('touchstart', editDown, { capture: true, passive: false });
    root.addEventListener('mousedown', editDown, true);
    function editDown(e) {
      if (!edit) return;
      if (e.target.closest('#mob-editbar')) return;
      e.preventDefault(); e.stopPropagation();
      const el = e.target.closest('[data-drag]'); if (!el || edit.drag) return;
      const t = e.touches ? e.touches[0] : e, id = el.dataset.drag;
      edit.drag = { id, sx: t.clientX, sy: t.clientY, ox: edit.cur[id][0], oy: edit.cur[id][1], tid: e.touches ? t.identifier : 'mouse' };
      el.classList.add('dragging');
    }
    function editMove(e) {
      if (!edit || !edit.drag) return;
      const d = edit.drag; let t = e;
      if (e.touches) { t = Array.from(e.touches).find((x) => x.identifier === d.tid); if (!t) return; }
      e.preventDefault();
      edit.cur[d.id] = moveEl(d.id, d.ox + t.clientX - d.sx, d.oy + t.clientY - d.sy);
    }
    function editUp(e) {
      if (!edit || !edit.drag) return;
      if (e.changedTouches && !Array.from(e.changedTouches).some((x) => x.identifier === edit.drag.tid)) return;
      dragEl(edit.drag.id).classList.remove('dragging'); edit.drag = null;
    }
    addEventListener('touchmove', editMove, { passive: false }); addEventListener('mousemove', editMove);
    addEventListener('touchend', editUp); addEventListener('touchcancel', editUp); addEventListener('mouseup', editUp);
    root.querySelector('#mob-editbar').addEventListener('click', (e) => {
      const b = e.target.closest('[data-ed]'); if (!b || !edit) return;
      if (b.dataset.ed === 'reset') tIds().forEach((id) => { edit.cur[id] = [0, 0]; dragEl(id).style.translate = ''; });
      else editEnd(b.dataset.ed === 'save');
    });
    window.addEventListener('resize', () => { if (window.MC_applyTouch && !edit) window.MC_applyTouch(); });
    let last = '';
    function gameState() {
      if (window.MENU_OPEN) return 'menu';
      let dead = false, panel = null, book = false;
      try { dead = !!deathScreen; } catch (e) { /* chưa tải */ }
      try { panel = ui; } catch (e) { /* chưa tải */ }
      try { book = !!(witchSt && witchSt.book); } catch (e) { /* chưa có */ }
      if (dead) return 'dead';
      if (panel) return panel === 'map' ? 'map' : 'panel';
      return book ? 'play book' : 'play';
    }
    setInterval(() => {
      updateAtk();
      if (edit) return;
      const s = gameState();
      if (s === last) return;
      last = s;
      root.className = s;
      if (!s.startsWith('play')) { // rời chế độ chơi: nhả hết phím đang giữ
        joyEnd(); running = false; $('#mob-run').classList.remove('on');
        if (aiming) { aiming.btn.classList.remove('on'); aiming = null; root.classList.remove('aiming'); drawAim(); }
        for (const c of Array.from(down)) release(c);
      }
    }, 120);
    window.addEventListener('blur', () => { joyEnd(); for (const c of Array.from(down)) release(c); });
  }
})();
