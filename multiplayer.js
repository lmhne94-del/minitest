'use strict';
// Co-op cơ bản qua WebRTC (P2P): không cần máy chủ, chỉ cần trình duyệt.
// Host tạo phòng -> nhận mã 5 ký tự; khách nhập mã để vào. Đồng bộ: seed thế giới, ô đã sửa (changes),
// vị trí/hướng người chơi, giờ trong ngày. KHÔNG đồng bộ: quái, vật rơi, rương, nông trại (mỗi máy tự chạy).
// Tín hiệu kết nối dùng PeerJS cloud miễn phí (chỉ để bắt tay lúc đầu, sau đó dữ liệu đi thẳng giữa 2 máy).
(function () {
  const PEER_CDN = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  const ID_PREFIX = 'mcraft-coop-';
  const SEND_HZ = 10;          // số lần gửi vị trí mỗi giây
  const TIME_SYNC_S = 2;       // host gửi giờ trong ngày mỗi 4 giây
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // bỏ ký tự dễ nhầm (0/O, 1/I)

  let peer = null;
  let role = null;             // 'host' | 'guest' | null
  const conns = new Map();     // peerId -> DataConnection (host: nhiều khách; guest: chỉ host)
  const remotes = new Map();   // peerId -> { name, x, y, tx, ty, faceX, faceY, moving, running, layer, animTime }
  let applyingRemote = false;  // đang áp ô sửa từ xa -> không phát lại
  let cheatsOn = false;        // host bật khi tạo phòng; khi co-op chỉ HOST mới dùng được lệnh (cheat.js hỏi Coop.canCheat)
  let myName = 'Người chơi';
  let sendAcc = 0, timeAcc = 0, mobAcc = 0;

  // ---------- Móc vào game ----------
  // 1) Bắt mọi thay đổi bảng `changes` của mặt đất (changes bị gán lại khi đổi tầng nên vá Map.prototype)
  const origSet = Map.prototype.set, origDel = Map.prototype.delete;
  const mapName = (m) => (m === changes ? 'changes' : m === damage ? 'damage' : null);
  Map.prototype.set = function (k, v) {
    const r = origSet.call(this, k, v);
    if (role && !applyingRemote && layer === 0) { const n = mapName(this); if (n) broadcast({ t: 'edit', m: n, k, v }); }
    return r;
  };
  Map.prototype.delete = function (k) {
    const had = origDel.call(this, k);
    if (had && role && !applyingRemote && layer === 0) { const n = mapName(this); if (n) broadcast({ t: 'edit', m: n, k }); }
    return had;
  };

  // Không tạm dừng khi cửa sổ mất focus lúc đang co-op (nếu không máy bên kia đứng hình)
  let blurVal = !!window.MC_BLURRED;
  Object.defineProperty(window, 'MC_BLURRED', { configurable: true, get() { return role ? false : blurVal; }, set(v) { blurVal = v; } });

  // Hit của khách gửi lên host (host quyết định máu quái); id quái gán lười trên host
  let idCounter = 0;
  const rid = (o) => o._id || (o._id = ++idCounter);
  const origHitZ = hitZombie;
  hitZombie = function (z, dmg, from = null) {
    origHitZ(z, dmg, from);
    if (role === 'guest' && z._rid && !from) send({ t: 'hitz', id: z._rid, dmg });
  };
  const origAttackA = attackAnimal;
  attackAnimal = function (a, arrowDmg) {
    const hp0 = a.hp;
    origAttackA(a, arrowDmg);
    if (role === 'guest' && a._rid && hp0 - a.hp > 0) send({ t: 'hita', id: a._rid, d: hp0 - a.hp });
  };

  // Vật phẩm rơi: mọi đồ rơi ở mặt đất được gắn id và gửi cho người kia; ai nhặt trước thì báo xoá ở máy còn lại
  const dropTag = Math.random().toString(36).slice(2, 6);
  let dropCnt = 0;
  const packDrop = (d) => ({ _did: d._did, kind: d.kind, id: d.id, n: d.n, tier: d.tier, dur: d.dur, x: d.x, y: d.y, layer: d.layer, age: d.age, delay: d.delay, vx: d.vx, vy: d.vy, thrown: d.thrown });
  function tagNewDrops() {
    for (const d of itemDrops) {
      if (d._did || d.layer !== 0) continue;
      d._did = dropTag + (++dropCnt);
      broadcast({ t: 'drop', d: packDrop(d) });
    }
  }
  const origUpdateDrops = updateDrops;
  updateDrops = function (dt) {
    if (!role) return origUpdateDrops(dt);
    tagNewDrops();
    const before = itemDrops.filter((d) => d._did);
    origUpdateDrops(dt);
    const now = new Set(itemDrops);
    for (const d of before) if (!now.has(d)) broadcast({ t: 'pick', id: d._did }); // đã nhặt (hoặc hết hạn)
  };

  // Khách: quái / thú trên mặt đất là bản sao từ snapshot của host, không tự chạy AI
  const mobsFresh = () => role === 'guest' && layer === 0 && performance.now() - lastMobs < 1500;
  let lastMobs = 0;
  const origUpdateZ = updateZombies, origUpdateA = updateAnimals;
  const smooth = (o, dt) => { const k = Math.min(1, dt * 10); o.x += (o.tx - o.x) * k; o.y += (o.ty - o.y) * k; };
  updateZombies = function (dt) {
    if (!mobsFresh()) return origUpdateZ(dt);
    for (const z of zombies) {
      if (!z._rid) continue;
      smooth(z, dt); z.t += dt;
      if (z.dead) z.deadT += dt;
      z._cd = (z._cd || 0) - dt;
      // zombie của host chỉ đuổi host: khách tự nhận sát thương khi đứng sát
      if (!z.dead && z._cd <= 0 && player.hp > 0 && Math.hypot(z.x - player.x, z.y - player.y) < 36) { z._cd = 1.2; hurt(ZTYPES[z.type].dmg); }
    }
  };
  updateAnimals = function (dt) {
    if (!mobsFresh()) return origUpdateA(dt);
    for (const a of animals) if (a._rid) { smooth(a, dt); a.animT += dt; }
  };

  function mobSnapshot() {
    const zs = [], as = [];
    for (const z of zombies) {
      if (z.boss || z.plant || z.final || z.mine || z.volc || z.guard) continue;
      zs.push([rid(z), z.type, Math.round(z.x), Math.round(z.y), z.hp, z.maxHp, z.face, z.dead ? 1 : 0, z.deadT, z.hurtT, z.moving ? 1 : 0, z.running ? 1 : 0, z.aggro ? 1 : 0]);
    }
    for (const a of animals) {
      if (a.tame) continue;
      as.push([rid(a), a.kind, Math.round(a.x), Math.round(a.y), a.hp, a.dir, a.state, a.baby || 0]);
    }
    return { t: 'mobs', z: zs, a: as };
  }

  function applyMobs(msg) {
    if (layer !== 0) return;
    lastMobs = performance.now();
    const seenZ = new Set(), seenA = new Set();
    const curZ = new Map(zombies.filter((z) => z._rid).map((z) => [z._rid, z]));
    for (const [id, type, x, y, hp, mh, face, dead, deadT, hurtT, mv, run, ag] of msg.z) {
      seenZ.add(id);
      let z = curZ.get(id);
      if (!z) { z = createZombie(type, x, y); z._rid = id; z.noDrop = true; }
      Object.assign(z, { tx: x, ty: y, hp, maxHp: mh, face, dead: !!dead, hurtT, moving: !!mv, running: !!run, aggro: !!ag });
      if (dead && !z.deadT) z.deadT = deadT;
    }
    for (let i = zombies.length - 1; i >= 0; i--) if (zombies[i]._rid && !seenZ.has(zombies[i]._rid)) zombies.splice(i, 1);
    const curA = new Map(animals.filter((a) => a._rid).map((a) => [a._rid, a]));
    for (const [id, kind, x, y, hp, dir, state, baby] of msg.a) {
      seenA.add(id);
      let a = curA.get(id);
      if (!a) { a = makeAnimal(kind, x, y, {}); a._rid = id; animals.push(a); }
      Object.assign(a, { tx: x, ty: y, hp, dir, state, baby });
    }
    for (let i = animals.length - 1; i >= 0; i--) if (animals[i]._rid && !seenA.has(animals[i]._rid)) animals.splice(i, 1);
  }

  // 2) Vẽ người chơi khác: mượn drawPlayer gốc bằng cách hoán đổi tạm trạng thái `player`
  const origDrawPlayer = drawPlayer;
  drawPlayer = function (camX, camY) {
    origDrawPlayer(camX, camY);
    if (!role) return;
    const keys = ['x', 'y', 'faceX', 'faceY', 'moving', 'running', 'animTime', 'invuln'];
    const mine = {}; keys.forEach((k) => { mine[k] = player[k]; });
    const myAtk = attackAnim, mySwing = swingTool, myBoat = boating, myHoe = hoeSwing;
    for (const r of remotes.values()) {
      if (r.layer !== layer) continue;
      const sx = r.x - camX, sy = r.y - camY;
      if (sx < -80 || sy < -80 || sx > canvas.width + 80 || sy > canvas.height + 80) continue;
      attackAnim = r.atk > 0 ? r.atk : 0; swingTool = r.sw || null; boating = false; hoeSwing = null; // đòn đánh là của người kia, không phải của mình
      Object.assign(player, { x: r.x, y: r.y, faceX: r.faceX, faceY: r.faceY, moving: r.moving, running: r.running, animTime: r.animTime, invuln: 0 });
      try { origDrawPlayer(camX, camY); } catch (e) { /* bỏ qua lỗi vẽ */ }
      drawName(sx, sy, r.name);
    }
    Object.assign(player, mine);
    attackAnim = myAtk; swingTool = mySwing; boating = myBoat; hoeSwing = myHoe;
  };

  function drawName(sx, sy, name) {
    ctx.save();
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.fillStyle = '#9fe870';
    ctx.strokeText(name, sx, sy - 62); ctx.fillText(name, sx, sy - 62);
    ctx.restore();
  }

  // 3) Cập nhật nội suy + gửi vị trí mỗi khung hình (bọc update gốc)
  const origUpdate = update;
  update = function (dt) {
    origUpdate(dt);
    if (!role) return;
    for (const r of remotes.values()) {
      const k = Math.min(1, dt * 12); // trượt mượt tới vị trí mới nhất
      r.x += (r.tx - r.x) * k; r.y += (r.ty - r.y) * k;
      if (r.moving) r.animTime += dt;
      if (r.atk > 0) r.atk -= dt;
    }
    sendAcc += dt; timeAcc += dt;
    if (sendAcc >= 1 / SEND_HZ) {
      sendAcc = 0;
      broadcast({ t: 'pos', x: Math.round(player.x), y: Math.round(player.y), fx: player.faceX, fy: player.faceY, m: player.moving ? 1 : 0, r: player.running ? 1 : 0, l: layer, n: myName, a: attackAnim > 0 ? 1 : 0, sw: attackAnim > 0 ? swingTool : null });
    }
    mobAcc += dt;
    if (role === 'host' && layer === 0 && mobAcc >= 0.15) { mobAcc = 0; broadcast(mobSnapshot()); }
    if (role === 'host' && timeAcc >= TIME_SYNC_S) { timeAcc = 0; broadcast({ t: 'time', dayT: world.dayT, day: world.day, rain: { active: world.rain.active, storm: world.rain.storm, timeLeft: world.rain.timeLeft } }); }
  };

  // ---------- Mạng ----------
  function send(msg) { for (const c of conns.values()) if (c.open) c.send(msg); }
  function broadcast(msg, exceptId) {
    for (const [id, c] of conns) if (id !== exceptId && c.open) c.send(msg);
  }

  function snapshot() { // ô đã sửa trên mặt đất; khoá dạng 'r..'/'s..'/'c..' là dữ liệu phụ, vẫn gửi nguyên
    return { seed: worldSeed, changes: [...changes.entries()], damage: [...damage.entries()], drops: itemDrops.filter((d) => d._did || d.layer === 0).map((d) => { if (!d._did) d._did = dropTag + (++dropCnt); return packDrop(d); }), dayT: world.dayT, day: world.day };
  }

  function applyEdit(k, v) {
    applyingRemote = true;
    try { if (v === undefined) changes.delete(k); else changes.set(k, v); } finally { applyingRemote = false; }
  }

  function onData(from, msg) {
    if (!msg || !msg.t) return;
    switch (msg.t) {
      case 'init': { // khách nhận thế giới của host
        if (layer !== 0) switchLayer(0);
        setSeed(msg.seed);
        applyingRemote = true;
        try { changes.clear(); msg.changes.forEach(([k, v]) => changes.set(k, v)); damage.clear(); (msg.damage || []).forEach(([k, v]) => damage.set(k, v)); } finally { applyingRemote = false; }
        zombies.length = 0; animals.length = 0; itemDrops.length = 0; lastMobs = 0;
        (msg.drops || []).forEach((d) => itemDrops.push(d));
        world.dayT = msg.dayT; world.day = msg.day;
        if (msg.spawn) { player.x = msg.spawn.x; player.y = msg.spawn.y; }
        noSave = true; // khách không ghi đè ô lưu của mình bằng thế giới của host
        say('Đã vào phòng! (không lưu game khi chơi co-op với tư cách khách)');
        setStatus('Đã kết nối với host');
        break;
      }
      case 'edit': {
        const m = msg.m || 'changes';
        const target = layer === 0 ? (m === 'damage' ? damage : changes) : (layerStore[0] && layerStore[0][m]); // đang ở hầm: ô mặt đất nằm trong layerStore[0]
        if (target) { applyingRemote = true; try { msg.v === undefined ? target.delete(msg.k) : target.set(msg.k, msg.v); } finally { applyingRemote = false; } }
        if (role === 'host') broadcast(msg, from); // host chuyển tiếp cho các khách còn lại
        break;
      }
      case 'drop':
        if (!itemDrops.some((q) => q._did === msg.d._did)) itemDrops.push(msg.d);
        if (role === 'host') broadcast(msg, from);
        break;
      case 'pick': {
        const i = itemDrops.findIndex((q) => q._did === msg.id);
        if (i >= 0) itemDrops.splice(i, 1);
        if (role === 'host') broadcast(msg, from);
        break;
      }
      case 'mobs': if (role === 'guest') applyMobs(msg); break;
      case 'hitz': { // khách đánh zombie: host trừ máu, không cho host nhận quà
        const z = zombies.find((q) => q._id === msg.id), r = remotes.get(from);
        if (z && !z.dead && layer === 0) origHitZ(z, msg.dmg, { x: r ? r.x : z.x, y: r ? r.y : z.y });
        break;
      }
      case 'hita': {
        const i = animals.findIndex((q) => q._id === msg.id);
        if (i >= 0 && layer === 0) { const a = animals[i]; a.hp -= msg.d; a.state = 'flee'; a.t = 3; if (a.hp <= 0) animals.splice(i, 1); }
        break;
      }
      case 'pos': {
        let r = remotes.get(from);
        if (!r) { r = { x: msg.x, y: msg.y, animTime: 0, atk: 0 }; remotes.set(from, r); }
        if (msg.a && !(r.atk > 0)) r.atk = ATTACK_TIME; r.sw = msg.sw || null;
        Object.assign(r, { tx: msg.x, ty: msg.y, faceX: msg.fx, faceY: msg.fy, moving: !!msg.m, running: !!msg.r, layer: msg.l, name: msg.n || 'Khách' });
        if (role === 'host') broadcast(msg, from); // gói tin chuyển tiếp mang id nguồn qua trường src
        break;
      }
      case 'bye': remotes.delete(msg.id); break;
      case 'time':
        if (role === 'guest') { // khách theo thời tiết của host, không tự bắt đầu mưa / sét
          world.dayT = msg.dayT; world.day = msg.day;
          if (msg.rain) Object.assign(world.rain, msg.rain, { nextCheck: 1e9, nextStrike: 1e9 });
        }
        break;
    }
  }

  function wire(c) {
    c.on('open', () => {
      conns.set(c.peer, c);
      if (role === 'host') {
        c.send({ t: 'init', ...snapshot(), spawn: { x: player.x + 40, y: player.y } });
        say('Có người vào phòng');
      }
      updateCount();
    });
    // Host chuyển tiếp 'pos' kèm id nguồn để khách phân biệt từng người
    c.on('data', (m) => {
      if (role === 'host' && m && m.t === 'pos') { m.src = c.peer; }
      onData(m && m.src ? m.src : c.peer, m);
    });
    const drop = () => { conns.delete(c.peer); remotes.delete(c.peer); if (role === 'host') broadcast({ t: 'bye', id: c.peer }); updateCount(); if (role === 'guest') setStatus('Mất kết nối với host'); };
    c.on('close', drop); c.on('error', drop);
  }

  function loadPeerJs() {
    return new Promise((resolve, reject) => {
      if (window.Peer) return resolve();
      const s = document.createElement('script');
      s.src = PEER_CDN; s.onload = resolve; s.onerror = () => reject(new Error('Không tải được PeerJS (mạng chặn?)'));
      document.head.appendChild(s);
    });
  }

  function makeCode() { let s = ''; for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return s; }

  async function host(opts) {
    cheatsOn = !!(opts && opts.cheats);
    setStatus('Đang tạo phòng...');
    try { await loadPeerJs(); } catch (e) { return setStatus(e.message); }
    stop(true);
    const code = makeCode();
    peer = new Peer(ID_PREFIX + code);
    role = 'host';
    peer.on('open', () => { setStatus('Phòng đang mở. Mã: ' + code + (cheatsOn ? ' · Cheat: BẬT (chỉ host)' : ' · Cheat: TẮT')); showCode(code); });
    peer.on('connection', wire);
    peer.on('error', (e) => { setStatus('Lỗi: ' + (e.type || e.message)); if (e.type === 'unavailable-id') { stop(); host({ cheats: cheatsOn }); } });
  }

  async function join(code) {
    code = (code || '').trim().toUpperCase();
    if (code.length !== 5) return setStatus('Mã phòng gồm 5 ký tự');
    setStatus('Đang vào phòng...');
    try { await loadPeerJs(); } catch (e) { return setStatus(e.message); }
    stop(true);
    peer = new Peer();
    role = 'guest';
    peer.on('open', () => {
      const c = peer.connect(ID_PREFIX + code, { reliable: true });
      wire(c);
      setTimeout(() => { if (!conns.size) setStatus('Không kết nối được. Kiểm tra mã / mạng.'); }, 12000);
    });
    peer.on('error', (e) => setStatus(e.type === 'peer-unavailable' ? 'Không tìm thấy phòng ' + code : 'Lỗi: ' + (e.type || e.message)));
  }

  function stop(silent) {
    conns.forEach((c) => { try { c.close(); } catch (e) { /* bỏ qua */ } });
    conns.clear(); remotes.clear();
    if (peer) { try { peer.destroy(); } catch (e) { /* bỏ qua */ } peer = null; }
    role = null;
    if (!silent) { setStatus('Đã thoát co-op (tải lại trang để về ô lưu của bạn)'); showCode(''); updateCount(); }
  }

  // ---------- Giao diện ----------
  const css = document.createElement('style');
  css.textContent = '#mp-btn{position:fixed;left:8px;bottom:8px;z-index:60;width:40px;height:40px;border-radius:50%;border:2px solid #fff6;background:#000a;color:#fff;font-size:20px;cursor:pointer}' +
    '#mp-panel{position:fixed;left:8px;bottom:56px;z-index:60;width:230px;padding:10px;border-radius:10px;background:#111d;color:#fff;font:13px sans-serif;display:none}' +
    '#mp-panel.open{display:block}#mp-panel button,#mp-panel input{width:100%;box-sizing:border-box;margin:3px 0;padding:7px;border-radius:6px;border:1px solid #666;font-size:13px}' +
    '#mp-panel button{background:#3a7;color:#fff;cursor:pointer}#mp-panel input{background:#222;color:#fff;text-transform:uppercase}' +
    '#mp-code{font-size:22px;font-weight:bold;letter-spacing:3px;text-align:center;color:#9fe870}';
  document.head.appendChild(css);

  const btn = document.createElement('button'); btn.id = 'mp-btn'; btn.textContent = '👥'; btn.title = 'Co-op';
  const panel = document.createElement('div'); panel.id = 'mp-panel';
  panel.innerHTML = '<b>Co-op</b> <span id="mp-count"></span>' +
    '<input id="mp-name" maxlength="12" placeholder="Tên của bạn" style="text-transform:none">' +
    '<button id="mp-host">Tạo phòng</button><div id="mp-code"></div>' +
    '<input id="mp-in" maxlength="5" placeholder="Mã phòng"><button id="mp-join">Vào phòng</button>' +
    '<button id="mp-stop" style="background:#a33">Thoát co-op</button><div id="mp-status" style="opacity:.8;margin-top:4px"></div>';
  document.body.append(btn, panel);

  const $ = (id) => document.getElementById(id);
  function setStatus(t) { $('mp-status').textContent = t; }
  function showCode(c) { $('mp-code').textContent = c; }
  function updateCount() { $('mp-count').textContent = role ? '(' + (remotes.size + 1) + ' người)' : ''; }
  setInterval(updateCount, 1500);

  btn.onclick = () => panel.classList.toggle('open');
  $('mp-name').value = localStorage.getItem('mp-name') || '';
  $('mp-name').oninput = (e) => { myName = e.target.value.trim() || 'Người chơi'; try { localStorage.setItem('mp-name', e.target.value); } catch (x) { /* bỏ qua */ } };
  myName = $('mp-name').value.trim() || myName;
  // Gõ trong ô nhập không được kích hoạt phím của game
  panel.addEventListener('keydown', (e) => e.stopPropagation());
  panel.addEventListener('keyup', (e) => e.stopPropagation());
  $('mp-host').onclick = () => host({ cheats: cheatsOn });
  $('mp-join').onclick = () => join($('mp-in').value);
  $('mp-stop').onclick = () => stop();

  window.Coop = { host, join, stop, canCheat: () => !role || (role === 'host' && cheatsOn), role: () => role, _dbg: { setCheats: (v) => { cheatsOn = v; }, onData, setRole: (r) => { role = r; }, mobSnapshot } };
})();
