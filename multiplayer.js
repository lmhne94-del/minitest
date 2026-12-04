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
  let roomCode = '';           // mã phòng đang ở (host: mã vừa tạo; khách: mã đã nhập)
  const pings = new Map();     // host: peerId -> ping (ms)
  let roster = [], lastRoster = 0; // khách: danh sách người chơi do host gửi
  let cheatsOn = false;        // host bật khi tạo phòng; khi co-op chỉ HOST mới dùng được lệnh (cheat.js hỏi Coop.canCheat)
  let myName = 'Người chơi';
  let sendAcc = 0, timeAcc = 0, mobAcc = 0, chestAcc = 0, pendingChests = null;
  // Thuyền 2 chỗ: rideOf = id người chèo mà mình đang ngồi nhờ (null = không ngồi); xem mục THUYỀN 2 CHỖ ở cuối file
  let rideOf = null, curPass = '', lastBoat = null, prevSeat = null, gotBoats = false, boatSeq = 0, seated = false;
  const knownBoats = new Set();

  // ---------- Móc vào game ----------
  // 1) Bắt mọi thay đổi bảng `changes` của mặt đất (changes bị gán lại khi đổi tầng nên vá Map.prototype)
  const origSet = Map.prototype.set, origDel = Map.prototype.delete;
  const mapName = (m) => (m === changes ? 'changes' : m === damage ? 'damage' : null);
  Map.prototype.set = function (k, v) {
    const r = origSet.call(this, k, v);
    if (role && !applyingRemote && (layer === 0 || layer === 1)) { const n = mapName(this); if (n) broadcast({ t: 'edit', m: n, k, v, ly: layer }); }
    return r;
  };
  Map.prototype.delete = function (k) {
    const had = origDel.call(this, k);
    if (had && role && !applyingRemote && (layer === 0 || layer === 1)) { const n = mapName(this); if (n) broadcast({ t: 'edit', m: n, k, ly: layer }); }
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
  // Hiệu ứng trúng đòn (số sát thương + tia máu): host phát cho khách để ai cũng thấy quái bị đánh
  const hitFx = (x, y, by, d, c, except) => { if (role === 'host') broadcast({ t: 'hfx', x, y, by, d, c }, except); };
  const hz0 = hitZombie;
  hitZombie = function (z, dmg, from = null) {
    const dead0 = z.dead; hz0(z, dmg, from);
    if (role === 'host' && !dead0 && !z.boss && !z.plant && !z.final && !z.mine && !z.volc && !z.guard) hitFx(z.x, z.y - 62, z.y - 28, dmg, '#7fa83a');
  };
  const origHitS = hitSpider;
  hitSpider = function (s, dmg, from = null) {
    const dead0 = s.dead; origHitS(s, dmg, from);
    if (s.slime || dead0) return;
    if (role === 'guest' && s._rid && !from) send({ t: 'hits', id: s._rid, dmg });
    else hitFx(s.x, s.y - 44, s.y - 12, dmg, '#6b3a8a');
  };
  const origAttackA = attackAnimal;
  attackAnimal = function (a, arrowDmg) {
    const hp0 = a.hp;
    origAttackA(a, arrowDmg);
    if (role === 'guest' && a._rid && hp0 - a.hp > 0) send({ t: 'hita', id: a._rid, d: hp0 - a.hp });
    else if (role === 'host' && hp0 - a.hp > 0) { hitFx(a.x, a.y - 44, a.y - 16, hp0 - a.hp, '#c33'); if (a.state === 'chase') a._ch = myId(); } // host đánh -> bò húc host
  };
  // Bò hoang bị ai đánh thì đuổi + húc đúng người đó (host chạy AI: tạm đặt "người chơi" = người bị nhắm; khách tự tính cú húc trúng mình)
  const rawChaser = updateChaser;
  updateChaser = function (a, def, dt) {
    if (role !== 'host') return rawChaser(a, def, dt);
    const me = myId();
    let tgt = a._ch && a._ch !== me ? remotes.get(a._ch) : null;
    if (a._ch && a._ch !== me && (!tgt || tgt.layer !== layer)) { a._ch = me; tgt = null; } // người bị nhắm đã thoát / vào hầm: quay lại đuổi host
    if (!tgt) return rawChaser(a, def, dt);
    const px = player.x, py = player.y, h = hurt;
    player.x = tgt.x; player.y = tgt.y; hurt = () => {};
    try { return rawChaser(a, def, dt); } finally { player.x = px; player.y = py; hurt = h; }
  };

  // Vật phẩm rơi: mọi đồ rơi ở mặt đất được gắn id và gửi cho người kia; ai nhặt trước thì báo xoá ở máy còn lại
  const dropTag = Math.random().toString(36).slice(2, 6);
  let dropCnt = 0;
  const packDrop = (d) => ({ _did: d._did, kind: d.kind, id: d.id, n: d.n, tier: d.tier, dur: d.dur, x: d.x, y: d.y, layer: d.layer, age: d.age, delay: d.delay, vx: d.vx, vy: d.vy, thrown: d.thrown });
  function tagNewDrops() {
    for (const d of itemDrops) {
      if (d._did || (d.layer !== 0 && d.layer !== 3)) continue;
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
  // Host: survival.js chỉ sinh / giữ zombie quanh NGƯỜI CHƠI HOST (xa host quá Z_FREEZE_DIST là đứng im rồi bị xoá).
  // Khách vào lại phòng / đứng xa host thì không có zombie nào để thấy. Ở đây host sinh + chạy zombie quanh cả khách.
  let zSpawnAcc = 0, pruneAcc = 0;
  const liveGuests = () => { const a = []; for (const r of remotes.values()) if (r.layer === 0 && !(r.hp <= 0)) a.push(r); return a; };
  const nearestD = (x, y, list) => { let d = Infinity; for (const r of list) d = Math.min(d, Math.hypot(r.x - x, r.y - y)); return d; };
  function hostGuestZombies(dt) {
    const now = performance.now();
    pruneAcc += dt;
    if (pruneAcc >= 1) { // khách đã tắt tab nhưng kết nối chưa kịp đóng: bỏ "bóng ma" để zombie không đuổi theo nó
      pruneAcc = 0;
      for (const [id, r] of remotes) { if (!r._seen) r._seen = now; else if (now - r._seen > 8000) remotes.delete(id); }
    }
    const gs = liveGuests();
    const held = [];
    if (gs.length) {
      for (let i = zombies.length - 1; i >= 0; i--) {
        const z = zombies[i];
        if (z.boss || z.plant || z.guard || z.final || z.mine || z.volc) continue;
        if (Math.hypot(z.x - player.x, z.y - player.y) <= Z_FREEZE_DIST) continue; // gần host: để survival.js lo
        if (nearestD(z.x, z.y, gs) > Z_FREEZE_DIST + 300) continue;               // xa tất cả: để survival.js xoá
        zombies.splice(i, 1); held.push(z);
      }
      // sinh zombie hoang quanh từng khách (survival.js chỉ sinh quanh host)
      zSpawnAcc -= dt;
      if (zSpawnAcc <= 0) {
        zSpawnAcc = 1.8 + Math.random() * 2.2;
        const dark = darkness() / 0.72;
        let cap = Math.round(dark * (BALANCE.zombie.capBase + Math.min(world.day, BALANCE.zombie.capMaxDays) * BALANCE.zombie.capPerDay));
        if (world.rain.intensity > 0.3) cap = Math.max(cap, world.rain.storm ? WEATHER.zombieCapStorm : WEATHER.zombieCapRain);
        for (const r of gs) {
          let n = 0;
          for (const z of zombies) if (!z.guard && !z.dead && !z.plant && !z.boss && Math.hypot(z.x - r.x, z.y - r.y) < 1100) n++;
          for (const z of held) if (!z.dead && Math.hypot(z.x - r.x, z.y - r.y) < 1100) n++;
          if (n >= cap) continue;
          for (let k = 0; k < 25; k++) {
            const a = Math.random() * Math.PI * 2, d = 520 + Math.random() * 140;
            const x = r.x + Math.cos(a) * d, y = r.y + Math.sin(a) * d;
            if (collides(x, y, 12)) continue;
            held.push(createZombie(randomZombieType(), x, y)); // createZombie tự push vào zombies: rút ra để chạy ở nhánh held bên dưới
            zombies.pop();
            break;
          }
        }
      }
    }
    try { origUpdateZ(dt); }
    finally {
      for (const z of held) {
        if (z.dead) { z.deadT += dt; if (z.deadT > 2.2) continue; }
        else { try { updateZombie(z, dt); } catch (e) { /* bỏ qua */ } }
        zombies.push(z);
      }
    }
  }

  updateZombies = function (dt) {
    if (role === 'host' && layer === 0) return hostGuestZombies(dt);
    if (!mobsFresh()) return origUpdateZ(dt);
    for (const z of zombies) {
      if (!z._rid) continue;
      if (z.boss) continue; // boss do puppetTick() lo
      smooth(z, dt); z.t += dt;
      if (z.dead) z.deadT += dt;
      z._cd = (z._cd || 0) - dt;
      // zombie của host chỉ đuổi host: khách tự nhận sát thương khi đứng sát
      if (!z.dead && z._cd <= 0 && player.hp > 0 && Math.hypot(z.x - player.x, z.y - player.y) < 36) { z._cd = 1.2; hurt(ZTYPES[z.type].dmg); }
    }
  };
  updateAnimals = function (dt) {
    if (!mobsFresh()) return origUpdateA(dt);
    for (const a of animals) if (a._rid) {
      smooth(a, dt); a.animT += dt;
      // bò đang đuổi MÌNH (do mình đánh): máy này tự tính cú húc trúng mình
      a._cd = (a._cd || 0) - dt;
      const f = ANIMALS[a.kind] && ANIMALS[a.kind].fight;
      if (f && a.state === 'chase' && a._ch === myId() && a._cd <= 0 && player.hp > 0 && Math.hypot(a.x - player.x, a.y - player.y) < f.range + 14) { a._cd = 1.4; hurt(f.dmg); burst(player.x, player.y - 10, '#d9d2c0', 6, 120); }
    }
  };

  const origUpdateSp = updateSpiders;
  updateSpiders = function (dt) {
    if (!mobsFresh()) return origUpdateSp(dt);
    for (const sp of spiders) {
      if (!sp._rid) continue;
      smooth(sp, dt); sp.t += dt;
      if (sp.dead) sp.deadT += dt;
      sp._cd = (sp._cd || 0) - dt;
      // nhện của host chỉ đuổi host: khách tự nhận cú cắn khi đứng sát
      if (!sp.dead && sp.aggro && sp._cd <= 0 && player.hp > 0 && Math.hypot(sp.x - player.x, sp.y - player.y) < SPIDER.hit + 6) { sp._cd = SPIDER.atkCd; sp.atkT = SPIDER.atkTime; hurt(SPIDER.dmg); }
      else if (sp.atkT > 0) sp.atkT -= dt;
    }
  };

  let actSerial = 0;
  function bossSnapshot() { // boss ở tầng hiện tại: ngoài trời (Dung Nham / Băng / Cá Sấu), hang Quái Vật Hầm Mỏ, Cổng Hỗn Nguyên
    const bs = [];
    for (const z of zombies) {
      if (!z.boss) continue;
      const kind = z.final ? 'f' : z.mine ? 'g' : z.volc ? (z.ice ? 'i' : 'v') : 'c';
      let ac = null;
      if (z.act) { if (!z.act._s) z.act._s = ++actSerial; ac = [z.act.n, z.act.t, z.act.ph || 0, z.act.dur || 0, z.act._s, Math.round(z.act.tx || 0), Math.round(z.act.ty || 0)]; }
      bs.push([rid(z), kind, Math.round(z.x), Math.round(z.y), z.hp, z.maxHp, z.face, z.dead ? 1 : 0, z.deadT, z.hurtT, ac, z.jz || 0, z.flash || 0, z.shieldT || 0, z.windup || 0, z.moving ? 1 : 0, z.atkT || 0, z.lunge ? 1 : 0, z.hov || 0, z.form2 ? 1 : 0, z.awk ? z.awk.t : -1, z.ph || 0, z.raged ? 1 : 0]);
    }
    return bs;
  }

  function mobSnapshot() {
    const zs = [], as = [];
    for (const z of zombies) {
      if (z.boss || z.plant || z.final || z.mine || z.volc) continue;
      zs.push([rid(z), z.type, Math.round(z.x), Math.round(z.y), z.hp, z.maxHp, z.face, z.dead ? 1 : 0, z.deadT, z.hurtT, z.moving ? 1 : 0, z.running ? 1 : 0, z.aggro ? 1 : 0, z.atkT || 0]);
    }
    for (const a of animals) {
      as.push([rid(a), a.kind, Math.round(a.x), Math.round(a.y), a.hp, a.dir, a.state, a.baby || 0, a.tame ? 1 : 0, a.milk ? 1 : 0, a.home ? Math.round(a.home.x) : 0, a.home ? Math.round(a.home.y) : 0, a.love > 0 ? 1 : 0, a.state === 'chase' ? (a._ch || myId()) : '']);
    }
    const ss = [];
    for (const sp of spiders) {
      if (sp.slime) continue;
      ss.push([rid(sp), Math.round(sp.x), Math.round(sp.y), sp.hp, sp.maxHp, sp.face, sp.dead ? 1 : 0, sp.deadT, sp.hurtT, sp.moving ? 1 : 0, sp.aggro ? 1 : 0, sp.atkT || 0]);
    }
    const bs = bossSnapshot();
    return { t: 'mobs', ly: layer, z: zs, a: as, s: ss, b: bs };
  }

  // Khách: boss là "bản rối" theo snapshot của host (vị trí, máu, chiêu đang gồng). Chiêu đang chạy thì máy khách dựng lại
  // hiệu ứng + tự tính sát thương lên CHÍNH MÌNH (mỗi máy lo phần của mình), nên khách cũng bị boss đánh.
  const TILE_PT = (x, y) => ({ tx: Math.floor(x / TILE), ty: Math.floor(y / TILE) });
  function makePuppetBoss(id, kind, x, y, hp, mh) {
    let z;
    if (kind === 'c' && typeof createBoss === 'function') z = createBoss({ ...TILE_PT(x, y), key: 'mp:' + id }, hp);
    else if (kind === 'g') z = origCreateGolem({ ...TILE_PT(x, y), key: 'mp:' + id }, hp);
    else if (kind === 'f') {
      z = { plant: 'boss', boss: true, final: true, type: 1, nest: 'boss:mp' + id, bossKey: 'omni', x, y, hx: x, hy: y, hp, maxHp: mh, form2: false, face: -1, dir: 0, fx: 0, fy: 1,
        t: Math.random() * 5, aggro: true, atkCd: 99, atkT: 0, atkHit: false, hurtT: 0, dead: false, deadT: 0, kx: 0, ky: 0, wanderT: 1, wx: x, wy: y, stuck: 0, sideT: 0, sideDir: 1, escal: 0, freeT: 0,
        moving: false, running: false, guard: null, act: null, jz: 0, flash: 0, hb: { rx: 96, up: 295, down: 16 }, hov: 150, hovT: 60, ph: 0, bag: [], clawCd: 99, dashCd: 99, orb: 0, orbDir: 1, orbT: 3 };
      zombies.push(z);
    } else {
      z = { plant: 'boss', boss: true, volc: true, fire: kind === 'v', ice: kind === 'i', type: 1, nest: 'boss:mp' + id, bossKey: 'mp:' + id,
        x, y, hx: x, hy: y, hp, maxHp: mh, face: -1, dir: 0, fx: 0, fy: 1, t: Math.random() * 5, aggro: true, atkCd: 99, atkT: 0, atkHit: false, hurtT: 0,
        dead: false, deadT: 0, kx: 0, ky: 0, wanderT: 1, wx: x, wy: y, stuck: 0, sideT: 0, sideDir: 1, escal: 0, freeT: 0, moving: false, running: false, guard: null,
        act: null, jz: 0, flash: 0, hb: { rx: 62, up: 182, down: 14 }, raged: false, slamCd: 99, ballCd: 99, eruptCd: 99, meteorCd: 99, dragonCd: 99, mirrorCd: 99, shieldT: 0 };
      zombies.push(z);
    }
    z._rid = id; z.noDrop = true; z.x = x; z.y = y; z.tx = x; z.ty = y;
    if (z.atkCd !== undefined) z.atkCd = 99;
    return z;
  }
  function applyBosses(list) {
    const curB = new Map(zombies.filter((z) => z._rid && z.boss).map((z) => [z._rid, z]));
    const seen = new Set();
    for (const [id, kind, x, y, hp, mh, face, dead, deadT, hurtT, ac, jz, fl, sh, wu, mv, atk, lg, hov, f2, awk, ph, rg] of list) {
      seen.add(id);
      let z = curB.get(id);
      if (!z) z = makePuppetBoss(id, kind, x, y, hp, mh);
      Object.assign(z, { tx: x, ty: y, hp, maxHp: mh, face, dead: !!dead, hurtT, jz, flash: fl, shieldT: sh, windup: wu, moving: !!mv, raged: !!rg, aggro: !dead });
      if (kind === 'c') { z.atkT = atk; z.lunge = lg ? (z.lunge || { t: 1, vx: 0, vy: 0, hit: true }) : null; }
      if (kind === 'f') { z.thov = hov; z.form2 = !!f2; z.ph = ph; z.hb = f2 ? { rx: 120, up: 340, down: 16 } : { rx: 96, up: 295, down: 16 }; if (awk >= 0) z.awk = z.awk || { t: awk, fi: -2, pop: true, wave: true }; else z.awk = null; if (z.awk && awk >= 0) z.awk.t = awk; }
      if (dead && !z.deadT) z.deadT = deadT;
      if (ac && z._as !== ac[4]) { // chiêu mới của host (số hiệu khác) -> bắt đầu chiêu đó ở máy này
        z._as = ac[4]; z.act = { n: ac[0], t: ac[1], hit: false, ph: ac[2], dur: ac[3], tx: ac[5], ty: ac[6] };
        z._leapDone = false;
      } else if (ac && z.act && z.act.n === 'leap') { z._hostLeapPh = ac[2]; }
      if (!ac && !z.act) z._as = null;
    }
    for (let i = zombies.length - 1; i >= 0; i--) {
      const z = zombies[i];
      if (!z.boss) continue;
      if (z._rid ? !seen.has(z._rid) : true) zombies.splice(i, 1); // boss tự dựng ở máy khách (không có _rid) và boss host đã cất đi: bỏ
    }
  }
  // Mỗi khung hình trên máy khách: boss trượt về vị trí host + chạy chiêu đang gồng (nhắm vào người chơi của máy này)
  function puppetTick(dt) {
    for (const z of zombies) {
      if (!z._rid || !z.boss) continue;
      smooth(z, dt); z.t += dt; z.hurtT = Math.max(0, (z.hurtT || 0) - dt); z.flash = Math.max(0, (z.flash || 0) - dt);
      if (z.final) { z.hov += ((z.thov || z.hov) - z.hov) * Math.min(1, dt * 8); if (z.awk) z.awk.t += dt; }
      if (z.dead) { z.deadT += dt; continue; }
      const a = z.act;
      if (a) {
        if (z.mine && a.n === 'leap') { // bật nhảy: vị trí do host quyết định; máy khách chỉ tự tính cú đáp xuống
          a.t += dt;
          if (!z._leapDone && z._hostLeapPh >= 2) { z._leapDone = true; z.jz = 0; golemShock(z.x, z.y, GOLEM.leapR * 1.3, 0.5); burst(z.x, z.y + 6, '#b8a58c', 24, 260, 450); shake = Math.max(shake, 0.9); if (Math.hypot(player.x - z.x, player.y - z.y) < GOLEM.leapR) hurt(GOLEM.leapDmg); }
          if (a.t > 6) z.act = null;
        } else if (z.mine && a.n === 'stun') { a.t += dt; if (a.t >= (a.dur || 2)) z.act = null; }
        else if (z.final && a.n === 'dash') { a.t += dt; if (a.t > 3) z.act = null; } // lao tới: vị trí do host quyết định
        else {
          const sx = z.x, sy = z.y;
          try { (z.final ? rawUB.final : z.volc ? rawUB.volc : z.mine ? rawUB.golem : rawUB.croc)(z, dt); } catch (e) { z.act = null; }
          z.x = sx; z.y = sy; // máy khách không tự dời boss
          if (!z.act && z.final) z.atkCd = 99;
        }
      }
      if (!z.volc && !z.final && !z.mine) { // Cá Sấu Đầm Lầy: khách tự tính đòn quật đuôi / lao tới trúng mình
        const d = Math.hypot(player.x - z.x, player.y - z.y);
        if (z.atkT > 0) { z.atkT -= dt; if (!z._ah && z.atkT <= BOSS.slamAtk * 0.5) { z._ah = true; z.ring = { t: 0 }; shake = Math.max(shake, 0.5); burst(z.x, z.y + 6, '#bfe6ff', 16, 220, 400); if (d < BOSS.slamR) hurt(BOSS.slamDmg); } } else z._ah = false;
        if (z.lunge) { if (!z._lh && d < 78) { z._lh = true; hurt(BOSS.lungeDmg); shake = Math.max(shake, 0.6); } } else z._lh = false;
        if (z.ring) { z.ring.t += dt; if (z.ring.t > 0.55) z.ring = null; }
      }
    }
  }

  function applyMobs(msg) {
    const ly = msg.ly || 0;
    if (layer !== ly) return;
    if (ly !== 0) { applyBosses(msg.b || []); return; } // hang mỏ / đấu trường: chỉ có boss
    lastMobs = performance.now();
    // zombie hoang tự sinh ở máy khách trong lúc chờ gói đầu tiên (vào lại phòng): bỏ, chỉ dùng bản của host
    for (let i = zombies.length - 1; i >= 0; i--) { const q = zombies[i]; if (!q._rid && !q.guard && !q.boss && !q.plant) zombies.splice(i, 1); }
    const seenZ = new Set(), seenA = new Set();
    const curZ = new Map(zombies.filter((z) => z._rid).map((z) => [z._rid, z]));
    for (const [id, type, x, y, hp, mh, face, dead, deadT, hurtT, mv, run, ag, atk] of msg.z) {
      seenZ.add(id);
      let z = curZ.get(id);
      if (!z) { z = createZombie(type, x, y); z._rid = id; z.noDrop = true; }
      Object.assign(z, { tx: x, ty: y, hp, maxHp: mh, face, dead: !!dead, hurtT, moving: !!mv, running: !!run, aggro: !!ag, atkT: atk || 0 });
      if (dead && !z.deadT) z.deadT = deadT;
    }
    for (let i = zombies.length - 1; i >= 0; i--) if (zombies[i]._rid && !seenZ.has(zombies[i]._rid) && !zombies[i].boss) zombies.splice(i, 1);
    applyBosses(msg.b || []);
    // nhện (host quyết định): bỏ nhện tự sinh ở máy khách, dùng bản sao từ snapshot
    for (let i = spiders.length - 1; i >= 0; i--) if (!spiders[i]._rid && !spiders[i].slime) spiders.splice(i, 1);
    const curS = new Map(spiders.filter((q) => q._rid).map((q) => [q._rid, q]));
    const seenS = new Set();
    for (const [id, x, y, hp, mh, face, dead, deadT, hurtT, mv, ag, atk] of (msg.s || [])) {
      seenS.add(id);
      let sp = curS.get(id);
      if (!sp) {
        sp = { x, y, hp, maxHp: mh, face, t: Math.random() * 5, aggro: false, atkCd: 0, atkT: 0, atkHit: false, hurtT: 0, dead: false, deadT: 0, kx: 0, ky: 0, wanderT: 0, wx: x, wy: y, stuck: 0, sideT: 0, sideDir: 1, escal: 0, freeT: 0, moving: false, counted: true, _rid: id };
        spiders.push(sp);
      }
      if (!sp._tx) { sp.x = x; sp.y = y; sp._tx = 1; }
      Object.assign(sp, { tx: x, ty: y, hp, maxHp: mh, face, dead: !!dead, hurtT, moving: !!mv, aggro: !!ag });
      if (!(sp.atkT > 0) || atk > sp.atkT) sp.atkT = atk || 0;
      if (dead && !sp.deadT) sp.deadT = deadT;
    }
    for (let i = spiders.length - 1; i >= 0; i--) if (spiders[i]._rid && !seenS.has(spiders[i]._rid)) spiders.splice(i, 1);
    const curA = new Map(animals.filter((a) => a._rid).map((a) => [a._rid, a]));
    for (const [id, kind, x, y, hp, dir, state, baby, tame, milk, hx, hy, love, ch] of msg.a) {
      seenA.add(id);
      let a = curA.get(id);
      if (!a) { a = makeAnimal(kind, x, y, {}); a._rid = id; animals.push(a); }
      if (hp < a.hp) a.barUntil = gameTime + 6; // con vật mất máu (do host / người khác đánh): hiện thanh máu như đòn của mình
      Object.assign(a, { tx: x, ty: y, hp, dir, state, baby, tame: !!tame, milk: !!milk, love: love ? 25 : 0, _ch: ch || '' });
      if (tame) a.home = { x: hx, y: hy };
    }
    for (let i = animals.length - 1; i >= 0; i--) if (animals[i]._rid && !seenA.has(animals[i]._rid)) animals.splice(i, 1);
  }

  // 2) Vẽ người chơi khác: mượn drawPlayer gốc bằng cách hoán đổi tạm trạng thái `player`
  // Thuyền 2 chỗ: hành khách vẽ TRƯỚC, rồi mới vẽ thuyền của người chèo -> thân thuyền che nửa người dưới của hành khách
  const origDrawPlayer = drawPlayer;
  const origIsSwimming = isSwimming;
  isSwimming = function () { return !seated && origIsSwimming(); }; // ngồi trong thuyền thì không vẽ kiểu bơi
  drawPlayer = function (camX, camY) {
    if (!role) return origDrawPlayer(camX, camY);
    window.PVP_BAR = true; // thanh máu luôn hiện trên đầu (mình + người khác)
    try { return drawPlayerCoop(camX, camY); } finally { window.PVP_BAR = false; }
  };
  function drawPlayerCoop(camX, camY) {
    const keys = ['x', 'y', 'faceX', 'faceY', 'moving', 'running', 'animTime', 'invuln', 'sinceHurt', 'hp'];
    const mine = {}; keys.forEach((k) => { mine[k] = player[k]; });
    const myAtk = attackAnim, mySwing = swingTool, myBoat = boating, myHoe = hoeSwing, myFlip = boatFlip;
    const myWater = waterSwing;
    const restore = () => { Object.assign(player, mine); waterSwing = myWater; attackAnim = myAtk; swingTool = mySwing; boating = myBoat; hoeSwing = myHoe; };
    const drawRemote = (r, inBoat, sit, duo) => {
      const sx = r.x - camX, sy = r.y - camY;
      if (sx < -80 || sy < -80 || sx > canvas.width + 80 || sy > canvas.height + 80) return;
      attackAnim = r.atk > 0 ? r.atk : 0; swingTool = r.sw || null; boating = inBoat; hoeSwing = null; waterSwing = null; // đòn đánh là của người kia, không phải của mình
      Object.assign(player, { x: r.x, y: r.y, faceX: r.faceX, faceY: r.faceY, moving: r.moving, running: r.running, animTime: r.animTime, invuln: 0, sinceHurt: 99, hp: typeof r.hp === 'number' ? Math.max(0, Math.min(MAX_HP, r.hp)) : MAX_HP }); // hp = đầy để không vẽ thanh máu của mình lên đầu người khác
      seated = sit;
      // người khác KHÔNG được vẽ bằng đồ của mình: tắt sprite cầm Sách Hệ, nón, dụng cụ trên tay, cung, giáp nguyên bộ + bộ đồ theo cấp dụng cụ
      const bhA = window.BookHold && BookHold.active, hw = hatWorn, bsa = bowSpriteActive, fst = fullSetTier, olv = outfitLevel;
      if (window.BookHold) BookHold.active = () => false;
      hatWorn = () => false; bowSpriteActive = () => false; fullSetTier = () => null; outfitLevel = () => 1;
      boatDuo = !!duo;
      try { origDrawPlayer(camX, camY); } catch (e) { /* bỏ qua lỗi vẽ */ }
      finally {
        boatDuo = false;
        if (window.BookHold) BookHold.active = bhA;
        hatWorn = hw; bowSpriteActive = bsa; fullSetTier = fst; outfitLevel = olv;
      }
      seated = false;
      drawName(sx, sy, r.name, sit ? 14 : 0);
      if (duo && r.bp && r.bp !== myId()) { const q = remotes.get(r.bp); if (q) drawName(sx, sy, q.name, 14); } // tên hành khách trên thuyền đôi
    };
    // Thuyền chở đủ 2 người: vẽ MỘT sprite thuyền đôi (duo.webp) tại chỗ người chèo, không vẽ riêng hành khách nữa
    const rowerDuo = (id) => { const d = remotes.get(id); return !!(d && d.bt === 1 && d.layer === layer && d.bp); };
    // 1) hành khách: mình (nếu đang ngồi nhờ) + người khác
    if (rideOf && !rowerDuo(rideOf)) { seated = true; boating = false; origDrawPlayer(camX, camY); seated = false; boating = myBoat; }
    for (const r of remotes.values()) {
      if (r.layer !== layer || r.bt !== 2) continue;
      if (r.bd === myId() ? myBoat : rowerDuo(r.bd)) continue; // đã nằm trong sprite thuyền đôi
      drawRemote(r, false, true);
    }
    restore();
    // 2) mình (đi bộ / đang chèo) rồi tới người khác + thuyền của họ
    if (!rideOf) {
      const myDuo = myBoat && !!myPassenger();
      boatDuo = myDuo;
      try { origDrawPlayer(camX, camY); } finally { boatDuo = false; }
      if (myDuo) { const q = remotes.get(myPassenger()); if (q) drawName(player.x - camX, player.y - camY, q.name, 14); }
    }
    for (const r of remotes.values()) if (r.layer === layer && r.bt !== 2) drawRemote(r, r.bt === 1, false, r.bt === 1 && !!r.bp);
    if (ghostArrows.length) drawArrows(camX, camY, ghostArrows); // mũi tên của người khác bắn (chỉ để nhìn, sát thương do máy người bắn tính)
    restore(); boatFlip = myFlip;
  }

  function drawName(sx, sy, name, lift = 0) {
    ctx.save();
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.fillStyle = '#9fe870';
    ctx.strokeText(name, sx, sy - 62 - lift); ctx.fillText(name, sx, sy - 62 - lift);
    ctx.restore();
  }

  // 3) Cập nhật nội suy + gửi vị trí mỗi khung hình (bọc update gốc)
  const origUpdate = update;
  update = function (dt) {
    origUpdate(dt);
    if (!role) { rideOf = null; gotBoats = false; knownBoats.clear(); return; }
    boatTick();
    worldTick(dt);
    for (const r of remotes.values()) {
      const k = Math.min(1, dt * 12); // trượt mượt tới vị trí mới nhất
      r.x += (r.tx - r.x) * k; r.y += (r.ty - r.y) * k;
      if (r.moving) r.animTime += dt;
      if (r.atk > 0) r.atk -= dt;
    }
    sendAcc += dt; timeAcc += dt;
    if (sendAcc >= 1 / SEND_HZ) {
      sendAcc = 0;
      broadcast({ t: 'pos', x: Math.round(player.x), y: Math.round(player.y), fx: player.faceX, fy: player.faceY, m: player.moving ? 1 : 0, r: player.running ? 1 : 0, l: layer, n: myName, ax: aimNow().x, ay: aimNow().y, hp: Math.round(player.hp), a: attackAnim > 0 ? 1 : 0, sw: attackAnim > 0 ? swingTool : null, bt: boating ? 1 : rideOf ? 2 : 0, bd: rideOf || 0, bp: boating ? myPassenger() : 0, hk: layer === 2 && houseCur && houseCur.obj ? (houseCur.obj.key || '') : '' });
    }
    mobAcc += dt;
    if (role === 'host' && mobAcc >= 0.15) {
      mobAcc = 0;
      if (layer === 0) broadcast(mobSnapshot());
      else if (layer === 1 || layer === 3) { const bs = bossSnapshot(); if (bs.length) broadcast({ t: 'mobs', ly: layer, z: [], a: [], s: [], b: bs }); }
    }
    if (role === 'guest') puppetTick(dt);
    if (role === 'host' && timeAcc >= TIME_SYNC_S) { timeAcc = 0; broadcast({ t: 'time', dayT: world.dayT, day: world.day, rain: { active: world.rain.active, storm: world.rain.storm, timeLeft: world.rain.timeLeft }, fc: farmClock }); }
    if (role === 'host' && (chestAcc += dt) >= 1) { chestAcc = 0; broadcastChests(); }
    if (role === 'guest' && pendingChests && layer === 0) applyChests(pendingChests, 0);
  };

  // ---------- Đồng bộ chiêu thức ----------
  // Người kia dùng chiêu -> máy này dựng lại ĐÚNG hiệu ứng đó bằng một "bản bóng" của module phép (fire/ice/arcane/more-magic).
  // Bản bóng được nạp lại từ chính file .js của game nhưng với người chơi / chuột là của người kia, các hàm gây sát thương / báo
  // tin nhắn bị vô hiệu: chỉ còn hình ảnh. Sát thương thật vẫn do máy người dùng chiêu tính (khách -> báo host như đòn thường).
  const aimNow = () => ({ x: Math.round(mouse.x + Math.floor(player.x - canvas.width / 2)), y: Math.round(mouse.y + Math.floor(player.y - canvas.height / 2) + ARROW_H) });
  const GHOST_FILES = { fire: ['fire.js', 'FireMagic'], ice: ['ice.js', 'IceMagic'], arcane: ['arcane.js', 'ArcaneMagic'], extra: ['more-magic.js', 'ExtraMagic'] };
  const srcCache = {};
  function ghostSrc(kind) {
    if (!srcCache[kind]) srcCache[kind] = fetch(GHOST_FILES[kind][0]).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).catch((e) => { srcCache[kind] = null; throw e; });
    return srcCache[kind];
  }
  function prefetchGhosts() { Object.keys(GHOST_FILES).forEach((k) => ghostSrc(k).catch(() => { /* chạy từ file:// thì không đồng bộ được chiêu */ })); }
  const noop = () => {};
  function ghostBase(r) {
    if (!r.gp) {
      r.gp = Object.create(player); // đọc thuộc tính khác (tốc độ, máu...) thì lấy từ người chơi thật; ghi thì ghi vào bản bóng
      r.gm = { x: 0, y: 0 }; r.gi = {}; r.gpend = {};
    }
    return r;
  }
  function syncGhost(r) { // đặt người chơi bóng + con trỏ bóng theo trạng thái mới nhất của người kia
    const gp = r.gp;
    gp.x = r.x; gp.y = r.y; gp.faceX = r.faceX || 0; gp.faceY = r.faceY || 1; gp.moving = !!r.moving;
    const ax = r.ax === undefined ? r.x : r.ax, ay = r.ay === undefined ? r.y : r.ay;
    r.gm.x = ax - Math.floor(gp.x - canvas.width / 2); r.gm.y = ay - ARROW_H - Math.floor(gp.y - canvas.height / 2);
  }
  function buildGhost(src, name, r) {
    const re = /return (\w+);\s*\}\)\(\);/g; let m, last = null;
    while ((m = re.exec(src))) last = m;
    if (!last) throw new Error('không tìm thấy cuối module ' + name);
    src = src.slice(0, last.index) + last[1] + '._cd = cd; ' + src.slice(last.index); // để xoá hồi chiêu của bản bóng (hồi chiêu đã kiểm ở máy người dùng chiêu)
    const flags = new Proxy({}, { get: (t, k) => (k in t ? t[k] : 0), set: (t, k, v) => { t[k] = v; return true; } }); // tiến độ nhiệm vụ của bản bóng: bỏ riêng, không cộng cho người xem
    const fn = new Function('window', 'player', 'mouse', 'say', 'shake', 'mana', 'ui', 'closeUi', 'hitZombie', 'hitSpider', 'attackAnimal', 'witchFlags', 'floaters', src + '\nreturn ' + name + ';');
    return fn({}, r.gp, r.gm, noop, 0, 1e9, null, noop, noop, noop, noop, flags, []);
  }
  function getGhost(r, kind) {
    ghostBase(r);
    if (r.gi[kind]) return Promise.resolve(r.gi[kind]);
    if (!r.gpend[kind]) r.gpend[kind] = ghostSrc(kind).then((src) => { r.gi[kind] = buildGhost(src, GHOST_FILES[kind][1], r); return r.gi[kind]; }).catch((e) => { r.gpend[kind] = null; console.warn('Không dựng được hiệu ứng chiêu:', e.message); return null; });
    return r.gpend[kind];
  }
  const kindOf = (s) => (s.el === 'fire' ? 'fire' : s.el === 'ice' ? 'ice' : s.el === 'arcane' ? 'arcane' : (window.ExtraMagic && ExtraMagic.owns(s.el)) ? 'extra' : null);

  function onSpell(from, msg) {
    if (msg.l !== layer) return;
    const s = witchSkill(msg.id); if (!s) return;
    let r = remotes.get(from);
    if (!r) { r = { x: msg.x, y: msg.y, tx: msg.x, ty: msg.y, animTime: 0, atk: 0, layer: msg.l }; remotes.set(from, r); }
    r.ax = msg.ax; r.ay = msg.ay; r.x = msg.x; r.y = msg.y; r.faceX = msg.fx; r.faceY = msg.fy;
    const kind = kindOf(s);
    if (!kind) { // phép thường: hồi phục / bước gió / khiên chỉ có tia sáng quanh người
      const c = s.id === 'heal' ? '#4cd964' : s.id === 'wind' ? '#bfe9ff' : '#8ab4ff';
      burst(msg.x, msg.y - 14, c, 14, 130, -60);
      if (s.id === 'heal') floaters.push({ x: msg.x, y: msg.y - 50, text: '+' + (s.heal || ''), life: 1.2, color: '#4cd964' });
      return;
    }
    if (s.id === 'dimension') { burst(msg.x, msg.y - 20, '#a26bff', 24, 220, 100); return; } // chiêu cuối Không Gian mở bản đồ chọn điểm: chỉ hiện tia sáng
    getGhost(r, kind).then((g) => {
      if (!g || layer !== msg.l || !remotes.has(from)) return;
      syncGhost(r);
      r.gp.x = msg.x; r.gp.y = msg.y;                 // điểm xuất phát đúng lúc tung chiêu
      if (g._cd) for (const k in g._cd) g._cd[k] = 0;
      if (kind === 'extra' && g.setElement) g.setElement(s.el);
      try { g.cast(s); } catch (e) { console.warn('Lỗi dựng chiêu', s.id, e); }
    });
  }

  // Móc update / draw của 4 module phép: chạy thêm các bản bóng của người chơi khác
  [['FireMagic', 'fire'], ['IceMagic', 'ice'], ['ArcaneMagic', 'arcane'], ['ExtraMagic', 'extra']].forEach(([name, kind]) => {
    const M = window[name]; if (!M) return;
    const ou = M.update, od = M.draw;
    M.update = function (dt) {
      ou.apply(this, arguments);
      if (!role) return;
      for (const r of remotes.values()) {
        const g = r.gi && r.gi[kind]; if (!g || r.layer !== layer) continue;
        syncGhost(r);
        try { g.update(dt); } catch (e) { /* bỏ qua lỗi bản bóng */ }
      }
    };
    M.draw = function (camX, camY) {
      od.apply(this, arguments);
      if (!role) return;
      for (const r of remotes.values()) {
        const g = r.gi && r.gi[kind]; if (!g || r.layer !== layer) continue;
        try { g.draw(camX, camY); } catch (e) { /* bỏ qua lỗi vẽ */ }
      }
    };
  });

  // Phát chiêu của mình: castSpell thành công (mana bị trừ) thì báo cho người kia
  const origCastSpell = castSpell;
  castSpell = function (id) {
    const m0 = mana;
    origCastSpell(id);
    if (role && mana < m0 && layer !== 2) { const a = aimNow(); broadcast({ t: 'spell', id, x: Math.round(player.x), y: Math.round(player.y), fx: player.faceX, fy: player.faceY, ax: a.x, ay: a.y, l: layer }); }
  };

  // ---------- Mạng ----------
  function send(msg) { for (const c of conns.values()) if (c.open) c.send(msg); }
  function broadcast(msg, exceptId) {
    for (const [id, c] of conns) if (id !== exceptId && c.open) c.send(msg);
  }

  const mapsOf = (n) => (layer === n ? { changes, damage } : (layerStore[n] ? { changes: layerStore[n].changes, damage: layerStore[n].damage } : null)); // bản đồ ô của tầng n (đang đứng thì lấy bản sống)
  function snapshot() { // ô đã sửa trên mặt đất + hầm mỏ; khoá dạng 'r..'/'s..'/'c..' là dữ liệu phụ, vẫn gửi nguyên
    const w = mapsOf(0) || { changes, damage }, mn = mapsOf(1);
    return { seed: worldSeed, changes: [...w.changes.entries()], damage: [...w.damage.entries()], mine: mn ? { changes: [...mn.changes.entries()], damage: [...mn.damage.entries()] } : null, drops: itemDrops.filter((d) => d._did || d.layer === 0).map((d) => { if (!d._did) d._did = dropTag + (++dropCnt); return packDrop(d); }), dayT: world.dayT, day: world.day };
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
        layerStore[1] = null; // hầm mỏ cũ của khách thuộc thế giới khác, bỏ đi; thay bằng ô đã đào của host (hầm sinh theo seed)
        if (msg.mine) { layerStore[1] = newLayerState(); (msg.mine.changes || []).forEach(([k, v]) => layerStore[1].changes.set(k, v)); (msg.mine.damage || []).forEach(([k, v]) => layerStore[1].damage.set(k, v)); }
        noSave = true; // mặc định không ghi đè ô lưu của khách bằng thế giới của host...
        { // ...nhưng xin menu một ô riêng cho bản sao co-op (ô cũ của khách không bị đụng tới); hết ô trống thì không lưu
          const si = window.MenuCoop ? MenuCoop.adoptGuestSlot(msg.seed | 0, 'Co-op ' + roomCode) : -1;
          if (si >= 0) { noSave = false; say('Đã vào phòng! Thế giới + nhân vật được lưu thành bản sao ở ô ' + (si + 1)); }
          else say('Đã vào phòng! (hết ô lưu trống nên không lưu game co-op)');
        }
        setStatus('');
        break;
      }
      case 'edit': {
        const m = msg.m || 'changes', ly = msg.ly || 0; // ly: 0 = mặt đất, 1 = hầm mỏ
        let target;
        if (layer === ly) target = m === 'damage' ? damage : changes;
        else { if (ly === 1 && !layerStore[1]) layerStore[1] = newLayerState(); target = layerStore[ly] && layerStore[ly][m]; } // tầng khác đang cất trong layerStore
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
        if (z && !z.dead) {
          const isMob = !z.boss && !z.plant && !z.final && !z.mine && !z.volc && !z.guard;
          origHitZ(z, msg.dmg, { x: r ? r.x : z.x, y: r ? r.y : z.y });
          if (isMob) hitFx(z.x, z.y - 62, z.y - 28, msg.dmg, '#7fa83a', from);
        }
        break;
      }
      case 'hits': { // khách đánh nhện: host trừ máu
        const sp = spiders.find((q) => q._id === msg.id), r = remotes.get(from);
        if (sp && !sp.dead && layer !== 2) { origHitS(sp, msg.dmg, { x: r ? r.x : sp.x, y: r ? r.y : sp.y }); hitFx(sp.x, sp.y - 44, sp.y - 12, msg.dmg, '#6b3a8a', from); }
        break;
      }
      case 'hfx': // hiệu ứng trúng đòn do người kia gây ra (host phát). Màu khác '#ffe07a' để game-feel.js không cộng XP / rung màn hình cho đòn của người khác
        if (role === 'guest' && layer === 0) { floaters.push({ x: msg.x, y: msg.y, text: '-' + msg.d, life: 0.9, color: '#ffe27a' }); burst(msg.x, msg.by, msg.c, 6, 150); }
        break;
      case 'ping': if (role === 'guest') send({ t: 'pong', ts: msg.ts }); break; // host đo ping từng khách
      case 'pong': if (role === 'host') { const v = Math.max(1, Math.round(performance.now() - msg.ts)), o = pings.get(from); pings.set(from, o ? Math.round(o * 0.5 + v * 0.5) : v); renderRoom(); } break;
      case 'roster': if (role === 'guest') { roster = msg.list || []; lastRoster = performance.now(); renderRoom(); } break;
      case 'kick': if (role === 'guest') kicked(); break;
      case 'spell': onSpell(from, msg); if (role === 'host') broadcast(msg, from); break;
      case 'hita': {
        const i = animals.findIndex((q) => q._id === msg.id);
        if (i >= 0 && layer === 0) { const a = animals[i]; a.hp -= msg.d; a.barUntil = gameTime + 6; if (ANIMALS[a.kind].fight && !a.tame) { a.state = 'chase'; a.t = 12; a.atkT = 0; a._ch = from; } else { a.state = 'flee'; a.t = 3; } hitFx(a.x, a.y - 44, a.y - 16, msg.d, '#c33', from); if (a.hp <= 0) animals.splice(i, 1); }
        break;
      }
      case 'pos': {
        let r = remotes.get(from);
        if (!r) { r = { x: msg.x, y: msg.y, animTime: 0, atk: 0 }; remotes.set(from, r); }
        r._seen = performance.now();
        if (msg.a && !(r.atk > 0)) r.atk = ATTACK_TIME; r.sw = msg.sw || null;
        if (msg.ax !== undefined) { r.ax = msg.ax; r.ay = msg.ay; }
        if (typeof msg.hp === 'number') r.hp = msg.hp;
        Object.assign(r, { tx: msg.x, ty: msg.y, faceX: msg.fx, faceY: msg.fy, moving: !!msg.m, running: !!msg.r, layer: msg.l, name: msg.n || 'Khách', bt: msg.bt | 0, bd: msg.bd || 0, bp: msg.bp || 0, hk: msg.hk || '' });
        if (role === 'host') broadcast(msg, from); // gói tin chuyển tiếp mang id nguồn qua trường src
        break;
      }
      case 'pvp': { // đòn đánh giữa người chơi: máy người bị đánh tự trừ máu (host chỉ chuyển tiếp)
        if (msg.to === myId()) pvpHurt(msg);
        else if (role === 'host') { const c = conns.get(msg.to); if (c && c.open) c.send(msg); }
        break;
      }
      case 'chat': onChat(from, msg); break;
      case 'chests': if (role === 'guest') { if ((msg.ly || 0) === 0) pendingChests = msg.l; if (layer === (msg.ly || 0)) applyChests(msg.l, msg.ly || 0); } break;
      case 'chestgone': { // ai đó đã mở rương: host xoá rồi phát lại danh sách
        if (role === 'host') { removeChestAt(msg.tx, msg.ty, msg.ly); broadcastChests(); }
        break;
      }
      case 'strike': if (role === 'guest' && layer === 0) strikes.push({ x: msg.x, y: msg.y, t: 0, variant: msg.v, hit: false }); break;
      case 'met': if (role === 'guest' && layer === 0) meteors.push({ x: msg.x, y: msg.y, t: 0, boom: false }); break;
      case 'bye': remotes.delete(msg.id); break;
      case 'boat': onBoatMsg(from, msg); break;
      case 'mchest': onMineChest(from, msg); break;
      case 'mchests': if (role === 'guest') (msg.l || []).forEach(([tx, ty, r, z]) => onMineChest(null, { a: 'add', tx, ty, r, z })); break;
      case 'ainter': if (role === 'host') hostAnimalInteract(from, msg); break;
      case 'ares': if (role === 'guest') { if (msg.ok && msg.item) inv[msg.item] = Math.max(0, (inv[msg.item] || 0) - 1); (msg.m || []).forEach((t) => say(t)); } break;
      case 'arw': if (msg.l === layer) ghostArrows.push({ x: msg.x, y: msg.y, vx: msg.vx, vy: msg.vy, dist: 0, r: msg.r }); if (role === 'host') broadcast(msg, from); break;
      case 'lk': onLock(from, msg); break;
      case 'npc': if (role === 'guest') applyNpc(msg); break;
      case 'vinf': if (role === 'guest') npcInfected(msg.id); break;
      case 'hs': hsApply(msg); if (role === 'host') broadcast(msg, from); break;
      case 'hsAll': if (role === 'guest') (msg.l || []).forEach(hsApply); break;
      case 'cont': onCont(from, msg); break;
      case 'boats': if (role === 'guest') { // thuyền đậu hiện có của host (khách thay hẳn danh sách của mình)
        knownBoats.clear();
        placedBoats.splice(0, placedBoats.length, ...(msg.l || []).map((b) => { knownBoats.add(b.id); return { x: b.x, y: b.y, flip: !!b.f, _bid: b.id }; }));
        gotBoats = true;
      } break;
      case 'time':
        if (role === 'guest') { // khách theo thời tiết của host, không tự bắt đầu mưa / sét
          world.dayT = msg.dayT; world.day = msg.day;
          if (typeof msg.fc === 'number') farmClock = msg.fc; // cây trồng lớn cùng nhịp với host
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
        c.send({ t: 'boats', l: placedBoats.map(packBoat) });
        c.send({ t: 'mchests', l: (chestsOf(1) || []).filter((q) => q.mine).map((q) => [q.tx, q.ty, q.rare ? 1 : 0, q.mine]) });
        c.send({ t: 'hsAll', l: [...houseState].map(([k, st]) => hsPack(k, st)) });
        c.send({ t: 'cont', c: 'all', s: [...(layer0('s') || [])], f: [...(layer0('f') || [])] });
        say('Có người vào phòng');
      }
      updateCount();
    });
    // Host chuyển tiếp 'pos' kèm id nguồn để khách phân biệt từng người
    c.on('data', (m) => {
      if (role === 'host' && m && (m.t === 'pos' || m.t === 'spell')) { m.src = c.peer; }
      onData(m && m.src ? m.src : c.peer, m);
    });
    const drop = () => { conns.delete(c.peer); remotes.delete(c.peer); pings.delete(c.peer); if (role === 'host') broadcast({ t: 'bye', id: c.peer }); updateCount(); if (role === 'guest') setStatus('Mất kết nối với host'); };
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
    prefetchGhosts();
    try { await loadPeerJs(); } catch (e) { return setStatus(e.message); }
    stop(true);
    const code = makeCode();
    peer = new Peer(ID_PREFIX + code);
    role = 'host';
    roomCode = code;
    peer.on('open', () => { setStatus(''); showCode(code); });
    peer.on('connection', wire);
    peer.on('error', (e) => { setStatus('Lỗi: ' + (e.type || e.message)); if (e.type === 'unavailable-id') { stop(); host({ cheats: cheatsOn }); } });
  }

  async function join(code) {
    code = (code || '').trim().toUpperCase();
    if (code.length !== 5) return setStatus('Mã phòng gồm 5 ký tự');
    roomCode = code;
    setStatus('Đang vào phòng...');
    prefetchGhosts();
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
    conns.clear(); remotes.clear(); pings.clear(); roster = [];
    if (peer) { try { peer.destroy(); } catch (e) { /* bỏ qua */ } peer = null; }
    role = null;
    if (!silent) { setStatus('Đã thoát co-op (tải lại trang để về ô lưu của bạn)'); showCode(''); updateCount(); }
  }

  // ---------- Giao diện: bảng phòng (nút 👥) chỉ có danh sách người chơi + ping; chủ phòng có thể kick ----------
  const css = document.createElement('style');
  css.textContent = '#mp-btn{position:fixed;left:8px;bottom:8px;z-index:60;width:40px;height:40px;border-radius:50%;border:2px solid #e0a94a;background:#241046e6;color:#fff;font-size:20px;cursor:pointer;box-shadow:0 0 10px #000a}' +
    '#mp-btn:hover{background:#5a2aa0}' +
    '#mp-panel{position:fixed;left:8px;bottom:56px;z-index:60;width:290px;padding:12px 14px;border-radius:14px;background:linear-gradient(#3a1a6bf2,#241046f2);border:2px solid #e0a94a;box-shadow:0 0 24px #000a;color:#f3e8ff;font:14px "Segoe UI",Roboto,Arial,sans-serif;display:none;user-select:none}' +
    '#mp-panel.open{display:block}' +
    '#mp-panel .mp-h{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px}#mp-panel .mp-h b{font-size:16px;color:#ffd36b}' +
    '#mp-panel .mp-code{font-weight:700;letter-spacing:3px;color:#9fe870}' +
    '#mp-panel .mp-row{display:flex;align-items:center;gap:8px;padding:6px 8px;margin:3px 0;border-radius:8px;background:#1a083899}' +
    '#mp-panel .mp-n{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}' +
    '#mp-panel .mp-p{font-variant-numeric:tabular-nums;font-size:13px;min-width:54px;text-align:right}' +
    '#mp-panel .mp-k{border:1px solid #b33;background:#8a2230;color:#fff;border-radius:6px;padding:3px 9px;font-size:12px;cursor:pointer}#mp-panel .mp-k:hover{background:#c0303f}#mp-panel .mp-k.ask{background:#e03a4a;font-weight:700}' +
    '#mp-panel .mp-empty{opacity:.75;padding:6px 2px}#mp-status{opacity:.85;font-size:12px;margin-top:6px;color:#ffb3b3}#mp-status:empty{display:none}' +
    '#mp-panel .mp-leave{width:100%;margin-top:8px;padding:6px;border-radius:8px;border:1px solid #e0a94a;background:#5a2aa0;color:#fff;cursor:pointer;font-size:13px}#mp-panel .mp-leave:hover{background:#7a3fd0}' +
    '#mp-kicked{position:fixed;inset:0;z-index:2000;background:#000c;display:flex;align-items:center;justify-content:center}#mp-kicked div{padding:26px 34px;border-radius:16px;border:3px solid #e0a94a;background:linear-gradient(#3a1a6b,#241046);color:#f3e8ff;font:600 22px "Segoe UI",Arial,sans-serif;text-align:center}#mp-kicked button{display:block;margin:18px auto 0;padding:8px 26px;border-radius:10px;border:2px solid #e0a94a;background:#5a2aa0;color:#fff;font:600 20px "Segoe UI",Arial,sans-serif;cursor:pointer}';
  document.head.appendChild(css);

  const btn = document.createElement('button'); btn.id = 'mp-btn'; btn.textContent = '👥'; btn.title = 'Phòng chơi';
  const panel = document.createElement('div'); panel.id = 'mp-panel';
  document.body.append(btn, panel);
  btn.onclick = () => { panel.classList.toggle('open'); renderRoom(); };
  panel.addEventListener('keydown', (e) => e.stopPropagation());
  panel.addEventListener('keyup', (e) => e.stopPropagation());

  let statusText = '', askKick = null, askT = 0;
  function setStatus(t) { statusText = t || ''; renderRoom(); }
  function showCode() { renderRoom(); }
  function updateCount() { renderRoom(); }
  try { myName = (localStorage.getItem('mp-name') || '').trim() || myName; } catch (e) { /* bỏ qua */ }

  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pingCls = (v) => (v == null ? '#cbb6f3' : v < 90 ? '#6fdc4a' : v < 200 ? '#ffd36b' : '#ff6b6b');
  function roomList() { // [{ id, name, ping, host }]
    if (role === 'host') {
      const l = [{ id: 'host', name: myName, ping: null, host: 1 }];
      for (const id of conns.keys()) { const r = remotes.get(id); l.push({ id, name: (r && r.name) || 'Khách', ping: pings.get(id) }); }
      return l;
    }
    if (role === 'guest') return roster;
    return [];
  }
  function renderRoom() {
    if (!panel.classList.contains('open')) return;
    const l = roomList();
    let h = '<div class="mp-h"><b>Phòng chơi</b><span class="mp-code">' + esc(roomCode) + '</span></div>';
    if (!role) h += '<div class="mp-empty">Chưa ở trong phòng nào.</div>';
    else if (!l.length) h += '<div class="mp-empty">Đang kết nối…</div>';
    else for (const x of l) {
      const pv = x.host ? 'Chủ phòng' : x.ping == null ? '…' : x.ping + ' ms';
      h += '<div class="mp-row"><span class="mp-n">' + (x.host ? '👑 ' : '') + esc(x.name) + '</span><span class="mp-p" style="color:' + (x.host ? '#ffd36b' : pingCls(x.ping)) + '">' + pv + '</span>' +
        (role === 'host' && !x.host ? '<button class="mp-k' + (askKick === x.id ? ' ask' : '') + '" data-kick="' + esc(x.id) + '">' + (askKick === x.id ? 'Chắc chưa?' : 'Kick') + '</button>' : '') + '</div>';
    }
    h += '<div id="mp-status">' + esc(statusText) + '</div>';
    if (role && window.Friends) { // mời bạn bè online vào phòng, không cần nhập mã
      const fl = window.Friends.onlineList();
      h += '<div class="mp-h" style="margin-top:10px"><b style="font-size:14px">Mời bạn bè</b></div>' + (fl.length
        ? fl.map((f) => '<div class="mp-row"><span class="mp-n">' + esc(f.name) + '</span><button class="mp-k" style="background:#2a7a3a;border-color:#4c4" data-finv="' + esc(f.code) + '">Mời</button></div>').join('')
        : '<div class="mp-empty">Chưa có bạn bè nào online.</div>');
    }
    if (role) h += '<button class="mp-leave" data-leave="1">Rời phòng</button>';
    panel.innerHTML = h;
  }
  panel.addEventListener('click', (e) => {
    const k = e.target.closest('[data-kick]'), lv = e.target.closest('[data-leave]'), fi = e.target.closest('[data-finv]');
    if (fi) { setStatus(window.Friends ? window.Friends.invite(fi.dataset.finv) : ''); return; }
    if (k) {
      const id = k.dataset.kick;
      if (askKick === id && performance.now() - askT < 3000) { askKick = null; kick(id); }
      else { askKick = id; askT = performance.now(); setTimeout(() => { if (askKick === id) { askKick = null; renderRoom(); } }, 3000); }
      renderRoom();
    } else if (lv) leaveRoom();
  });

  function kick(id) { // chủ phòng đuổi một khách
    const c = conns.get(id); if (!c) return;
    try { c.send({ t: 'kick' }); } catch (e) { /* bỏ qua */ }
    setTimeout(() => { try { c.close(); } catch (e) { /* bỏ qua */ } }, 250);
    conns.delete(id); remotes.delete(id); pings.delete(id); broadcast({ t: 'bye', id });
    renderRoom();
  }
  function kicked() { // khách bị đuổi
    stop(true);
    const ov = document.createElement('div'); ov.id = 'mp-kicked';
    ov.innerHTML = '<div>Bạn đã bị chủ phòng đuổi khỏi phòng.<button>OK</button></div>';
    ov.querySelector('button').onclick = () => location.reload(); // về menu chính, ô lưu của bạn không bị đụng tới
    document.body.appendChild(ov);
  }
  function leaveRoom() {
    try { saveGame(); } catch (e) { /* bỏ qua; khách chưa có ô co-op thì saveGame tự bỏ qua */ }
    stop(true); location.reload(); // về menu chính
  }

  // Chủ phòng: mỗi 2 giây đo ping từng khách và gửi danh sách (tên + ping) cho mọi người
  let lastPub = '';
  setInterval(() => {
    const cur = window.Coop ? window.Coop.room() : ''; if (cur !== lastPub) { lastPub = cur; if (window.Friends) window.Friends.presence(); } // báo bạn bè khi mở / rời phòng
    if (role === 'host') {
      const now = performance.now();
      for (const c of conns.values()) if (c.open) c.send({ t: 'ping', ts: now });
      broadcast({ t: 'roster', list: roomList().map((x) => ({ id: x.id, name: x.name, ping: x.ping, host: x.host ? 1 : 0 })) });
    } else if (role === 'guest' && lastRoster && performance.now() - lastRoster > 8000 && !statusText) setStatus('Mất kết nối với host');
    renderRoom();
  }, 2000);


  // ---------- Rương: host quyết định chỗ sinh; ai mở thì rương biến mất ở mọi máy (ngoài trời + rương báu Cổng Hỗn Nguyên) ----------
  const chestsOf = (ly) => (layer === ly ? chests : layerStore[ly] && layerStore[ly].chests) || null;
  const syncable = (c, ly) => !c.house && !c.mine && (ly === 3 ? !!c.omni : !c.omni);
  const myArena = () => layer === 3 && arena && arena.kind === 'omni';
  function broadcastChests() {
    for (const ly of [0, 3]) {
      const arr = chestsOf(ly); if (!arr) continue;
      if (ly === 3 && layer !== 3) continue;
      broadcast({ t: 'chests', ly, l: arr.filter((c) => syncable(c, ly)).map((c) => [c.tx, c.ty, c.rare ? 1 : 0, c.legend ? 1 : 0, c.volc ? 1 : 0, c.ice ? 1 : 0, c.rare ? guardsAlive(c) : 0, c.wait || 0, c.drop || 0]) });
    }
  }
  function applyChests(list, ly) {
    if (ly === undefined) ly = 0;
    const arr = chestsOf(ly); if (!arr) return;
    if (ly === 0) pendingChests = null;
    const want = new Map(list.map((e) => [e[0] + ',' + e[1], e]));
    for (let i = arr.length - 1; i >= 0; i--) if (syncable(arr[i], ly) && !want.has(arr[i].tx + ',' + arr[i].ty)) arr.splice(i, 1);
    for (const [k, e] of want) {
      let c = arr.find((q) => q.tx === e[0] && q.ty === e[1]);
      if (!c) {
        c = { tx: e[0], ty: e[1], t: Math.random() * 6, rare: !!e[2], legend: !!e[3], volc: !!e[4], ice: !!e[5] };
        if (ly === 3) Object.assign(c, { omni: true, legend: true, wait: e[7], drop: e[8] });
        arr.push(c);
      }
      c._g = e[6];
    }
  }
  function removeChestAt(tx, ty, ly) {
    const arr = chestsOf(ly || 0); if (!arr) return;
    const i = arr.findIndex((c) => c.tx === tx && c.ty === ty && syncable(c, ly || 0)); if (i >= 0) arr.splice(i, 1);
  }
  const origSpawnChest = spawnChest;
  spawnChest = function (...a) { return role === 'guest' ? null : origSpawnChest(...a); }; // khách không tự sinh rương
  const origOpenChest = openChest;
  openChest = function (c) {
    if (c === undefined) c = nearestChest(90);
    const ly = layer === 3 ? 3 : 0;
    if (!role || !c || (layer !== 0 && layer !== 3) || !syncable(c, ly)) return origOpenChest(c);
    if (role === 'guest' && c.rare && c._g > 0) { say('Còn zombie canh giữ rương này'); return; }
    const had = chests.includes(c);
    origOpenChest(c);
    if (had && !chests.includes(c)) {
      if (role === 'host') broadcastChests(); else send({ t: 'chestgone', tx: c.tx, ty: c.ty, ly });
    }
  };

  // ---------- Sét + thiên thạch: host sinh, khách dựng lại đúng chỗ ----------
  const origSpawnStrike = spawnStrike;
  spawnStrike = function () {
    if (role === 'guest') return;
    const n0 = strikes.length; origSpawnStrike();
    if (role === 'host' && strikes.length > n0) { const s = strikes[strikes.length - 1]; broadcast({ t: 'strike', x: Math.round(s.x), y: Math.round(s.y), v: s.variant }); }
  };
  const origSpawnMeteor = spawnMeteor;
  spawnMeteor = function () {
    if (role === 'guest') return false;
    const n0 = meteors.length, ok = origSpawnMeteor();
    if (role === 'host' && meteors.length > n0) { const m = meteors[meteors.length - 1]; broadcast({ t: 'met', x: Math.round(m.x), y: Math.round(m.y) }); }
    return ok;
  };
  // Khách: mảnh thiên thạch / than do sét... đã có từ host (đồ rơi được đồng bộ) -> không tự sinh thêm
  function noLoot(fn, dt) {
    if (role !== 'guest') return fn(dt);
    const sl = window.spawnLoot; window.spawnLoot = () => {};
    try { return fn(dt); } finally { window.spawnLoot = sl; }
  }
  const origUpdMeteors = updateMeteors, origUpdStrikes = updateStrikes;
  updateMeteors = function (dt) { return noLoot(origUpdMeteors, dt); };
  updateStrikes = function (dt) { return noLoot(origUpdStrikes, dt); };

  // ---------- Boss: host chạy AI (nhắm người chơi GẦN NHẤT, kể cả khách); khách chỉ dựng bản rối + tự tính đòn trúng mình ----------
  const rawUB = { volc: window.VolcBoss && VolcBoss.updateBoss, final: window.FinalBoss && FinalBoss.updateBoss, golem: updateGolem, croc: updateBoss };
  const origCreateGolem = createGolem;
  function withTarget(z, fn) { // host: tạm đặt "người chơi" = khách gần boss nhất để AI đuổi / nhắm khách; sát thương do máy khách tự tính
    if (role !== 'host') return fn();
    let best = null, bd = deathScreen ? Infinity : Math.hypot(player.x - z.x, player.y - z.y);
    for (const r of remotes.values()) { if (r.layer !== layer) continue; const d = Math.hypot(r.x - z.x, r.y - z.y); if (d < bd) { bd = d; best = r; } }
    if (!best) return fn();
    const px = player.x, py = player.y, h = hurt;
    player.x = best.x; player.y = best.y; hurt = () => {};
    try { return fn(); } finally { player.x = px; player.y = py; hurt = h; }
  }
  const wrapUB = (raw) => function (z, dt) { if (role === 'guest' && z._rid) return; return withTarget(z, () => raw(z, dt)); };
  updateBoss = wrapUB(rawUB.croc);
  updateGolem = wrapUB(rawUB.golem);
  if (window.VolcBoss) VolcBoss.updateBoss = wrapUB(rawUB.volc);
  if (window.FinalBoss) FinalBoss.updateBoss = wrapUB(rawUB.final);
  // Zombie / nhện thường: mỗi con đuổi người chơi GẦN NHẤT (host hoặc khách). Khách tự tính cú cắn trúng mình (xem updateZombies của khách)
  const rawUZ = updateZombie, rawUS = updateSpider;
  updateZombie = function (z, dt) { return role === 'host' && !z.boss && !z.plant ? withTarget(z, () => rawUZ(z, dt)) : rawUZ(z, dt); };
  updateSpider = function (sp, dt) { return role === 'host' && !sp.slime ? withTarget(sp, () => rawUS(sp, dt)) : rawUS(sp, dt); };
  const origKillBoss = killBoss;
  killBoss = function (z) { // bản rối không tự "chết" (trạng thái chết lấy từ host); rương + đồ rơi tới từ host
    if (role === 'guest' && z._rid) { z.dead = true; z.aggro = false; return; }
    return origKillBoss(z);
  };
  createGolem = function (...a) { return role === 'guest' ? null : origCreateGolem(...a); };
  if (typeof updateGolemSpawn === 'function') { const o = updateGolemSpawn; updateGolemSpawn = function (dt) { if (role === 'guest') return; return o(dt); }; }
  if (typeof updateBossSpawn === 'function') { const o = updateBossSpawn; updateBossSpawn = function (...a) { if (role === 'guest') return; return o(...a); }; }
  if (window.FinalBoss) { const o = FinalBoss.enter; FinalBoss.enter = function () { if (role === 'guest') { FinalBoss.clear(); return; } return o(); }; }
  if (window.VolcBoss) { // khách vẫn chạy đạn / vũng lửa của boss (nhắm vào mình), nhưng không được tự dựng boss khi tới gần hang
    const oU = VolcBoss.update, bdGet = bossDeaths.get.bind(bossDeaths);
    bossDeaths.get = (k) => (role === 'guest' && typeof k === 'string' && k.startsWith('volc:') ? gameTime : bdGet(k));
    VolcBoss.update = function (dt) { return oU(dt); };
  }

  // ---------- Chat: bấm T (máy tính) hoặc nút 💬 (điện thoại / iPad) để gõ, Enter gửi, Esc đóng ----------
  // Khung chat nằm giữa phía trên màn hình. Lịch sử luôn hiện mờ; bấm T hoặc có tin mới
  // thì hiện rõ 10 giây rồi mờ lại.
  const CHAT_BRIGHT_MS = 10000, CHAT_MAX_LINES = 50;
  const chatCss = document.createElement('style');
  chatCss.textContent =
    '#mp-chat{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:59;width:min(440px,52vw);display:none;flex-direction:column;gap:6px;pointer-events:none;font:14px "Segoe UI",Roboto,Arial,sans-serif}' +
    '#mp-chatlog{max-height:9.6em;overflow:hidden;padding:4px 6px;border-radius:8px;background:transparent;opacity:.4;transition:opacity .8s,background .8s;scrollbar-width:thin}' +
    '#mp-chatlog .l{margin:1px 0;color:#fff;line-height:1.2em;text-shadow:0 1px 2px #000,0 0 3px #000;word-break:break-word}' +
    '#mp-chatlog .l b{color:#ffd36b}#mp-chatlog .l.sys{color:#9fe870}' +
    '#mp-chat.bright #mp-chatlog{opacity:1;background:#0008}' +
    '#mp-chat.open #mp-chatlog{overflow-y:auto;pointer-events:auto;max-height:14.4em}' +
    '#mp-chatbox{display:none;gap:6px;pointer-events:auto}#mp-chat.open #mp-chatbox{display:flex}' +
    '#mp-chatbox input{flex:1;min-width:0;padding:8px 10px;border-radius:8px;border:2px solid #e0a94a;background:#241046;color:#fff;font:16px "Segoe UI",Roboto,Arial,sans-serif;outline:none}' +
    '#mp-chatbox button{padding:0 14px;border-radius:8px;border:2px solid #e0a94a;background:#5a2aa0;color:#fff;font:600 15px "Segoe UI",Arial,sans-serif;cursor:pointer}' +
    '#mp-chatbtn{position:fixed;left:8px;top:45%;z-index:60;width:46px;height:46px;border-radius:50%;border:2px solid #e0a94a;background:#3a1a6bd9;color:#fff;font-size:22px;display:none;cursor:pointer;touch-action:manipulation}';
  document.head.appendChild(chatCss);
  const chatWrap = document.createElement('div'); chatWrap.id = 'mp-chat';
  const chatLog = document.createElement('div'); chatLog.id = 'mp-chatlog';
  const chatBox = document.createElement('div'); chatBox.id = 'mp-chatbox';
  chatBox.innerHTML = '<input type="text" maxlength="120" placeholder="Nhập tin nhắn…" autocomplete="off" enterkeyhint="send"><button type="button">Gửi</button>';
  chatWrap.append(chatLog, chatBox);
  const chatIn = chatBox.querySelector('input'), chatSend = chatBox.querySelector('button');
  const chatBtn = document.createElement('button'); chatBtn.id = 'mp-chatbtn'; chatBtn.textContent = '💬'; chatBtn.title = 'Chat';
  document.body.append(chatWrap, chatBtn);
  const isTouch = () => (window.matchMedia && matchMedia('(pointer:coarse)').matches) || 'ontouchstart' in window;
  let chatOpen = false, lastChatSent = 0, brightTimer = 0;

  // Hiện rõ khung chat trong 10 giây (đếm lại từ đầu mỗi lần gọi); đang gõ thì giữ rõ
  function brightenChat() {
    chatWrap.classList.add('bright');
    clearTimeout(brightTimer);
    brightTimer = setTimeout(() => { if (!chatOpen) chatWrap.classList.remove('bright'); }, CHAT_BRIGHT_MS);
  }
  function scrollChatToEnd() { chatLog.scrollTop = chatLog.scrollHeight; }

  function addChat(name, text, sys) {
    const d = document.createElement('div'); d.className = 'l' + (sys ? ' sys' : '');
    if (sys) d.textContent = text; else { const b = document.createElement('b'); b.textContent = name + ': '; d.append(b, document.createTextNode(text)); }
    chatLog.appendChild(d);
    while (chatLog.children.length > CHAT_MAX_LINES) chatLog.firstChild.remove();
    scrollChatToEnd();
    brightenChat();
  }
  function onChat(from, msg) {
    const text = String(msg.m || '').slice(0, 120); if (!text) return;
    let name = String(msg.n || 'Khách').slice(0, 24);
    if (role === 'host') { const r = remotes.get(from); if (r && r.name) name = r.name; broadcast({ t: 'chat', n: name, m: text }, from); }
    addChat(name, text);
  }
  function openChat() {
    if (!role || chatOpen) return;
    chatOpen = true; window.CHEAT_OPEN = true;
    try { for (const k in keys) keys[k] = false; } catch (e) { /* bỏ qua */ }
    chatWrap.classList.add('open', 'bright'); clearTimeout(brightTimer);
    scrollChatToEnd();
    setTimeout(() => chatIn.focus(), 0);
  }
  function closeChat() {
    if (!chatOpen) return;
    chatOpen = false; window.CHEAT_OPEN = false;
    chatIn.value = ''; chatIn.blur(); chatWrap.classList.remove('open');
    scrollChatToEnd();
    brightenChat(); // đóng ô gõ: vẫn rõ thêm 10 giây rồi mờ lại
  }
  function submitChat() {
    const text = chatIn.value.trim().slice(0, 120);
    if (text && performance.now() - lastChatSent > 300) {
      lastChatSent = performance.now();
      addChat(myName, text);
      const m = { t: 'chat', n: myName, m: text };
      if (role === 'host') broadcast(m); else send(m);
    }
    closeChat();
  }
  chatIn.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); submitChat(); }
    else if (e.key === 'Escape') { e.preventDefault(); closeChat(); }
  });
  chatIn.addEventListener('keyup', (e) => e.stopPropagation());
  chatSend.addEventListener('click', submitChat);
  chatBtn.addEventListener('click', () => (chatOpen ? closeChat() : openChat()));
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyT' || e.repeat || chatOpen || !role || e.ctrlKey || e.metaKey || e.altKey) return;
    if (window.CHEAT_OPEN || (typeof deathScreen !== 'undefined' && deathScreen) || (typeof ui !== 'undefined' && ui)) return;
    e.preventDefault(); openChat();
  });
  // Khung chat chỉ hiện khi đang ở trong phòng; nút 💬 chỉ hiện trên thiết bị cảm ứng
  setInterval(() => {
    chatWrap.style.display = role ? 'flex' : 'none';
    chatBtn.style.display = role && isTouch() ? 'block' : 'none';
    if (!role && chatOpen) closeChat();
  }, 800);

  // ---------- THUYỀN 2 CHỖ ----------
  // Người chèo (bt=1) là người đang `boating`. Hành khách (bt=2) bấm E gần thuyền đó để ngồi ở đuôi thuyền, bấm E lần nữa để lên bờ.
  // Người chèo bấm E lên bờ khi còn hành khách -> hành khách tự thành người chèo (thuyền không bị bỏ lại giữa biển).
  // Thuyền đậu (placedBoats) đồng bộ bằng 'boat' add / del: so sánh danh sách mỗi khung hình (giống cách đồng bộ vật rơi).
  const SEAT_DX = 26, SEAT_DY = -6; // chỗ hành khách so với tâm thuyền (đuôi thuyền, phía sau người chèo)
  const myId = () => (peer && peer.id) || '';
  const flipOf = (faceX, old) => (faceX < 0 ? true : faceX > 0 ? false : old);
  const packBoat = (b) => { if (!b._bid) b._bid = myId() + ':' + (++boatSeq); return { id: b._bid, x: Math.round(b.x), y: Math.round(b.y), f: b.flip ? 1 : 0 }; };

  function myPassenger() { // người chèo: hành khách đang ngồi thuyền của mình (giữ người đã nhận, không đổi giữa chừng)
    const id = myId();
    const cur = remotes.get(curPass);
    if (cur && cur.bt === 2 && cur.bd === id && cur.layer === 0) return curPass;
    curPass = '';
    for (const [k, r] of remotes) if (r.bt === 2 && r.bd === id && r.layer === 0) { curPass = k; break; }
    return curPass;
  }
  function shoreSpot() { // ô đất liền gần nhất quanh mình (giống useBoat gốc)
    const cx = Math.floor(player.x / TILE), cy = Math.floor(player.y / TILE);
    let best = null, bd = 1e9;
    for (let r = 0; r <= 3; r++) for (let ox = -r; ox <= r; ox++) for (let oy = -r; oy <= r; oy++) {
      if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
      const c = tileCenter(cx + ox, cy + oy);
      if (collides(c.x, c.y, 9, true) || onBoatWater(c.x, c.y)) continue;
      const d = Math.hypot(c.x - player.x, c.y - player.y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function stopRiding() { rideOf = null; prevSeat = null; }
  function landPassenger(msg) {
    const s = shoreSpot();
    const deep = seaType(Math.floor(player.x / TILE), Math.floor((player.y + 6) / TILE)) >= 3;
    if (!s || deep) { // ngoài khơi: rớt xuống nước và bơi (thuyền vẫn do người chèo điều khiển)
      stopRiding();
      if (!isWaterAt(player.x, player.y) && lastBoat) { player.x = lastBoat.x; player.y = lastBoat.y; }
      splashIn(player.x, player.y);
      say('Bạn nhảy xuống nước và bơi! Lại gần thuyền bấm E để ngồi lại.');
      return;
    }
    stopRiding(); player.x = s.x; player.y = s.y; say(msg);
  }

  function boatTick() {
    for (const r of remotes.values()) r.flip = flipOf(r.faceX, !!r.flip);
    if (rideOf && layer !== 0) stopRiding();
    if (rideOf) {
      const d = remotes.get(rideOf);
      if (d && d.bt === 1 && d.layer === 0) {
        lastBoat = { x: d.x, y: d.y, flip: !!d.flip };
        if (d.bp && d.bp !== myId()) { const s = shoreSpot(); stopRiding(); if (s) { player.x = s.x; player.y = s.y; } say('Thuyền đã đủ 2 người'); }
        else if (prevSeat && Math.hypot(player.x - prevSeat.x, player.y - prevSeat.y) > 120) stopRiding(); // bị dịch chuyển / hồi sinh
        else { // ngồi yên theo thuyền
          const s = { x: d.x + (d.flip ? SEAT_DX : -SEAT_DX), y: d.y + SEAT_DY };
          player.x = s.x; player.y = s.y; prevSeat = s;
          player.moving = false; player.running = false; player.faceX = d.flip ? -1 : 1;
        }
      } else { // người chèo đã lên bờ / thoát phòng: ngồi lại thì chèo tiếp
        const b = lastBoat; stopRiding();
        if (b && onBoatWater(b.x, b.y)) { player.x = b.x; player.y = b.y; boating = true; boatFlip = b.flip; say('Người chèo đã rời thuyền, bạn chèo tiếp!'); }
        else { const s = shoreSpot(); if (s) { player.x = s.x; player.y = s.y; } }
      }
    }
    syncBoats();
  }

  const origUseBoat = useBoat;
  useBoat = function () {
    if (!role || layer !== 0) return origUseBoat();
    if (rideOf) { landPassenger('Đã lên bờ'); return true; }
    if (boating) {
      const hasP = !!myPassenger(), n = placedBoats.length;
      const ok = origUseBoat();
      if (hasP && !boating && placedBoats.length > n) placedBoats.pop(); // thuyền ở lại cho hành khách chèo tiếp, không đậu thêm
      return ok;
    }
    let best = null, bd = BOAT_BOARD_DIST; // thuyền có người chèo còn trống chỗ ngồi gần nhất
    for (const [id, r] of remotes) {
      if (r.bt !== 1 || r.layer !== 0 || r.bp) continue;
      const d = Math.hypot(r.x - player.x, r.y - player.y);
      if (d <= bd) { bd = d; best = id; }
    }
    const pb = nearestPlacedBoat(BOAT_BOARD_DIST);
    if (best && (!pb || bd < Math.hypot(pb.x - player.x, pb.y - player.y))) {
      rideOf = best; prevSeat = null;
      say('Đã ngồi lên thuyền, bấm E để lên bờ');
      return true;
    }
    return origUseBoat();
  };

  const claimed = new Map(); // id thuyền đậu mà mình vừa lên (để phân xử khi hai người lên cùng lúc)
  function syncBoats() {
    if (role !== 'host' && !gotBoats) return; // khách chờ danh sách thuyền của host rồi mới đồng bộ
    const cur = new Set();
    for (const b of placedBoats) {
      const known = !!b._bid && knownBoats.has(b._bid);
      const pk = packBoat(b); cur.add(pk.id);
      if (!known) { knownBoats.add(pk.id); broadcast({ t: 'boat', a: 'add', ...pk }); }
      else if ((b.hits || 0) !== (b._hs || 0)) { b._hs = b.hits || 0; broadcast({ t: 'boat', a: 'hit', id: pk.id, h: b._hs }); } // số nhát đập
    }
    for (const id of [...knownBoats]) if (!cur.has(id)) { knownBoats.delete(id); if (boating) claimed.set(id, performance.now()); broadcast({ t: 'boat', a: 'del', id, by: myId() }); }
  }
  function onBoatMsg(from, msg) {
    if (msg.a === 'add') {
      if (knownBoats.has(msg.id)) return;
      knownBoats.add(msg.id);
      placedBoats.push({ x: msg.x, y: msg.y, flip: !!msg.f, _bid: msg.id });
    } else if (msg.a === 'hit') {
      const b = placedBoats.find((x) => x._bid === msg.id);
      if (b) { b.hits = msg.h; b._hs = msg.h; b.shake = 0.25; }
    } else if (msg.a === 'del') {
      const at = claimed.get(msg.id);
      if (at !== undefined && boating && performance.now() - at < 2000 && msg.by && msg.by < myId()) { // hai người lên cùng một thuyền: mã nhỏ hơn thắng, người thua lên bờ
        claimed.delete(msg.id);
        const s = shoreSpot(); boating = false; if (s) { player.x = s.x; player.y = s.y; }
        say('Người khác lên thuyền này trước bạn');
      }
      knownBoats.delete(msg.id);
      const i = placedBoats.findIndex((b) => b._bid === msg.id);
      if (i >= 0) placedBoats.splice(i, 1);
    }
    if (role === 'host') broadcast(msg, from);
  }


  // ---------- NÔNG TRẠI / DÂN LÀNG + CHIẾN BINH / NHÀ + LỀU / RƯƠNG + LÒ ----------
  // Nông trại: ô ruộng + cây nằm trong `changes` nên đã đồng bộ khi gieo / nhổ; còn tưới và thu hoạch cây ra quả lại chỉ sửa trong object cây
  // (không qua changes.set) -> gửi lại cây sau mỗi lần tưới / thu hoạch.
  const resendCrop = (tx, ty) => { if (role && layer === 0) { const k = 'c' + tx + ',' + ty, c = changes.get(k); if (c) changes.set(k, c); } };
  const origWetCrop = wetCrop;
  wetCrop = function (tx, ty) { const ok = origWetCrop(tx, ty); if (ok) resendCrop(tx, ty); return ok; };
  const origHarvestCrop = harvestCrop;
  harvestCrop = function (tx, ty) { const r = origHarvestCrop(tx, ty); resendCrop(tx, ty); return r; };

  // Dân làng / người bán chợ / chiến binh + cung thủ: HOST chạy AI và gửi vị trí 5 lần / giây; khách chỉ nội suy (cờ `puppet`, survival.js bỏ qua AI của chúng).
  // Mỗi NPC có id cố định `_nid` = làng + số thứ tự lúc sinh (hai máy sinh giống hệt nhau từ seed). NPC mà host không gửi (làng host không ở gần) thì khách tự chạy như cũ.
  const vKey = (v) => v.cx + ',' + v.cy;
  const tagBatch = (arr, n0, pre, v) => { for (let i = n0; i < arr.length; i++) arr[i]._nid = pre + vKey(v) + ':' + (i - n0); };
  const origSpawnVillagers = spawnVillagers;
  spawnVillagers = function (v) { const n0 = villagers.length, w0 = warriors.length; origSpawnVillagers(v); tagBatch(villagers, n0, 'v', v); tagBatch(warriors, w0, 'w', v); };
  const origSpawnMarketPeople = spawnMarketPeople;
  spawnMarketPeople = function (v) { const n0 = villagers.length; origSpawnMarketPeople(v); tagBatch(villagers, n0, 'm', v); };
  const origInfectVillager = infectVillager;
  infectVillager = function (vl) { if (role === 'host' && vl._nid) broadcast({ t: 'vinf', id: vl._nid }); return origInfectVillager(vl); };

  function npcSnapshot() {
    const v = [], w = [];
    for (const n of villagers) if (n._nid) v.push([n._nid, Math.round(n.x), Math.round(n.y), n.face, n.state === 'idle' ? 0 : 1, n.inside ? 1 : 0]);
    for (const h of warriors) if (h._nid) w.push([h._nid, Math.round(h.x), Math.round(h.y), h.face, Math.round(h.hp), Math.round(h.down * 10) / 10, h.moving ? 1 : 0, h.running ? 1 : 0, Math.round(h.atkT * 100) / 100, h.atkAnim, h.hurtFlash > 0 ? 1 : 0]);
    return { t: 'npc', v, w };
  }
  function applyNpc(msg) {
    if (layer !== 0) return;
    const now = performance.now(), vm = new Map(), wm = new Map();
    for (const n of villagers) if (n._nid) vm.set(n._nid, n);
    for (const h of warriors) if (h._nid) wm.set(h._nid, h);
    const place = (n, x, y) => { n.puppet = true; n._pt = now; n.tx = x; n.ty = y; if (!n._pi || Math.hypot(n.x - x, n.y - y) > 160) { n.x = x; n.y = y; n._pi = true; } };
    for (const e of msg.v || []) {
      const n = vm.get(e[0]); if (!n) continue;
      place(n, e[1], e[2]); n.face = e[3]; n.state = e[4] ? 'walk' : 'idle'; n.inside = !!e[5];
    }
    for (const e of msg.w || []) {
      const h = wm.get(e[0]); if (!h) continue;
      place(h, e[1], e[2]); h.face = e[3]; h.hp = e[4]; h.down = e[5]; h.moving = !!e[6]; h.running = !!e[7]; h.atkT = e[8]; h.atkAnim = e[9] || h.atkAnim; h.hurtFlash = e[10] ? 0.2 : 0;
    }
  }
  function npcTick(dt) { // khách: trượt mượt tới vị trí host gửi; quá 3 giây không có tin thì NPC đó tự chạy lại
    const now = performance.now(), k = Math.min(1, dt * 10);
    for (const n of villagers) if (n.puppet) { if (now - n._pt > 3000) { n.puppet = false; continue; } n.x += (n.tx - n.x) * k; n.y += (n.ty - n.y) * k; }
    for (const h of warriors) if (h.puppet) {
      if (now - h._pt > 3000) { h.puppet = false; continue; }
      h.x += (h.tx - h.x) * k; h.y += (h.ty - h.y) * k;
      h.atkT = Math.max(0, h.atkT - dt); h.down = Math.max(0, h.down - dt);
    }
    if (layer === 0 && !villageNight()) for (const n of villagers) { // survival.js bỏ qua lời chào / rao hàng của NPC "puppet": làm lại ở đây theo vị trí của khách
      if (!n.puppet || n.inside) continue;
      const dp = Math.hypot(n.x - player.x, n.y - player.y);
      if (!n.greeted && dp < 110) { n.greeted = true; const g = n.v.isMarket ? MARKET_GREET : VILLAGER_GREET; n.say = { text: g[Math.floor(Math.random() * g.length)], t: 3 }; }
      if (n.greeted && dp > 320) n.greeted = false;
      if (n.seller && n.shop) {
        n.callT = (n.callT === undefined ? 3 : n.callT) - dt;
        if (n.callT <= 0) { n.callT = 7 + Math.random() * 9; const calls = MARKET_STALLS[n.shop.kind].calls; if (dp < 380 && !n.say) n.say = { text: calls[Math.floor(Math.random() * calls.length)], t: 3.2 }; }
      }
    }
  }
  function npcInfected(id) { // dân làng bị zombie cắn ở máy host (zombie mới tới qua gói 'mobs')
    const i = villagers.findIndex((n) => n._nid === id); if (i < 0) return;
    const vl = villagers[i]; villagers.splice(i, 1); vl.v.lost++;
    burst(vl.x, vl.y - 20, '#6a8f3a', 16, 200);
    floaters.push({ x: vl.x, y: vl.y - 60, text: 'Dân làng bị biến thành zombie!', life: 2.4, color: '#ff6a5a' });
  }
  function hostSpawnNearGuests() { // host sinh làng / chợ quanh cả khách (survival.js chỉ sinh quanh host) để NPC quanh khách cũng có AI
    for (const r of remotes.values()) {
      if (r.layer !== 0) continue;
      const rx0 = Math.floor(r.x / TILE / REG), ry0 = Math.floor(r.y / TILE / REG);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const v = villageForRegion(rx0 + dx, ry0 + dy);
        if (v && !v.spawned && Math.hypot(v.cx * TILE - r.x, v.cy * TILE - r.y) < 1500) spawnVillagers(v);
        for (const m of marketsForRegion(rx0 + dx, ry0 + dy)) {
          const mv = marketOf(m);
          if (!mv.spawned && Math.hypot(mv.cx * TILE - r.x, mv.cy * TILE - r.y) < 1500) spawnMarketPeople(mv);
        }
      }
    }
  }

  // Nhà + lều: đồ người chơi đặt bên trong (rương, lò, bàn...) nằm trong houseState, đồng bộ mỗi khi ai đó rời nhà / lưu game.
  // Host giữ bản chung (và lưu vào save của host), khách mới vào được host gửi cả bộ. Hai người cùng ở trong một căn thì người rời sau ghi đè.
  const hsPack = (k, st) => ({ k, g: [...st.gone], ct: !!st.chestTaken, s: st.saved && { c: [...st.saved.changes], r: [...st.saved.rodLife], f: [...st.saved.furnaces], t: [...st.saved.storages] } });
  const hsApply = (m) => houseState.set(m.k, { gone: new Set(m.g), chestTaken: !!m.ct, saved: m.s ? { changes: new Map(m.s.c), rodLife: new Map(m.s.r), furnaces: new Map(m.s.f), storages: new Map(m.s.t) } : null });
  const origStashHouse = stashHouse;
  stashHouse = function () {
    origStashHouse();
    if (role && layer === 2 && houseCur && houseCur.obj && houseCur.obj.key) { const st = houseState.get(houseCur.obj.key); if (st) broadcast({ t: 'hs', ...hsPack(houseCur.obj.key, st) }); }
  };

  // Rương gỗ + lò nung đặt ngoài trời: nội dung nằm trong `storages` / `furnaces` (không qua changes) -> gửi khi đóng bảng rương / lò.
  const layer0 = (c) => (layer === 0 ? (c === 's' ? storages : furnaces) : layerStore[0] && layerStore[0][c === 's' ? 'storages' : 'furnaces']);
  let prevUi = null, prevStoreKey = null, prevFurnKey = null, lockAcc = 0;
  // Khoá rương / lò: ai đang mở thì người khác không mở được (mở cùng lúc: mã nhỏ hơn được giữ, người kia bị đóng bảng). Khoá hết hạn sau 45 giây không làm mới.
  const locks = new Map();
  const lockedByOther = (c, k) => { const l = locks.get(c + ':' + k); return !!l && l.id !== myId() && remotes.has(l.id) && performance.now() - l.at < 45000; };
  const setLock = (c, k, on) => { if (on) locks.set(c + ':' + k, { id: myId(), at: performance.now() }); else locks.delete(c + ':' + k); broadcast({ t: 'lk', c, k, a: on ? 1 : 0, id: myId() }); };
  function onLock(from, msg) {
    const key = msg.c + ':' + msg.k;
    if (msg.a) {
      locks.set(key, { id: msg.id, at: performance.now() });
      const mineOpen = layer === 0 && ((msg.c === 's' && ui === 'store' && storeKey === msg.k) || (msg.c === 'f' && ui === 'furnace' && furnaceKey === msg.k));
      if (mineOpen && msg.id < myId()) { closeUi(); prevUi = null; say('Người khác vừa mở trước bạn'); }
    } else { const l = locks.get(key); if (l && l.id === msg.id) locks.delete(key); }
    if (role === 'host') broadcast(msg, from);
  }
  const origOpenStorage = openStorage;
  openStorage = function (f) {
    if (role && layer === 0) { const t = f || nearestStorage(110); if (t && lockedByOther('s', t.tx + ',' + t.ty)) { say('Có người đang mở rương này'); return false; } }
    return origOpenStorage(f);
  };
  const origOpenFurnace = openFurnace;
  openFurnace = function (f) {
    if (role && layer === 0) { const t = f || nearestFurnace(110); if (t && lockedByOther('f', t.tx + ',' + t.ty)) { say('Có người đang dùng lò này'); return false; } }
    return origOpenFurnace(f);
  };
  function containerTick(dt) {
    if (layer === 0 && prevUi !== ui) {
      if (prevUi === 'store' && prevStoreKey) { if (storages.get(prevStoreKey)) broadcast({ t: 'cont', c: 's', k: prevStoreKey, v: storages.get(prevStoreKey) }); setLock('s', prevStoreKey, false); }
      if (prevUi === 'furnace' && prevFurnKey) { if (furnaces.get(prevFurnKey)) broadcast({ t: 'cont', c: 'f', k: prevFurnKey, v: furnaces.get(prevFurnKey) }); setLock('f', prevFurnKey, false); }
      if (ui === 'store' && storeKey) setLock('s', storeKey, true);
      if (ui === 'furnace' && furnaceKey) setLock('f', furnaceKey, true);
      lockAcc = 0;
    } else if (layer === 0 && (ui === 'store' || ui === 'furnace') && (lockAcc += dt) > 15) { // đang mở lâu: làm mới khoá
      lockAcc = 0; setLock(ui === 'store' ? 's' : 'f', ui === 'store' ? storeKey : furnaceKey, true);
    }
    prevUi = ui; prevStoreKey = storeKey; prevFurnKey = furnaceKey;
  }
  function onCont(from, msg) {
    if (msg.c === 'all') { // khách vào phòng: thay hết rương / lò của thế giới cũ bằng của host
      if (role !== 'guest') return;
      const sm = layer0('s'), fm = layer0('f');
      if (sm) { sm.clear(); (msg.s || []).forEach(([k, v]) => sm.set(k, v)); }
      if (fm) { fm.clear(); (msg.f || []).forEach(([k, v]) => fm.set(k, v)); }
      return;
    }
    const m = layer0(msg.c);
    if (m) m.set(msg.k, msg.v);
    if (role === 'host') broadcast(msg, from);
  }

  let npcAcc = 0, spawnAcc = 0;
  function worldTick(dt) {
    if (layer === 1) for (const c of chests) if (c._needGuards) { spawnGuards(c, c._needGuards); c._needGuards = 0; } // rương hiếm nhận từ người khác lúc mình chưa xuống hầm: giờ mới sinh zombie canh
    containerTick(dt);
    ghostTick(dt);
    if (role === 'host') {
      npcAcc += dt; spawnAcc += dt;
      if (layer === 0 && spawnAcc >= 1) { spawnAcc = 0; hostSpawnNearGuests(); }
      if (layer === 0 && npcAcc >= 0.2) { npcAcc = 0; if (conns.size) broadcast(npcSnapshot()); }
    } else npcTick(dt);
  }

  // ---------- MŨI TÊN ----------
  // Mũi tên người chơi bắn (releaseArrow) và của cung thủ làng (fireArcherArrow, chỉ host) gửi cho người khác dưới dạng "mũi tên ma": chỉ để nhìn, sát thương do máy người bắn tính.
  const ghostArrows = [];
  const arrowMsg = (a, r) => ({ t: 'arw', l: layer, x: Math.round(a.x), y: Math.round(a.y), vx: Math.round(a.vx), vy: Math.round(a.vy), r });
  const origReleaseArrow = releaseArrow;
  releaseArrow = function () { const n = arrows.length; origReleaseArrow(); if (role && arrows.length > n) broadcast(arrowMsg(arrows[arrows.length - 1], BOW.range)); };
  const origFireArcherArrow = fireArcherArrow;
  fireArcherArrow = function (h) { const n = vArrows.length; origFireArcherArrow(h); if (role === 'host' && vArrows.length > n) broadcast(arrowMsg(vArrows[vArrows.length - 1], ARCHER_RANGE + 80)); };
  function ghostTick(dt) {
    for (let i = ghostArrows.length - 1; i >= 0; i--) {
      const a = ghostArrows[i];
      a.x += a.vx * dt; a.y += a.vy * dt; a.dist += Math.hypot(a.vx, a.vy) * dt;
      if (a.dist > a.r || isSolid(Math.floor(a.x / TILE), Math.floor(a.y / TILE))) ghostArrows.splice(i, 1);
    }
  }

  // ---------- THÚ NUÔI ----------
  // Host giữ thú đã thuần (đẻ trứng, sữa, nhân giống, lớn lên) và gửi cho khách như mọi thú khác. Khách cho ăn / vắt sữa thì nhờ host làm:
  // host chạy hàm gốc (tạm cho thêm 1 món vào túi host để hàm gốc trừ), rồi báo lại cho khách trừ đồ + lời thông báo.
  const origFeedAnimal = feedAnimal;
  feedAnimal = function (a, id) {
    if (role === 'guest' && a._rid) { hitTimer = 0.5; if (inv[id] > 0) send({ t: 'ainter', k: 'feed', id: a._rid, item: id }); return; }
    return origFeedAnimal(a, id);
  };
  const origMilkCow = milkCow;
  milkCow = function (a) {
    if (role === 'guest' && a._rid) { hitTimer = 0.5; send({ t: 'ainter', k: 'milk', id: a._rid }); return; }
    return origMilkCow(a);
  };
  function hostAnimalInteract(from, msg) {
    const a = animals.find((x) => x._id === msg.id), c = conns.get(from);
    if (!a || !c || !c.open) return;
    const cap = [], realSay = say; let ok = false;
    say = (t) => { cap.push(t); };
    try {
      if (msg.k === 'feed') {
        if (!ANIMAL_FEED[a.kind] || !ANIMAL_FEED[a.kind](msg.item)) return;
        const before = inv[msg.item] || 0; inv[msg.item] = before + 1;
        origFeedAnimal(a, msg.item);
        ok = inv[msg.item] === before; inv[msg.item] = before; // hàm gốc có trừ đồ = thành công
      } else if (msg.k === 'milk') {
        const bw = bucketWater, bl = bucketLava, had = !!a.milk; bucketWater = false; bucketLava = false;
        origMilkCow(a);
        ok = had && !a.milk; bucketWater = bw; bucketLava = bl;
      }
    } finally { say = realSay; }
    c.send({ t: 'ares', ok, item: msg.k === 'feed' ? msg.item : null, m: cap });
  }

  // ---------- RƯƠNG KHO BÁU DƯỚI HẦM ----------
  // Ai đang ở hầm sinh rương thì báo cho mọi người; ai mở thì rương biến mất ở mọi máy. Zombie canh rương hiếm do từng máy tự sinh (mỗi người tự hạ lính canh của mình).
  const origSpawnMineChest = spawnMineChest;
  spawnMineChest = function () {
    const n = chests.length; origSpawnMineChest();
    if (role && layer === 1 && chests.length > n) { const c = chests[chests.length - 1]; if (c.mine) broadcast({ t: 'mchest', a: 'add', tx: c.tx, ty: c.ty, r: c.rare ? 1 : 0, z: c.mine }); }
  };
  const prevOpenChest = openChest;
  openChest = function (c) {
    if (c === undefined) c = nearestChest(90);
    if (role && layer === 1 && c && c.mine) {
      const had = chests.includes(c);
      prevOpenChest(c);
      if (had && !chests.includes(c)) broadcast({ t: 'mchest', a: 'del', tx: c.tx, ty: c.ty });
      return;
    }
    return prevOpenChest(c);
  };
  function onMineChest(from, msg) {
    if (!layerStore[1] && layer !== 1) layerStore[1] = newLayerState();
    const arr = chestsOf(1); if (!arr) return;
    if (msg.a === 'add') {
      if (!arr.some((q) => q.tx === msg.tx && q.ty === msg.ty)) {
        const c = { tx: msg.tx, ty: msg.ty, t: Math.random() * 6, rare: !!msg.r, mine: msg.z || 1 };
        arr.push(c);
        if (c.rare) { if (layer === 1) spawnGuards(c, 1 + c.mine); else c._needGuards = 1 + c.mine; }
      }
    } else if (msg.a === 'del') {
      const i = arr.findIndex((q) => q.tx === msg.tx && q.ty === msg.ty && q.mine);
      if (i >= 0) arr.splice(i, 1);
    }
    if (role === 'host' && from) broadcast(msg, from);
  }

  // ---------- PvP: hai người chơi đánh nhau được ----------
  const PVP_MAX_DMG = 11, PVP_DMG_MUL = 1; // chặn sát thương tối đa 1 đòn (chế độ sáng tạo đánh 9999 không giết ngay); chỉnh PVP_DMG_MUL để đổi độ đau
  function pvpHurt(msg) {
    if (deathScreen || player.hp <= 0) return;
    const d = Math.max(1, Math.min(PVP_MAX_DMG, Math.round(+msg.d || 1)));
    const before = player.hp;
    hurt(d);
    if (player.hp < before && player.hp > 0) player.invuln = Math.min(player.invuln, 0.35); // chỉ miễn thương ngắn để đánh liên tục được
    if (player.hp < before) say((msg.f || 'Người chơi') + ' đánh bạn -' + (before - player.hp));
  }
  window.PvP = {
    target(camX, camY) {
      if (!role || deathScreen || ui || player.hp <= 0) return null;
      const mx = mouse.x + camX, my = mouse.y + camY;
      let best = null, bd = 1e9;
      for (const [id, r] of remotes) {
        if (r.layer !== layer || r.bt === 2 || !(r.hp > 0 || r.hp === undefined)) continue;
        const dp = Math.hypot(r.x - player.x, r.y - player.y);
        if (dp > REACH - 10) continue;
        if (keys['Space']) { if ((r.x - player.x) * player.faceX + (r.y - player.y) * player.faceY <= 0) continue; }
        else if (Math.abs(mx - r.x) > 26 || my < r.y - 68 || my > r.y + 14) continue;
        if (dp < bd) { bd = dp; best = { id, r }; }
      }
      return best;
    },
    attack(t) {
      const r = t.r, dx = r.x - player.x, dy = r.y - player.y;
      if (Math.abs(dx) > Math.abs(dy)) { player.faceX = Math.sign(dx); player.faceY = 0; } else { player.faceX = 0; player.faceY = Math.sign(dy) || 1; }
      const d = Math.max(1, Math.min(PVP_MAX_DMG, Math.round(swingWeapon(r.x, r.y + 4) * PVP_DMG_MUL)));
      const m = { t: 'pvp', to: t.id, d, f: myName };
      if (role === 'host') { const c = conns.get(t.id); if (c && c.open) c.send(m); } else send(m); // khách gửi cho host, host chuyển tới người bị đánh
      floaters.push({ x: r.x, y: r.y - 60, text: '-' + d, life: 1, color: '#ffd24d' });
      burst(r.x, r.y - 20, '#e74c3c', 8, 120);
    },
  };

  window.Coop = { host, join, stop, room: () => (role && (role === 'host' ? peer && peer.open : conns.size > 0) ? roomCode : ''), setName: (n) => { myName = (n || '').trim() || 'Người chơi'; }, canCheat: () => !role || (role === 'host' && cheatsOn), role: () => role, riding: () => !!rideOf, houseBusy: (key) => !!role && !!key && [...remotes.values()].some((r) => r.layer === 2 && r.hk === key), nearAnyone: (x, y, d) => role === 'host' && [...remotes.values()].some((r) => r.layer === 0 && Math.hypot(r.x - x, r.y - y) <= d), _dbg: { conns, remotes, setCheats: (v) => { cheatsOn = v; }, onData, setRole: (r) => { role = r; }, mobSnapshot } };
})();
