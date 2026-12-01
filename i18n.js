// =====================================================================
// i18n.js — Đa ngôn ngữ. Từ điển nằm ở lang.js (nạp TRƯỚC file này).
//
// Cách hoạt động: game viết sẵn tiếng Việt; module này dịch chữ hiển thị trên giao diện (DOM)
// theo từ điển, tự dịch cả nội dung được tạo ra sau đó (MutationObserver). Chọn ngôn ngữ ở
// Cài đặt → Ngôn ngữ, lựa chọn được lưu lại. Câu nào chưa có bản dịch sẽ giữ tiếng Việt.
//
// API: I18N.langs, I18N.get(), I18N.set(id), I18N.t(chuỗi_tiếng_Việt), I18N.onChange(fn)
// =====================================================================
(function () {
  'use strict';
  const STORE = 'minicraft-lang-v1';
  // 2 ngôn ngữ: Tiếng Việt (gốc) và English. Thứ tự PHẢI khớp cột trong lang.js.
  const LANGS = [
    { id: 'vi', name: 'Tiếng Việt' },       // ngôn ngữ gốc của game
    { id: 'en', name: 'English' },
  ];
  const idx = {}; LANGS.forEach((l, i) => { idx[l.id] = i; });

  // Dựng từ điển: id ngôn ngữ -> Map(khoá tiếng Việt -> bản dịch)
  const dict = {};
  LANGS.forEach((l) => { dict[l.id] = new Map(); });
  (window.I18N_ROWS || []).forEach((row) => {
    for (let i = 1; i < LANGS.length; i++) if (row[i]) dict[LANGS[i].id].set(row[0], row[i]);
  });
  const PATS = window.I18N_PATTERNS || [];

  let cur = 'vi';
  try { const s = localStorage.getItem(STORE); if (s && dict[s]) cur = s; } catch (e) { /* bỏ qua */ }
  const listeners = [];

  function lookup(s, lang) {
    let hit = dict[lang].get(s);
    if (hit === undefined && /\s{2,}/.test(s)) hit = dict[lang].get(s.replace(/\s+/g, ' '));
    if (hit !== undefined) return hit;
    for (let i = 0; i < PATS.length; i++) {
      const r = PATS[i][0].exec(s);
      const tpl = r && PATS[i][1][idx[lang] - 1];
      if (tpl) return tpl.replace(/\$(\d)/g, (m, n) => (r[n] === undefined ? '' : (/[^\d\s\-.,]/.test(r[n]) ? tr(r[n], lang) : r[n])));
    }
    return undefined;
  }


  // Câu ghép từ nhiều mảnh (vd 'Đã cấp ' + tên + ...) không khớp nguyên câu: thay từng cụm đã biết (cụm dài trước).
  const VI_RE = /[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i;
  const LETTER = /\p{L}/u;
  const PH = {};
  function phrases(lang) {
    if (!PH[lang]) {
      const arr = [];
      dict[lang].forEach((v, k) => { if (k.length >= 2 && VI_RE.test(k)) arr.push([k, v]); });
      arr.sort((a, b) => b[0].length - a[0].length);
      PH[lang] = arr;
    }
    return PH[lang];
  }
  function phraseSub(s, lang) {
    if (!VI_RE.test(s)) return undefined;
    let out = s, changed = false;
    const slots = [];
    const list = phrases(lang);
    for (let i = 0; i < list.length; i++) {
      const k = list[i][0];
      let from = 0, idx;
      while ((idx = out.indexOf(k, from)) !== -1) {
        const b = out[idx - 1], a = out[idx + k.length];
        if ((b && LETTER.test(b)) || (a && LETTER.test(a))) { from = idx + 1; continue; }
        const tok = '\uE000' + String.fromCharCode(0xE100 + slots.length) + '\uE001';
        slots.push(list[i][1]);
        out = out.slice(0, idx) + tok + out.slice(idx + k.length);
        from = idx + tok.length; changed = true;
      }
    }
    return changed ? out.replace(/\uE000(.)\uE001/g, (m, c) => slots[c.charCodeAt(0) - 0xE100]) : undefined;
  }

  // Dịch 1 chuỗi tiếng Việt; không có bản dịch thì trả nguyên chuỗi. Giữ khoảng trắng đầu/cuối và icon đứng đầu.
  function tr(str, lang) {
    lang = lang || cur;
    if (lang === 'vi' || !str || !dict[lang]) return str;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(str);
    const core = m[2];
    if (!core) return str;
    let out = lookup(core, lang);
    if (out === undefined) {
      const p = /^([^\p{L}\p{N}{]+)([\s\S]+)$/u.exec(core); // icon/emoji/mũi tên đứng đầu
      if (p) { const o = lookup(p[2], lang); if (o !== undefined) out = p[1] + o; }
    }
    if (out === undefined) { const ps = phraseSub(core, lang); if (ps !== undefined) out = ps; }
    return out === undefined ? str : m[1] + out + m[3];
  }

  // ----- Dịch DOM, nhớ bản gốc tiếng Việt để đổi qua lại được -----
  const ATTRS = ['title', 'placeholder'];
  const origText = new WeakMap(); // text node -> { vi, out }
  const origAttr = new WeakMap(); // element -> { attr: { vi, out } }

  function doText(n) {
    const now = n.data, rec = origText.get(n);
    const vi = rec && rec.out === now ? rec.vi : now; // nếu game vừa ghi chữ mới thì đó là bản gốc mới
    const out = tr(vi);
    if (out !== now) n.data = out;
    if (out !== vi) origText.set(n, { vi, out }); else if (rec) origText.delete(n);
  }
  function doAttrs(el) {
    if (!el.hasAttribute) return;
    for (let i = 0; i < ATTRS.length; i++) {
      const a = ATTRS[i];
      if (!el.hasAttribute(a)) continue;
      let rec = origAttr.get(el);
      const v = el.getAttribute(a), o = rec && rec[a];
      const vi = o && o.out === v ? o.vi : v;
      const out = tr(vi);
      if (out !== v) el.setAttribute(a, out);
      if (out !== vi) { rec = rec || {}; rec[a] = { vi, out }; origAttr.set(el, rec); } else if (rec && rec[a]) delete rec[a];
    }
  }
  const SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1 };
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 || SKIP[root.tagName]) return;
    doAttrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.nodeType === 1 && SKIP[n.tagName] ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
  }

  const mo = new MutationObserver((muts) => {
    for (let i = 0; i < muts.length; i++) {
      const m = muts[i];
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doAttrs(m.target);
      else m.addedNodes.forEach(walk);
    }
  });
  function start() {
    document.documentElement.lang = cur;
    if (cur !== 'vi') walk(document.body);
    mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

  function set(id) {
    if (!dict[id] || id === cur) return;
    cur = id;
    try { localStorage.setItem(STORE, id); } catch (e) { /* bỏ qua */ }
    document.documentElement.lang = id;
    walk(document.body);
    listeners.forEach((f) => { try { f(id); } catch (e) { /* bỏ qua */ } });
  }

  // ----- Dịch chữ vẽ trên canvas (chữ trong game) -----
  // Game vẽ chữ bằng ctx.fillText/strokeText/measureText nên MutationObserver không thấy được.
  // Bọc 3 hàm này: mỗi chuỗi được dịch theo ngôn ngữ đang chọn (có cache để không chậm khi vẽ mỗi khung hình).
  const cache = new Map();
  const missing = new Set(); // chữ tiếng Việt vẽ trên canvas mà chưa có bản dịch (xem bằng I18N.missing() trong Console)
  let cacheLang = cur;
  function trc(str) {
    if (cur === 'vi' || typeof str !== 'string' || !str) return str;
    if (cacheLang !== cur) { cache.clear(); cacheLang = cur; }
    let out = cache.get(str);
    if (out === undefined) {
      out = tr(str);
      if (out === str && VI_RE.test(str)) missing.add(str);
      if (cache.size > 5000) cache.clear();
      cache.set(str, out);
    }
    return out;
  }
  const CP = window.CanvasRenderingContext2D && window.CanvasRenderingContext2D.prototype;
  if (CP && !CP.__i18nPatched) {
    CP.__i18nPatched = true;
    ['fillText', 'strokeText', 'measureText'].forEach((fn) => {
      const orig = CP[fn];
      CP[fn] = function (text, ...rest) { return orig.call(this, trc(text), ...rest); };
    });
  }
  listeners.push(() => cache.clear());

  window.I18N = { langs: LANGS, get: () => cur, set, t: (s) => tr(s), missing: () => Array.from(missing), onChange: (f) => { listeners.push(f); } };
})();
