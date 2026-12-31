// 登录、提出、老师后台的检查。用 cloudflare/dev.mjs 在本机模仿 Cloudflare，不碰真正的网站和数据。
//   node tests/account-check.cjs        （需要 Node 22.13 以上和 playwright；CHROMIUM_PATH 可以指定浏览器）
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const KEYS = ['drama-progress-v1', 'drama-writing-v1', 'drama-game-v1', 'dorama-word-gacha-v1', 'hanziGacha_v1'];
let browser, server, base;
const problems = [];

async function device(options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => problems.push(e.message));
  return { context, page };
}
async function login(page, id, password = id, hash = '') {
  await page.goto(base + hash);
  await page.locator('#login').waitFor();
  await page.fill('#number', String(id));
  await page.fill('#password', String(password));
  await page.click('.go');
}
const enter = async (page, id, hash = '') => { await login(page, id, id, hash); await page.waitForFunction(() => window.DoramaAccount); };
const local = page => page.evaluate(keys => Object.fromEntries(keys.map(k => [k, JSON.parse(localStorage.getItem(k) || 'null')])), KEYS);
const row = id => server.sql.prepare('SELECT * FROM students WHERE id = ?').get(id);
const summary = id => JSON.parse(row(id)?.summary || 'null');
const stored = (id, k) => { const r = server.sql.prepare('SELECT v FROM state WHERE student = ? AND k = ?').get(id, k); return r?.v ? JSON.parse(r.v) : null; };
const until = async (what, test, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await test()) return; await new Promise(r => setTimeout(r, 100)); } throw new Error('timeout: ' + what); };
// 听一句 / 一个单词：按原来的再生按钮，等网站记下来
async function listen(page, index = 0) {
  const total = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('drama-progress-v1') || '{}').counts || {}).reduce((a, b) => a + b, 0));
  const before = await total();
  await page.locator('[data-action="play-line"]').nth(index).click();
  await until('听一句', async () => await total() === before + 1);
  await page.locator('[data-action="player-close"]').click();
}
const hide = page => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState; });

