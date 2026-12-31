/*
 * dorama 老师后台（2026-12-31）。数据来自 cloudflare/worker.js 的 /api/admin/。
 *   - 密码在这里先算 60 万次再送出去，服务器和数据库里都没有原来的密码
 *   - 「号码 → 姓名」只存在这个浏览器里（localStorage 的 dorama-names），不传到服务器
 */
(() => {
  'use strict';
  const NEW = 'https://tcll1988-dorama.pages.dev/admin/';
  if (location.hostname === 'tcll1988.github.io') { location.replace(NEW + location.hash); return; }

  const $ = (selector, root = document) => root.querySelector(selector);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const gate = $('#gate'), app = $('#app'), view = $('#view'), dialog = $('#dialog');
  const LESSONS = Array.from({ length: 14 }, (_, i) => i + 1);

  let salt = null, data = null, picked = -1, lesson = 0, missingOnly = false, loadedAt = 0;   // picked：-1 = 全部，其他是第几个班
  let names = {};
  try { names = JSON.parse(localStorage.getItem('dorama-names')) || {}; } catch { /* 还没有名单 */ }

  let toastTimer;
  const toast = text => { clearTimeout(toastTimer); $('#toast').textContent = text; toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 3200); };

  async function call(name, body) {
    const r = await fetch('/api/admin/' + name, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await r.json().catch(() => ({}));
    if (r.status === 401 && out.error === 'login') { start(); throw new Error('login'); }
    if (!r.ok) throw Object.assign(new Error(out.error || r.status), out);
    return out;
  }

  /* ---------- 密码 ---------- */

  const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
  async function derive(password, saltHex) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
    const bytes = Uint8Array.from(saltHex.match(/../g), h => parseInt(h, 16));
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes, iterations: 600000 }, key, 256));
  }
  const newKey = async password => { const s = hex(crypto.getRandomValues(new Uint8Array(16))); return { salt: s, key: await derive(password, s) }; };
  const newPasswordFields = `
      <label>新密码<input type="password" name="next" autocomplete="new-password" minlength="8" required></label>
      <label>再输一次<input type="password" name="again" autocomplete="new-password" minlength="8" required></label>`;
  function checkNew(form) {
    const next = form.next.value;
    if (next.length < 8) return '密码至少要 8 个字。';
    if (/^(\d)\1*$/.test(next)) return '请不要只用同一个数字。';
    return next === form.again.value ? '' : '两次输入的不一样。';
  }
  const explain = error => ({
    wrong: '密码不对。', wait: `输错太多次了，请过 ${error.minutes} 分钟再试。`, code: '这个设置链接已经用过或者不对。'
  }[error.message] || '没有连上服务器，请再试一次。');

  // 表单共同的部分：按下后变灰，出错时把原因写在按钮上面
  function onSubmit(form, work) {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const button = $('button[type="submit"]', form), message = $('.message', form), text = button.textContent;
      message.textContent = ''; button.disabled = true; button.textContent = '请稍等…';
      try { message.textContent = (await work(form)) || ''; } catch (error) { if (error.message !== 'login') message.textContent = explain(error); }
      button.disabled = false; button.textContent = text;
    });
  }

  async function start() {
    app.hidden = true; if (dialog.open) dialog.close();
    let hello;
    try { hello = await (await fetch('/api/admin/hello')).json(); } catch { hello = { error: true }; }
    salt = hello.salt;
    if (hello.ok) { gate.hidden = true; gate.innerHTML = ''; app.hidden = false; await load(); return; }
    const code = /^#setup=(.+)$/.exec(location.hash)?.[1];
    gate.hidden = false;
    if (hello.error) { gate.innerHTML = '<h1>dorama 后台</h1><p>没有连上服务器。请过一会儿再打开。</p>'; return; }
    if (!code && !hello.ready) { gate.innerHTML = '<h1>dorama 后台</h1><p>还没有设密码。请用设置链接打开这个页面。</p>'; return; }
    gate.innerHTML = `
      <h1>dorama 后台</h1>
      <form>
        <input type="text" name="username" value="dorama-teacher" autocomplete="username" hidden>
        ${code ? newPasswordFields : '<label>密码<input type="password" name="password" autocomplete="current-password" required></label>'}
        <p class="message" role="alert"></p>
        <button type="submit" class="main">${code ? '设好密码，进入后台' : '进入'}</button>
        ${code ? '<p class="hint">至少 8 个字。忘了可以重设，学生的记录不会丢。</p>' : ''}
      </form>`;
    const form = $('form', gate);
    onSubmit(form, async () => {
      if (code) {
        const problem = checkNew(form);
        if (problem) return problem;
        await call('setup', { code: decodeURIComponent(code), ...await newKey(form.next.value) });
        history.replaceState(null, '', location.pathname);
      } else await call('login', { key: await derive(form.password.value, salt) });
      await start();
    });
    $('input:not([hidden])', form).focus();
  }

  /* ---------- 数据 ---------- */

  const klass = () => data?.classes[picked] || null;
  async function load() {
    const c = klass(), out = await call('list' + (c ? `?from=${c.from}&to=${c.to}` : ''));
    data = { ...out, byId: new Map(out.students.map(s => [s.id, s])), sentBy: new Map(out.sent.map(s => [`${s[0]}/${s[1]}`, { first: s[2], last: s[3], times: s[4], done: s[5] }])) };
    if (picked >= data.classes.length) picked = -1;
    loadedAt = Date.now();
    paint();
  }
  const pick = async i => { picked = i; missingOnly = false; await load().catch(() => toast('没有连上服务器')); };
  window.addEventListener('focus', () => { if (!app.hidden && !dialog.open && Date.now() - loadedAt > 60000) load().catch(() => {}); });

  const JST = options => new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Tokyo', ...options });
  const day = JST({ year: 'numeric', month: 'numeric', day: 'numeric' }), clock = JST({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), short = JST({ month: 'numeric', day: 'numeric' });
  const at = s => new Date(s * 1000);
  const full = s => `${short.format(at(s))} ${clock.format(at(s))}`;
  function ago(s) {
    const d = day.format(at(s));
    if (d === day.format(at(data.now))) return '今天 ' + clock.format(at(s));
    if (d === day.format(at(data.now - 86400))) return '昨天 ' + clock.format(at(s));
    return d.slice(0, 4) === day.format(at(data.now)).slice(0, 4) ? short.format(at(s)) : d;
  }
  const nameOf = id => names[id] || '';
  const heard = (s, n) => s?.l ? s.l[n - 1][0] + s.l[n - 1][1] : 0;              // 听过的句子＋单词
  const total = n => data.course[n - 1][0] + data.course[n - 1][1];
  const sentOf = (id, n) => data.sentBy.get(`${id}/${n}`);
  const ids = () => { const c = klass(); return c ? Array.from({ length: c.to - c.from + 1 }, (_, i) => c.from + i) : data.students.map(s => s.id); };

  /* ---------- 表 ---------- */

  function cell(id, n) {
    const s = data.byId.get(id), sent = sentOf(id, n), done = heard(s, n), all = total(n), on = n === lesson ? ' on' : '';
    if (sent) return `<td class="sent${on}"><b>✓ ${short.format(at(sent.last))}</b><small${done * 2 < all ? ' class="few"' : ''}>${done}/${all}</small></td>`;
    if (done) return `<td class="some${on}"><small>${done}/${all}</small><progress value="${done}" max="${all}" aria-hidden="true"></progress></td>`;
    return `<td class="none${on}">–</td>`;
  }

  function paint() {
    const c = klass(), everyone = ids(), missing = lesson ? everyone.filter(id => !sentOf(id, lesson)) : [];
    const rows = lesson && missingOnly ? missing : everyone, entered = everyone.filter(id => data.byId.has(id)).length;
    $('#classes').innerHTML = [{ name: '全部' }, ...data.classes].map((k, i) => `
      <button type="button" data-pick="${i - 1}" ${i - 1 === picked ? 'aria-current="true"' : ''}>${escape(k.name)}${k.from ? `<small>${k.from}–${k.to}</small>` : ''}</button>`).join('')
      + '<button type="button" class="add" data-do="class-new">＋ 加一个班</button>';

    if (!everyone.length) {
      view.innerHTML = `<div class="empty"><p>还没有学生登录过。</p>${data.classes.length ? '' : '<p>先建一个班，写上从几号到几号，就能看到谁还没登录、谁没交。</p><button type="button" class="main" data-do="class-new">加一个班</button>'}</div>`;
      return;
    }
    view.innerHTML = `
      <div class="bar">
        <h2>${escape(c ? c.name : '全部')}</h2>
        <p>${c ? `${everyone.length} 人，登录过 ${entered} 人` : `登录过 ${entered} 人`}</p>
        ${c ? '<button type="button" data-do="class-edit">改这个班</button>' : ''}
        <button type="button" data-do="refresh">刷新</button>
      </div>
      ${lesson ? `<div class="focus">
        <b>第 ${lesson} 课</b><span>已交 ${everyone.length - missing.length} 人，没交 ${missing.length} 人</span>
        <label><input type="checkbox" data-do="missing" ${missingOnly ? 'checked' : ''}>只看没交的</label>
        <button type="button" data-do="copy" ${missing.length ? '' : 'disabled'}>复制没交的号码</button>
        <button type="button" data-lesson="${lesson}">关闭</button>
      </div>` : ''}
      <div class="grid" tabindex="0" role="region" aria-label="提交情况">
        <table>
          <thead><tr>
            <th scope="col" class="who">号码</th><th scope="col">最后学习</th>
            ${LESSONS.map(n => `<th scope="col" class="${n === lesson ? 'on' : ''}"><button type="button" data-lesson="${n}" aria-pressed="${n === lesson}" title="看第 ${n} 课谁没交">${n} 课<small>${everyone.filter(id => sentOf(id, n)).length} 人交</small></button></th>`).join('')}
            <th scope="col">写字<small>共 ${data.letters} 字</small></th>
          </tr></thead>
          <tbody>${rows.map(id => {
            const s = data.byId.get(id);
            return `<tr data-id="${id}" ${s ? '' : 'class="never"'}>
              <th scope="row" class="who"><button type="button" data-id="${id}">${id}${nameOf(id) ? `<small>${escape(nameOf(id))}</small>` : ''}</button></th>
              <td class="last">${s ? ago(s.last) : '没登录过'}</td>
              ${LESSONS.map(n => cell(id, n)).join('')}
              <td class="letters">${s?.k || '–'}</td></tr>`;
          }).join('')}</tbody>
        </table>
      </div>
      <p class="legend"><span class="sent">✓ 12/31</span>已交和日期　<span>5/8</span>听过的句子和单词　<span class="few">1/8</span>交了，但听过的不到一半</p>`;
  }

  /* ---------- 小窗口 ---------- */

  function open(title, body) {
    dialog.innerHTML = `<div class="head"><h2 id="dialog-title">${title}</h2><button type="button" data-do="close" aria-label="关闭">×</button></div>${body}`;
    if (!dialog.open) dialog.showModal();
  }
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  // 清除要按两次，第二次写明清除哪里、不能恢复
  const wipe = (from, to) => `
    <div class="wipe" data-from="${from}" data-to="${to}">
      <button type="button" data-do="wipe">清除${from === to ? `${from} 号` : '这个班'}的全部记录</button>
      <div hidden><p>${from === to ? `${from} 号` : `${from} 到 ${to} 号`}的学习记录和提交都会删掉，<b>不能恢复</b>。</p>
        <button type="button" class="danger" data-do="wipe-yes">确定清除</button><button type="button" data-do="wipe-no">不清除</button></div>
    </div>`;

  function student(id) {
    const s = data.byId.get(id);
    open(`${id} 号${nameOf(id) ? '　' + escape(nameOf(id)) : ''}`, `
      <p class="hint">${s ? `最后学习：${ago(s.last)}　写过 ${s.k}/${data.letters} 个字` : '还没登录过'}</p>
      <div class="scroll"><table class="detail">
        <thead><tr><th scope="col">课</th><th scope="col">本文</th><th scope="col">单词</th><th scope="col">写字</th><th scope="col">提交</th><th scope="col">提交时听过</th></tr></thead>
        <tbody>${LESSONS.map(n => {
          const [r, w, k] = s?.l?.[n - 1] || [0, 0, 0], [R, W, K] = data.course[n - 1], sent = sentOf(id, n);
          const num = (a, b) => b ? `<td class="${a ? '' : 'zero'}">${a}/${b}</td>` : '<td class="zero">–</td>';
          return `<tr><th scope="row">${n}</th>${num(r, R)}${num(w, W)}${num(k, K)}
            <td>${sent ? `${full(sent.last)}${sent.times > 1 ? `<small>第 ${sent.times} 次，最早 ${full(sent.first)}</small>` : ''}` : '<span class="zero">没交</span>'}</td>
            <td>${sent ? `${sent.done[0] + sent.done[1]}/${R + W}` : ''}</td></tr>`;
        }).join('')}</tbody></table></div>
      ${s ? wipe(id, id) : ''}`);
  }

  function editClass(i) {
    const c = data.classes[i];
    open(c ? '改这个班' : '加一个班', `
      <form>
        <label>班名<input name="name" maxlength="40" value="${escape(c?.name)}" placeholder="例：月曜2限" required></label>
        <div class="range"><label>从<input name="from" inputmode="numeric" value="${c?.from ?? ''}" required></label><label>到<input name="to" inputmode="numeric" value="${c?.to ?? ''}" required></label></div>
        <p class="message" role="alert"></p>
        <button type="submit" class="main">保存</button>
        ${c ? '<button type="button" data-do="class-remove">删掉这个班（记录还在）</button>' : ''}
      </form>
      ${c ? `<p class="hint">新学期把同样的号码给别的学生之前，先清除上学期的记录。</p>${wipe(c.from, c.to)}` : ''}`);
    const form = $('form', dialog), num = x => Number(String(x).normalize('NFKC').trim());
    onSubmit(form, async () => {
      const from = num(form.from.value), to = num(form.to.value);
      if (!(from >= 1 && to <= 10000 && from <= to)) return '号码要在 1 到 10000 之间，前面的要小。';
      if (to - from >= 500) return '一个班最多 500 个号码。';
      const classes = [...data.classes], next = { name: form.name.value.trim(), from, to };
      if (c) classes[i] = next; else classes.push(next);
      data.classes = (await call('classes', { classes })).classes;
      dialog.close();
      await pick(c ? i : classes.length - 1);
    });
    $('input', form).focus();
  }

  function editNames() {
    open('名单', `
      <form>
        <p class="hint">从 Excel 复制「号码」和「姓名」两列，贴在这里。名单只存在这个浏览器里，不会传到网上；换一台电脑要再贴一次。</p>
        <textarea name="list" rows="12" spellcheck="false" placeholder="1&#9;山田 花子&#10;2&#9;佐藤 太郎">${escape(Object.entries(names).map(([id, name]) => `${id}\t${name}`).join('\n'))}</textarea>
        <p class="message" role="alert"></p>
        <button type="submit" class="main">保存</button>
      </form>`);
    onSubmit($('form', dialog), async form => {
      const next = {}, bad = [];
      form.list.value.split(/\r?\n/).forEach((text, i) => {
        if (!text.trim()) return;
        const m = /^\s*(\d{1,5})[\s,，、\t]+(\S.*?)\s*$/.exec(text.normalize('NFKC'));
        if (m && +m[1] >= 1 && +m[1] <= 10000) next[+m[1]] = m[2]; else bad.push(i + 1);
      });
      if (bad.length) return `第 ${bad.slice(0, 5).join('、')} 行看不出号码和姓名，请改一下。`;
      names = next;
      localStorage.setItem('dorama-names', JSON.stringify(names));
      dialog.close(); paint();
      toast(`存好了 ${Object.keys(names).length} 个人`);
    });
  }

  function settings() {
    open('设置', `
      <form>
        <input type="text" name="username" value="dorama-teacher" autocomplete="username" hidden>
        <label>现在的密码<input type="password" name="old" autocomplete="current-password" required></label>
        ${newPasswordFields}
        <p class="message" role="alert"></p>
        <button type="submit" class="main">改密码</button>
      </form>
      <button type="button" data-do="logout">退出登录</button>`);
    onSubmit($('form', dialog), async form => {
      const problem = checkNew(form);
      if (problem) return problem;
      const next = await newKey(form.next.value);
      await call('password', { old: await derive(form.old.value, salt), ...next });
      salt = next.salt; dialog.close(); toast('密码改好了');
    });
  }

  // Excel 直接打开不会乱码（开头有 BOM）
  function exportTable() {
    const quote = x => { const t = String(x ?? ''); return `"${(/^[=+@-]/.test(t) && t.length > 1 ? "'" + t : t).replace(/"/g, '""')}"`; };
    const head = ['号码', '姓名', '最后学习', ...LESSONS.map(n => `第${n}课 提交`), ...LESSONS.map(n => `第${n}课 听过（共${total(n)}）`), `写过的字（共${data.letters}）`];
    const stamp = s => `${day.format(at(s))} ${clock.format(at(s))}`;
    const rows = ids().map(id => { const s = data.byId.get(id); return [id, nameOf(id), s ? stamp(s.last) : '没登录过', ...LESSONS.map(n => { const x = sentOf(id, n); return x ? stamp(x.last) : ''; }), ...LESSONS.map(n => heard(s, n)), s?.k || 0]; });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff' + [head, ...rows].map(r => r.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    link.download = `dorama ${klass()?.name || '全部'} ${day.format(at(data.now)).replace(/\//g, '-')}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }

  const actions = {
    names: editNames, export: exportTable, settings, close: () => dialog.close(),
    'class-new': () => editClass(-1), 'class-edit': () => editClass(picked),
    refresh: async () => { await load(); toast('已经是最新的'); },
    missing: input => { missingOnly = input.checked; paint(); },
    copy: async () => {
      const list = ids().filter(id => !sentOf(id, lesson));
      await navigator.clipboard.writeText(list.map(id => nameOf(id) ? `${id} ${nameOf(id)}` : id).join('\n'));
      toast(`复制了 ${list.length} 个`);
    },
    'class-remove': async () => { data.classes = (await call('classes', { classes: data.classes.filter((_, i) => i !== picked) })).classes; dialog.close(); await pick(-1); },
    wipe: button => { button.hidden = true; button.nextElementSibling.hidden = false; $('[data-do="wipe-no"]', button.nextElementSibling).focus(); },
    'wipe-no': button => { const box = button.closest('.wipe'); box.lastElementChild.hidden = true; box.firstElementChild.hidden = false; },
    'wipe-yes': async button => { const { from, to } = button.closest('.wipe').dataset; await call('clear', { from, to }); dialog.close(); await load(); toast('清除了'); },
    logout: async () => { await call('logout', {}); dialog.close(); await start(); }
  };
  document.addEventListener('click', event => {
    const button = event.target.closest('button, input[type="checkbox"]'), row = event.target.closest('#view tbody tr');
    if (button?.dataset.do) Promise.resolve(actions[button.dataset.do](button)).catch(error => { if (error.message !== 'login') toast(explain(error)); });
    else if (button?.dataset.pick) pick(Number(button.dataset.pick));
    else if (button?.dataset.lesson) { const n = Number(button.dataset.lesson); lesson = lesson === n ? 0 : n; missingOnly = false; const x = $('.grid')?.scrollLeft; paint(); if (x) $('.grid').scrollLeft = x; }
    else if (row) student(Number(row.dataset.id));
  });

  start();
})();
