// Menu chính (lớp phủ trước khi vào game). Thiết kế theo mẫu 1672x941, tự co giãn theo cửa sổ.
(function () {
  'use strict';
  const W = 1672, H = 941;
  const GAME_TITLE = window.GAME_TITLE || 'Elementia Craft';
  document.title = GAME_TITLE;
  const MAX_LV = (window.LEVEL_CFG && window.LEVEL_CFG.maxLevel) || 100; // cấp tối đa
  const LV_BASE = ((window.LEVEL_CFG && window.LEVEL_CFG.levelBaseMinutes) || 10) * 60; // giây cho cấp 1→2
  const ROWS = [422, 508, 595, 682, 768, 854]; // y của 6 nút (nền chỉ có 5 khung, khung thứ 6 là .mc-frame6)
  const ITEMS = [
    { id: 'single', label: 'Chơi Đơn', icon: 'sword', box: [78, 412, 152, 482] },
    { id: 'multi', label: 'Chơi Nhiều người', icon: 'group', box: [80, 508, 150, 562], sm: 1 },
    { id: 'quest', label: 'Nhiệm vụ', icon: 'quest', box: [84, 597, 148, 661] },
    { id: 'guide', label: 'Hướng dẫn game', icon: 'book', box: [80, 677, 150, 737], sm: 1 },
    { id: 'settings', label: 'Cài đặt', icon: 'gear', box: [80, 764, 150, 824] },
    { id: 'exit', label: 'Thoát', icon: 'door', box: [82, 848, 146, 912] },
  ];
  window.MENU_OPEN = true;
  { const gs = document.createElement('script'); gs.src = 'guide.js'; document.head.appendChild(gs); } // nội dung Hướng dẫn game (guide.js)

  const root = document.createElement('div');
  root.id = 'mc-menu';
  const stage = document.createElement('div');
  stage.id = 'mc-stage';
  root.appendChild(stage);

  function img(src, box, scale) {
    const i = document.createElement('img');
    i.className = 'ic'; i.src = 'assets/menu/' + src + '.webp';
    i.style.cssText = `left:${box[0]}px;top:${box[1]}px;width:${(box[2] - box[0])}px;height:${(box[3] - box[1])}px`;
    stage.appendChild(i); return i;
  }
  function text(str, x, y, size, align, id) {
    const t = document.createElement('div');
    t.className = 'mc-t'; if (id) t.id = id;
    t.textContent = str;
    t.style.cssText = `top:${y}px;font-size:${size}px;font-weight:700;` +
      (align === 'c' ? `left:${x}px;transform:translate(-50%,-50%)` : `left:${x}px;transform:translateY(-50%)`);
    stage.appendChild(t); return t;
  }

  // Thanh người chơi + xu (hình nền chỉ có khung trống)
  const av = [62, 26, 176, 128]; const avEl = img('avatar', av);
  text('Player', 195, 52, 30, 'l', 'mc-name');
  text('Lv.1', 195, 88, 28, 'l', 'mc-lv').style.color = '#ffd36b';
  // Thanh kinh nghiệm (nằm trong khung rỗng của hình nền, bên phải chữ Lv)
  const xpbar = document.createElement('div'); xpbar.id = 'mc-xpbar'; xpbar.innerHTML = '<div id="mc-xpfill"></div>'; stage.appendChild(xpbar);
  text('0', 1512, 56, 34, 'c', 'mc-coin'); // tâm vùng trống giữa icon xu và nút +
  const profHit = document.createElement('div'); profHit.id = 'mc-profhit'; profHit.title = 'Hồ sơ nhân vật'; stage.appendChild(profHit); // bấm vào avatar/tên/cấp để mở bảng nhân vật
  const plus = document.createElement('button'); plus.id = 'mc-plus'; plus.title = 'Xem quảng cáo nhận coin'; stage.appendChild(plus);
  const shopBtn = document.createElement('button'); shopBtn.className = 'mc-shopbtn'; shopBtn.id = 'mc-shopbtn'; shopBtn.textContent = '🛒 Shop'; stage.appendChild(shopBtn);
  const friendBtn = document.createElement('button'); friendBtn.className = 'mc-shopbtn mc-friendbtn'; friendBtn.id = 'mc-friendbtn'; friendBtn.textContent = '👥 Bạn bè'; stage.appendChild(friendBtn); // ngay dưới khu hiển thị xu

  // 6 nút (khung thứ 6 nhân bản từ khung thứ 5 của hình nền)
  const frame6 = document.createElement('div'); frame6.className = 'mc-frame6'; stage.appendChild(frame6);
  ITEMS.forEach((it, i) => {
    img(it.icon, it.box);
    const b = document.createElement('button');
    b.className = 'mc-btn' + (it.sm ? ' sm' : '');
    b.style.top = (ROWS[i] - 2) + 'px';
    b.style.textAlign = 'center'; b.style.paddingLeft = '130px'; b.style.paddingRight = '30px';
    b.textContent = it.label; b.dataset.id = it.id;
    stage.appendChild(b);
  });

  const toast = document.createElement('div'); toast.id = 'mc-toast'; stage.appendChild(toast);
  function makeModal(parent) {
    const m = document.createElement('div'); m.className = 'mc-modal';
    const p = document.createElement('div'); p.className = 'mc-panel';
    m.appendChild(p); parent.appendChild(m);
    m.addEventListener('click', (e) => { if (e.target === m) m.classList.remove('on'); });
    return { m, p, isOn: () => m.classList.contains('on'), close: () => m.classList.remove('on') };
  }
  const mainModal = makeModal(stage); const modal = mainModal.m; const panel = mainModal.p;

  let tt;
  function say(msg) { toast.textContent = msg; toast.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('on'), 2200); }
  // Hộp thoại xác nhận theo phong cách game (thay confirm/alert của trình duyệt)
  // opts: { ok: chữ nút đồng ý, cancel: chữ nút huỷ, danger: nút đỏ, info: chỉ 1 nút }
  function ask(message, onYes, opts) {
    opts = opts || {};
    const ov = document.createElement('div'); ov.className = 'mc-ask';
    const box = document.createElement('div'); box.className = 'mc-ask-box'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    const msg = document.createElement('div'); msg.className = 'mc-ask-msg'; msg.textContent = message;
    const row = document.createElement('div'); row.className = 'mc-ask-btns';
    const done = (yes) => { document.removeEventListener('keydown', onKey, true); ov.remove(); if (yes && onYes) onYes(); };
    const okBtn = document.createElement('button'); okBtn.className = 'mc-act' + (opts.danger ? ' danger' : ''); okBtn.textContent = opts.ok || 'OK'; okBtn.onclick = () => done(true);
    if (!opts.info) { const no = document.createElement('button'); no.className = 'mc-act mc-ask-no'; no.textContent = opts.cancel || 'Huỷ'; no.onclick = () => done(false); row.appendChild(no); }
    row.appendChild(okBtn); box.append(msg, row); ov.appendChild(box);
    ov.addEventListener('click', (e) => { if (e.target === ov && !opts.info) done(false); });
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); }
    }
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(ov); okBtn.focus();
  }
  function closeModal() { modal.classList.remove('on'); }
  function openModal(html) {
    panel.innerHTML = html + '<button class="mc-act" id="mc-close">Đóng</button>';
    panel.querySelector('#mc-close').onclick = closeModal;
    modal.classList.add('on');
    return panel;
  }

  // ----- Ô lưu (5 thế giới) -----
  // Tài khoản hiện tại (khách dùng khoá cũ để giữ nguyên save đã có; tài khoản Google/Facebook có khoá riêng)
  const ACC_KEY = 'minicraft-account-v1';
  let account = null;
  try { account = JSON.parse(localStorage.getItem(ACC_KEY) || 'null'); } catch (e) { /* bỏ qua */ }
  const accNS = account && account.type !== 'guest' ? account.type + '-' + account.id : '';
  const SLOTS_KEY = 'minicraft-slots-v1' + (accNS ? ':' + accNS : '');
  const NSLOT = 5;
  const slotKey = (i) => 'minicraft-slot-' + (accNS ? accNS + '-' : '') + i;
  const AVATARS = [ // ảnh đại diện tạm; muốn thêm ảnh mới: bỏ file vào assets/ rồi thêm 1 dòng ở đây
    { id: 'diamond', src: 'assets/menu/av_diamond.webp' },
    { id: 'croc', src: 'assets/avatars/croc.webp' },
    { id: 'golem', src: 'assets/avatars/golem.webp' },
    { id: 'ice', src: 'assets/avatars/ice.webp' },
    { id: 'lava', src: 'assets/avatars/lava.webp' },
    { id: 'final', src: 'assets/avatars/final.webp' },
    ...Array.from({ length: 50 }, (_, i) => { const n = String(i + 1).padStart(2, '0'); return { id: 'map_' + n, src: 'assets/maps/map_' + n + '.webp', big: true }; }), // 50 ảnh map (assets/maps/)
  ];
  const avSrc = (id) => (AVATARS.find((x) => x.id === id) || AVATARS[0]).src;
  const MODES = { survival: 'Sinh tồn', creative: 'Sáng tạo' };
  let store = { slots: new Array(NSLOT).fill(null), last: -1 };
  function loadStore() {
    try {
      const d = JSON.parse(localStorage.getItem(SLOTS_KEY) || 'null');
      if (d && Array.isArray(d.slots)) { store = d; while (store.slots.length < NSLOT) store.slots.push(null); return; }
      // Lần đầu có hệ thống ô: đưa save cũ (1 ô duy nhất) vào ô 1
      const old = accNS ? null : localStorage.getItem('minicraft-save-v1');
      if (old) {
        localStorage.setItem(slotKey(0), old);
        store.slots[0] = { name: 'Thế giới cũ', mode: 'survival', avatar: 'diamond', created: Date.now(), lastPlayed: Date.now(), playtime: 0 };
        store.last = 0; saveStore();
      }
    } catch (e) { /* bỏ qua */ }
  }
  function saveStore() { try { localStorage.setItem(SLOTS_KEY, JSON.stringify(store)); } catch (e) { /* bỏ qua */ } }
  loadStore();
  // Tổng giây chơi của cả tài khoản (quyết định cấp độ). Xoá thế giới không làm mất cấp; lần đầu thì lấy tổng các ô đang có.
  // ID tài khoản: 5 chữ số, tạo một lần khi tài khoản có dữ liệu đầu tiên (tài khoản cũ được cấp khi mở bản này), hiện trong Hồ sơ dưới tên
  if (!/^\d{5}$/.test(store.accountId || '')) { store.accountId = String(10000 + Math.floor(Math.random() * 90000)); saveStore(); }
  if (!Number.isFinite(store.total)) { store.total = store.slots.reduce((a, m) => a + ((m && m.playtime) || 0), 0); saveStore(); }
  function levelInfo() {
    let lv = 1, rem = store.total || 0;
    while (lv < MAX_LV && rem >= LV_BASE * lv) { rem -= LV_BASE * lv; lv++; }
    if (lv >= MAX_LV) rem = Math.min(rem, LV_BASE * lv);
    return { lv, rem, need: LV_BASE * lv, max: lv >= MAX_LV };
  }
  // Xu (credit): lưu theo tài khoản trong store.coin; KHÔNG liên quan tới ngọc lục bảo (inv.emerald) trong từng thế giới.
  if (!Number.isFinite(store.coin) || store.coin < 0) { store.coin = 0; saveStore(); }
  const getCoin = () => Math.floor(store.coin);
  function refreshCoin() {
    const el = stage.querySelector('#mc-coin');
    if (el) {
      const val = String(getCoin());
      el.textContent = val;
      el.style.fontSize = (val.length <= 6 ? 34 : val.length <= 8 ? 28 : 22) + 'px'; // thu nhỏ khi số dài để không tràn sang nút +
    }
    const sh = document.getElementById('mc-shopcoin'); if (sh) sh.textContent = getCoin();
  }
  window.MenuCoin = { // dùng từ game/nhiệm vụ: MenuCoin.add(50) để thưởng xu, MenuCoin.spend(30) trả về false nếu không đủ
    get: getCoin,
    add(n) { n = Math.floor(Number(n)); if (!(n > 0)) return getCoin(); store.coin += n; saveStore(); refreshCoin(); return getCoin(); },
    spend(n) { n = Math.floor(Number(n)); if (!(n > 0) || getCoin() < n) return false; store.coin -= n; saveStore(); refreshCoin(); return true; },
  };
  function refreshLevel() {
    const L = levelInfo();
    const a = stage.querySelector('#mc-lv'), b = stage.querySelector('#mc-xpfill'), bar = stage.querySelector('#mc-xpbar');
    if (a) a.textContent = 'Lv.' + L.lv;
    if (b) b.style.width = Math.max(2, Math.min(100, L.rem / L.need * 100)) + '%';
    if (bar) bar.title = Math.floor(L.rem / 60) + ' / ' + Math.round(L.need / 60) + ' phút';
  }
  // ===== Avatar nhân vật: 80 ảnh (assets/avatars/pick/av_01..80.webp) =====
  // Không mở khóa theo cấp nữa: tài khoản mới được tặng 3 avatar ngẫu nhiên, hoàn thành nhiệm vụ đầu tiên tặng thêm 2,
  // phần còn lại bán ở Shop (Shop làm mới sau mỗi 24 giờ). Danh sách sở hữu lưu theo tài khoản trong store.av.
  const AV_GIFT_START = 3, AV_GIFT_QUEST = 2;
  const AV_PRICE = (i) => (i < 20 ? 100 : i < 40 ? 200 : i < 60 ? 400 : 800); // giá coin theo vị trí (càng cuối càng hiếm)
  const AV_NAMES = ['Hiệp Sĩ', 'Phù Thủy', 'Cung Thủ', 'Pháp Sư', 'Thợ Mỏ', 'Thợ Rèn', 'Nông Dân', 'Ngư Dân', 'Thợ Săn', 'Lính Gác', 'Kiếm Khách', 'Đạo Sĩ', 'Hắc Kỵ', 'Bạch Kỵ', 'Xạ Thủ', 'Sát Thủ', 'Tu Sĩ', 'Thương Nhân', 'Lữ Khách', 'Thám Hiểm', 'Rồng Lửa', 'Rồng Băng', 'Rồng Đất', 'Rồng Gió', 'Sói Xám', 'Sói Tuyết', 'Hổ Vàng', 'Báo Đen', 'Đại Bàng', 'Cú Đêm', 'Cáo Lửa', 'Gấu Nâu', 'Thỏ Ngọc', 'Mèo Đen', 'Quạ Đen', 'Rắn Độc', 'Nhện Đỏ', 'Dơi Đêm', 'Kỳ Lân', 'Phượng Hoàng', 'Slime Xanh', 'Slime Đỏ', 'Zombie', 'Bộ Xương', 'Ma Cà Rồng', 'Quỷ Lửa', 'Yêu Tinh', 'Người Lùn', 'Tiên Rừng', 'Thiên Thần', 'Ác Quỷ', 'Pháp Vương', 'Kiếm Thánh', 'Long Kỵ', 'Hỏa Vương', 'Băng Hậu', 'Lôi Vương', 'Độc Vương', 'Ám Vương', 'Quang Vương', 'Địa Vương', 'Phong Vương', 'Thủy Vương', 'Hộ Vệ', 'Chiến Thần', 'Thần Cung', 'Hải Tặc', 'Ninja', 'Samurai', 'Robot', 'Người Tuyết', 'Bí Ngô', 'Nấm Độc', 'Cây Cổ Thụ', 'Golem Đá', 'Golem Băng', 'Linh Hồn', 'Bóng Ma', 'Chúa Rồng', 'Vua Hỗn Nguyên'];
  const PICK_AVS = Array.from({ length: 80 }, (_, i) => { const id = 'av_' + String(i + 1).padStart(2, '0'); return { id, src: 'assets/avatars/pick/' + id + '.webp', name: AV_NAMES[i] || 'Avatar ' + (i + 1), price: AV_PRICE(i) }; });
  const AVPICK_KEY = 'minicraft-avpick-v1' + (accNS ? ':' + accNS : '');
  if (!store.av || typeof store.av !== 'object') store.av = {};
  const AVS = store.av; if (!Array.isArray(AVS.owned)) AVS.owned = [];
  AVS.owned = AVS.owned.filter((id) => PICK_AVS.some((x) => x.id === id));
  function randomAvatars(n) { // n avatar ngẫu nhiên chưa sở hữu
    const pool = PICK_AVS.filter((x) => !AVS.owned.includes(x.id)), out = [];
    while (out.length < n && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0].id);
    return out;
  }
  if (!AVS.init) { // tài khoản mới vào: tặng 3 avatar (người cũ giữ thêm avatar đang dùng)
    AVS.init = true;
    try { const old = localStorage.getItem(AVPICK_KEY); if (old && PICK_AVS.some((x) => x.id === old) && !AVS.owned.includes(old)) AVS.owned.push(old); } catch (e) { /* bỏ qua */ }
    AVS.owned.push(...randomAvatars(AV_GIFT_START));
    try { if (!localStorage.getItem(AVPICK_KEY)) localStorage.setItem(AVPICK_KEY, AVS.owned[0]); } catch (e) { /* bỏ qua */ }
    saveStore();
  }
  // ----- Khung viền avatar: 73 khung (assets/frames/*.webp) chia 3 bậc, mua ở Shop -----
  const FRAME_TIERS = [{ k: 'b', label: 'Thường', price: 150 }, { k: 'r', label: 'Hiếm', price: 400 }, { k: 'm', label: 'Thần thoại', price: 1000 }];
  const FRAME_SKIP = ['m12', 'm18']; // 2 khung có tâm đặc, che mất avatar nên không dùng
  const FRAME_NAMES = { // tên khung theo bậc (25 tên mỗi bậc, theo thứ tự file b01..b25 / r01..r25 / m01..m25)
    b: ['Gỗ Sồi','Đá Cuội','Lá Xanh','Sắt Thô','Dây Leo','Cỏ Dại','Đất Nung','Mây Trắng','Sương Mai','Gốm Cổ','Tre Xanh','Đồng Đỏ','Suối Mát','Nắng Sớm','Cát Vàng','Rêu Phong','Đá Xám','Hoa Dại','Tuyết Nhẹ','Gió Chiều','Lúa Chín','Hạt Sương','Bình Minh','Củi Lửa','Dũng Sĩ'],
    r: ['Bạc Ánh','Lam Ngọc','Hồng Ngọc','Tử Tinh','Lục Bảo','Hổ Phách','Băng Giá','Liệt Hỏa','Sấm Chớp','Gió Bão','Nguyệt Quang','Tinh Vân','Ngân Hà','Sao Băng','Cánh Phượng','Vảy Rồng','Thiên Thanh','Huyết Nguyệt','Bóng Đêm','Ma Trận','Kim Loan','Phong Vân','Hải Triều','Địa Mạch','Huyền Thiết'],
    m: ['Hỗn Nguyên','Long Hoàng','Phượng Hoàng','Thiên Đế','Thần Quang','Cửu Tiêu','Vĩnh Hằng','Hư Không','Lôi Thần','Hỏa Thần','Băng Thần','Độc Thần','Ám Thần','Quang Thần','Địa Thần','Phong Thần','Thủy Thần','Chúa Tể','Tinh Tú','Bất Diệt','Thánh Quang','Thiên Long','Hoàng Kim','Vũ Trụ','Nguyên Thủy'],
  };
  const FRAMES = [];
  FRAME_TIERS.forEach((t) => { for (let i = 1; i <= 25; i++) { const code = t.k + String(i).padStart(2, '0'); if (FRAME_SKIP.includes(code)) continue;
    FRAMES.push({ id: 'fr_' + code, src: 'assets/frames/' + code + '.webp', name: 'Khung ' + (FRAME_NAMES[t.k][i - 1] || t.label + ' ' + i), price: t.price, tier: t.k }); } });
  if (!Array.isArray(AVS.frames)) AVS.frames = [];
  AVS.frames = AVS.frames.filter((id) => FRAMES.some((x) => x.id === id));
  const getFrame = () => { const f = FRAMES.find((x) => x.id === AVS.frameSel); return f && AVS.frames.includes(f.id) ? f : null; };
  // Khung ảnh canvas 240px, lỗ giữa rộng 100px => phủ lên avatar đường kính "hole" thì rộng hole*2.4
  const frameOv = (f, hole) => '<img class="fr-ov" src="' + f.src + '" alt="" style="width:' + Math.round(hole * 2.4) + 'px;height:' + Math.round(hole * 2.4) + 'px">';
  const renameCards = () => Math.max(0, Math.floor(AVS.cards || 0)); // số Thẻ đổi tên đang có
  const ownsItem = (id) => AVS.owned.includes(id) || AVS.frames.includes(id);
  const findItem = (id) => PICK_AVS.find((x) => x.id === id) || FRAMES.find((x) => x.id === id);
  function getPickAv() { try { if (localStorage.getItem(AVPICK_KEY) === 'custom' && AVS.custom) return { id: 'custom', src: AVS.custom, name: 'Ảnh từ thiết bị' }; const a = PICK_AVS.find((x) => x.id === localStorage.getItem(AVPICK_KEY)); return a && AVS.owned.includes(a.id) ? a : null; } catch (e) { return null; } }
  const frEl = document.createElement('img'); frEl.className = 'ic frtop'; frEl.alt = ''; // khung viền phủ lên avatar ở thanh trên cùng
  { const hole = 60, sz = hole * 2.4, cx = (av[0] + av[2]) / 2, cy = (av[1] + av[3]) / 2; frEl.style.cssText = 'left:' + (cx - sz / 2) + 'px;top:' + (cy - sz / 2) + 'px;width:' + sz + 'px;height:' + sz + 'px;image-rendering:auto;display:none'; }
  avEl.after(frEl);
  function applyAvatar() {
    const a = getPickAv(); avEl.src = a ? a.src : 'assets/menu/avatar.webp'; avEl.classList.toggle('pick', !!a); avEl.classList.toggle('custom', !!a && a.id === 'custom'); // ảnh từ thiết bị: cắt tròn cho vừa khung
    const f = getFrame(); if (f) { frEl.src = f.src; frEl.style.display = ''; } else frEl.style.display = 'none';
    try { if (window.Friends && window.Friends.profile) window.Friends.profile(); } catch (e) { /* bỏ qua */ } // báo bạn bè avatar / khung mới
  }
  applyAvatar();
  let curSlot = -1; // ô đang chơi (-1: chưa vào game)
  let selSlot = -1; // ô đang được chọn (bấm lần 2 mới vào)

  // ----- Màn "Chọn Map chơi" (mở khi bấm Chơi Đơn) -----
  const mroot = document.createElement('div'); mroot.id = 'mc-maps'; mroot.className = 'mc-screen hidden';
  const mstage = document.createElement('div'); mstage.className = 'mc-stage2';
  mroot.appendChild(mstage);
  const SLOT_Y = [222, 330, 440, 548, 656];
  const slotEls = SLOT_Y.map((y, i) => {
    const b = document.createElement('button'); b.className = 'mc-slot'; b.dataset.slot = i;
    b.style.top = y + 'px'; mstage.appendChild(b); return b;
  });
  function hot(x, y, w, h, id) {
    const b = document.createElement('button'); b.className = 'mc-hot'; b.dataset.id = id;
    b.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`; mstage.appendChild(b);
  }
  hot(360, 806, 400, 80, 'create');
  hot(912, 806, 400, 80, 'delete');
  const back = document.createElement('button'); back.className = 'mc-back'; back.textContent = '← Quay lại'; back.dataset.id = 'back';
  mstage.appendChild(back);
  const hint = document.createElement('div'); hint.className = 'mc-hint'; hint.textContent = 'Chọn thế giới muốn xóa (Esc để hủy)'; mstage.appendChild(hint);
  const mtoast = document.createElement('div'); mtoast.className = 'mc-toast'; mstage.appendChild(mtoast);
  const mm = makeModal(mstage);
  root.appendChild(mroot);
  let mtt;
  function msay(msg) { mtoast.textContent = msg; mtoast.classList.add('on'); clearTimeout(mtt); mtt = setTimeout(() => mtoast.classList.remove('on'), 2400); }
  function mapsOpen() { return !mroot.classList.contains('hidden'); }
  function setDeleting(on) { mstage.classList.toggle('deleting', on); }
  const isDeleting = () => mstage.classList.contains('deleting');
  function showMaps() { selSlot = -1; renderSlots(); setDeleting(false); mroot.classList.remove('hidden'); }
  function hideMaps() { mm.close(); setDeleting(false); mroot.classList.add('hidden'); }

  // Chọn ảnh từ thiết bị: cắt vuông ở giữa, thu về size×size, trả về dataURL (webp). onErr(msg) báo lỗi.
  function pickImage(size, cb, onErr) {
    const fail = onErr || say;
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; inp.remove(); if (!f) return;
      if (!/^image\//.test(f.type)) { fail('Hãy chọn một file ảnh'); return; }
      if (f.size > 12 * 1024 * 1024) { fail('Ảnh quá lớn (tối đa 12MB)'); return; }
      const url = URL.createObjectURL(f), im = new Image();
      im.onload = () => {
        const sq = Math.min(im.width, im.height), cv = document.createElement('canvas'); cv.width = cv.height = size;
        const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high';
        g.drawImage(im, (im.width - sq) / 2, (im.height - sq) / 2, sq, sq, 0, 0, size, size);
        URL.revokeObjectURL(url);
        let data = cv.toDataURL('image/webp', 0.85); if (data.indexOf('data:image/webp') !== 0) data = cv.toDataURL('image/jpeg', 0.85);
        cb(data);
      };
      im.onerror = () => { URL.revokeObjectURL(url); fail('Không đọc được ảnh này'); };
      im.src = url;
    };
    inp.click();
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function fmtTime(sec) { sec = Math.floor(sec || 0); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h ? h + 'g ' + m + 'p' : m + ' phút'; }
  function fmtDate(t) { const d = new Date(t); const z = (n) => String(n).padStart(2, '0'); return z(d.getDate()) + '/' + z(d.getMonth() + 1) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  function renderSlots() {
    slotEls.forEach((el, i) => {
      const m = store.slots[i];
      el.classList.toggle('full', !!m); el.classList.toggle('sel', !!m && i === selSlot);
      if (!m) { el.innerHTML = '<span class="se">Ô trống — bấm để tạo thế giới mới</span>'; return; }
      const custom = m.avatar === 'custom' && m.avatarData, big = custom || /^map_/.test(m.avatar || '');
      el.innerHTML = '<img class="sa' + (big ? ' big' : '') + '" src="' + (custom ? m.avatarData : avSrc(m.avatar)) + '" alt="">' +
        '<span class="sn">' + esc(m.name) + '</span>' +
        '<span class="ss">' + fmtTime(m.playtime) + ' · lần cuối ' + fmtDate(m.lastPlayed) + '</span>' +
        '<span class="sb">' + (m.mode === 'creative' ? '✦ ' : '⚔ ') + MODES[m.mode] + '</span>' +
        (i === selSlot ? '<span class="sh">▶ Bấm lần nữa để vào chơi</span>' : '');
    });
  }

  // Hộp tạo thế giới mới: chọn chế độ, đặt tên, chọn ảnh đại diện
  function openCreate(slot) {
    let mode = 'survival', av = 'diamond', customData = null;
    mm.p.innerHTML = '<h2>Tạo thế giới mới</h2>' +
      '<div class="mc-modes"><button class="mc-mode sel" data-mode="survival"><b>⚔ Sinh tồn</b>Có đói, quái vật và nguy hiểm</button>' +
      '<button class="mc-mode" data-mode="creative"><b>✦ Sáng tạo</b>Bất tử, không đói, có bảng chọn đồ</button></div>' +
      '<div class="mc-lbl">Tên thế giới</div><input class="mc-input" maxlength="24" value="' + esc('Thế giới ' + (slot + 1)) + '">' +
      '<div class="mc-lbl">Ảnh thế giới</div><div class="mc-avs">' +
      AVATARS.map((x) => '<button class="mc-av' + (x.id === av ? ' sel' : '') + '" data-av="' + x.id + '"><img' + (x.big ? ' class="big"' : '') + ' src="' + x.src + '" alt=""></button>').join('') + '</div>' +
      '<button class="mc-act mc-upl" data-upl="1">📁 Chọn ảnh từ thiết bị</button>' +
      '<div class="mc-btns"><button class="mc-act" data-do="ok">Tạo</button><button class="mc-act danger" data-do="cancel">Hủy</button></div>' +
      '<div class="mc-note">Sẽ lưu vào ô ' + (slot + 1) + '</div>';
    mm.m.classList.add('on');
    const input = mm.p.querySelector('.mc-input'); input.focus(); input.select();
    mm.p.onclick = (e) => {
      const md = e.target.closest('[data-mode]'), ad = e.target.closest('[data-av]'), dd = e.target.closest('[data-do]'), up = e.target.closest('[data-upl]');
      if (up) {
        pickImage(256, (data) => {
          customData = data; av = 'custom';
          const grid = mm.p.querySelector('.mc-avs'); const old = grid.querySelector('[data-av=custom]'); if (old) old.remove();
          grid.querySelectorAll('.mc-av').forEach((x) => x.classList.remove('sel'));
          const b = document.createElement('button'); b.className = 'mc-av sel'; b.dataset.av = 'custom';
          const im = document.createElement('img'); im.className = 'big'; im.src = data; b.appendChild(im);
          grid.prepend(b); grid.scrollTop = 0;
        }, msay);
        return;
      }
      if (md) { mode = md.dataset.mode; mm.p.querySelectorAll('.mc-mode').forEach((x) => x.classList.toggle('sel', x === md)); }
      if (ad) { av = ad.dataset.av; mm.p.querySelectorAll('.mc-av').forEach((x) => x.classList.toggle('sel', x === ad)); }
      if (dd && dd.dataset.do === 'cancel') mm.close();
      if (dd && dd.dataset.do === 'ok') {
        const name = input.value.trim() || ('Thế giới ' + (slot + 1));
        if (hasBadWord(name)) { const nt = mm.p.querySelector('.mc-note'); nt.textContent = 'Tên chứa từ không phù hợp, hãy chọn tên khác'; nt.style.color = '#ffb3b3'; return; }
        const now = Date.now();
        store.slots[slot] = { name, mode, avatar: (av === 'custom' && !customData) ? 'diamond' : av, created: now, lastPlayed: now, playtime: 0 };
        if (av === 'custom' && customData) store.slots[slot].avatarData = customData; // ảnh từ thiết bị lưu cùng ô thế giới
        try { localStorage.removeItem(slotKey(slot)); } catch (err) { /* bỏ qua */ }
        saveStore(); mm.close(); renderSlots(); newWorldLoading = true; startSlot(slot);
      }
    };
    input.onkeydown = (e) => { if (e.key === 'Enter') mm.p.querySelector('[data-do=ok]').click(); e.stopPropagation(); };
  }
  function confirmDelete(i) {
    const m = store.slots[i];
    mm.p.innerHTML = '<h2>Xóa thế giới?</h2><div class="mc-note" style="font-size:26px;color:#f3e8ff">“' + esc(m.name) + '” sẽ bị xóa vĩnh viễn, không khôi phục được.</div>' +
      '<div class="mc-btns"><button class="mc-act danger" data-do="ok">Xóa</button><button class="mc-act" data-do="cancel">Giữ lại</button></div>';
    mm.m.classList.add('on');
    mm.p.onclick = (e) => {
      const dd = e.target.closest('[data-do]'); if (!dd) return;
      if (dd.dataset.do === 'ok') {
        try { localStorage.removeItem(slotKey(i)); } catch (err) { /* bỏ qua */ }
        const wasCur = (i === curSlot);
        store.slots[i] = null; if (store.last === i) store.last = -1; saveStore();
        if (wasCur) { try { noSave = true; } catch (err) { /* bỏ qua */ } location.reload(); return; }
        renderSlots(); msay('Đã xóa thế giới');
      }
      mm.close(); setDeleting(false);
    };
  }

  mstage.addEventListener('click', (e) => {
    if (mm.isOn()) return;
    const slot = e.target.closest('.mc-slot');
    if (slot) {
      const i = +slot.dataset.slot, m = store.slots[i];
      if (isDeleting()) { if (m) confirmDelete(i); return; }
      if (m) { if (selSlot === i) startSlot(i); else { selSlot = i; renderSlots(); } } else openCreate(i);
      return;
    }
    const b = e.target.closest('[data-id]'); if (!b) return;
    const id = b.dataset.id;
    if (id === 'back') hideMaps();
    else if (id === 'create') {
      const free = store.slots.findIndex((x) => !x);
      if (free < 0) msay('Đã đầy 5 ô, hãy xóa bớt thế giới cũ'); else openCreate(free);
    } else if (id === 'delete') {
      selSlot = -1; renderSlots();
      if (!store.slots.some(Boolean)) msay('Chưa có thế giới nào để xóa'); else setDeleting(!isDeleting());
    }
  });

  // Vào game bằng ô i: nếu game đang chạy thì lưu rồi tải lại trang để dọn sạch trạng thái
  function startSlot(i) {
    if (window.GAME_RUNNING) {
      if (i === curSlot && !(pendingCoop && pendingCoop.role === 'guest')) { // đang ở đúng thế giới này: không cần nạp lại (trừ khách vào phòng, phải nạp lại để có nhân vật mới)
        hideMaps(); hideMulti(); closeMenu();
        if (pendingCoop) { const c = pendingCoop; pendingCoop = null; setTimeout(() => runCoop(c), 100); } // host mở phòng ngay trên thế giới đang chơi
        return;
      }
      try { saveGame(); } catch (e) { /* bỏ qua */ }
      try { sessionStorage.setItem('mc-autostart', String(i)); if (pendingCoop) sessionStorage.setItem('mc-coop', JSON.stringify(pendingCoop)); if (newWorldLoading) sessionStorage.setItem('mc-loading', 'new'); } catch (e) { /* bỏ qua */ }
      location.reload(); return;
    }
    launch(i);
  }
  // ----- Màn hình loading khi tạo thế giới mới -----
  let newWorldLoading = false; // true ngay sau khi người chơi bấm "Tạo" (chọn dòng chữ loading cho map mới)
  const LOAD_MIN_MS = 3200; // thời gian hiện tối thiểu để người chơi kịp thấy hiệu ứng
  const LOAD_STEPS_NEW = ['Tạo địa hình…', 'Gieo cây và cỏ…', 'Chôn khoáng sản…', 'Dựng hang động…', 'Triệu hồi sinh vật…', 'Hoàn tất thế giới…'];
  const LOAD_STEPS_OLD = ['Đọc dữ liệu thế giới…', 'Dựng lại địa hình…', 'Đặt lại công trình…', 'Gọi sinh vật trở về…', 'Khôi phục hành trang…', 'Sẵn sàng vào game…'];
  const LOAD_TIPS = [
    'Mẹo: hãy ăn uống đầy đủ để không bị đói.',
    'Mẹo: Nhà Phù Thủy là nơi mở khoá các chiêu phép.',
    'Mẹo: ghé Chú Lùn để nhận nhiệm vụ và đổi quà.',
    'Mẹo: game tự lưu định kỳ, bạn không cần lo mất tiến trình.',
  ];
  // 5 nền loading (tím / lửa / băng / rừng / thiên hà). Thanh tiến trình là thanh THẬT (CSS) đặt vào ô đen của khung,
  // x/y/w/h tính theo % của ảnh (1024x381). c = màu thanh.
  const LOAD_BGS = [
    { src: 'assets/loading/bg_a.webp', x: 28.3, y: 80.9, w: 43.6, h: 6.4, c: ['#7a2cff', '#c06bff', '#f0b8ff'] },
    { src: 'assets/loading/bg_b.webp', x: 28.1, y: 80.6, w: 43.8, h: 6.4, c: ['#d62a00', '#ff7a00', '#ffd23a'] },
    { src: 'assets/loading/bg_c.webp', x: 28.3, y: 75.5, w: 43.6, h: 6.2, c: ['#1768e8', '#3fb4ff', '#c8f0ff'] },
    { src: 'assets/loading/bg_d.webp', x: 28.0, y: 75.4, w: 43.6, h: 6.6, c: ['#2f9a1c', '#7be02a', '#e4ff7a'] },
    { src: 'assets/loading/bg_e.webp', x: 14.4, y: 66.2, w: 70.2, h: 10.2, c: ['#4a2cff', '#7a7bff', '#c9d4ff'] },
  ];
  LOAD_BGS.forEach((b) => { const im = new Image(); im.src = b.src; }); // tải trước để màn loading hiện ngay
  let lastBg = -1;
  // Màn loading có thanh chạy thật. opts: { ms: thời gian chạy tới ~92%, steps: [chữ trạng thái] }
  function showLoading(name, isNew, opts) {
    opts = opts || {};
    const ms = opts.ms || LOAD_MIN_MS, steps = opts.steps || (isNew ? LOAD_STEPS_NEW : LOAD_STEPS_OLD);
    let bi; do { bi = Math.random() * LOAD_BGS.length | 0; } while (bi === lastBg && LOAD_BGS.length > 1); lastBg = bi;
    const bg = LOAD_BGS[bi];
    const ov = document.createElement('div'); ov.className = 'mc-load'; ov.setAttribute('role', 'status'); ov.setAttribute('aria-live', 'polite');
    ov.setAttribute('aria-label', 'Đang tải ' + String(name || ''));
    ov.innerHTML = '<div class="mc-ls">' +
      '<img class="mc-ls-bg" src="' + bg.src + '" alt="" draggable="false">' +
      '<div class="mc-ls-pct" style="left:' + bg.x + '%;width:' + bg.w + '%;top:' + (bg.y - 15) + '%">Đang tải… <b>0%</b></div>' +
      '<div class="mc-ls-bar" style="left:' + bg.x + '%;top:' + bg.y + '%;width:' + bg.w + '%;height:' + bg.h + '%;--c1:' + bg.c[0] + ';--c2:' + bg.c[1] + ';--c3:' + bg.c[2] + '"><div class="mc-ls-fill"></div></div>' +
      '<div class="mc-ls-step" style="left:' + bg.x + '%;width:' + bg.w + '%;top:' + (bg.y + bg.h + 2.2) + '%"></div>' +
      '</div>';
    const fill = ov.querySelector('.mc-ls-fill'), pct = ov.querySelector('.mc-ls-pct b'), stepEl = ov.querySelector('.mc-ls-step');
    document.body.appendChild(ov);
    let shown = 0, fin = false, closed = false, lastStep = -1, t0 = 0, raf = 0, onDone = null;
    function paint() {
      fill.style.width = (shown * 100).toFixed(1) + '%';
      pct.textContent = Math.round(shown * 100) + '%';
      const si = shown >= 1 ? steps.length - 1 : Math.min(steps.length - 1, Math.floor(shown * (steps.length - 1)));
      if (si !== lastStep) { lastStep = si; stepEl.textContent = steps[si]; }
    }
    function close() {
      if (closed) return; closed = true;
      setTimeout(() => { ov.classList.add('done'); setTimeout(() => { ov.remove(); if (onDone) onDone(); }, 400); }, 350);
    }
    function frame(now) {
      if (!t0) t0 = now;
      // chạy mượt tới 92% theo thời gian (ease-out); chỉ lên 100% khi finish() được gọi
      const k = Math.min(1, (now - t0) / ms), target = fin ? 1 : 0.92 * (1 - Math.pow(1 - k, 2));
      const diff = target - shown;
      if (diff > 0) shown = Math.min(target, shown + Math.max(diff * 0.12, fin ? 0.02 : 0.0015));
      paint();
      if (shown >= 1) { close(); return; }
      raf = requestAnimationFrame(frame);
    }
    paint(); raf = requestAnimationFrame(frame);
    return {
      finish(cb) { fin = true; if (cb) onDone = cb; }, // gọi khi game đã sẵn sàng: thanh chạy nốt tới 100% rồi mờ dần
    };
  }
  function launch(i) {
    const m = store.slots[i]; if (!m) return;
    let isNew = newWorldLoading; newWorldLoading = false;
    try { if (sessionStorage.getItem('mc-loading') === 'new') isNew = true; sessionStorage.removeItem('mc-loading'); } catch (e) { /* bỏ qua */ }
    const loader = showLoading(m.name, isNew), t0 = Date.now(); // vào map nào cũng hiện màn loading
    curSlot = i; store.last = i; m.lastPlayed = Date.now(); saveStore();
    try { SAVE_KEY = slotKey(i); } catch (e) { /* bỏ qua */ }
    window.MC_SLOT = i; window.MC_MODE = m.mode;
    window.MC_GUEST = !!(pendingCoop && pendingCoop.role === 'guest'); // khách co-op: nhân vật mới tinh, không đọc ô lưu
    hideMaps(); root.classList.add('hidden');
    const begin = () => {
      window.GAME_BEGIN();
      try { if (window.setCreativeMode) setCreativeMode(m.mode === 'creative' && !window.MC_GUEST); } catch (e) { /* bỏ qua */ } // khách vào phòng không mang chế độ sáng tạo
      window.MENU_OPEN = false;
      setTimeout(loader.finish, Math.max(0, LOAD_MIN_MS - (Date.now() - t0)));
      if (pendingCoop) { const c = pendingCoop; pendingCoop = null; setTimeout(() => runCoop(c), 600); }
    };
    (function go() {
      if (!window.GAME_BEGIN) { setTimeout(go, 100); return; } // game còn đang tải ảnh
      // chờ trình duyệt vẽ màn loading xong rồi mới tạo map (tạo map có thể làm đứng hình)
      requestAnimationFrame(() => setTimeout(begin, 50));
    })();
  }

  // Tính giờ chơi + tự lưu 30 giây một lần
  let tick = 0;
  function persistMeta() { if (curSlot >= 0 && store.slots[curSlot]) { store.slots[curSlot].lastPlayed = Date.now(); saveStore(); } }
  setInterval(() => {
    if (curSlot < 0 || !window.GAME_RUNNING || window.MENU_OPEN || window.MC_BLURRED || document.hidden) return;
    const m = store.slots[curSlot]; if (!m) return;
    m.playtime = (m.playtime || 0) + 1; store.total = (store.total || 0) + 1; tick++;
    if (tick % 30 === 0 && SET.autosave !== false) { try { saveGame(); } catch (e) { /* bỏ qua */ } persistMeta(); }
  }, 1000);
  addEventListener('beforeunload', persistMeta);

  // Mất focus / chuyển tab: tạm dừng vòng lặp game, lưu game, tạm dừng mọi âm thanh; quay lại thì phát tiếp
  const pausedByBlur = new Set();
  function setBlurred(b) {
    if (!!window.MC_BLURRED === b) return;
    window.MC_BLURRED = b;
    if (b) {
      try { saveGame(); } catch (e) { /* bỏ qua */ } persistMeta();
      medias.forEach((el) => { if (!el.paused && !el.ended) { pausedByBlur.add(el); try { el.pause(); } catch (e) { /* bỏ qua */ } } });
    } else {
      pausedByBlur.forEach((el) => { try { const p = el.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* bỏ qua */ } });
      pausedByBlur.clear();
    }
  }
  addEventListener('blur', () => setBlurred(true));
  addEventListener('focus', () => { if (!document.hidden) setBlurred(false); });
  document.addEventListener('visibilitychange', () => setBlurred(document.hidden || !document.hasFocus()));
  addEventListener('pagehide', persistMeta);

  function fit() {
    const s = Math.min(innerWidth / W, innerHeight / H);
    stage.style.transform = `scale(${s}) translate(-50%,-50%)`;
    stage.style.left = '50%'; stage.style.top = '50%';
    mstage.style.transform = `scale(${s}) translate(-50%,-50%)`;
    sstage.style.transform = `scale(${s}) translate(-50%,-50%)`;
    lstage.style.transform = `scale(${s}) translate(-50%,-50%)`;
    nstage.style.transform = `scale(${s}) translate(-50%,-50%)`;
    shstage.style.transform = `scale(${s}) translate(-50%,-50%)`;
    pstage.style.transform = `scale(${s}) translate(-50%,-50%)`;
    xstage.style.transform = `scale(${s}) translate(-50%,-50%)`;
  }
  addEventListener('resize', fit);

  // Làm mới các chỉ số ở trang chủ. Xu (credit) là tiền của TÀI KHOẢN, tách hẳn với ngọc lục bảo (tiền trong thế giới game).
  function readSave() { refreshLevel(); applyAvatar(); refreshCoin(); }


  // ===== Đăng nhập: Google / Facebook / Khách =====
  const CFG = window.LOGIN_CONFIG || {};
  const lroot = document.createElement('div'); lroot.id = 'mc-login'; lroot.className = 'mc-screen hidden';
  const lstage = document.createElement('div'); lstage.className = 'mc-stage3'; lroot.appendChild(lstage);
  lstage.innerHTML = '<div class="mc-loginbox"><div class="mc-logo">' + esc(GAME_TITLE) + '</div><div class="mc-sub">Đăng nhập để lưu thế giới của bạn</div>' +
    '<button class="mc-lb g" data-login="google"><i>G</i>Đăng nhập bằng Google</button>' +
    '<button class="mc-lb f" data-login="facebook"><i>f</i>Đăng nhập bằng Facebook</button>' +
    '<div class="mc-or">hoặc</div>' +
    '<button class="mc-lb k" data-login="guest"><i>☺</i>Chơi với tư cách Khách</button>' +
    '<div class="mc-lmsg"></div></div>';
  root.appendChild(lroot);
  const lmsg = lstage.querySelector('.mc-lmsg');
  function lsay(t) { lmsg.textContent = t || ''; }
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = res; s.onerror = () => rej(new Error('Không tải được thư viện đăng nhập (kiểm tra mạng)'));
      document.head.appendChild(s);
    });
  }
  let gTokenClient = null, gResolve = null, gReject = null, preloaded = false;
  function preloadLogin() {
    if (preloaded) return; preloaded = true;
    if (CFG.googleClientId) loadScript('https://accounts.google.com/gsi/client').then(() => {
      gTokenClient = google.accounts.oauth2.initTokenClient({
        client_id: CFG.googleClientId, scope: 'openid profile email',
        callback: async (r) => {
          if (r.error) { gReject && gReject(new Error('Google: ' + r.error)); return; }
          try {
            const u = await (await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + r.access_token } })).json();
            gResolve({ type: 'google', id: u.sub, name: u.name || u.email, email: u.email, picture: u.picture });
          } catch (e) { gReject(e); }
        },
        error_callback: (e) => gReject && gReject(new Error('Đã hủy đăng nhập Google' + (e && e.type ? ' (' + e.type + ')' : ''))),
      });
    }).catch(() => { /* báo lỗi khi bấm nút */ });
    if (CFG.facebookAppId) loadScript('https://connect.facebook.net/vi_VN/sdk.js').then(() => {
      FB.init({ appId: CFG.facebookAppId, version: 'v19.0', cookie: true });
    }).catch(() => { /* báo lỗi khi bấm nút */ });
  }
  function googleLogin() {
    if (!CFG.googleClientId) return Promise.reject(new Error('Chưa điền googleClientId trong login-config.js'));
    if (!gTokenClient) return Promise.reject(new Error('Thư viện Google chưa tải xong, thử lại sau vài giây'));
    return new Promise((res, rej) => { gResolve = res; gReject = rej; gTokenClient.requestAccessToken(); });
  }
  function facebookLogin() {
    if (!CFG.facebookAppId) return Promise.reject(new Error('Chưa điền facebookAppId trong login-config.js'));
    if (!window.FB) return Promise.reject(new Error('Thư viện Facebook chưa tải xong, thử lại sau vài giây'));
    return new Promise((res, rej) => {
      FB.login((r) => {
        if (!r || !r.authResponse) { rej(new Error('Đã hủy đăng nhập Facebook')); return; }
        FB.api('/me', { fields: 'id,name,picture.width(200)' }, (u) => {
          if (!u || u.error) { rej(new Error('Không lấy được thông tin Facebook')); return; }
          res({ type: 'facebook', id: u.id, name: u.name, picture: u.picture && u.picture.data && u.picture.data.url });
        });
      }, { scope: 'public_profile' });
    });
  }
  function finishLogin(acc) {
    try { localStorage.setItem(ACC_KEY, JSON.stringify(acc)); } catch (e) { /* bỏ qua */ }
    location.reload(); // nạp lại để dùng đúng ô lưu của tài khoản này
  }
  lstage.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-login]'); if (!b) return;
    lsay('');
    try {
      if (b.dataset.login === 'guest') { finishLogin({ type: 'guest', id: 'guest', name: 'Khách' }); return; }
      lsay('Đang đăng nhập…');
      const acc = b.dataset.login === 'google' ? await googleLogin() : await facebookLogin();
      finishLogin(acc);
    } catch (err) { lsay(err.message || 'Đăng nhập thất bại'); }
  });
  function applyAccount() {
    if (!account) return;
    const n = stage.querySelector('#mc-name'); const cn = (typeof getCharName === 'function' && getCharName()) || account.name; if (n) n.textContent = cn.length > 16 ? cn.slice(0, 15) + '…' : cn;
    if (account.picture && !stage.querySelector('.mc-pic')) {
      const i = document.createElement('img'); i.classList.add('mc-pic'); i.className = 'ic'; i.src = account.picture; i.referrerPolicy = 'no-referrer';
      i.style.cssText = 'left:72px;top:30px;width:92px;height:92px;border-radius:50%;object-fit:cover;image-rendering:auto';
      i.onerror = () => i.remove(); stage.appendChild(i);
    }
  }
  function logout() {
    try { saveGame(); persistMeta(); } catch (e) { /* bỏ qua */ }
    try { noSave = true; } catch (e) { /* bỏ qua */ }
    try { localStorage.removeItem(ACC_KEY); } catch (e) { /* bỏ qua */ }
    location.reload();
  }



  // ===== Lọc từ tục (tên nhân vật, tên thế giới) =====
  // Kiểm tra theo TỪ nguyên vẹn để không chặn nhầm tên bình thường (vd. "Long", "Con mèo", "Condition").
  // Thêm từ: bỏ vào các danh sách dưới (viết thường). Từ ngắn dễ trùng tên thường thì để ở BAD_ACCENT (cần đúng dấu) hoặc BAD_TOKENS.
  const BAD_ACCENT = ['lồn', 'lòn', 'cặc', 'buồi', 'đĩ', 'đụ', 'đéo', 'địt', 'đm', 'đmm', 'đcm', 'đkm', 'đù']; // so khớp có dấu, theo từ
  const BAD_TOKENS = ['dit', 'ditme', 'ditmemay', 'dcm', 'dmm', 'dkm', 'vcl', 'vkl', 'cmm', 'clgt', 'concak', 'concac', 'fuck', 'fck', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'asshole', 'whore', 'slut', 'porn', 'sex', 'nigger', 'nigga', 'faggot', 'retard', 'rape', 'nazi', 'hitler']; // theo từ, không dấu
  const BAD_SQUASH = ['ditme', 'ditmay', 'concac', 'concak', 'fuck', 'bitch', 'nigger', 'nigga', 'faggot', 'whore', 'pussy', 'asshole', 'thangcho', 'occho']; // dính liền, bỏ khoảng trắng/ký tự lạ (bắt kiểu "d i t m e", "f.u.c.k")
  const BAD_SHORT_WHOLE = ['dm', 'dmm', 'dcm', 'dkm', 'vcl', 'vkl', 'cmm', 'vl']; // cả tên sau khi gộp chỉ gồm các chữ này (vd. "đ.m", "v.c.l")
  const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };
  const stripAcc = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, (c) => (c === 'đ' ? 'd' : 'D'));
  // Tên nhân vật chỉ gồm chữ KHÔNG DẤU, số, khoảng trắng, _ và -: bỏ dấu tiếng Việt, loại ký tự lạ/emoji
  const asciiName = (s) => stripAcc(String(s || '')).replace(/[^A-Za-z0-9 _-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  const collapse = (s) => s.replace(/(.)\1+/g, '$1');
  function hasBadWord(text) {
    const t = String(text || '').toLowerCase().normalize('NFC').replace(/[​-‏⁠﻿]/g, '');
    // 1) so khớp có dấu theo từ
    if (t.split(/[^\p{L}]+/u).some((w) => BAD_ACCENT.includes(w))) return true;
    // 2) bỏ dấu + đổi số/ký hiệu thành chữ (d1t -> dit)
    const plain = stripAcc(t).replace(/[0134578@$!]/g, (c) => LEET[c] || c);
    const toks = plain.split(/[^a-z]+/).filter(Boolean);
    if (toks.some((w) => BAD_TOKENS.includes(w) || BAD_TOKENS.includes(collapse(w)))) return true;
    const squash = plain.replace(/[^a-z]/g, '');
    if (BAD_SHORT_WHOLE.includes(squash)) return true;
    const sq2 = collapse(squash);
    return BAD_SQUASH.some((w) => squash.includes(w) || sq2.includes(collapse(w)));
  }
  window.MC_badWord = hasBadWord;

  // ===== Tên nhân vật (hỏi ngay sau đăng nhập; lưu riêng cho từng tài khoản) =====
  const NAMES_KEY = 'minicraft-names-v1';
  const nameKey = accNS || 'guest';
  function getCharName() { try { const n = asciiName((JSON.parse(localStorage.getItem(NAMES_KEY) || '{}') || {})[nameKey] || ''); return n.length >= 2 ? n : ''; } catch (e) { return ''; } }
  function setCharName(n) { try { const o = JSON.parse(localStorage.getItem(NAMES_KEY) || '{}') || {}; o[nameKey] = n; localStorage.setItem(NAMES_KEY, JSON.stringify(o)); } catch (e) { /* bỏ qua */ } }
  const nroot = document.createElement('div'); nroot.id = 'mc-namescr'; nroot.className = 'mc-screen hidden';
  const nstage = document.createElement('div'); nstage.className = 'mc-stage3'; nroot.appendChild(nstage);
  nstage.innerHTML = '<div class="mc-loginbox"><div class="mc-logo" style="font-size:56px">Tên nhân vật</div>' +
    '<div class="mc-sub">Bạn muốn mọi người gọi bạn là gì?<br>Tên viết KHÔNG DẤU (chữ, số, khoảng trắng)</div>' +
    '<input class="mc-input mc-nin" maxlength="16" placeholder="Nhap ten (2-16 ky tu)" autocomplete="off" spellcheck="false" style="text-align:center;margin-bottom:14px">' +
    '<button class="mc-lb k" data-n="rand" style="justify-content:center"><i>🎲</i>Tên ngẫu nhiên</button>' +
    '<button class="mc-lb g" data-n="ok" style="background:#2f8f4e;color:#fff;border-color:#8be8a8;justify-content:center">Xác nhận</button>' +
    '<button class="mc-act danger" data-n="cancel" style="display:none">Hủy</button>' +
    '<div class="mc-lmsg"></div></div>';
  root.appendChild(nroot);
  const nin = nstage.querySelector('.mc-nin'), nmsg = nstage.querySelector('.mc-lmsg'), ncancel = nstage.querySelector('[data-n=cancel]');
  let nameEdit = false;
  const nameOpen = () => !nroot.classList.contains('hidden');
  function openName(edit) {
    nameEdit = !!edit; ncancel.style.display = edit ? 'inline-block' : 'none'; nmsg.textContent = '';
    if (edit) nmsg.textContent = 'Đổi tên sẽ dùng 1 Thẻ đổi tên (còn ' + renameCards() + ')';
    nin.value = getCharName(); nroot.classList.remove('hidden'); setTimeout(() => { nin.focus(); nin.select(); }, 30);
  }
  function closeName() { nroot.classList.add('hidden'); }
  // Đổi tên (đã có tên) bắt buộc phải có Thẻ đổi tên; chưa có tên thì đặt miễn phí
  function requestRename() {
    if (!getCharName()) { openName(false); return; }
    if (renameCards() < 1) { ask('Bạn cần Thẻ đổi tên để đổi tên.\nMua ở Cửa hàng, mục Item (1000 coin / thẻ).', null, { info: true, ok: 'Đã hiểu' }); return; }
    openName(true);
  }
  const RAND_A = ['Rong', 'Phuong', 'Soi', 'Ho', 'Cao', 'Kiem', 'Gio', 'Lua', 'Bang', 'Sam'], RAND_B = ['Tim', 'Bac', 'Dem', 'Sao', 'Vang', 'Do', 'Xanh', 'May', 'Nui', 'Bien'];
  function confirmName() {
    const raw = nin.value.replace(/\s+/g, ' ').trim();
    const n = asciiName(raw);
    if (n.length < 2) { nmsg.textContent = 'Tên cần ít nhất 2 ký tự (chữ không dấu hoặc số)'; return; }
    if (hasBadWord(raw) || hasBadWord(n)) { nmsg.textContent = 'Tên chứa từ không phù hợp, hãy chọn tên khác'; return; }
    if (nameEdit && n === getCharName()) { closeName(); return; } // giữ nguyên tên: không tốn thẻ
    if (nameEdit) {
      if (renameCards() < 1) { nmsg.textContent = 'Bạn không còn Thẻ đổi tên — mua ở Cửa hàng (mục Item)'; return; }
      AVS.cards = renameCards() - 1; saveStore();
    }
    setCharName(n); applyAccount(); closeName();
    if (!nameEdit) { // đặt tên lần đầu: hiện thanh tiến trình tạo nhân vật
      const ld = showLoading(n, true, { ms: 1800, steps: ['Đang lưu tên…', 'Tạo nhân vật…', 'Chuẩn bị hành trang…', 'Sẵn sàng!'] });
      setTimeout(ld.finish, 1900);
    }
    if (profOpen()) renderProf();
    if (nameEdit) { try { renderSetTab(); } catch (e) { /* bỏ qua */ } }
  }
  nstage.addEventListener('click', (e) => {
    const b = e.target.closest('[data-n]'); if (!b) return;
    if (b.dataset.n === 'ok') confirmName();
    else if (b.dataset.n === 'cancel') closeName();
    else if (b.dataset.n === 'rand') { nin.value = RAND_A[Math.random() * RAND_A.length | 0] + ' ' + RAND_B[Math.random() * RAND_B.length | 0]; nmsg.textContent = ''; }
  });
  nin.addEventListener('keydown', (e) => { if (e.key === 'Enter') confirmName(); e.stopPropagation(); }); // chặn để game không nuốt phím Space
  nin.addEventListener('keyup', (e) => e.stopPropagation());
  // Xem trước tên sẽ lưu (không sửa ô nhập, để bộ lọc từ tục còn thấy bản có dấu)
  nin.addEventListener('input', () => {
    const raw = nin.value.replace(/\s+/g, ' ').trim(), n = asciiName(raw);
    nmsg.style.color = ''; nmsg.textContent = raw && n !== raw ? 'Sẽ lưu thành: ' + n : '';
  });


  // ===== Shop: bán avatar chưa sở hữu, hàng đổi (reset) sau mỗi 24 giờ =====
  const SHOP_SLOTS = 8, SHOP_FRAMES = 3, SHOP_TTL = 24 * 3600 * 1000;
  const SHOP_ITEMS = [{ id: 'item_rename', name: 'Thẻ đổi tên', desc: 'Dùng 1 thẻ cho mỗi lần đổi tên', price: 1000, src: 'assets/menu/rename-card.webp' }]; // bán không giới hạn, không đổi hàng
  const shroot = document.createElement('div'); shroot.id = 'mc-shop'; shroot.className = 'mc-screen hidden';
  const shstage = document.createElement('div'); shstage.className = 'mc-stage3'; shroot.appendChild(shstage);
  shstage.innerHTML = '<div class="mc-setpanel"><h2>Cửa hàng</h2><div class="mc-shopcoin"><img class="cico" src="assets/menu/coin.webp" alt=""><b id="mc-shopcoin">0</b></div><div class="mc-shopgrid"></div><div class="mc-note" id="mc-shopnote"></div></div>' +
    '<div class="mc-shoptabs"></div><button class="mc-back" data-shop="back">← Quay lại</button>';
  root.appendChild(shroot);
  const shopOpen = () => !shroot.classList.contains('hidden');
  const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  function shopStock() { // 5 avatar + 3 khung Thần thoại chưa sở hữu (khung Thường/Hiếm chỉ nhận từ nhiệm vụ); tạo mới nếu chưa có / quá 24h / đồng hồ máy bị lùi
    const now = Date.now(), s = AVS.shop;
    if (!s || s.v !== 3 || !Array.isArray(s.ids) || now - s.ts >= SHOP_TTL || now < s.ts) {
      const fr = shuffle(FRAMES.filter((x) => x.tier === 'm' && !AVS.frames.includes(x.id))).slice(0, SHOP_FRAMES).map((x) => x.id);
      const avs = shuffle(PICK_AVS.filter((x) => !AVS.owned.includes(x.id))).slice(0, SHOP_SLOTS - fr.length).map((x) => x.id);
      AVS.shop = { v: 3, ts: now, ids: avs.concat(fr) }; saveStore();
    }
    return AVS.shop;
  }
  const hms = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map((v) => String(v).padStart(2, '0')).join(':'); };
  let shopNoteMsg = '', shopTimer = 0, shopTab = 'av'; // shopTab: 'av' = Avatar, 'fr' = Khung
  function shopNote() {
    const st = shopStock(); const n = shstage.querySelector('#mc-shopnote');
    n.textContent = (shopNoteMsg ? shopNoteMsg + ' · ' : '') + 'Cửa hàng làm mới sau ' + hms(st.ts + SHOP_TTL - Date.now());
    if (Date.now() - st.ts >= SHOP_TTL) renderShop();
  }
  function renderShop() {
    shstage.querySelector('#mc-shopcoin').textContent = getCoin();
    const st = shopStock(), cards = [];
    const myAv = getPickAv(), myAvSrc = myAv ? myAv.src : 'assets/menu/avatar.webp';
    const stockOf = (k) => st.ids.map(findItem).filter((x) => x && !!x.tier === (k === 'fr'));
    const slots = { av: SHOP_SLOTS - SHOP_FRAMES, fr: SHOP_FRAMES, it: 0 }; // số ô mỗi mục (Item không có ô trống)
    shstage.querySelector('.mc-shoptabs').innerHTML = [['av', 'Avatar', stockOf('av').length], ['fr', 'Khung', stockOf('fr').length], ['it', 'Item']].map(([k, label, n]) =>
      '<button class="mc-shoptab' + (k === shopTab ? ' on' : '') + '" data-tab="' + k + '">' + label + (n === undefined ? '' : ' <small>' + n + '</small>') + '</button>').join('');
    if (shopTab === 'it') {
      SHOP_ITEMS.forEach((it) => cards.push('<div class="mc-card" data-item="' + it.id + '"><div class="ci"><img class="item-img" src="' + it.src + '" alt=""></div><div class="cn">' + esc(it.name) + '</div><div class="cd">' + esc(it.desc) + '</div><div class="cp"><img class="cico" src="assets/menu/coin.webp" alt=""> ' + it.price + '</div><div class="cq">Đang có: ' + renameCards() + '</div></div>'));
    }
    else stockOf(shopTab).forEach((it) => {
      const id = it.id;
      const own = ownsItem(id), isFr = !!it.tier;
      const pic = isFr ? '<span class="fp-a big"><img src="' + myAvSrc + '" alt="">' + frameOv(it, 54) + '</span>' : '<img src="' + it.src + '" alt="">';
      cards.push('<div class="mc-card' + (own ? ' own' : '') + (isFr ? ' tier-' + it.tier : '') + '" data-item="' + id + '"><div class="ci">' + pic + '</div><div class="cn">' + esc(it.name) + '</div><div class="cp">' +
        (own ? 'Đã sở hữu ✓' : '<img class="cico" src="assets/menu/coin.webp" alt=""> ' + it.price) + '</div></div>');
    });
    while (cards.length < slots[shopTab]) cards.push('<div class="mc-card lock"><div class="ci">🔒</div><div class="cn">Hết hàng</div><div class="cp">—</div></div>');
    const grid = shstage.querySelector('.mc-shopgrid');
    grid.className = 'mc-shopgrid ' + shopTab; grid.innerHTML = cards.join('');
    shopNote();
  }
  function showShop() { readSave(); shopNoteMsg = ''; renderShop(); shroot.classList.remove('hidden'); clearInterval(shopTimer); shopTimer = setInterval(() => { if (shopOpen()) shopNote(); else clearInterval(shopTimer); }, 1000); }
  function hideShop() { shroot.classList.add('hidden'); clearInterval(shopTimer); }
  shstage.addEventListener('click', (e) => {
    if (e.target.closest('[data-shop=back]')) { hideShop(); return; }
    const tab = e.target.closest('[data-tab]'); if (tab) { shopTab = tab.dataset.tab; renderShop(); return; }
    const c = e.target.closest('.mc-card:not(.lock)'); if (!c) return;
    const sit = SHOP_ITEMS.find((x) => x.id === c.dataset.item);
    if (sit) { // item mua được nhiều lần (cộng dồn số thẻ)
      ask('Mua ' + sit.name + ' với giá ' + sit.price + ' coin?', () => {
        if (!window.MenuCoin.spend(sit.price)) { shopNoteMsg = 'Không đủ coin — bấm + để xem quảng cáo nhận thêm'; shopNote(); return; }
        AVS.cards = renameCards() + 1; saveStore(); shopNoteMsg = 'Đã mua ' + sit.name + '! Đang có ' + renameCards(); renderShop();
      }, { ok: 'Mua' });
      return;
    }
    const it = findItem(c.dataset.item); if (!it) return;
    if (ownsItem(it.id)) { shopNoteMsg = 'Bạn đã có món này'; shopNote(); return; }
    ask('Mua ' + it.name + ' với giá ' + it.price + ' coin?', () => {
      if (!window.MenuCoin.spend(it.price)) { shopNoteMsg = 'Không đủ coin — bấm + để xem quảng cáo nhận thêm'; shopNote(); return; }
      (it.tier ? AVS.frames : AVS.owned).push(it.id); saveStore(); shopNoteMsg = 'Đã mua ' + it.name + '!'; renderShop();
    }, { ok: 'Mua' });
  });

  // ===== Bảng nhân vật (bấm vào avatar / tên / cấp ở góc trên trái) =====
  const proot = document.createElement('div'); proot.id = 'mc-prof'; proot.className = 'mc-screen hidden';
  const pstage = document.createElement('div'); pstage.className = 'mc-stage3'; proot.appendChild(pstage);
  pstage.innerHTML = '<div class="mc-profpanel"></div><button class="mc-back" data-pf="back">← Quay lại</button>';
  root.appendChild(proot);
  const profOpen = () => !proot.classList.contains('hidden');
  const ACC_LABEL = { guest: 'Khách', google: 'Google', facebook: 'Facebook' };
  function renderProf() {
    readSave();
    const L = levelInfo(), pct = Math.max(2, Math.min(100, L.rem / L.need * 100));
    const name = getCharName() || (account && account.name) || 'Người chơi';
    const fr = getFrame(), mine = getPickAv(), pic = mine ? mine.src : ((account && account.picture) || 'assets/menu/avatar.webp');
    const nWorld = store.slots.filter(Boolean).length;
    const last = store.slots[store.last];
    const coin = getCoin();
    const left = Math.max(1, Math.ceil((L.need - L.rem) / 60));
    const accType = account ? (ACC_LABEL[account.type] || account.type) : '—';
    pstage.querySelector('.mc-profpanel').innerHTML =
      '<div class="pf-top"><div class="pf-avw"><div class="pf-av' + (fr ? ' has-frame' : '') + '" data-pf="avpick" title="Đổi avatar"><img src="' + esc(pic) + '" alt="" referrerpolicy="no-referrer" onerror="this.src=\'assets/menu/avatar.webp\'"></div>' + (fr ? frameOv(fr, 75) : '') + '</div>' +
      '<div class="pf-info"><div class="pf-name">' + esc(name) + ' <button class="pf-edit" data-pf="rename" title="Đổi tên">✎</button></div>' +
      '<div class="pf-id" data-pf="copyid" title="Bấm để sao chép ID">ID: <b>' + esc(store.accountId) + '</b></div>' +
      '<div class="pf-acc">Tài khoản: ' + esc(accType) + '</div></div>' +
      '<div class="pf-lv"><small>CẤP</small><b>' + L.lv + '</b></div></div>' +
      '<div class="pf-xpbar"><div style="width:' + pct + '%"></div></div>' +
      '<div class="pf-xpnote">' + Math.floor(L.rem / 60) + ' / ' + Math.round(L.need / 60) + ' phút · ' + (L.max ? 'đã đạt cấp tối đa 🎉' : 'còn ' + left + ' phút nữa lên Lv.' + (L.lv + 1)) + '</div>' +
      '<div class="pf-stats">' +
      '<div class="pf-st"><span>⏱ Tổng giờ chơi</span><b>' + fmtTime(store.total) + '</b></div>' +
      '<div class="pf-st"><span>🌍 Thế giới</span><b>' + nWorld + ' / ' + NSLOT + '</b></div>' +
      '<div class="pf-st"><span><img class="cico" src="assets/menu/coin.webp" alt=""> Xu</span><b>' + esc(coin) + '</b></div>' +
      '<div class="pf-st"><span>🕑 Chơi gần nhất</span><b>' + (last ? esc(last.name) + '<em> · ' + fmtDate(last.lastPlayed) + '</em>' : 'Chưa chơi') + '</b></div></div>' +
      '<div class="pf-btns"><button class="mc-act" data-pf="avpick">🖼 Đổi avatar &amp; khung</button><button class="mc-act" data-pf="rename">✎ Đổi tên</button>' +
      '<button class="mc-act danger" data-pf="logout">' + (account && account.type === 'guest' ? '⇄ Đổi tài khoản' : '⏻ Đăng xuất') + '</button></div>';
  }
  const pickTabs = (on) => '<div class="pf-tabs"><button class="pf-tab' + (on === 'av' ? ' on' : '') + '" data-pf="avpick">🖼 Avatar</button><button class="pf-tab' + (on === 'fr' ? ' on' : '') + '" data-pf="frpick">◎ Khung viền</button></div>';
  function renderAvPick() {
    const cur = getPickAv(), mine = PICK_AVS.filter((x) => AVS.owned.includes(x.id));
    pstage.querySelector('.mc-profpanel').innerHTML = pickTabs('av') + '<div class="pf-h">Chọn avatar <small>bạn có ' + mine.length + ' / ' + PICK_AVS.length + ' avatar</small></div>' +
      '<div class="pf-avgrid">' + '<button class="pf-avc pf-up" data-pf="avupload" title="Chọn ảnh từ thiết bị"><span>📁<small>Từ thiết bị</small></span></button>' +
        (AVS.custom ? '<button class="pf-avc' + (cur && cur.id === 'custom' ? ' sel' : '') + '" data-pick="custom" title="Ảnh từ thiết bị"><img src="' + AVS.custom + '" alt="" style="object-fit:cover;image-rendering:auto"></button>' : '') + mine.map((x) => '<button class="pf-avc' + (cur && cur.id === x.id ? ' sel' : '') + '" data-pick="' + x.id + '"><img src="' + x.src + '" alt=""></button>').join('') + '</div>' +
      '<div class="pf-xpnote" id="pf-avnote">' + (mine.length < PICK_AVS.length ? 'Mua thêm avatar ở Shop' : 'Bạn đã có tất cả avatar!') + '</div>' +
      '<div class="pf-btns"><button class="mc-act" data-pf="avback">← Về hồ sơ</button></div>';
  }
  function renderFramePick() {
    const cur = getFrame(), mine = FRAMES.filter((x) => AVS.frames.includes(x.id)), av = getPickAv();
    const avSrc2 = av ? av.src : 'assets/menu/avatar.webp';
    const cell = (f) => '<button class="fp-c' + ((cur ? cur.id : '') === (f ? f.id : '') ? ' sel' : '') + '" data-frame="' + (f ? f.id : '') + '"><span class="fp-a"><img src="' + avSrc2 + '" alt="">' + (f ? frameOv(f, 52) : '') + '</span>' +
      '<small>' + (f ? esc(f.name) : 'Không khung') + '</small></button>';
    pstage.querySelector('.mc-profpanel').innerHTML = pickTabs('fr') + '<div class="pf-h">Chọn khung viền <small>bạn có ' + mine.length + ' / ' + FRAMES.length + ' khung</small></div>' +
      '<div class="fp-grid">' + cell(null) + mine.map(cell).join('') + '</div>' +
      '<div class="pf-xpnote">' + (mine.length ? 'Mua thêm khung ở Shop' : 'Chưa có khung nào — mua ở Shop') + '</div>' +
      '<div class="pf-btns"><button class="mc-act" data-pf="avback">← Về hồ sơ</button></div>';
  }
  function showProf() { if (!account) return; renderProf(); proot.classList.remove('hidden'); }
  function hideProf() { proot.classList.add('hidden'); }
  pstage.addEventListener('click', (e) => {
    const pk = e.target.closest('[data-pick]');
    if (pk && pk.dataset.pick === 'custom') { if (AVS.custom) { try { localStorage.setItem(AVPICK_KEY, 'custom'); } catch (err) { /* bỏ qua */ } applyAvatar(); renderProf(); } return; }
    if (pk) {
      const a = PICK_AVS.find((x) => x.id === pk.dataset.pick); if (!a) return;
      if (!AVS.owned.includes(a.id)) return;
      try { localStorage.setItem(AVPICK_KEY, a.id); } catch (err) { /* bỏ qua */ }
      applyAvatar(); renderProf(); return;
    }
    const fk = e.target.closest('[data-frame]');
    if (fk) { const id = fk.dataset.frame; if (id && !AVS.frames.includes(id)) return; AVS.frameSel = id; saveStore(); applyAvatar(); renderFramePick(); return; }
    const b = e.target.closest('[data-pf]'); if (!b) return;
    if (b.dataset.pf === 'avpick') renderAvPick();
    else if (b.dataset.pf === 'frpick') renderFramePick();
    else if (b.dataset.pf === 'avback') renderProf();
    else if (b.dataset.pf === 'back') hideProf();
    else if (b.dataset.pf === 'rename') requestRename();
    else if (b.dataset.pf === 'avupload') pickImage(256, (data) => { AVS.custom = data; saveStore(); try { localStorage.setItem(AVPICK_KEY, 'custom'); } catch (err) { /* bỏ qua */ } applyAvatar(); renderProf(); say('Đã đổi ảnh đại diện'); });
    else if (b.dataset.pf === 'copyid') { try { navigator.clipboard.writeText(store.accountId).then(() => say('Đã sao chép ID ' + store.accountId), () => say('ID của bạn: ' + store.accountId)); } catch (e) { say('ID của bạn: ' + store.accountId); } }
    else if (b.dataset.pf === 'logout') ask('Đăng xuất? Thế giới của bạn vẫn được giữ lại.', logout, { ok: 'Đăng xuất', danger: true });
  });

  // ===== Cài đặt (lưu trong localStorage, game đọc qua window.MC_SET) =====
  const SETTINGS_KEY = 'minicraft-menu-v1';
  const DEF_SET = { vol: 100, music: 100, sfx: 100, mute: false, fps: false, minimap: true, shake: true, autosave: true, tBtn: 100, tJoy: 100, tOpa: 100, tSwap: false, tPos: {} };
  const SET = (function () {
    let d = {}; try { d = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch (e) { /* bỏ qua */ }
    const o = Object.assign({}, DEF_SET, d); o.keys = Object.assign({}, d.keys || {}); return o;
  })();
  window.MC_SET = SET;
  window.MC_saveSet = () => saveSet();
  function saveSet() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(SET)); } catch (e) { /* bỏ qua */ } }
  // Tuỳ chỉnh nút cảm ứng (mobile.js gọi lại sau khi dựng giao diện): cỡ nút, cỡ joystick, độ mờ, đổi bên
  window.MC_applyTouch = function () {
    const mb = document.getElementById('mob'); if (!mb) return;
    mb.style.setProperty('--ub', SET.tBtn / 100); mb.style.setProperty('--uj', SET.tJoy / 100); mb.style.setProperty('--uo', SET.tOpa / 100);
    if (SET.tSwap) mb.setAttribute('data-swap', '1'); else mb.removeAttribute('data-swap');
    mb.querySelectorAll('[data-tid]').forEach((el) => { // vị trí kéo thả của từng nút (tỉ lệ theo màn hình)
      const p = SET.tPos && SET.tPos[el.dataset.tid]; el.style.translate = p ? (p[0] * innerWidth) + 'px ' + (p[1] * innerHeight) + 'px' : '';
    });
  };

  // Âm lượng: chặn thuộc tính volume của mọi <audio> để nhân với âm lượng tổng (nhạc radio / hiệu ứng tính riêng)
  const vd = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
  const medias = new Set();
  function mediaGain(el) { if (SET.mute) return 0; const music = /aerobic/i.test(el.currentSrc || el.src || ''); return SET.vol / 100 * (music ? SET.music : SET.sfx) / 100; }
  function applyVol(el) { const raw = el.__v === undefined ? 1 : el.__v; vd.set.call(el, Math.max(0, Math.min(1, raw * mediaGain(el)))); }
  Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
    configurable: true,
    get() { return this.__v === undefined ? vd.get.call(this) : this.__v; },
    set(v) { this.__v = v; medias.add(this); applyVol(this); },
  });
  const origPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { medias.add(this); applyVol(this); return origPlay.apply(this, arguments); };
  const reapplyVol = () => medias.forEach(applyVol);

  // Phím điều khiển: đổi phím bằng cách dịch phím mới về phím gốc mà game đang dùng
  const KEYACT = [
    { id: 'up', label: 'Đi lên', def: 'KeyW' }, { id: 'down', label: 'Đi xuống', def: 'KeyS' },
    { id: 'left', label: 'Sang trái', def: 'KeyA' }, { id: 'right', label: 'Sang phải', def: 'KeyD' },
    { id: 'run', label: 'Chạy', def: 'ShiftLeft' }, { id: 'act', label: 'Đào / chặt / đánh (phím phụ)', def: 'Space' },
    { id: 'use', label: 'Tương tác', def: 'KeyE' }, { id: 'bag', label: 'Túi đồ', def: 'KeyB' },
    { id: 'map', label: 'Bản đồ lớn', def: 'KeyM' }, { id: 'book', label: 'Sách phép', def: 'KeyK' },
    { id: 'drop', label: 'Vứt đồ', def: 'KeyG' },
    { id: 'rot', label: 'Xoay', def: 'KeyR' }, { id: 'dig', label: 'Đào / lấp hầm', def: 'KeyH' },
    { id: 'save', label: 'Lưu game', def: 'F5' },
  ];
  const eff = (a) => SET.keys[a.id] || a.def;
  function keyName(code) {
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    return ({ Space: 'Space', ShiftLeft: 'Shift trái', ShiftRight: 'Shift phải', ControlLeft: 'Ctrl trái', ControlRight: 'Ctrl phải', AltLeft: 'Alt trái', AltRight: 'Alt phải', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' })[code] || code;
  }
  let fwd = {}, blocked = {};
  function rebuildKeys() {
    fwd = {}; blocked = {};
    KEYACT.forEach((a) => { const c = eff(a); if (c !== a.def) fwd[c] = a.def; });
    KEYACT.forEach((a) => { if (eff(a) !== a.def && !fwd[a.def]) blocked[a.def] = true; });
  }
  rebuildKeys();
  let rebinding = null; // hành động đang chờ nhấn phím mới
  function fireKey(type, def, e) {
    const ne = new KeyboardEvent(type, { code: def, key: e.key, repeat: e.repeat, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, bubbles: true, cancelable: true });
    ne.__mc = true; window.dispatchEvent(ne);
  }
  function remap(e) {
    if (e.__mc) return;
    if (rebinding) {
      if (e.type !== 'keydown') { e.stopImmediatePropagation(); return; }
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.code !== 'Escape') assignKey(rebinding, e.code);
      rebinding = null; renderSetTab(); return;
    }
    const t = e.target && e.target.tagName;
    if (t === 'INPUT' || t === 'TEXTAREA' || window.MENU_OPEN) return;
    if (fwd[e.code]) { e.preventDefault(); e.stopImmediatePropagation(); fireKey(e.type, fwd[e.code], e); }
    else if (blocked[e.code]) { e.preventDefault(); e.stopImmediatePropagation(); }
  }
  addEventListener('keydown', remap, true); addEventListener('keyup', remap, true);
  function assignKey(act, code) {
    const other = KEYACT.find((a) => a !== act && eff(a) === code);
    if (other) { const old = eff(act); if (old === other.def) delete SET.keys[other.id]; else SET.keys[other.id] = old; }
    if (code === act.def) delete SET.keys[act.id]; else SET.keys[act.id] = code;
    saveSet(); rebuildKeys();
  }

  // FPS (tuỳ chọn)
  const fpsEl = document.createElement('div');
  fpsEl.style.cssText = 'position:fixed;left:8px;bottom:6px;z-index:900;font:bold 14px monospace;color:#9f9;text-shadow:0 1px 2px #000;pointer-events:none;display:none';
  document.body.appendChild(fpsEl);
  (function () { let n = 0, t0 = performance.now(); (function loop(t) { n++; if (t - t0 >= 500) { fpsEl.textContent = Math.round(n * 1000 / (t - t0)) + ' FPS'; n = 0; t0 = t; fpsEl.style.display = (SET.fps && !window.MENU_OPEN) ? 'block' : 'none'; } requestAnimationFrame(loop); })(t0); })();

  // Màn Cài đặt
  const sroot = document.createElement('div'); sroot.id = 'mc-set'; sroot.className = 'mc-screen hidden';
  const sstage = document.createElement('div'); sstage.className = 'mc-stage3'; sroot.appendChild(sstage);
  sstage.innerHTML = '<div class="mc-setpanel"><h2>Cài đặt</h2><div class="mc-tabs"></div><div class="mc-setbody"></div></div>' +
    '<button class="mc-back" data-sid="back">← Quay lại</button>';
  root.appendChild(sroot);
  const TABS = [['audio', '🔊 Âm thanh'], ['display', '🖥 Màn hình'], ['keys', '⌨ Phím điều khiển'], ['touch', '📱 Cảm ứng'], ['game', '🎮 Gameplay'], ['lang', '🌐 Ngôn ngữ']];
  let setTab = 'audio';
  const tabsEl = sstage.querySelector('.mc-tabs'), bodyEl = sstage.querySelector('.mc-setbody');
  tabsEl.innerHTML = TABS.map((t) => '<button class="mc-tab" data-tab="' + t[0] + '">' + t[1] + '</button>').join('');
  const setOpen = () => !sroot.classList.contains('hidden');
  function showSettings() { rebinding = null; renderSetTab(); sroot.classList.remove('hidden'); }
  function hideSettings() { rebinding = null; sroot.classList.add('hidden'); if (typeof pauseOpen !== 'undefined' && pauseOpen) root.classList.add('hidden'); }
  function slider(label, key, min, max) {
    return '<div class="mc-r"><span>' + label + '</span><input type="range" min="' + (min || 0) + '" max="' + (max || 100) + '" data-sl="' + key + '" value="' + SET[key] + '"><b>' + SET[key] + '%</b></div>';
  }
  function touchPreview() { // khung xem trước: joystick + nút đánh theo cỡ / độ mờ / bên đã chọn
    return '<div class="mc-tpv' + (SET.tSwap ? ' swap' : '') + '" id="mc-tpv"><img class="pj" src="assets/mobile/joy_base.webp" alt=""><img class="pa" src="assets/mobile/atk_hand.webp" alt=""></div>';
  }
  function updateTouchPreview() {
    const p = document.getElementById('mc-tpv'); if (!p) return;
    p.classList.toggle('swap', !!SET.tSwap);
    p.querySelector('.pj').style.cssText = 'height:' + (110 * SET.tJoy / 100) + 'px;opacity:' + SET.tOpa / 100;
    p.querySelector('.pa').style.cssText = 'height:' + (90 * SET.tBtn / 100) + 'px;opacity:' + SET.tOpa / 100;
  }
  function toggle(label, key, note) {
    return '<div class="mc-r"><span>' + label + (note ? '<small>' + note + '</small>' : '') + '</span><button class="mc-tg' + (SET[key] ? ' on' : '') + '" data-tg="' + key + '">' + (SET[key] ? 'BẬT' : 'TẮT') + '</button></div>';
  }
  function renderSetTab() {
    tabsEl.querySelectorAll('.mc-tab').forEach((b) => b.classList.toggle('sel', b.dataset.tab === setTab));
    let h = '';
    if (setTab === 'audio') {
      h = slider('Âm lượng tổng', 'vol') + slider('Nhạc (radio)', 'music') + slider('Hiệu ứng (chợ, thiên thạch…)', 'sfx') + toggle('Tắt toàn bộ âm thanh', 'mute');
    } else if (setTab === 'display') {
      h = '<div class="mc-r"><span>Toàn màn hình</span><button class="mc-act" data-do="fs">Bật / tắt</button></div>' +
        toggle('Hiện FPS', 'fps') + toggle('Hiện bản đồ nhỏ', 'minimap') + toggle('Rung màn hình', 'shake', 'Tắt nếu bị chóng mặt');
    } else if (setTab === 'keys') {
      h = '<div class="mc-keys"><div class="mc-k"><span>Đào / chặt / tấn công</span><span class="mc-kb fixed">Chuột trái</span></div><div class="mc-k"><span>Nhổ cây / lấp đất</span><span class="mc-kb fixed">Chuột phải</span></div>' + KEYACT.map((a) => '<div class="mc-k"><span>' + a.label + '</span><button class="mc-kb' + (rebinding === a ? ' wait' : '') + (eff(a) !== a.def ? ' chg' : '') + '" data-key="' + a.id + '">' + (rebinding === a ? 'Nhấn phím…' : esc(keyName(eff(a)))) + '</button></div>').join('') + '</div>' +
        '<div class="mc-note">Bấm vào ô rồi nhấn phím mới (Esc để hủy). Phím trùng sẽ được hoán đổi.</div>' +
        '<div class="mc-btns"><button class="mc-act danger" data-do="resetkeys">Khôi phục phím mặc định</button></div>';
    } else if (setTab === 'touch') {
      h = touchPreview() + slider('Cỡ nút bấm', 'tBtn', 60, 200) + slider('Cỡ joystick', 'tJoy', 60, 200) + slider('Độ mờ nút', 'tOpa', 25, 100) +
        toggle('Đổi bên (joystick bên phải)', 'tSwap', 'Dành cho người thuận tay trái') +
        '<div class="mc-r"><span>Điều chỉnh giao diện<small>Kéo từng nút tới vị trí bạn muốn</small></span><button class="mc-act" data-do="layout">Chỉnh</button></div>' +
        '<div class="mc-note">Áp dụng khi chơi trên điện thoại / iPad.</div>' +
        '<div class="mc-btns"><button class="mc-act danger" data-do="resettouch">Khôi phục mặc định</button></div>';
    } else if (setTab === 'lang') {
      const LG = window.I18N;
      h = LG ? '<div class="mc-langs">' + LG.langs.map((l) => '<button class="mc-lang' + (l.id === LG.get() ? ' sel' : '') + '" data-lang="' + l.id + '" lang="' + l.id + '">' + esc(l.name) + '</button>').join('') + '</div>' +
        '<div class="mc-note">Ngôn ngữ áp dụng cho menu, cài đặt và hướng dẫn. Nội dung trong game sẽ được dịch dần.</div>' : '<div class="mc-note">Không tải được i18n.js / lang.js</div>';
    } else {
      h = '<div class="mc-r"><span>Tài khoản<small>' + (account && account.type === 'guest' ? 'Khách (dữ liệu chỉ lưu trên máy này)' : esc(account ? account.name : '') + ' · ' + ({ google: 'Google', facebook: 'Facebook' }[account && account.type] || '')) + '</small></span><button class="mc-act danger" data-do="logout">Đăng xuất</button></div>' +
        '<div class="mc-r"><span>Nhập mã quà tặng<small id="mc-codemsg">Nhập mã để nhận thưởng</small></span><input id="mc-codein" class="mc-codein" type="text" maxlength="40" placeholder="Nhập mã..." autocomplete="off" spellcheck="false"><button class="mc-act" data-do="redeem">Nhận</button></div>' +
        toggle('Tự lưu game', 'autosave', 'Mỗi 30 giây khi đang chơi') +
        '<div class="mc-r"><span>Lưu game ngay</span><button class="mc-act" data-do="savenow">Lưu</button></div>' +
        '<div class="mc-btns"><button class="mc-act danger" data-do="resetall">Khôi phục toàn bộ cài đặt</button></div>';
    }
    bodyEl.innerHTML = h; updateTouchPreview();
  }
  sstage.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tab]'); if (tab) { setTab = tab.dataset.tab; rebinding = null; renderSetTab(); return; }
    if (e.target.closest('[data-sid=back]')) { hideSettings(); return; }
    const lg = e.target.closest('[data-lang]'); if (lg && window.I18N) { window.I18N.set(lg.dataset.lang); renderSetTab(); return; }
    const tg = e.target.closest('[data-tg]');
    if (tg) { SET[tg.dataset.tg] = !SET[tg.dataset.tg]; saveSet(); reapplyVol(); window.MC_applyTouch(); renderSetTab(); return; }
    const kb = e.target.closest('[data-key]'); if (kb) { rebinding = KEYACT.find((a) => a.id === kb.dataset.key); renderSetTab(); return; }
    const d = e.target.closest('[data-do]'); if (!d) return;
    if (d.dataset.do === 'fs') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
    else if (d.dataset.do === 'rename') requestRename();
    else if (d.dataset.do === 'logout') ask('Đăng xuất? Game sẽ được lưu trước.', logout, { ok: 'Đăng xuất', danger: true });
    else if (d.dataset.do === 'redeem') redeemCode();
    else if (d.dataset.do === 'layout') { if (window.MC_editLayout) window.MC_editLayout(); else ask('Chỉ dùng được trên điện thoại / iPad (màn hình cảm ứng).', null, { info: true, ok: 'Đã hiểu' }); }
    else if (d.dataset.do === 'resettouch') { Object.assign(SET, { tBtn: 100, tJoy: 100, tOpa: 100, tSwap: false, tPos: {} }); saveSet(); window.MC_applyTouch(); renderSetTab(); }
    else if (d.dataset.do === 'resetkeys') { SET.keys = {}; saveSet(); rebuildKeys(); renderSetTab(); }
    else if (d.dataset.do === 'resetall') { Object.assign(SET, DEF_SET, { keys: {} }); saveSet(); rebuildKeys(); reapplyVol(); window.MC_applyTouch(); renderSetTab(); }
    else if (d.dataset.do === 'savenow') { if (window.GAME_RUNNING) { try { saveGame(); persistMeta(); } catch (err) { /* bỏ qua */ } d.textContent = 'Đã lưu ✓'; } else d.textContent = 'Chưa vào game'; }
  });
  // Mã quà tặng: mỗi mã chỉ nhập được 1 lần / tài khoản (lưu trong store.codes)
  const GIFT_CODES = { HUNGBEOSO1TG: { coin: 10000 } };
  function redeemCode() {
    const inp = bodyEl.querySelector('#mc-codein'), msg = bodyEl.querySelector('#mc-codemsg'); if (!inp || !msg) return;
    const code = inp.value.trim().toUpperCase(), g = GIFT_CODES[code];
    const say = (t, ok) => { msg.textContent = t; msg.style.color = ok ? '#8fe388' : '#ff8a8a'; };
    if (!code) { say('Hãy nhập mã trước', false); return; }
    if (!g) { say('Mã không hợp lệ', false); return; }
    if (!store.codes || typeof store.codes !== 'object') store.codes = {};
    if (store.codes[code]) { say('Mã này đã được dùng rồi', false); return; }
    store.codes[code] = true; window.MenuCoin.add(g.coin); saveStore(); inp.value = '';
    say('Thành công! Nhận +' + g.coin + ' coin', true);
  }
  sstage.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'mc-codein') redeemCode(); });
  sstage.addEventListener('input', (e) => {
    const sl = e.target.closest('[data-sl]'); if (!sl) return;
    SET[sl.dataset.sl] = +sl.value; sl.nextElementSibling.textContent = sl.value + '%'; saveSet(); reapplyVol(); window.MC_applyTouch(); updateTouchPreview();
  });
  reapplyVol();


  // ----- Nhiệm vụ menu (riêng, không liên quan nhiệm vụ trong game): đếm theo tài khoản, nhận xu ở đây -----
  // key: 'zombie' | 'boss' (hạ) hoặc 'item:<id>' (nhặt vật phẩm); n: số cần; reward: xu thưởng
  const MENU_QUESTS = [
    { id: 'q1', key: 'item:wood', n: 100, text: 'Thu thập 100 gỗ', reward: 100 },
    { id: 'q2', key: 'item:stone', n: 100, text: 'Thu thập 100 đá', reward: 100 },
    { id: 'q3', key: 'zombie', n: 8, text: 'Hạ 8 zombie', reward: 200 },
    { id: 'q4', key: 'item:iron', n: 50, text: 'Thu thập 50 thỏi sắt', reward: 300 },
    { id: 'q5', key: 'boss', n: 2, text: 'Hạ 2 boss', reward: 500 },
  ];
  if (!store.quests || typeof store.quests !== 'object') store.quests = { prog: {}, done: {} };
  const QS = store.quests; QS.prog = QS.prog || {}; QS.done = QS.done || {};
  // Nhiệm vụ làm mới mỗi ngày (theo giờ máy, 0h): tiến độ + trạng thái đã nhận được đặt lại, thưởng xu theo từng nhiệm vụ (reward)
  const dayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  function dailyReset() {
    const t = dayStr();
    if (QS.day === undefined) { QS.day = t; saveStore(); return false; } // bản lưu cũ: giữ tiến độ hiện có, bắt đầu tính ngày từ hôm nay
    if (QS.day === t) return false;
    QS.day = t; QS.prog = {}; QS.done = {}; saveStore(); return true;
  }
  function untilReset() { const n = new Date(), m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1) - n, h = Math.floor(m / 3600000), mi = Math.floor(m % 3600000 / 60000); return h + ' giờ ' + mi + ' phút'; }
  dailyReset();
  window.MenuQuest = { // game gọi: MenuQuest.report('zombie', 1) / report('item:wood', 3)
    report(key, n) {
      n = Math.floor(Number(n)) || 0; if (n <= 0) return;
      dailyReset();
      let hit = false;
      MENU_QUESTS.forEach((q) => { if (q.key === key && !QS.done[q.id] && (QS.prog[q.id] | 0) < q.n) { QS.prog[q.id] = Math.min(q.n, (QS.prog[q.id] | 0) + n); hit = true; } });
      if (hit) saveStore();
    },
  };
  const FRAME_DROP_RARE = 0.2; // xác suất rơi khung Hiếm (còn lại là Thường)
  function rollQuestFrame() { // khung Thường/Hiếm ngẫu nhiên chưa sở hữu; hết khung bậc đó thì lấy bậc kia
    const first = Math.random() < FRAME_DROP_RARE ? 'r' : 'b';
    for (const t of [first, first === 'r' ? 'b' : 'r']) {
      const pool = FRAMES.filter((x) => x.tier === t && !AVS.frames.includes(x.id));
      if (pool.length) { const f = pool[Math.floor(Math.random() * pool.length)]; AVS.frames.push(f.id); return f; }
    }
    return null;
  }
  function showQuests() {
    dailyReset();
    const p = openModal('<h2>Nhiệm vụ</h2><div class="qreset" id="mc-qr" style="opacity:.75;font-size:13px;margin:-4px 0 8px"></div><table id="mc-qt"></table>');
    const draw = () => {
      p.querySelector('#mc-qr').textContent = 'Làm mới hằng ngày · còn ' + untilReset();
      p.querySelector('#mc-qt').innerHTML = MENU_QUESTS.map((q) => {
        const pr = QS.prog[q.id] | 0, ok = pr >= q.n, got = !!QS.done[q.id];
        const act = got ? '<span class="qdone">Đã nhận ✓</span>' : ok ? '<button class="mc-act" data-qc="' + q.id + '">Nhận</button>' : '<span class="qprog">' + pr + '/' + q.n + '</span>';
        return '<tr><td>' + esc(q.text) + '</td><td>+' + q.reward + ' xu' + (AVS.giftQuest ? '' : ' + khung + avatar (lần đầu)') + '</td><td class="qa">' + act + '</td></tr>';
      }).join('');
    };
    draw();
    const tm = setInterval(() => { if (!modal.classList.contains('on') || !p.querySelector('#mc-qr')) { clearInterval(tm); return; } dailyReset(); draw(); }, 30000); // qua 0h khi đang mở thì tự làm mới
    p.querySelector('#mc-qt').onclick = (e) => {
      const b = e.target.closest('[data-qc]'); if (!b) return;
      const q = MENU_QUESTS.find((x) => x.id === b.dataset.qc);
      dailyReset();
      if (!q || QS.done[q.id] || (QS.prog[q.id] | 0) < q.n) return;
      QS.done[q.id] = true; window.MenuCoin.add(q.reward);
      let msg = '+' + q.reward + ' xu';
      if (!AVS.giftQuest) { // chỉ nhiệm vụ ĐẦU TIÊN của tài khoản mới tặng khung + avatar
        const fr = rollQuestFrame(); if (fr) msg += ' · Nhận ' + fr.name + '!';
        AVS.giftQuest = true; const g = randomAvatars(AV_GIFT_QUEST); AVS.owned.push(...g); msg += ' · Tặng ' + g.length + ' avatar mới!'; applyAvatar();
      }
      saveStore(); say(msg);
      draw();
    };
  }

  // ----- Bạn bè: kết bạn bằng lời mời (cần người kia chấp nhận), thấy online, mời / vào phòng không cần nhập mã -----
  // Không có máy chủ riêng: mỗi tài khoản khi mở game sẽ "báo danh" trên PeerJS cloud bằng id mcraft-acc-<ID 5 số>.
  // Nhập ID mà kết nối không tới được (sai ID hoặc người đó không mở game) => báo "không tìm thấy" và KHÔNG thêm.
  const FRIEND_MAX = 50, FR_PREFIX = 'mcraft-acc-', FR_PEER_CDN = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  ['friends', 'frIn', 'frOut'].forEach((k) => { if (!Array.isArray(store[k])) store[k] = []; });
  // friends: [{code,name,added}] · frIn: lời mời nhận được [{code,name,ts}] · frOut: lời mời đã gửi, chờ chấp nhận [{code,ts}]
  let fpeer = null, fReady = false, fLoading = false, polling = false;
  const fconns = new Map();   // code -> DataConnection đang mở
  const fstate = new Map();   // code -> { name, room } của bạn đang online
  const fwait = new Map();    // peerId -> [hàm] chờ kết quả "peer-unavailable"
  const frName = () => coopName();
  const curRoom = () => (window.Coop && window.Coop.room ? window.Coop.room() : '');
  const isFriend = (code) => store.friends.some((f) => f.code === code);
  const friendOf = (code) => store.friends.find((f) => f.code === code);
  const cleanName = (n) => String(n || '').replace(/[<>]/g, '').slice(0, 16);
  // Avatar + khung viền của mình, gửi kèm mọi tin để bạn bè hiển thị
  let thumbSrc = '', thumbOf = '';
  function fThumb() { // ảnh từ thiết bị -> ảnh nhỏ 64px để gửi đi
    if (!AVS.custom) return '';
    if (thumbOf === AVS.custom) return thumbSrc;
    thumbOf = AVS.custom; thumbSrc = '';
    const im = new Image();
    im.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), sz = Math.min(im.width, im.height); x.drawImage(im, (im.width - sz) / 2, (im.height - sz) / 2, sz, sz, 0, 0, 64, 64); thumbSrc = c.toDataURL('image/jpeg', 0.7); } catch (e) { /* bỏ qua */ } };
    im.src = AVS.custom; return '';
  }
  function myProf() { const a = getPickAv(), o = {}; if (a) o.av = a.id; if (o.av === 'custom') { const t = fThumb(); if (t) o.avc = t; } const f = getFrame(); if (f) o.fr = f.id; return o; }
  const fMe = () => ({ ...fMe(), ...myProf() });
  function fProf(m) { // lọc avatar / khung nhận từ người khác (chỉ nhận id hợp lệ)
    const o = {}; if (!m) return o;
    if (m.av === 'custom' || PICK_AVS.some((x) => x.id === m.av)) o.av = m.av;
    if (FRAMES.some((x) => x.id === m.fr)) o.fr = m.fr;
    if (o.av === 'custom' && typeof m.avc === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(m.avc) && m.avc.length < 12000) o.avc = m.avc;
    return o;
  }
  function fApply(obj, m) { // cập nhật avatar / khung của obj theo m; trả true nếu có đổi
    const n = fProf(m); let ch = false;
    for (const k of ['av', 'fr', 'avc']) { if (obj[k] !== n[k]) { ch = true; if (n[k] === undefined) delete obj[k]; else obj[k] = n[k]; } }
    return ch;
  }
  const fAvHtml = (o) => {
    const src = o.av === 'custom' ? (o.avc || '') : ((PICK_AVS.find((x) => x.id === o.av) || {}).src || '');
    const f = FRAMES.find((x) => x.id === o.fr);
    return '<span class="fr-av"><img src="' + esc(src || 'assets/menu/avatar.webp') + '" alt="">' + (f ? frameOv(f, 56) : '') + '</span>';
  };

  function fBadge() { const n = store.frIn.length; friendBtn.textContent = '👥 Bạn bè' + (n ? ' (' + n + ')' : ''); }
  let frDraw = null; // hàm vẽ lại cửa sổ Bạn bè nếu đang mở
  function fRefresh() { fBadge(); if (frDraw && modal.classList.contains('on') && panel.querySelector('#fr-list')) frDraw(); else frDraw = null; }
  function addFriend(code, name, m) {
    if (isFriend(code)) return true;
    if (store.friends.length >= FRIEND_MAX) return false;
    store.friends.push({ code, name: cleanName(name) || 'Người chơi #' + code, added: Date.now(), ...fProf(m) });
    return true;
  }

  // ----- Máy chủ lưu lời mời + ID cố định (Firebase Realtime Database, miễn phí; xem FRIEND-SETUP.md). Để trống friendDbUrl thì chỉ kết bạn được khi cả hai đang online -----
  const FDB = String((window.LOGIN_CONFIG && window.LOGIN_CONFIG.friendDbUrl) || '').trim().replace(/\/+$/, '');
  const dbUrl = (path) => FDB + '/' + path + '.json';
  const dbReq = async (path, method, v) => { const r = await fetch(dbUrl(path), { method, body: v === undefined ? undefined : JSON.stringify(v), cache: 'no-store' }); if (!r.ok) throw new Error('db ' + r.status); return r.json(); };
  const dbGet = (path) => dbReq(path, 'GET'), dbPut = (path, v) => dbReq(path, 'PUT', v), dbPatch = (path, v) => dbReq(path, 'PATCH', v), dbPost = (path, v) => dbReq(path, 'POST', v);
  const PERSIST = new Set(['req', 'acc', 'dec', 'cxl', 'rm']); // tin cần tới được cả khi người nhận offline -> đi qua hộp thư trên máy chủ
  const rnd = (n) => Array.from({ length: n }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');
  let fClaimed = false, claiming = null;
  // Đăng ký ID với máy chủ: ID gắn với tài khoản (Google/Facebook: giống nhau trên mọi máy; khách: gắn với dữ liệu trình duyệt), không bị đổi mỗi lần vào, không trùng người khác
  function fClaimId() {
    if (!FDB) return Promise.resolve();
    if (fClaimed) return Promise.resolve();
    if (claiming) return claiming;
    claiming = (async () => {
      const owner = accNS ? 'acc:' + accNS : (store.owner || (store.owner = 'g:' + rnd(16), saveStore(), store.owner));
      const key = accNS.replace(/[.#$\[\]\/]/g, '_');
      if (accNS) { const lk = await dbGet('links/' + key); if (/^\d{5}$/.test(lk || '') && lk !== store.accountId) { store.accountId = lk; saveStore(); } }
      for (let i = 0; i < 12; i++) {
        const rec = await dbGet('accounts/' + store.accountId);
        if (!rec || rec.o === owner) {
          await dbPut('accounts/' + store.accountId, { o: owner, ...fMe(), ts: Date.now() });
          if (accNS) await dbPut('links/' + key, store.accountId);
          fClaimed = true; return;
        }
        store.accountId = String(10000 + Math.floor(Math.random() * 90000)); saveStore(); // ID này đã có chủ khác -> đổi sang ID trống (chỉ xảy ra lúc đăng ký lần đầu)
      }
    })().catch(() => { /* mất mạng: thử lại ở lần quét sau */ }).finally(() => { claiming = null; });
    return claiming;
  }
  let dbBusy = false;
  async function dbPoll() { // lấy lời mời / chấp nhận / xoá bạn gửi tới khi mình offline
    if (!FDB || dbBusy) return; dbBusy = true;
    try {
      await fClaimId(); if (!fClaimed) return;
      const box = await dbGet('inbox/' + store.accountId);
      if (box && typeof box === 'object') {
        const del = {};
        for (const [k, m] of Object.entries(box)) { del[k] = null; if (m && PERSIST.has(m.t) && /^\d{5}$/.test(m.from) && m.from !== store.accountId) fOnData(m.from, null, m); }
        await dbPatch('inbox/' + store.accountId, del);
      }
      if (Date.now() - (dbPoll.seen || 0) > 120000) { dbPoll.seen = Date.now(); fPushProf(); fSync(); }
    } catch (e) { /* bỏ qua */ } finally { dbBusy = false; }
  }
  function fPushProf() { if (FDB && fClaimed) { const o = fMe(); dbPatch('accounts/' + store.accountId, { name: o.name, av: o.av || null, fr: o.fr || null, avc: o.avc || null, ts: Date.now() }).catch(() => {}); } }
  async function fSync() { // lấy avatar / khung / tên mới nhất của bạn bè từ máy chủ (kể cả người đang offline)
    if (!FDB) return;
    let ch = false;
    await Promise.all([...store.friends, ...store.frOut, ...store.frIn].map(async (f) => {
      try { const rec = await dbGet('accounts/' + f.code); if (rec) { if (f.name !== undefined && rec.name && cleanName(rec.name) !== f.name && f.added) { f.name = cleanName(rec.name); ch = true; } if (fApply(f, rec)) ch = true; } } catch (e) { /* bỏ qua */ }
    }));
    if (ch) { saveStore(); fRefresh(); }
  }
  function fPersist(code, c, m) { // gửi tin quan trọng: qua máy chủ nếu có, không thì P2P
    if (FDB) dbPost('inbox/' + code, { ...m, from: store.accountId, name: m.name || frName(), ts: Date.now() }).catch(() => fSend(c, m)); else fSend(c, m);
  }
  setInterval(dbPoll, 8000);

  function fLoad() {
    return new Promise((res, rej) => {
      if (window.Peer) return res();
      const s = document.createElement('script'); s.src = FR_PEER_CDN; s.onload = res; s.onerror = () => rej(new Error('peerjs'));
      document.head.appendChild(s);
    });
  }
  async function fStart() {
    if (fpeer || fLoading) return;
    fLoading = true;
    await fClaimId(); dbPoll();
    try { await fLoad(); } catch (e) { fLoading = false; return; }
    fLoading = false;
    if (fpeer) return;
    const p = new Peer(FR_PREFIX + store.accountId); fpeer = p;
    p.on('open', () => { fReady = true; fPoll(); });
    p.on('connection', fWire);
    p.on('disconnected', () => { fReady = false; try { p.reconnect(); } catch (e) { /* bỏ qua */ } });
    p.on('error', (e) => {
      if (e.type === 'peer-unavailable') {
        const m = /(mcraft-acc-\d{5})/.exec(e.message || ''); const a = m && fwait.get(m[1]);
        if (a) { fwait.delete(m[1]); a.slice().forEach((f) => f(null)); }
        return;
      }
      if (e.type === 'unavailable-id' || e.type === 'browser-incompatible' || e.type === 'invalid-id') { // id còn kẹt từ lần tải trước (hoặc tab khác cùng tài khoản): thử lại sau
        fReady = false; try { p.destroy(); } catch (e2) { /* bỏ qua */ } if (fpeer === p) fpeer = null; setTimeout(fStart, 8000);
      }
    });
    p.on('close', () => { fReady = false; if (fpeer === p) fpeer = null; });
  }

  // Tìm tài khoản theo ID: trả về kết nối đang mở, hoặc null nếu không tới được
  function fProbe(code) {
    const ex = fconns.get(code); if (ex && ex.open) return Promise.resolve(ex);
    if (!fpeer || !fReady) return Promise.resolve(null);
    return new Promise((resolve) => {
      const id = FR_PREFIX + code; let done = false, t = 0;
      const fin = (v) => {
        if (done) return; done = true; clearTimeout(t);
        const a = fwait.get(id); if (a) { const i = a.indexOf(fin); if (i >= 0) a.splice(i, 1); if (!a.length) fwait.delete(id); }
        resolve(v);
      };
      t = setTimeout(() => fin(null), 9000);
      if (!fwait.has(id)) fwait.set(id, []); fwait.get(id).push(fin);
      let c; try { c = fpeer.connect(id, { reliable: true }); } catch (e) { return fin(null); }
      c.on('open', () => { fAttach(c, code); fin(c); });
      c.on('error', () => fin(null));
    });
  }
  function fAttach(c, code) {
    fconns.set(code, c);
    c.on('data', (m) => fOnData(code, c, m));
    c.on('close', () => { if (fconns.get(code) === c) { fconns.delete(code); fstate.delete(code); fRefresh(); } });
    c.on('error', () => { if (fconns.get(code) === c) { fconns.delete(code); fstate.delete(code); fRefresh(); } });
  }
  function fWire(c) { // có người kết nối tới mình
    const code = String(c.peer || '').slice(FR_PREFIX.length);
    if (!/^\d{5}$/.test(code) || code === store.accountId) { try { c.close(); } catch (e) { /* bỏ qua */ } return; }
    c.on('open', () => fAttach(c, code));
  }
  const fSend = (c, m) => { try { if (c && c.open) c.send(m); } catch (e) { /* bỏ qua */ } };
  const fTell = (code, m) => { if (FDB && PERSIST.has(m.t)) fPersist(code, null, m); else fProbe(code).then((c) => { if (c) fSend(c, m); }); }; // gửi tin cho 1 tài khoản (nếu tới được)

  function fOnData(code, c, m) {
    if (!m || typeof m !== 'object') return;
    const nm = cleanName(m.name);
    switch (m.t) {
      case 'req': { // lời mời kết bạn
        if (isFriend(code)) { fPersist(code, c, { t: 'acc', ...fMe() }); break; }
        const oi = store.frOut.findIndex((o) => o.code === code);
        if (oi >= 0) { // hai bên cùng gửi cho nhau => thành bạn luôn
          store.frOut.splice(oi, 1);
          if (addFriend(code, nm, m)) { fPersist(code, c, { t: 'acc', ...fMe() }); say('Đã kết bạn với ' + (nm || code)); }
          saveStore(); fRefresh(); break;
        }
        const r = store.frIn.find((x) => x.code === code);
        if (r) { if (nm) r.name = nm; fApply(r, m); }
        else if (store.frIn.length < FRIEND_MAX) { store.frIn.push({ code, name: nm || 'Người chơi #' + code, ts: Date.now(), ...fProf(m) }); say((nm || code) + ' gửi lời mời kết bạn'); }
        saveStore(); fRefresh(); break;
      }
      case 'acc': { // họ chấp nhận lời mời của mình
        const oi = store.frOut.findIndex((o) => o.code === code);
        if (oi >= 0) { store.frOut.splice(oi, 1); if (addFriend(code, nm, m)) say((nm || code) + ' đã chấp nhận kết bạn'); saveStore(); fRefresh(); }
        break;
      }
      case 'dec': { const oi = store.frOut.findIndex((o) => o.code === code); if (oi >= 0) { store.frOut.splice(oi, 1); saveStore(); fRefresh(); } break; }
      case 'cxl': { const i = store.frIn.findIndex((x) => x.code === code); if (i >= 0) { store.frIn.splice(i, 1); saveStore(); fRefresh(); } break; }
      case 'rm': { const i = store.friends.findIndex((f) => f.code === code); if (i >= 0) { store.friends.splice(i, 1); fstate.delete(code); saveStore(); fRefresh(); } break; }
      case 'hi': case 'ho': { // báo danh / cập nhật trạng thái (hi cần trả lời ho; ho thì không)
        if (!isFriend(code)) {
          const oi = store.frOut.findIndex((o) => o.code === code);
          if (oi >= 0) { store.frOut.splice(oi, 1); addFriend(code, nm, m); saveStore(); say((nm || code) + ' đã chấp nhận kết bạn'); } // họ đã nhận bạn mà tin 'acc' bị lỡ
          else if (m.t === 'hi' && !store.frIn.some((x) => x.code === code)) { fPersist(code, c, { t: 'rm' }); break; } // họ vẫn giữ mình trong danh sách mà mình không có họ
          else break;
        }
        const f = friendOf(code); if (f && nm) f.name = nm;
        if (f && fApply(f, m)) saveStore();
        fstate.set(code, { name: nm || (f && f.name) || code, room: /^[A-Z0-9]{5}$/.test(m.room || '') ? m.room : '' });
        if (m.t === 'hi') fSend(c, { t: 'ho', ...fMe(), room: curRoom() });
        fRefresh(); break;
      }
      case 'inv': { // lời mời vào phòng (chỉ nhận từ bạn bè)
        if (!isFriend(code) || !/^[A-Z0-9]{5}$/.test(m.room || '')) break;
        fShowInvite(code, nm || (friendOf(code) || {}).name || code, m.room); break;
      }
    }
  }

  // Quét định kỳ: nối lại với bạn bè, báo danh, gửi lại lời mời chưa được trả lời
  async function fPoll() {
    if (polling) return; polling = true;
    try {
      const now = Date.now(), n0 = store.frOut.length;
      store.frOut = store.frOut.filter((o) => now - o.ts < 7 * 864e5); if (store.frOut.length !== n0) { saveStore(); fRefresh(); }
      if (!fReady) return;
      for (const f of store.friends.slice()) { const c = await fProbe(f.code); if (c) fSend(c, { t: 'hi', ...fMe(), room: curRoom() }); }
      if (!FDB) for (const o of store.frOut.slice()) { const c = await fProbe(o.code); if (c) fSend(c, { t: 'req', ...fMe() }); }
    } finally { polling = false; fRefresh(); }
  }
  setInterval(() => { if (!fpeer) fStart(); else fPoll(); }, 20000);
  function fPresence() { for (const [code, c] of fconns) if (c.open && isFriend(code)) fSend(c, { t: 'ho', ...fMe(), room: curRoom() }); }

  // Popup mời vào phòng (hiện cả trong menu lẫn khi đang chơi)
  const fcss = document.createElement('style');
  fcss.textContent = '#fr-invbox{position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:3000;display:flex;flex-direction:column;gap:8px;align-items:center}' +
    '.fr-inv{display:flex;align-items:center;gap:12px;padding:10px 16px;border-radius:14px;border:2px solid #e0a94a;background:linear-gradient(#3a1a6bf5,#241046f5);color:#f3e8ff;font:600 16px "Segoe UI",Arial,sans-serif;box-shadow:0 0 22px #000a}' +
    '.fr-inv b{color:#ffd36b}.fr-inv button{padding:6px 16px;border-radius:9px;border:2px solid #e0a94a;background:#2a7a3a;color:#fff;font:600 15px "Segoe UI",Arial,sans-serif;cursor:pointer}.fr-inv button.no{background:#6b2230}';
  document.head.appendChild(fcss);
  function fShowInvite(code, name, room) {
    let box = document.getElementById('fr-invbox');
    if (!box) { box = document.createElement('div'); box.id = 'fr-invbox'; document.body.appendChild(box); }
    box.querySelectorAll('[data-inv="' + code + '"]').forEach((n) => n.remove());
    const el = document.createElement('div'); el.className = 'fr-inv'; el.dataset.inv = code;
    el.innerHTML = '<span><b>' + esc(name) + '</b> mời bạn vào phòng</span><button class="yes">Vào</button><button class="no">Từ chối</button>';
    const close = () => { el.remove(); };
    el.querySelector('.yes').onclick = () => { close(); fJoinFriendRoom(room, name); };
    el.querySelector('.no').onclick = close;
    box.appendChild(el); setTimeout(close, 60000);
  }
  function fJoinFriendRoom(room, name) {
    const go = () => { try { if (window.GAME_RUNNING) saveGame(); } catch (e) { /* bỏ qua */ } joinRoom(room); };
    if (window.Coop && window.Coop.role && window.Coop.role()) ask('Rời phòng hiện tại để vào phòng của ' + name + '?', go, { ok: 'Vào phòng' }); else go();
  }
  window.Friends = {
    onlineList: () => store.friends.filter((f) => fstate.has(f.code)).map((f) => ({ code: f.code, name: f.name })),
    invite(code) {
      const room = curRoom(), c = fconns.get(code);
      if (!room) return 'Bạn chưa ở trong phòng nào'; if (!c || !c.open) return 'Bạn này vừa ngoại tuyến';
      fSend(c, { t: 'inv', ...fMe(), room }); return 'Đã mời ' + ((friendOf(code) || {}).name || code);
    },
    presence: fPresence,
    profile() { fPresence(); fPushProf(); }, // avatar / khung vừa đổi
  };

  function showFriends() {
    const p = openModal('<h2>Bạn bè</h2>' +
      '<div class="fr-me">ID của bạn: <b id="fr-code">' + store.accountId + '</b> <button class="mc-act" id="fr-copy">Sao chép</button></div>' +
      '<div class="fr-add"><input id="fr-in" maxlength="5" placeholder="Nhập ID bạn bè (5 số)" autocomplete="off"><button class="mc-act" id="fr-addbtn">Gửi lời mời</button></div>' +
      '<div class="fr-msg" id="fr-msg"></div>' +
      '<div id="fr-list"></div>' +
      '<div class="mc-note">' + (FDB ? 'Gửi lời mời được cả khi bạn kia offline. ' : 'Chưa cấu hình friendDbUrl: cả hai cần đang mở game. ') + 'Bạn online có nút "Vào phòng", hoặc bấm "Mời" ở bảng 👥 khi đang chơi.</div>');
    const msgEl = p.querySelector('#fr-msg'), fmsg = (t) => { msgEl.textContent = t || ''; };
    const draw = () => {
      let h = '';
      if (store.frIn.length) h += '<div class="fr-sec">Lời mời kết bạn</div>' + store.frIn.map((r) =>
        '<div class="fr-row">' + fAvHtml(r) + '<span class="fr-name">' + esc(r.name) + '<small>' + esc(r.code) + '</small></span><button class="mc-act" data-fok="' + r.code + '">Chấp nhận</button><button class="mc-act danger" data-fno="' + r.code + '">Từ chối</button></div>').join('');
      if (store.frOut.length) h += '<div class="fr-sec">Đã gửi — chờ chấp nhận</div>' + store.frOut.map((o) =>
        '<div class="fr-row">' + fAvHtml(o) + '<span class="fr-dot wait"></span><span class="fr-name">' + esc(o.name || 'ID ' + o.code) + '<small>' + esc(o.code) + '</small></span><span class="fr-st">Đang chờ</span><button class="mc-act danger" data-fcx="' + o.code + '">Huỷ</button></div>').join('');
      h += '<div class="fr-sec">Bạn bè (' + store.friends.length + ')</div>';
      const L = store.friends.map((f) => ({ f, st: fstate.get(f.code) })).sort((a, b) => (!!b.st - !!a.st) || (b.f.added - a.f.added));
      h += L.length ? L.map(({ f, st }) =>
        '<div class="fr-row">' + fAvHtml(f) + '<span class="fr-dot' + (st ? ' on' : '') + '"></span><span class="fr-name">' + esc(f.name) + '<small>' + esc(f.code) + '</small></span>' +
        '<span class="fr-st">' + (st ? (st.room ? 'Đang trong phòng' : 'Online') : 'Ngoại tuyến') + '</span>' +
        (st && st.room ? '<button class="mc-act" data-fjoin="' + f.code + '">Vào phòng</button>' : '') +
        '<button class="mc-act danger" data-fdel="' + f.code + '">Xoá</button></div>').join('')
        : '<div class="fr-empty">Chưa có bạn bè. Gửi ID của bạn cho người khác, hoặc nhập ID của họ ở trên.</div>';
      p.querySelector('#fr-list').innerHTML = h;
    };
    frDraw = draw; draw(); fStart(); dbPoll(); fSync();
    const input = p.querySelector('#fr-in'), addBtn = p.querySelector('#fr-addbtn');
    input.oninput = () => { input.value = input.value.replace(/\D/g, ''); };
    const add = async () => {
      const code = input.value.trim();
      if (!/^\d{5}$/.test(code)) return fmsg('ID bạn bè gồm đúng 5 chữ số');
      if (code === store.accountId) return fmsg('Đó là ID của chính bạn');
      if (isFriend(code)) return fmsg('Đã có trong danh sách bạn bè');
      if (store.frOut.some((o) => o.code === code)) return fmsg('Bạn đã gửi lời mời cho ID này rồi, đang chờ họ chấp nhận');
      const inc = store.frIn.find((r) => r.code === code); if (inc) { fAccept(code); return fmsg('Họ đã mời bạn trước — đã kết bạn'); }
      if (store.friends.length >= FRIEND_MAX) return fmsg('Danh sách bạn bè đã đầy (' + FRIEND_MAX + ')');
      if (FDB) { // có máy chủ: tìm theo danh sách tài khoản, người kia offline vẫn gửi được lời mời
        addBtn.disabled = true; fmsg('Đang tìm tài khoản ' + code + '…');
        let rec; try { await fClaimId(); rec = await dbGet('accounts/' + code); } catch (e) { addBtn.disabled = false; return fmsg('Không kết nối được máy chủ bạn bè, thử lại sau'); }
        addBtn.disabled = false;
        if (!rec) return fmsg('Không tìm thấy tài khoản ID ' + code + '. Chưa thêm.');
        fPersist(code, null, { t: 'req', ...fMe() });
        store.frOut.push({ code, ts: Date.now(), name: cleanName(rec.name), ...fProf(rec) }); saveStore();
        input.value = ''; fmsg('Đã gửi lời mời tới ' + (cleanName(rec.name) || 'ID ' + code) + '. Họ sẽ thấy khi mở game, kể cả đang offline.'); draw(); return;
      }
      if (!fReady) { fStart(); return fmsg('Đang kết nối tới hệ thống bạn bè, thử lại sau vài giây (cần mạng cho phép WebRTC)'); }
      addBtn.disabled = true; fmsg('Đang tìm tài khoản ' + code + '…');
      const c = await fProbe(code);
      addBtn.disabled = false;
      if (!modal.classList.contains('on')) return;
      if (!c) return fmsg('Không tìm thấy tài khoản ID ' + code + ' (sai ID hoặc người đó đang không mở game). Chưa thêm.');
      fSend(c, { t: 'req', ...fMe() });
      store.frOut.push({ code, ts: Date.now() }); saveStore();
      input.value = ''; fmsg('Đã gửi lời mời tới ID ' + code + '. Chờ họ chấp nhận.'); draw();
    };
    addBtn.onclick = add;
    input.onkeydown = (e) => { if (e.key === 'Enter') add(); e.stopPropagation(); };
    p.querySelector('#fr-copy').onclick = () => { try { navigator.clipboard.writeText(store.accountId).then(() => say('Đã sao chép ID'), () => say('ID của bạn: ' + store.accountId)); } catch (e) { say('ID của bạn: ' + store.accountId); } };
    p.querySelector('#fr-list').onclick = (e) => {
      const g = (a) => { const b = e.target.closest('[' + a + ']'); return b ? b.getAttribute(a) : null; };
      let c;
      if ((c = g('data-fok'))) fAccept(c);
      else if ((c = g('data-fno'))) { store.frIn = store.frIn.filter((r) => r.code !== c); saveStore(); fTell(c, { t: 'dec' }); fRefresh(); }
      else if ((c = g('data-fcx'))) { store.frOut = store.frOut.filter((o) => o.code !== c); saveStore(); fTell(c, { t: 'cxl' }); fRefresh(); }
      else if ((c = g('data-fjoin'))) { const st = fstate.get(c); if (st && st.room) fJoinFriendRoom(st.room, (friendOf(c) || {}).name || c); }
      else if ((c = g('data-fdel'))) {
        const f = friendOf(c); if (!f) return;
        ask('Xoá ' + f.name + ' khỏi danh sách bạn bè?', () => { store.friends = store.friends.filter((x) => x.code !== c); fstate.delete(c); saveStore(); fTell(c, { t: 'rm' }); fRefresh(); }, { ok: 'Xoá', danger: true });
      }
    };
  }
  function fAccept(code) {
    const r = store.frIn.find((x) => x.code === code); if (!r) return;
    if (!addFriend(code, r.name, r)) { say('Danh sách bạn bè đã đầy (' + FRIEND_MAX + ')'); return; }
    store.frIn = store.frIn.filter((x) => x.code !== code); saveStore();
    fTell(code, { t: 'acc', ...fMe() }); fRefresh(); setTimeout(fPoll, 1500);
  }
  fBadge(); setTimeout(fStart, 800); // báo danh ngay khi mở game để bạn bè tìm thấy mình

  // ----- Chuỗi đăng nhập (theo tài khoản): mỗi ngày mở game +1; bỏ lỡ một ngày thì về lại 1. Pet ở trang chủ (pet.js) tiến hoá theo chuỗi này -----
  const dayOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function updateStreak() {
    const S = (store.streak && typeof store.streak === 'object') ? store.streak : (store.streak = {});
    const now = new Date(), t = dayOf(now), y = new Date(now); y.setDate(y.getDate() - 1);
    S.newDay = false;
    if (S.last !== t) {
      S.days = (S.last === dayOf(y) && S.days > 0) ? S.days + 1 : 1;
      S.best = Math.max(S.best | 0, S.days); S.last = t; S.newDay = true; saveStore();
    }
    if (!(S.days > 0)) { S.days = 1; S.best = Math.max(S.best | 0, 1); S.last = t; saveStore(); }
  }
  updateStreak();
  window.MenuCore = { stage, store: () => store, saveStore, openModal, say, esc }; // cho pet.js

  window.MenuUI = { openModal, say, esc, closeModal }; // dùng cho topup.js

  // ----- Màn "Chơi Nhiều người" (mở khi bấm Chơi Nhiều người): Tạo phòng / Nhập mã phòng -----
  // Dùng lại co-op P2P của multiplayer.js (window.Coop). Host chọn thế giới rồi mở phòng; khách chỉ cần mã 5 ký tự.
  let pendingCoop = null; // { role:'host'|'guest', code? } -> chạy ngay khi game bắt đầu
  const xroot = document.createElement('div'); xroot.id = 'mc-multi'; xroot.className = 'mc-screen hidden';
  const xstage = document.createElement('div'); xstage.className = 'mc-stage3'; xroot.appendChild(xstage);
  xstage.innerHTML = '<button class="mc-back" data-mx="back">← Quay lại</button>' +
    '<div class="mc-loginbox mc-mxbox"><div class="mc-logo" style="font-size:60px">Nhiều người</div>' +
    '<div class="mc-sub" style="margin-bottom:18px">Chơi co-op cùng bạn bè bằng mã phòng</div>' +
    '<div class="mx-me">Tên nhân vật: <b id="mx-name"></b></div>' +
    '<button class="mc-lb k" data-mx="host" style="margin-top:20px"><i>＋</i><span>Tạo phòng</span></button>' +
    '<label class="mx-chk"><input type="checkbox" id="mx-cheat"><span>Cho phép cheat <small>(chỉ chủ phòng dùng được)</small></span></label>' +
    '<div id="mx-worlds" class="mx-worlds"></div>' +
    '<div class="mx-join"><div class="mc-or">hoặc</div>' +
    '<div class="mc-lbl" style="text-align:left">Nhập mã phòng</div>' +
    '<div class="mx-row"><input class="mc-input" id="mx-code" maxlength="5" placeholder="ABCDE" autocomplete="off" spellcheck="false">' +
    '<button class="mc-act" data-mx="join">Vào phòng</button></div>' +
    '<div class="mc-lmsg" id="mx-msg"></div></div>' +
    '<div class="mc-note" style="margin-top:0">Cần mạng cho phép WebRTC. Host phải giữ tab mở. Khách không lưu game.</div></div>';
  root.appendChild(xroot);
  const xCheat = xstage.querySelector('#mx-cheat'), xBox = xstage.querySelector('.mc-mxbox'), xName = xstage.querySelector('#mx-name'), xCode = xstage.querySelector('#mx-code'), xMsg = xstage.querySelector('#mx-msg'), xWorlds = xstage.querySelector('#mx-worlds');
  const multiOpen = () => !xroot.classList.contains('hidden');
  function xsay(t) { xMsg.textContent = t || ''; }
  const coopName = () => (getCharName() || (account && account.name) || 'Người chơi').slice(0, 16); // tên nhân vật đặt ở Hồ sơ
  function showMulti() {
    xName.textContent = coopName(); xCode.value = ''; xsay(''); xWorlds.classList.remove('on'); xWorlds.innerHTML = ''; xBox.classList.remove('pick'); xCheat.checked = false;
    xroot.classList.remove('hidden');
  }
  function hideMulti() { xroot.classList.add('hidden'); }
  function saveCoopName() {
    const v = coopName();
    try { localStorage.setItem('mp-name', v); } catch (e) { /* bỏ qua */ }
    if (window.Coop && window.Coop.setName) window.Coop.setName(v); // báo cho multiplayer.js
  }
  function renderCoopWorlds() {
    xWorlds.innerHTML = '<div class="mc-lbl">Chọn thế giới để mở phòng</div>' + store.slots.map((m, i) =>
      '<button class="mx-w' + (m ? '' : ' empty') + '" data-w="' + i + '">' + (m ? '<b>' + esc(m.name) + '</b><span>' + (m.mode === 'creative' ? '✦ ' : '⚔ ') + MODES[m.mode] + ' · ' + fmtTime(m.playtime) + '</span>' : '<b>＋ Thế giới mới</b><span>Ô ' + (i + 1) + '</span>') + '</button>').join('');
    xWorlds.classList.add('on');
  }
  function startCoop(slot, coop) {
    saveCoopName();
    if (coop.role === 'guest') { try { noSave = true; } catch (e) { /* bỏ qua */ } } // khách không ghi đè ô lưu bằng thế giới của host
    pendingCoop = coop; newWorldLoading = false;
    startSlot(slot);
  }
  xstage.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mx],[data-w]'); if (!b) return;
    if (b.dataset.w !== undefined) {
      const i = +b.dataset.w;
      if (!store.slots[i]) { // ô trống: tạo nhanh thế giới sinh tồn mặc định
        const now = Date.now();
        store.slots[i] = { name: 'Thế giới ' + (i + 1), mode: 'survival', avatar: 'diamond', created: now, lastPlayed: now, playtime: 0 };
        try { localStorage.removeItem(slotKey(i)); } catch (err) { /* bỏ qua */ }
        saveStore(); newWorldLoading = true;
        saveCoopName(); pendingCoop = { role: 'host', cheats: xCheat.checked }; startSlot(i); return;
      }
      startCoop(i, { role: 'host', cheats: xCheat.checked }); return;
    }
    const a = b.dataset.mx;
    if (a === 'back') hideMulti();
    else if (a === 'host') { xsay(''); if (xWorlds.classList.contains('on')) xWorlds.classList.remove('on'); else renderCoopWorlds(); xBox.classList.toggle('pick', xWorlds.classList.contains('on')); }
    else if (a === 'join') {
      const code = xCode.value.trim().toUpperCase();
      if (code.length !== 5) { xsay('Mã phòng gồm 5 ký tự'); xCode.focus(); return; }
      joinRoom(code);
    }
  });
  function joinRoom(code) { // vào phòng bằng mã (nút "Vào phòng" ở menu, hoặc bấm từ bạn bè / lời mời)
    let slot = store.slots.findIndex((x, k) => x && k === store.last); if (slot < 0) slot = store.slots.findIndex(Boolean);
    if (slot < 0) { // chưa có thế giới nào: tạo ô tạm cho khách (khách không lưu game)
      slot = 0; const now = Date.now();
      store.slots[0] = { name: 'Co-op (khách)', mode: 'survival', avatar: 'diamond', created: now, lastPlayed: now, playtime: 0 };
      saveStore();
    }
    startCoop(slot, { role: 'guest', code });
  }
  xCode.addEventListener('input', () => { xCode.value = xCode.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  xCode.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); xstage.querySelector('[data-mx=join]').click(); } e.stopPropagation(); });
  // Chạy sau khi game đã bắt đầu: mở phòng hoặc vào phòng bằng mã, và hiện bảng co-op để thấy mã / trạng thái
  function runCoop(c) {
    const C = window.Coop; if (!C) { say('Không tải được multiplayer.js'); return; }
    saveCoopName(); // luôn dùng tên nhân vật hiện tại ở Hồ sơ
    const pn = document.getElementById('mp-panel'); if (pn) pn.classList.add('open');
    if (c.role === 'host') C.host({ cheats: !!c.cheats });
    else { try { if (window.setCreativeMode) setCreativeMode(false); } catch (e) { /* bỏ qua */ } C.join(c.code); } // khách không được mang chế độ sáng tạo (bất tử, đánh 1 nhát) từ ô lưu vào phòng
  }


  const actions = {
    single() { showMaps(); },
    multi() { showMulti(); },
    quest() { showQuests(); },
    guide() { // nội dung nằm ở guide.js (sửa bên đó)
      const G = window.GAME_GUIDE;
      if (!G) { openModal('<h2>Hướng dẫn game</h2><div class="mc-note">Không tải được guide.js — kiểm tra file có nằm cùng thư mục với menu.js không.</div>'); return; }
      const K = (id) => { const a = KEYACT.find((x) => x.id === id); return a ? (window.I18N ? window.I18N.t(keyName(eff(a))) : keyName(eff(a))) : '{' + id + '}'; };
      const L = (t) => (window.I18N ? window.I18N.t(t) : t); // dịch theo ngôn ngữ đang chọn (lang.js)
      const fill = (t) => esc(L(t)).replace(/\{(\w+)\}/g, (m, id) => esc(K(id)));
      openModal('<h2>' + esc(L(G.title || 'Hướng dẫn game')) + '</h2><table>' +
        (G.rows || []).map((r) => '<tr><td>' + fill(r.keys) + '</td><td>' + fill(r.text) + '</td></tr>').join('') + '</table>' +
        (G.note ? '<div class="mc-note">' + esc(L(G.note)) + '</div>' : ''));
    },
    settings() { showSettings(); },
    exit() {
      ask('Thoát game?', () => {
        try { saveGame(); } catch (e) { /* bỏ qua */ }
        window.close();
        setTimeout(() => { location.href = 'about:blank'; }, 150);
      }, { ok: 'Thoát', danger: true });
    },
  };
  stage.addEventListener('click', (e) => {
    const b = e.target.closest('.mc-btn');
    if (b) actions[b.dataset.id](); else if (e.target.id === 'mc-plus') { if (window.Ads) window.Ads.open(); else say('Chưa tải được quảng cáo'); } else if (e.target.id === 'mc-shopbtn') showShop(); else if (e.target.id === 'mc-friendbtn') showFriends(); else if (e.target.id === 'mc-profhit') showProf();
  });


  // ----- Menu tạm dừng (Esc khi đang chơi) -----
  const pause = document.createElement('div'); pause.id = 'mc-pause'; pause.className = 'hidden';
  pause.innerHTML = '<div class="mc-pbox"><h2>Tạm dừng</h2>' +
    '<button class="mc-pb" data-p="resume">▶ Tiếp tục</button>' +
    '<button class="mc-pb" data-p="save">💾 Lưu game</button>' +
    '<button class="mc-pb" data-p="settings">⚙ Cài đặt</button>' +
    '<button class="mc-pb" data-p="menu">🏠 Về menu chính</button>' +
    '<button class="mc-pb danger" data-p="exit">⏻ Thoát game</button></div>';
  document.body.appendChild(pause);
  let pauseOpen = false;
  function openPause() {
    pauseOpen = true; window.MENU_OPEN = true;
    try { for (const k in keys) keys[k] = false; } catch (e) { /* bỏ qua */ }
    try { saveGame(); } catch (e) { /* bỏ qua */ } persistMeta();
    pause.querySelector('[data-p=save]').textContent = '💾 Lưu game';
    pause.classList.remove('hidden');
  }
  function closePause() { pauseOpen = false; pause.classList.add('hidden'); }
  function resumeGame() { closePause(); window.MENU_OPEN = false; }
  pause.addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]'); if (!b) { if (e.target === pause) resumeGame(); return; }
    const a = b.dataset.p;
    if (a === 'resume') resumeGame();
    else if (a === 'save') { try { saveGame(); persistMeta(); } catch (err) { /* bỏ qua */ } b.textContent = '✓ Đã lưu'; }
    else if (a === 'settings') { root.classList.remove('hidden'); showSettings(); }
    else if (a === 'menu') { closePause(); openMenu(); }
    else if (a === 'exit') actions.exit();
  });

  function openMenu() {
    window.MENU_OPEN = true;
    try { for (const k in keys) keys[k] = false; } catch (e) { /* bỏ qua */ }
    try { saveGame(); } catch (e) { /* bỏ qua */ } persistMeta();
    readSave(); closeModal(); hideMaps(); hideMulti(); hideProf(); root.classList.remove('hidden');
  }
  function closeMenu() { window.MENU_OPEN = false; root.classList.add('hidden'); }

  // Esc khi đang chơi và không có bảng nào mở -> về menu (capture: chạy trước trình xử lý của game)
  addEventListener('keydown', (e) => {
    if (e.__mc) return;
    const inField = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
    if (window.CHEAT_OPEN && !window.MENU_OPEN) return; // đang gõ lệnh /: để cheat.js tự xử lý Esc
    if (window.MENU_OPEN) {
      if (inField && e.code !== 'Escape') return; // đang gõ tên thế giới: không chặn phím
      if (e.code === 'Escape') {
        if (nameOpen()) { if (nameEdit) closeName(); }
        else if (profOpen()) hideProf();
        else if (shopOpen()) hideShop();
        else if (setOpen() && !rebinding) hideSettings();
        else if (mm.isOn()) { mm.close(); setDeleting(false); }
        else if (modal.classList.contains('on')) closeModal();
        else if (isDeleting()) setDeleting(false);
        else if (mapsOpen()) hideMaps();
        else if (multiOpen()) hideMulti();
        else if (pauseOpen) resumeGame();
      }
      e.stopImmediatePropagation(); return;
    }
    if (e.code === 'Escape') {
      let busy = false;
      try { busy = !!ui || !!deathScreen || !!adState; } catch (err) { /* bỏ qua */ }
      if (!busy) { openPause(); e.stopImmediatePropagation(); }
    }
  }, true);

  fit();
  readSave();
  applyAccount();
  document.body.appendChild(root);
  if (!account) { lroot.classList.remove('hidden'); preloadLogin(); }
  else if (!getCharName()) openName(false);
  try { const a = sessionStorage.getItem('mc-autostart'); if (a !== null) { sessionStorage.removeItem('mc-autostart'); try { const c = sessionStorage.getItem('mc-coop'); sessionStorage.removeItem('mc-coop'); if (c) { pendingCoop = JSON.parse(c); if (pendingCoop.role === 'guest') noSave = true; } } catch (e2) { /* bỏ qua */ } launch(+a); } } catch (e) { /* bỏ qua */ }
  addEventListener('load', () => root.querySelector('.mc-btn').focus());
})();
