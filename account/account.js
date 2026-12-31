/*
 * 番号でログイン・提出（2026-12-31）。课程页和两个游戏都会先读这个文件。
 *
 *   - Cloudflare 的网站：服务器把番号和存着的记录放在 <!--account--> 的位置（cloudflare/worker.js）。
 *     这里把记录放回浏览器，学习中有变化就自动送回去，并显示「提出する」
 *   - 旧网址 tcll1988.github.io/dorama：带着这台设备上的学习记录，转到新网址
 *   - 电脑版（直接打开 index.html）：什么都不做，和以前一样
 *
 * 页面上的日语在 config.js 的 text.account。样子在 account.css。
 */
(() => {
  'use strict';
  if (typeof document === 'undefined' || typeof location === 'undefined') return;   // 检查脚本里不启动
  const OLD = 'tcll1988.github.io', NEW = 'https://tcll1988-dorama.pages.dev/';
  const KEYS = ['drama-progress-v1', 'drama-writing-v1', 'drama-game-v1', 'dorama-word-gacha-v1', 'hanziGacha_v1'];   // 和 worker.js 里的一样
  const META = 'drama-account';     // { id, epoch, device: 这台设备的代号, base: 见过的服务器版本, dirty: 还没送出去的 }
  const MOVED = 'drama-moved';

  const { setItem, removeItem } = Storage.prototype;
  const get = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const put = (key, value) => { try { setItem.call(localStorage, key, value); } catch { /* 不能保存的浏览器 */ } };
  const drop = key => { try { removeItem.call(localStorage, key); } catch { /* 同上 */ } };
  const parse = text => { try { return JSON.parse(text); } catch { return null; } };

  // 两边都有记录时：次数取多的，收集的东西合在一起，开关以 b 为准（和 worker.js 的 merge 一样）
  function merge(a, b) {
    if (b === null || b === undefined) return a;
    if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
    if (Array.isArray(a) && Array.isArray(b)) return [...new Set([...a, ...b])];
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return b;
    const out = { ...a };
    for (const k of Object.keys(b)) out[k] = Object.prototype.hasOwnProperty.call(a, k) ? merge(a[k], b[k]) : b[k];
    return out;
  }

  /* ---------- 旧网址 → 新网址 ---------- */

  const pack = data => btoa(Array.from(new TextEncoder().encode(JSON.stringify(data)), b => String.fromCharCode(b)).join(''))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unpack = text => {
    try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))); } catch { return null; }
  };
  // 网址里带来的内容谁都能写，所以只留数字、真假和普通文字
  const PLAIN = /^[\w.:\-\u3000-\u9fff\uff00-\uffef]{1,48}$/;
  function safe(x, depth = 0) {
    if (typeof x === 'boolean') return x;
    if (typeof x === 'number') return Number.isFinite(x) ? x : 0;
    if (typeof x === 'string') return PLAIN.test(x) ? x : '';
    if (!x || typeof x !== 'object' || depth > 6) return null;
    if (Array.isArray(x)) return x.map(y => safe(y, depth + 1));
    return Object.fromEntries(Object.entries(x).filter(([k]) => PLAIN.test(k) && k !== '__proto__').map(([k, y]) => [k, safe(y, depth + 1)]));
  }

  if (location.hostname === OLD) {
    const bag = {}, hash = location.hash.slice(1);
    if (!get(MOVED)) for (const key of KEYS) { const value = parse(get(key)); if (value) bag[key] = value; }
    put(MOVED, '1');
    const tail = [Object.keys(bag).length ? `moved=${pack(bag)}` : '', hash].filter(Boolean).join('&');
    location.replace(NEW + location.pathname.replace(/^\/dorama\/?/, '') + location.search + (tail ? '#' + tail : ''));
    return;
  }

  let meta = parse(get(META));
  const arrival = /^#moved=([\w-]+)&?(.*)$/.exec(location.hash);
  if (arrival) {
    history.replaceState(null, '', location.pathname + location.search + (arrival[2] ? '#' + arrival[2] : ''));
    const bag = safe(unpack(arrival[1])) || {};
    for (const key of KEYS) if (bag[key] && typeof bag[key] === 'object') {
      put(key, JSON.stringify(merge(bag[key], parse(get(key)))));
      if (meta) meta.dirty[key] = 1;
    }
    if (meta) put(META, JSON.stringify(meta));
  }

  /* ---------- 登录后：把记录放回浏览器 ---------- */

  const box = document.getElementById('drama-account');
  const me = box && parse(box.textContent);
  if (!me) return;                     // 登录页、电脑版

  const fresh = (dirty = {}) => ({ id: me.id, epoch: me.epoch || 0, device: Math.random().toString(36).slice(2, 12).padEnd(4, '0'), base: {}, dirty });
  // 换了番号，或者老师清除过记录：这台设备上原来的不要了
  if (meta && (meta.id !== me.id || (!me.offline && meta.epoch !== me.epoch))) { KEYS.forEach(drop); meta = fresh(); }
  // 这台设备第一次登录：登录之前学的，算进这个番号
  if (!meta) meta = fresh(Object.fromEntries(KEYS.filter(get).map(k => [k, 1])));
  if (!me.offline) for (const key of KEYS) {
    const [rev, value, device] = me.state[key] || [0, null, ''];
    if (rev <= (meta.base[key] || 0)) continue;       // 服务器上没有更新的
    meta.base[key] = rev;
    if (device === meta.device) continue;             // 是这台设备自己存的：这里的只会更新，不会更旧
    const mine = meta.dirty[key] ? parse(get(key)) : null, now = mine ? merge(value, mine) : value;
    if (now === null) drop(key); else put(key, JSON.stringify(now));
  }
  put(META, JSON.stringify(meta));

  /* ---------- 学习中：有变化就送回去 ---------- */

  let timer = 0, since = 0, seq = 0, stop = false, line = Promise.resolve();
  const changed = key => {
    meta.dirty[key] = 1;
    put(META, JSON.stringify(meta));
    paint();
    since ||= Date.now();
    clearTimeout(timer);
    timer = setTimeout(() => send('state').catch(() => {}), Math.max(0, Math.min(8000, since + 30000 - Date.now())));
  };
  Storage.prototype.setItem = function (key, value) {
    let mine = false;
    try { mine = this === window.localStorage && KEYS.includes(key) && this.getItem(key) !== String(value); } catch { /* 不能保存的浏览器 */ }
    setItem.call(this, key, value);
    if (mine) changed(key);
  };
  Storage.prototype.removeItem = function (key) {
    let mine = false;
    try { mine = this === window.localStorage && KEYS.includes(key) && this.getItem(key) !== null; } catch { /* 同上 */ }
    removeItem.call(this, key);
    if (mine) changed(key);
  };

  async function deliver(name, extra, leaving) {
    const names = Object.keys(meta.dirty), state = {};
    if (stop || (name === 'state' && !names.length)) return null;
    clearTimeout(timer); since = 0;
    for (const key of names) state[key] = { v: get(key), base: meta.base[key] || 0 };
    seq = Math.max(Date.now(), seq + 1);
    const body = JSON.stringify({ id: me.id, epoch: meta.epoch, device: meta.device, seq, state, ...extra });
    const r = await fetch('/api/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: !!leaving && body.length < 60000 });
    if (r.status === 401 || r.status === 409) { stop = true; if (!leaving) location.reload(); }    // 番号が変わった、記録が消された
    if (!r.ok) throw new Error(r.status);
    const out = await r.json();
    for (const key of names) {
      if (out.rev[key]) meta.base[key] = out.rev[key];
      if (get(key) === state[key].v) delete meta.dirty[key];
    }
    put(META, JSON.stringify(meta));
    return out;
  }
  // 一次只送一份，按顺序来
  const send = (name, extra) => (line = line.catch(() => {}).then(() => deliver(name, extra)));
  const leave = () => { if (Object.keys(meta.dirty).length) deliver('state', {}, true).catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') leave(); });
  window.addEventListener('pagehide', leave);
  window.addEventListener('online', () => send('state').catch(() => {}));
  if (Object.keys(meta.dirty).length) setTimeout(() => send('state').catch(() => {}), 1500);

  /* ---------- 画面：一覧的番号、每课的「提出する」 ---------- */

  const sent = me.sent || {};
  const T = () => window.DRAMA_CONFIG.text.account;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const swap = (text, values) => text.replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all);
  const fill = (text, values) => escape(swap(text, values));
  const when = at => new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(at * 1000);
  let view = null, state = '';       // view: { slot, lesson, stats, onSent }　state: ''、'sending'、'failed'

  function wrote(lesson) {
    const chars = [...(window.DRAMA_KANJI?.lessons?.[lesson] || []).join('')], records = parse(get('drama-writing-v1')) || {};
    return { done: chars.filter(ch => records[ch]?.t > 0 || records[ch]?.r > 0).length, total: chars.length };
  }

  // 卡片只做一次，之后只换变了的字：不会抢走焦点，读屏软件也只念提交的结果
  const say = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  function build(slot) {
    slot.innerHTML = `
      <section class="submit-card" aria-label="${escape(T().title)}">
        <div>
          <div aria-live="polite"><h2><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><span></span></h2></div>
          <p><span></span><span></span><span></span></p>
        </div>
        <button type="button" data-account="submit"></button>
        <small>${fill(T().name, { n: me.id })}</small>
      </section>`;
  }
  function paint(next = state) {
    state = next;
    if (!view?.slot.isConnected) return;
    const { slot, lesson, stats } = view, at = sent[lesson], t = T(), { reading, words } = stats(), letters = wrote(lesson);
    const card = slot.querySelector('.submit-card'), counts = card.querySelectorAll('p span'), button = card.querySelector('button');
    card.className = `submit-card ${state === 'failed' ? 'is-failed' : at ? 'is-sent' : ''}`;
    say(card.querySelector('h2 span'), state === 'failed' ? t.failed : at ? swap(t.done, { when: when(at) }) : t.title);
    say(counts[0], swap(t.reading, reading));
    say(counts[1], swap(t.words, words));
    say(counts[2], letters.total ? swap(t.letters, letters) : '');
    say(button, state === 'sending' ? t.sending : at ? t.again : t.button);
    button.className = at ? 'secondary' : 'primary';
    button.setAttribute('aria-disabled', String(state === 'sending'));
  }

  async function submit() {
    if (state === 'sending') return;
    const { lesson, onSent } = view;
    paint('sending');
    try {
      sent[lesson] = (await send('submit', { lesson })).at;
      onSent();
      if (view.lesson === lesson) paint('');      // 送っている間に別の課へ移ったら、その課はそのまま
    } catch { if (view.lesson === lesson) paint('failed'); }
  }

  async function logout(button) {
    button.disabled = true;
    try {
      await send('state');
      const r = await fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!r.ok) throw new Error(r.status);
      stop = true;
      [...KEYS, META].forEach(drop);
      location.href = '/';
    } catch { button.disabled = false; button.textContent = T().logoutFailed; }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-account]');
    if (button?.dataset.account === 'submit') submit();
    if (button?.dataset.account === 'logout') logout(button);
  });

  window.DoramaAccount = {
    id: me.id,
    sent: lesson => !!sent[lesson],
    homeHtml: total => `
      <p class="home-account"><b>${fill(T().name, { n: me.id })}</b><span>${fill(T().count, { done: Object.keys(sent).length, total })}</span>
        <button type="button" data-account="logout">${escape(T().logout)}</button></p>`,
    note: () => fill(T().helpNote, { n: me.id }),
    mount(slot, lesson, stats, onSent) { view = { slot, lesson, stats, onSent }; build(slot); paint(''); }
  };
})();