const suites = {
  async '没登录只看到登录页，登录后回到同一课'() {
    const { context, page } = await device();
    for (const p of ['', 'index.html', 'game/', 'hanzi-gacha/', 'hanzi-gacha/classic.html']) {
      await page.goto(base + p);
      assert.equal(await page.locator('#login').count(), 1, p);
      assert.equal(await page.evaluate(() => typeof window.DRAMA_COURSE), 'undefined');
    }
    for (const p of ['course-data.js', 'voice-data.js', 'source/lesson-01.json', 'audio/female/lesson01/' + fs.readdirSync(root + '/audio/female/lesson01')[0]]) assert.equal((await context.request.get(base + p)).status(), 401, p);
    await login(page, 5, 6);
    await page.locator('#message:not(:empty)').waitFor();
    assert.match(await page.locator('#message').textContent(), /違います/);
    for (const bad of ['0', '10001', 'abc', '']) { await page.fill('#number', bad); await page.fill('#password', bad); await page.click('.go'); await page.waitForTimeout(150); assert.equal(await page.locator('#login').count(), 1, bad); }
    await enter(page, '００５', '#lesson/3/words');
    assert(page.url().endsWith('#lesson/3/words'));
    assert.equal(await page.evaluate(() => window.DoramaAccount.id), 5);
    const cookie = (await context.cookies()).find(c => c.name === 'drama_id');
    assert(cookie.httpOnly && cookie.secure && cookie.expires - Date.now() / 1000 > 170 * 86400);
    await page.reload(); await page.waitForFunction(() => window.DoramaAccount);          // 登录一直在
    await context.close();
  },

  async '学习自动记录，提出后老师看得到，换设备也在'() {
    const a = await device();
    await enter(a.page, 21, '#lesson/1/reading');
    assert.match(await a.page.locator('.submit-card').textContent(), /本文 0\/4文.*単語 0\/4語.*漢字 0\/2字/s);
    await listen(a.page, 0); await listen(a.page, 1);
    assert.match(await a.page.locator('.submit-card p').textContent(), /本文 2\/4文/);
    await until('自动送出', () => summary(21)?.l[0][0] === 2);                            // 什么都不按，十秒左右自己送
    await a.page.goto(base + '#lesson/1/words'); await listen(a.page, 0);
    await a.page.locator('[data-account="submit"]').click();
    await a.page.locator('.submit-card.is-sent').waitFor();
    assert.match(await a.page.locator('.submit-card h2').textContent(), /\d+月\d+日 \d+:\d\dに提出しました/);
    const sent = server.sql.prepare('SELECT * FROM submissions WHERE student = 21').all();
    assert.equal(sent.length, 1); assert.equal(sent[0].lesson, 1); assert.equal(sent[0].times, 1); assert.equal(sent[0].done, '[2,1,0]');
    await a.page.locator('[data-account="submit"]').click();
    await until('第二次提交', () => server.sql.prepare('SELECT times FROM submissions WHERE student = 21').get().times === 2);
    await a.page.goto(base + '#home');
    assert.match(await a.page.locator('.home-account').textContent(), /番号 21\s*提出 1\/14課/);
    assert.equal(await a.page.locator('.home-lesson .is-done').textContent(), '提出済み');
    // 写汉字、游戏、扭蛋的记录也跟着番号走
    await a.page.evaluate(() => {
      localStorage.setItem('drama-writing-v1', JSON.stringify({ '优': { t: 1, r: 1, w: false } }));
      localStorage.setItem('drama-game-v1', JSON.stringify({ level: 1, tutorial: true, levels: { 1: { unlocked: 1, cleared: { 0: true }, best: { 0: 300 }, miss: { 'drama-1-w-2': 2 } } }, settings: { timer: false } }));
      localStorage.setItem('dorama-word-gacha-v1', JSON.stringify({ coins: 5, owned: ['drama-1-w-1'], review: { 'drama-1-w-1': { correct: 2, retry: true } } }));
    });
    await hide(a.page);                                                                    // 切到别的 App 时马上送
    await until('离开页面时送出', () => stored(21, 'dorama-word-gacha-v1')?.coins === 5 && summary(21).k === 1);
    const b = await device();
    await enter(b.page, 21, '#lesson/1/reading');
    const same = async page => { const all = await local(page); delete all[KEYS[0]].lastView; return all; };   // 打开的标签页不同，其他都一样
    assert.deepEqual(await same(b.page), await same(a.page));
    assert.equal(await b.page.locator('.submit-card.is-sent').count(), 1);
    assert.match(await b.page.locator('.submit-card p').textContent(), /本文 2\/4文.*単語 1\/4語.*漢字 1\/2字/s);
    await a.context.close(); await b.context.close();
  },

  async '两台设备同时学，两边的次数都留下；做对后的错题不会回来'() {
    const a = await device(), b = await device();
    await enter(a.page, 22, '#lesson/2/reading'); await enter(b.page, 22, '#lesson/2/reading');
    await listen(a.page, 0); await listen(b.page, 1); await listen(b.page, 2);
    await hide(a.page); await until('A', () => summary(22)?.l[1][0] >= 1);
    await hide(b.page); await until('B', () => summary(22)?.l[1][0] === 3);
    await listen(a.page, 0); await hide(a.page);                                           // A 的页面一直开着，再存一次也不会盖掉 B 的
    await until('A 再存', () => stored(22, 'drama-progress-v1').counts['drama-2-r-1'] === 2);
    assert.equal(summary(22).l[1][0], 3);
    await a.page.reload(); await a.page.waitForFunction(() => window.DoramaAccount);
    assert.match(await a.page.locator('.submit-card p').textContent(), /本文 3\/4文/);
    // 同一台设备：错题做对后变少，重开也不会变回来
    const set = miss => a.page.evaluate(m => localStorage.setItem('drama-game-v1', JSON.stringify({ level: 1, levels: { 1: { miss: m } } })), miss);
    await set({ 'drama-1-w-1': 1, 'drama-1-w-2': 1 }); await hide(a.page); await until('错题 2', () => Object.keys(stored(22, 'drama-game-v1')?.levels[1].miss || {}).length === 2);
    await a.page.reload(); await a.page.waitForFunction(() => window.DoramaAccount);
    await set({ 'drama-1-w-2': 1 }); await hide(a.page); await until('错题 1', () => Object.keys(stored(22, 'drama-game-v1').levels[1].miss).length === 1);
    await a.page.reload(); await a.page.waitForFunction(() => window.DoramaAccount);
    assert.deepEqual((await local(a.page))['drama-game-v1'].levels[1].miss, { 'drama-1-w-2': 1 });
    // 存完马上换页：离开时送出的那一份和新页面同时到服务器，也不会变回来
    for (let n = 0; n < 12; n++) {
      await set(n % 2 ? { 'drama-1-w-2': 1 } : { 'drama-1-w-1': 1, 'drama-1-w-2': 1, 'drama-1-w-3': n });
      await a.page.reload(); await a.page.waitForFunction(() => window.DoramaAccount);
    }
    assert.deepEqual((await local(a.page))['drama-game-v1'].levels[1].miss, { 'drama-1-w-2': 1 });
    await until('服务器上也一样', () => JSON.stringify(stored(22, 'drama-game-v1').levels[1].miss) === '{"drama-1-w-2":1}');
    // 「学習記録をリセット」
    await a.page.locator('[data-action="help"]').click();
    assert.match(await a.page.locator('#help-dialog .local-note').textContent(), /番号 22 に保存され、先生も/);
    assert.equal(await a.page.locator('.help-steps li').last().locator('b').textContent(), '課を終えたら、提出する');
    await a.page.locator('[data-action="reset-progress"]').click(); await hide(a.page);
    await until('重置', () => summary(22).l[1][0] === 0);
    await a.page.reload(); await a.page.waitForFunction(() => window.DoramaAccount);
    assert.match(await a.page.locator('.submit-card p').textContent(), /本文 0\/4文/);
    await a.context.close(); await b.context.close();
  },

  async '登录前学的算进第一个番号；退出后换番号，记录不混'() {
    const { context, page } = await device();
    await page.goto(base);
    await page.evaluate(() => localStorage.setItem('drama-progress-v1', JSON.stringify({ lastLesson: 4, lastView: 'words', counts: { 'drama-4-w-1': 3 } })));
    await enter(page, 31, '#home');
    assert.match(await page.locator('.home-resume').textContent(), /第4課/);
    await until('登录前的记录', () => summary(31)?.l[3][1] === 1);
    await page.locator('[data-account="logout"]').click();
    await page.locator('#login').waitFor();
    assert.deepEqual(Object.values(await local(page)), [null, null, null, null, null]);
    await enter(page, 32, '#home');
    assert.equal(await page.locator('.home-resume').count(), 0);
    await page.goto(base + '#lesson/5/reading'); await listen(page, 0); await hide(page);
    await until('32 号', () => summary(32)?.l[4][0] === 1);
    assert.equal(summary(32).l[3][1], 0); assert.equal(summary(31).l[4][0], 0);
    // 没按退出、直接换番号，旧页面不能把记录写到新番号里
    const old = await context.newPage(); await old.goto(base + '#lesson/6/reading'); await old.waitForFunction(() => window.DoramaAccount);
    await page.evaluate(() => fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"id":33,"password":33}' }));
    await old.evaluate(() => localStorage.setItem('drama-progress-v1', JSON.stringify({ lastLesson: 6, lastView: 'reading', counts: { 'drama-6-r-1': 1 } })));
    await old.waitForFunction(() => window.DoramaAccount?.id === 33);                       // 旧页面自己重新读入
    assert.equal(summary(33)?.l?.[5][0] ?? 0, 0);
    await context.close();
  },

  async '没有电波时说明清楚，恢复后能交；数据库坏了也能学'() {
    const { context, page } = await device();
    await enter(page, 41, '#lesson/1/reading'); await listen(page, 0);
    await context.setOffline(true);
    await page.locator('[data-account="submit"]').click();
    await page.locator('.submit-card.is-failed').waitFor();
    assert.match(await page.locator('.submit-card h2').textContent(), /送れませんでした/);
    await context.setOffline(false);
    await page.locator('[data-account="submit"]').click();
    await page.locator('.submit-card.is-sent').waitFor();
    assert.equal(summary(41).l[0][0], 1);
    server.breakDb(true);
    try {
      await page.reload(); await page.waitForFunction(() => window.DoramaAccount);
      await listen(page, 1);
      assert.match(await page.locator('.submit-card p').textContent(), /本文 2\/4文/);
      await page.locator('[data-account="submit"]').click(); await page.locator('.submit-card.is-failed').waitFor();
    } finally { server.breakDb(false); }
    await page.locator('[data-account="submit"]').click(); await page.locator('.submit-card.is-sent').waitFor();
    assert.equal(summary(41).l[0][0], 2);
    await context.close();
  },

  async '两个游戏在登录后照常能玩，记录会送出'() {
    const { context, page } = await device({ viewport: { width: 1280, height: 800 } });
    await enter(page, 51, '#lesson/1/words');
    await page.goto(base + 'hanzi-gacha/?lesson=1'); await page.locator('#machine').waitFor();
    await page.evaluate(() => localStorage.setItem('dorama-word-gacha-v1', JSON.stringify({ coins: 9, owned: ['drama-1-w-3'], review: {} })));
    await page.goto(base + 'game/?lesson=1'); await page.locator('.back-site').first().waitFor();
    await until('扭蛋', () => stored(51, 'dorama-word-gacha-v1')?.coins === 9);              // 换页时送出
    await page.goto(base + 'hanzi-gacha/classic.html'); await page.waitForFunction(() => document.querySelector('#recent'));
    assert.equal(problems.length, 0, problems.join('\n'));
    await context.close();
  },

  async '送来的内容夹带代码时，只留下数字和普通文字'() {
    const { context, page } = await device();
    await enter(page, 61, '#home');
    const evil = '</script><img src=x onerror=window.__bad=1>';
    await page.evaluate(async evil => {
      const v = JSON.stringify({ lastLesson: 1, lastView: evil, counts: { [evil]: 1, 'drama-1-r-1': evil, 'drama-1-r-2': 2 } });
      await fetch('/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 61, epoch: 0, state: { 'drama-progress-v1': { v, base: 0 }, 'drama-game-v1': { v: JSON.stringify({ levels: { 1: { best: { 0: evil } } } }), base: 0 }, other: { v: '1', base: 0 } } }) });
    }, evil);
    assert(!JSON.stringify(server.sql.prepare('SELECT * FROM state WHERE student = 61').all()).includes('<'));
    assert.equal(server.sql.prepare('SELECT COUNT(*) AS n FROM state WHERE student = 61').get().n, 2);
    const bag = Buffer.from(JSON.stringify({ 'drama-game-v1': { levels: { 1: { best: { 0: evil } } } } })).toString('base64url');
    await page.goto(base + `game/?lesson=1#moved=${bag}`); await page.waitForTimeout(500);
    await page.goto(base + '#lesson/1/reading'); await page.locator('.submit-card').waitFor();
    assert.equal(await page.evaluate(() => window.__bad), undefined);
    await context.close();
  },

  async '旧网址带着记录转到新网址；电脑版和普通网站和以前一样'() {
    const { context, page } = await device();
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
    await context.route('https://tcll1988.github.io/**', async route => {
      const p = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/dorama\//, '').replace(/(^|\/)$/, '$1index.html');
      const file = path.join(root, p);
      return fs.existsSync(file) ? route.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) }) : route.fulfill({ status: 404, body: '' });
    });
    await context.route('https://tcll1988-dorama.pages.dev/**', async route => {
      const q = route.request(), url = new URL(q.url()), headers = await q.allHeaders();
      for (const k of Object.keys(headers)) if (k.startsWith(':') || k === 'host') delete headers[k];
      if (headers.origin) headers.origin = new URL(base).origin;
      const r = await fetch(base.slice(0, -1) + url.pathname + url.search, { method: q.method(), headers, body: q.postDataBuffer() || undefined, redirect: 'manual' });
      return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
    });
    await page.addInitScript(() => {
      if (location.hostname === 'tcll1988.github.io' && !localStorage.getItem('drama-moved')) {
        localStorage.setItem('drama-progress-v1', JSON.stringify({ lastLesson: 7, lastView: 'reading', counts: { 'drama-7-r-1': 4, 'drama-7-w-1': 1 } }));
        localStorage.setItem('drama-writing-v1', JSON.stringify({ '欢': { t: 1, r: 0, w: false } }));
      }
    });
    await page.goto('https://tcll1988.github.io/dorama/#lesson/7/reading');
    await page.waitForURL('https://tcll1988-dorama.pages.dev/**'); await page.locator('#login').waitFor();
    assert.equal(page.url(), 'https://tcll1988-dorama.pages.dev/#lesson/7/reading');
    await page.fill('#number', '71'); await page.fill('#password', '71'); await page.click('.go');
    await page.waitForFunction(() => window.DoramaAccount);
    assert.match(await page.locator('.submit-card p').textContent(), /本文 1\/5文.*単語 1\/11語.*漢字 1\/11字/s);
    await until('带来的记录', () => summary(71)?.l[6].join() === '1,1,1');
    // 第二次从旧网址来：不再带记录（别人用这台电脑时不会混进去）
    await page.goto('https://tcll1988.github.io/dorama/game/index.html?lesson=2');
    await page.waitForURL('https://tcll1988-dorama.pages.dev/game/index.html?lesson=2');
    await context.close();

    const plain = await device();
    await plain.page.goto(pathToFileURL(path.join(root, 'index.html')).href + '#lesson/1/reading');
    await plain.page.locator('.sentence').first().waitFor();
    assert.equal(await plain.page.locator('.submit-card, .home-account').count(), 0);
    assert.equal(await plain.page.evaluate(() => typeof window.DoramaAccount), 'undefined');
    await plain.context.close();
  },

  async '老师后台：设密码、看谁没交、名单只在本机、清除'() {
    const teacher = await device({ viewport: { width: 1360, height: 820 }, acceptDownloads: true }), { page } = teacher;
    const sentUrls = []; page.on('request', r => { if (r.method() === 'POST') sentUrls.push(r.postData() || ''); });
    const secret = 'check-' + Math.random().toString(36).slice(2, 10);
    await page.goto(base + 'admin/'); await page.locator('#gate p').waitFor();
    assert.match(await page.locator('#gate').textContent(), /还没有设密码/);
    assert.equal(await page.evaluate(() => fetch('/api/admin/list').then(r => r.status)), 401);
    await page.goto(base + 'admin/#setup=test'); await page.reload();
    await page.fill('[name=next]', secret); await page.fill('[name=again]', secret); await page.click('button.main');
    await page.locator('#app:not([hidden])').waitFor();
    assert(!page.url().includes('setup'));
    assert(!sentUrls.some(x => x.includes(secret)), '密码原文不能送出去');
    assert(!JSON.stringify(server.sql.prepare('SELECT * FROM settings').all()).includes(secret));
    await page.locator('[data-do="class-new"]').first().click();
    await page.fill('[name=name]', '月曜2限'); await page.fill('[name=from]', '21'); await page.fill('[name=to]', '40'); await page.click('dialog button.main');
    await page.locator('.bar h2', { hasText: '月曜2限' }).waitFor();
    assert.equal(await page.locator('#view tbody tr').count(), 20);
    assert.equal(await page.locator('#view tbody tr.never').count(), 20 - server.sql.prepare('SELECT COUNT(*) AS n FROM students WHERE id BETWEEN 21 AND 40').get().n);
    assert.match(await page.locator('tr[data-id="21"] td').nth(1).textContent(), /✓ \d+\/\d+3\/8/);
    await page.locator('thead [data-lesson="1"]').click();
    assert.match(await page.locator('.focus').textContent(), /已交 1 人，没交 19 人/);
    await page.locator('[data-do="missing"]').check();
    assert.equal(await page.locator('#view tbody tr').count(), 19);
    await page.locator('.focus [data-lesson]').click();
    await page.locator('[data-do="names"]').click(); await page.fill('[name=list]', '21\t山田 花子\n２２　佐藤 <b>太郎</b>'); await page.click('dialog button.main');
    assert.match(await page.locator('tr[data-id="21"] .who').textContent(), /山田 花子/);
    assert.equal(await page.locator('tr[data-id="22"] .who small').textContent(), '佐藤 <b>太郎</b>');
    assert(!sentUrls.some(x => x.includes('山田')), '姓名不能送出去');
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('[data-do="export"]').click()]);
    const csv = fs.readFileSync(await file.path(), 'utf8').split('\r\n');
    assert.equal(csv.length, 21); assert(csv[0].startsWith('\ufeff"号码"')); assert.match(csv[1], /^"21","山田 花子","\d{4}\/\d+\/\d+ \d\d:\d\d"/);
    assert(csv.every(line => line.split('","').length === 32));

    // 清除 21 号：学生手机里的旧记录也不会再传回来
    const kid = await device(); await enter(kid.page, 21, '#lesson/1/reading');
    await page.locator('tr[data-id="21"] .last').click(); await page.locator('[data-do="wipe"]').click(); await page.locator('[data-do="wipe-yes"]').click();
    await page.locator('tr[data-id="21"].never').waitFor();
    await kid.page.evaluate(() => localStorage.setItem('drama-progress-v1', JSON.stringify({ lastLesson: 1, lastView: 'reading', counts: { 'drama-1-r-1': 9 } })));
    await kid.page.waitForFunction(() => window.DoramaAccount && !JSON.parse(localStorage.getItem('drama-progress-v1') || '{}').counts?.['drama-1-r-1'], null, { timeout: 20000 });
    assert.equal(stored(21, 'drama-progress-v1')?.counts?.['drama-1-r-1'], undefined);
    assert.equal(await kid.page.locator('.submit-card.is-sent').count(), 0);
    await kid.context.close();

    // 改密码后，别的电脑上的登录失效；退出后要再输入
    const other = await device(), next = secret + '-2';
    await other.page.goto(base + 'admin/'); await other.page.fill('[name=password]', secret); await other.page.click('button.main'); await other.page.locator('#app:not([hidden])').waitFor();
    assert.equal(await other.page.locator('tr[data-id="21"] .who small').count(), 0);        // 名单不跟过去
    await page.locator('[data-do="settings"]').click(); await page.fill('[name=old]', secret); await page.fill('[name=next]', next); await page.fill('[name=again]', next); await page.click('dialog button.main');
    await page.waitForFunction(() => !document.querySelector('dialog').open);
    await other.page.locator('[data-do="refresh"]').click(); await other.page.locator('#gate form').waitFor();
    await other.page.fill('[name=password]', secret); await other.page.click('button.main'); await other.page.locator('.message:not(:empty)').waitFor();
    assert.match(await other.page.locator('.message').textContent(), /密码不对/);
    await other.page.fill('[name=password]', next); await other.page.click('button.main'); await other.page.locator('#app:not([hidden])').waitFor();
    await other.page.locator('[data-do="settings"]').click(); await other.page.locator('[data-do="logout"]').click(); await other.page.locator('#gate form').waitFor();
    await other.context.close(); await teacher.context.close();
  },

  async '各种屏幕不横向溢出，按钮够大'() {
    const { context, page } = await device();
    for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await context.clearCookies(); await page.goto('about:blank'); await page.goto(base);
      const fits = async where => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${where} ${width}`);
      await page.locator('#login').waitFor(); await fits('登录页');
      for (const b of await page.locator('form button, form input').all()) assert((await b.boundingBox()).height >= 44);
      await enter(page, 81, '#home'); await fits('一覧');
      for (const view of ['reading', 'words', 'grammar']) {
        await page.goto(base + `#lesson/12/${view}`); await page.locator('.submit-card').waitFor(); await fits(view);
        const box = await page.locator('.submit-card button').boundingBox(); assert(box.height >= 44 && box.width >= 140);
      }
    }
    await context.close();
  }
};

(async () => {
  const { start } = await import(pathToFileURL(path.join(root, 'cloudflare/dev.mjs')).href);
  server = await start({ port: 0, setup: 'test', quiet: true }); base = server.url;
  browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--autoplay-policy=no-user-gesture-required', ...(process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean)] });
  const only = process.env.ONLY, failed = [];
  for (const [name, run] of Object.entries(suites)) {
    if (only && !name.includes(only)) continue;
    const from = Date.now(); problems.length = 0;
    try { await run(); assert.deepEqual(problems, []); console.log(`PASS ${name}（${((Date.now() - from) / 1000).toFixed(1)} 秒）`); }
    catch (error) { failed.push(name); console.log(`FAIL ${name}\n${error.stack.split('\n').slice(0, 9).join('\n')}${problems.length ? '\n页面错误：' + problems.slice(0, 3).join(' | ') : ''}`); }
  }
  await browser.close(); server.close();
  console.log(failed.length ? `${failed.length} 项没通过` : '全部通过');
  process.exit(failed.length ? 1 : 0);
})();
