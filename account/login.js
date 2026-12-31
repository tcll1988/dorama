// 登录页。登录后重新读入同一个网址，所以从某一课的链接进来，登录后还是那一课
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const form = $('login'), number = $('number'), password = $('password'), message = $('message'), go = form.querySelector('.go');
  const say = text => { message.textContent = text; };

  // 别的网页里嵌着打开时，浏览器不让记住登录，请学生另开一页
  if (window.top !== window) { form.hidden = true; $('framed').hidden = false; return; }

  $('show').addEventListener('click', event => {
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    event.currentTarget.textContent = show ? '隠す' : '表示';
    event.currentTarget.setAttribute('aria-pressed', String(show));
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    say('');
    const empty = [number, password].find(input => !input.value.trim());
    if (empty) { say(empty === number ? '番号を入力してください。' : 'パスワードを入力してください。'); empty.focus(); return; }
    go.disabled = true;
    go.textContent = 'ログインしています…';
    try {
      const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: number.value, password: password.value }) });
      if (r.ok) {
        if (location.pathname.startsWith('/account/')) location.href = '/'; else location.reload();
        return;
      }
      say(r.status === 401 ? '番号かパスワードが違います。もう一度確かめてください。' : 'ログインできませんでした。少し待ってから、もう一度お試しください。');
      if (r.status === 401) password.select();
    } catch {
      say('つながりませんでした。電波を確認して、もう一度お試しください。');
    }
    go.disabled = false;
    go.textContent = 'ログイン';
  });
})();
