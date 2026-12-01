// Xem quảng cáo nhận coin: nút + cạnh số coin. Mỗi lượt xem trọn vẹn = +AD_REWARD coin.
// Quảng cáo thật: tự dùng CrazyGames SDK nếu có; nền tảng khác (Y8...) gắn vào window.REWARDED_AD_PROVIDER.
// Chưa có SDK thì chạy quảng cáo THỬ (đếm ngược) để test giao diện.
(function () {
  'use strict';
  const AD_REWARD = 100;      // coin nhận mỗi quảng cáo
  const COOLDOWN = 30;        // giây chờ giữa 2 lượt xem (chống spam; đặt 0 để tắt)
  const DEMO_SECONDS = 5;     // độ dài quảng cáo thử
  const CD_KEY = 'minicraft-adcd-v1';
  const UI = () => window.MenuUI;
  let busy = false, ticker = 0;

  // Nhà cung cấp quảng cáo có thưởng: gọi cb.done() khi xem xong, cb.fail(msg) khi lỗi/bỏ qua
  // Tuỳ chỉnh: window.REWARDED_AD_PROVIDER = (cb) => { ...gọi SDK...; cb.done(); }
  function requestRewarded(cb) {
    const custom = window.REWARDED_AD_PROVIDER;
    if (typeof custom === 'function') { custom(cb); return; }
    const cg = window.CrazyGames && window.CrazyGames.SDK && window.CrazyGames.SDK.ad;
    if (cg) { // CrazyGames SDK: chỉ thưởng khi adFinished
      cg.requestAd('rewarded', { adStarted() {}, adFinished: cb.done, adError: (e) => cb.fail('Chưa có quảng cáo, thử lại sau') });
      return;
    }
    demoAd(cb);
  }
  function demoAd(cb) {
    const box = document.querySelector('#ad-area'); let s = DEMO_SECONDS;
    const draw = () => { box.innerHTML = '<div class="ad-screen">Quảng cáo thử<div>' + s + 's</div><small>Chưa gắn SDK quảng cáo thật</small></div>'; };
    draw();
    const t = setInterval(() => { s--; if (s <= 0) { clearInterval(t); cb.done(); } else draw(); }, 1000);
  }

  const lastAt = () => { try { return +localStorage.getItem(CD_KEY) || 0; } catch (e) { return 0; } };
  const left = () => Math.max(0, Math.ceil(COOLDOWN - (Date.now() - lastAt()) / 1000));

  function open() {
    if (busy) return;
    const p = UI().openModal('<h2>Xem quảng cáo</h2><div class="ad-box"><div class="ad-reward"><img class="cico" src="assets/menu/coin.webp" alt=""> +' + AD_REWARD + ' coin</div>' +
      '<div class="ad-sub">Xem hết 1 quảng cáo để nhận coin</div><div id="ad-area"><button class="mc-act ad-play" id="ad-go">Xem quảng cáo</button></div></div>');
    const area = p.querySelector('#ad-area'); const close = p.querySelector('#mc-close');
    const refresh = () => {
      const btn = p.querySelector('#ad-go'); if (!btn) return;
      const l = left(); btn.disabled = l > 0; btn.textContent = l > 0 ? 'Chờ ' + l + 's' : 'Xem quảng cáo';
    };
    clearInterval(ticker); ticker = setInterval(() => { if (!busy) refresh(); }, 500); refresh();
    close.addEventListener('click', () => clearInterval(ticker));
    const finish = (html, cls) => { busy = false; area.innerHTML = '<div class="' + (cls || '') + '">' + html + '</div><div style="margin-top:14px"><button class="mc-act ad-play" id="ad-go">Xem tiếp</button></div>'; refresh(); };
    p.addEventListener('click', (e) => {
      if (!e.target.closest('#ad-go') || busy || left() > 0) return;
      busy = true; close.disabled = true;
      let settled = false;
      const end = () => { close.disabled = false; };
      requestRewarded({
        done() { if (settled) return; settled = true; end(); try { localStorage.setItem(CD_KEY, String(Date.now())); } catch (er) { /* bỏ qua */ }
          window.MenuCoin.add(AD_REWARD); UI().say('+' + AD_REWARD + ' coin'); finish('✓ Đã nhận +' + AD_REWARD + ' coin', 'ad-ok'); },
        fail(msg) { if (settled) return; settled = true; end(); finish(UI().esc(msg || 'Không xem được quảng cáo'), 'ad-sub'); },
      });
    });
  }
  window.Ads = { open };
})();
