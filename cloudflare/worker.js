/*
 * dorama 的服务器部分。只在 Cloudflare 上运行，GitHub 和电脑版用不到。
 *
 *   1. 页面      没登录的人只看到登录页（account/login.html），登录了才给课文、录音、视频
 *   2. 学生      番号 1～10000，密码就是番号（2026-12-31 老师决定，不算成绩）
 *   3. 老师      /admin/。密码由老师自己设，这里只存算过的结果
 *   4. 录音视频  大文件切成小段，在这里拼回来（iPhone 需要）
 *
 * build.mjs 把它放成 _site/_worker.js。表结构在 schema.sql，日常操作在 README.md。
 */
const BIG = /*BIG*/{}, CHUNK = 2 ** 21;
const COURSE = /*COURSE*/[];            // 每课 { r: 句数, w: 单词数, k: '这一课写的字' }
const MARK = '<!--account-->';          // 页面里放番号和学习记录的位置
const MAX_ID = 10000, DAY = 86400, STAY = 180 * DAY, TEACHER_STAY = 30 * DAY;
const PROGRESS = 'drama-progress-v1', WRITING = 'drama-writing-v1';
const KEYS = [PROGRESS, WRITING, 'drama-game-v1', 'dorama-word-gacha-v1', 'hanziGacha_v1'];   // 和 account.js 里的一样
// 老师自己的其他网站（test2 的样本）可以直接用这里的录音和视频
const FRIEND = /^https:\/\/(?:[a-z0-9-]+\.)?tcll1988(?:-[a-z0-9-]+)?\.(?:pages\.dev|github\.io)(?:\/|$)/;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), isApi = url.pathname.startsWith('/api/');
    try {
      return isApi ? await api(req, env, url) : await site(req, env, url, ctx);
    } catch (error) {
      log(url.pathname, error);
      return isApi ? json({ error: 'server' }, 500) : new Response('Server error', { status: 500, headers: { 'Cache-Control': 'no-store' } });
    }
  }
};

const log = (where, error) => console.error(JSON.stringify({ where, error: String(error?.stack || error) }));
const seconds = () => Math.floor(Date.now() / 1000);
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });


/* ============================================================
 * 1. 页面
 * ============================================================ */

async function site(req, env, url, ctx) {
  const head = req.method === 'HEAD', path = url.pathname, media = /\.(mp3|mp4)$/i.test(path);
  if (!head && req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  if (/^\/admin(\/|$)/.test(path)) return teacherPage(req, env, url, head);

  const id = student(req), isPage = /(?:\/|\.html|\/[^./]+)$/.test(path);
  if (!id && !(media && FRIEND.test(req.headers.get('Referer') || ''))) {
    if (isPage || /text\/html/.test(req.headers.get('Accept') || '')) return loginPage(env, url, head);
    return new Response(head ? null : 'Login required', { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  if (media) return sound(req, env, url, head);

  const r = await asset(req, env, url, !isPage);
  if (!isPage || r.status !== 200) return head ? new Response(null, r) : r;
  const text = await r.text();
  const body = text.includes(MARK) ? text.replace(MARK, await records(env, id, ctx)) : text;
  return html(head ? null : body, { 'Set-Cookie': cookie(id) });
}

// 网址保留 .html：Pages 会把它去掉，但作业网站靠它认页面
function asset(req, env, url, conditional) {
  const to = new URL(url), headers = new Headers();
  to.pathname = to.pathname.replace(/(\/index)?\.html$/, m => m === '.html' ? '' : '/');
  for (const k of conditional ? ['If-None-Match', 'Accept', 'Accept-Encoding'] : ['Accept']) if (req.headers.has(k)) headers.set(k, req.headers.get(k));
  return env.ASSETS.fetch(new Request(to, { headers, redirect: 'manual' }));
}

const html = (body, headers = {}) => new Response(body, { headers: {
  'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', ...headers } });

async function loginPage(env, url, head) {
  const r = await env.ASSETS.fetch(new Request(new URL('/account/login', url)));
  return html(head ? null : await r.text(), { 'X-Robots-Tag': 'noindex' });
}

async function teacherPage(req, env, url, head) {
  const r = await asset(req, env, url, true), out = new Response(head ? null : r.body, r);
  out.headers.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  out.headers.set('X-Robots-Tag', 'noindex');
  out.headers.set('Referrer-Policy', 'no-referrer');
  out.headers.set('X-Content-Type-Options', 'nosniff');
  return out;
}

// 录音和视频：按 Range 只发要的那一段
async function sound(req, env, url, head) {
  const h = new Headers({ 'Content-Type': /mp4$/i.test(url.pathname) ? 'video/mp4' : 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=600' });
  const [id, total] = BIG[decodeURIComponent(url.pathname)] || [];
  let size = total, buf;
  if (!total) {
    const r = await env.ASSETS.fetch(new Request(url, { redirect: 'manual' }));
    if (r.status !== 200) return head ? new Response(null, r) : r;
    buf = await r.arrayBuffer(); size = buf.byteLength;
  }
  let [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range') || '') || [], status = 200;
  if (a || b) {
    if (a) { a = +a; b = b ? Math.min(+b, size - 1) : size - 1; } else { a = Math.max(size - +b, 0); b = size - 1; }
    if (a > b) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    status = 206; h.set('Content-Range', `bytes ${a}-${b}/${size}`);
  } else { a = 0; b = size - 1; }
  h.set('Content-Length', b - a + 1);
  if (head) return new Response(null, { status, headers: h });
  if (buf) return new Response(buf.slice(a, b + 1), { status, headers: h });
  let i = Math.floor(a / CHUNK);
  const body = new ReadableStream({ async pull(c) {
    if (i * CHUNK > b) return c.close();
    const r = await env.ASSETS.fetch(new Request(new URL(`/_part/${id}/${i}.bin`, url)));
    if (r.status !== 200) return c.error(new Error('part ' + r.status));
    const p = new Uint8Array(await r.arrayBuffer()), s = i++ * CHUNK;
    c.enqueue(p.subarray(Math.max(a - s, 0), Math.min(b + 1 - s, p.length)));
  } });
  return new Response(body.pipeThrough(new FixedLengthStream(b - a + 1)), { status, headers: h });
}


/* ============================================================
 * 2. 学生
 * ============================================================ */

// 密码就是番号，所以 cookie 里直接放番号。以后如果改成每人各自的密码，这里要换成带签名的
const cookie = (id, stay = STAY) => `drama_id=${id}; Path=/; Max-Age=${stay}; HttpOnly; Secure; SameSite=Lax`;
const readCookie = (req, name) => new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(req.headers.get('Cookie') || '')?.[1] || '';
const student = req => number(readCookie(req, 'drama_id'));

// 全角数字、前面的 0 都可以：「００１２」→ 12
function number(value) {
  const text = String(value ?? '').normalize('NFKC').trim();
  const n = /^\d{1,6}$/.test(text) ? Number(text) : 0;
  return n >= 1 && n <= MAX_ID ? n : 0;
}

const touch = (env, id, now) => env.DB.prepare(
  `INSERT INTO students (id, first_at, last_at) VALUES (?1, ?2, ?2)
   ON CONFLICT (id) DO UPDATE SET last_at = ?2, first_at = CASE first_at WHEN 0 THEN ?2 ELSE first_at END`).bind(id, now);

// 打开页面时，把番号和存着的记录一起放进页面。数据库有问题时照样能学，只是先不同步
async function records(env, id, ctx) {
  let data = { id, offline: true };
  try {
    const now = seconds();
    const [who, state, sent] = await env.DB.batch([
      env.DB.prepare('SELECT epoch, first_at, last_at FROM students WHERE id = ?').bind(id),
      env.DB.prepare('SELECT k, v, rev, device FROM state WHERE student = ?').bind(id),
      env.DB.prepare('SELECT lesson, last_at FROM submissions WHERE student = ?').bind(id)
    ]);
    const me = who.results[0];
    data = { id, epoch: me?.epoch ?? 0,
      state: Object.fromEntries(state.results.map(r => [r.k, [r.rev, JSON.parse(r.v ?? 'null'), r.device]])),
      sent: Object.fromEntries(sent.results.map(r => [r.lesson, r.last_at])) };
    if (!me?.first_at || now - me.last_at > 3600) ctx.waitUntil(touch(env, id, now).run().catch(e => log('touch', e)));
  } catch (error) { log('records', error); }
  const text = JSON.stringify(data).replace(/</g, '\\u003c');
  return () => `<script type="application/json" id="drama-account">${text}</script>`;
}

// 学生送来的记录：只留数字、真假和普通文字。这些内容会再放回页面里，不能让人夹带代码
const PLAIN = /^[\w.:\-\u3000-\u9fff\uff00-\uffef]{1,48}$/;
function safe(x, depth = 0) {
  if (typeof x === 'boolean') return x;
  if (typeof x === 'number') return Number.isFinite(x) ? x : 0;
  if (typeof x === 'string') return PLAIN.test(x) ? x : '';
  if (!x || typeof x !== 'object' || depth > 6) return null;
  if (Array.isArray(x)) return x.slice(0, 2000).map(y => safe(y, depth + 1));
  const out = {};
  for (const [k, y] of Object.entries(x).slice(0, 4000)) if (PLAIN.test(k) && k !== '__proto__') out[k] = safe(y, depth + 1);
  return out;
}

// 两台设备各自学了一些：次数取多的，收集的东西合在一起，开关以后来的为准
function merge(a, b) {
  if (b === null || b === undefined) return a;
  if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
  if (Array.isArray(a) && Array.isArray(b)) return [...new Set([...a, ...b])];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return b;
  const out = { ...a };
  for (const k of Object.keys(b)) out[k] = Object.hasOwn(a, k) ? merge(a[k], b[k]) : b[k];
  return out;
}

// 每课听过几句、听过几个单词、写过几个字
function summarize(progress, writing) {
  const counts = progress?.counts || {}, wrote = ch => (writing?.[ch]?.t > 0 || writing?.[ch]?.r > 0);
  const heard = (lesson, kind, total) => { let n = 0; for (let i = 1; i <= total; i++) if (counts[`drama-${lesson}-${kind}-${i}`] > 0) n++; return n; };
  return {
    l: COURSE.map((c, i) => [heard(i + 1, 'r', c.r), heard(i + 1, 'w', c.w), [...c.k].filter(wrote).length]),
    k: [...new Set(COURSE.map(c => c.k).join(''))].filter(wrote).length
  };
}

async function save(env, id, body, now) {
  const sent = body.state && typeof body.state === 'object' ? body.state : {};
  const names = KEYS.filter(k => sent[k] && typeof sent[k] === 'object');
  const device = typeof body.device === 'string' && /^\w{4,16}$/.test(body.device) ? body.device : '', seq = Number.isSafeInteger(body.seq) ? body.seq : 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    const [who, rows] = await env.DB.batch([
      env.DB.prepare('SELECT epoch FROM students WHERE id = ?').bind(id),
      env.DB.prepare('SELECT k, v, rev, device, seq FROM state WHERE student = ?').bind(id)
    ]);
    if ((who.results[0]?.epoch ?? 0) !== (body.epoch | 0)) return { stale: true };   // 老师清除过
    const old = Object.fromEntries(rows.results.map(r => [r.k, { ...r, v: JSON.parse(r.v ?? 'null') }]));
    const rev = {}, work = [];
    for (const k of names) {
      const was = old[k], value = safe(typeof sent[k].v === 'string' ? JSON.parse(sent[k].v) : null);
      const same = !!device && was?.device === device;           // 上次也是这台设备存的：直接换成新的（错题做对后变少，也要照样变少）
      if (same && seq <= was.seq) { rev[k] = was.rev; continue; }
      const alone = !was || same || was.rev === (sent[k].base | 0);
      const v = alone ? value : merge(was.v, value);
      if (!alone && k === PROGRESS && value) { v.lastLesson = value.lastLesson; v.lastView = value.lastView; }
      const next = (was?.rev ?? 0) + 1, text = v === null ? null : JSON.stringify(v);
      const from = alone ? device : '';
      work.push(was
        ? env.DB.prepare('UPDATE state SET v = ?, rev = ?, device = ?, seq = ? WHERE student = ? AND k = ? AND rev = ?').bind(text, next, from, seq, id, k, was.rev)
        : env.DB.prepare('INSERT INTO state (v, rev, device, seq, student, k) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING').bind(text, next, from, seq, id, k));
      rev[k] = alone ? next : null;                              // null：合并过，浏览器下次打开页面时来取
      old[k] = { v };
    }
    const summary = summarize(old[PROGRESS]?.v, old[WRITING]?.v);
    if (!names.length) return { rev, summary };
    const done = await env.DB.batch([...work, env.DB.prepare(
      `INSERT INTO students (id, first_at, last_at, summary) VALUES (?1, ?2, ?2, ?3)
       ON CONFLICT (id) DO UPDATE SET last_at = ?2, summary = ?3, first_at = CASE first_at WHEN 0 THEN ?2 ELSE first_at END`).bind(id, now, JSON.stringify(summary))]);
    if (work.every((_, i) => done[i].meta.changes === 1)) return { rev, summary };
    // 刚好有另一台设备同时在存：重新读一遍再合并
  }
  throw new Error('state is busy');
}


/* ============================================================
 * 3. 接口
 * ============================================================ */

async function api(req, env, url) {
  const name = url.pathname.slice(5), now = seconds();
  if (req.method === 'GET') {
    if (name === 'health') { await env.DB.prepare('SELECT id FROM students LIMIT 1').all(); return json({ ok: true, lessons: COURSE.length }); }
    if (name === 'admin/hello') return hello(req, env, now);
    if (name === 'admin/list') return await teacher(req, env, now) ? list(env, url) : json({ error: 'login' }, 401);
    return json({ error: 'not found' }, 404);
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  // 只收自己网站的页面发来的内容
  const origin = req.headers.get('Origin');
  if ((origin && origin !== url.origin) || !/^application\/json/.test(req.headers.get('Content-Type') || '')) return json({ error: 'origin' }, 403);
  if (Number(req.headers.get('Content-Length')) > 200000) return json({ error: 'size' }, 413);
  const text = await req.text();
  if (text.length > 200000) return json({ error: 'size' }, 413);
  let body;
  try { body = JSON.parse(text); } catch { /* 下面一起处理 */ }
  if (!body || typeof body !== 'object') return json({ error: 'json' }, 400);
  if (name.startsWith('admin/')) return admin(name.slice(6), req, env, body, now);

  if (name === 'login') {
    const id = number(body.id);
    if (!id || number(body.password) !== id) return json({ error: 'wrong' }, 401);
    await touch(env, id, now).run().catch(e => log('login', e));
    return json({ ok: true, id }, 200, { 'Set-Cookie': cookie(id) });
  }
  if (name === 'logout') return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });

  if (name === 'state' || name === 'submit') {
    const id = student(req);
    if (!id) return json({ error: 'login' }, 401);
    if (id !== body.id) return json({ error: 'other' }, 409);    // 同一个浏览器里换了番号，旧页面还开着
    if (name === 'submit' && !COURSE[body.lesson - 1]) return json({ error: 'lesson' }, 400);
    const saved = await save(env, id, body, now);
    if (saved.stale) return json({ error: 'stale' }, 409);
    if (name === 'state') return json({ rev: saved.rev });
    const row = await env.DB.prepare(
      `INSERT INTO submissions (student, lesson, first_at, last_at, times, done) VALUES (?1, ?2, ?3, ?3, 1, ?4)
       ON CONFLICT (student, lesson) DO UPDATE SET last_at = ?3, times = times + 1, done = ?4 RETURNING last_at, times`)
      .bind(id, body.lesson, now, JSON.stringify(saved.summary.l[body.lesson - 1])).first();
    return json({ rev: saved.rev, at: row.last_at, times: row.times });
  }
  return json({ error: 'not found' }, 404);
}


/* ============================================================
 * 4. 老师后台
 *    密码在老师的浏览器里先算 60 万次（PBKDF2），这里只收到结果，再算一次后保存
 * ============================================================ */

const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async text => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text))));
const isHex = (x, length) => typeof x === 'string' && x.length === length && /^[0-9a-f]+$/.test(x);
function same(a, b) {            // 比较所花的时间和内容无关
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const settings = async env => Object.fromEntries((await env.DB.prepare('SELECT k, v FROM settings').all()).results.map(r => [r.k, r.v]));
const teacherCookie = (token, stay = TEACHER_STAY) => `drama_teacher=${token}; Path=/api/admin; Max-Age=${stay}; HttpOnly; Secure; SameSite=Strict`;

async function teacher(req, env, now) {
  const token = readCookie(req, 'drama_teacher');
  if (!isHex(token, 64)) return false;
  const row = await env.DB.prepare('SELECT until FROM sessions WHERE token = ?').bind(await sha(token)).first();
  return !!row && row.until > now;
}

async function hello(req, env, now) {
  const s = await settings(env);
  return json({ ready: !!s.pass, salt: s.salt || null, ok: await teacher(req, env, now) });
}

async function enter(env, now, before = []) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([...before,
    env.DB.prepare('DELETE FROM sessions WHERE until < ?').bind(now),
    env.DB.prepare('INSERT INTO sessions (token, until) VALUES (?, ?)').bind(await sha(token), now + TEACHER_STAY)]);
  return json({ ok: true }, 200, { 'Set-Cookie': teacherCookie(token) });
}

const setPassword = async (env, salt, key) => [
  env.DB.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES ('salt', ?)").bind(salt),
  env.DB.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES ('pass', ?)").bind(await sha(key)),
  env.DB.prepare("DELETE FROM settings WHERE k = 'setup'"),
  env.DB.prepare('DELETE FROM sessions'),
  env.DB.prepare('DELETE FROM tries')
];

async function admin(name, req, env, body, now) {
  if (name === 'login' || name === 'setup') {
    // 同一个地方连续输错 8 次，停 15 分钟
    const who = await sha(req.headers.get('CF-Connecting-IP') || 'local');
    const tried = await env.DB.prepare('SELECT n, until FROM tries WHERE who = ?').bind(who).first();
    const n = tried && tried.until > now ? tried.n : 0;
    if (n >= 8) return json({ error: 'wait', minutes: Math.ceil((tried.until - now) / 60) }, 429);
    const s = await settings(env);
    const right = name === 'login' ? s.pass && same(s.pass, await sha(body.key)) : s.setup && same(s.setup, await sha(body.code));
    if (!right) {
      await env.DB.prepare('INSERT OR REPLACE INTO tries (who, n, until) VALUES (?, ?, ?)').bind(who, n + 1, now + 900).run();
      return json({ error: name === 'login' ? 'wrong' : 'code' }, 401);
    }
    if (name === 'login') return enter(env, now, [env.DB.prepare('DELETE FROM tries WHERE who = ?').bind(who)]);
    if (!isHex(body.salt, 32) || !isHex(body.key, 64)) return json({ error: 'format' }, 400);
    return enter(env, now, await setPassword(env, body.salt, body.key));
  }

  if (!await teacher(req, env, now)) return json({ error: 'login' }, 401);
  if (name === 'logout') {
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(await sha(readCookie(req, 'drama_teacher'))).run();
    return json({ ok: true }, 200, { 'Set-Cookie': teacherCookie('', 0) });
  }
  if (name === 'password') {
    const s = await settings(env);
    if (!s.pass || !same(s.pass, await sha(body.old))) return json({ error: 'wrong' }, 401);
    if (!isHex(body.salt, 32) || !isHex(body.key, 64)) return json({ error: 'format' }, 400);
    return enter(env, now, await setPassword(env, body.salt, body.key));     // 别的电脑上的登录一起失效
  }
  if (name === 'classes') {
    const classes = (Array.isArray(body.classes) ? body.classes : []).slice(0, 40).map(c => {
      const from = number(c?.from), to = number(c?.to);
      return { name: String(c?.name ?? '').trim().slice(0, 40), from: Math.min(from, to), to: Math.max(from, to) };
    });
    if (classes.some(c => !c.name || !c.from || c.to - c.from >= 500)) return json({ error: 'format' }, 400);
    await env.DB.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES ('classes', ?)").bind(JSON.stringify(classes)).run();
    return json({ classes });
  }
  if (name === 'clear') {
    const from = number(body.from), to = number(body.to);
    if (!from || to < from || to - from >= 500) return json({ error: 'format' }, 400);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM submissions WHERE student BETWEEN ? AND ?').bind(from, to),
      env.DB.prepare('DELETE FROM state WHERE student BETWEEN ? AND ?').bind(from, to),
      env.DB.prepare('UPDATE students SET epoch = epoch + 1, summary = NULL, first_at = 0, last_at = 0 WHERE id BETWEEN ? AND ?').bind(from, to)
    ]);
    return json({ ok: true });
  }
  return json({ error: 'not found' }, 404);
}

async function list(env, url) {
  const from = number(url.searchParams.get('from')) || 1, to = number(url.searchParams.get('to')) || MAX_ID;
  const [who, sent, set] = await env.DB.batch([
    env.DB.prepare('SELECT id, last_at, summary FROM students WHERE id BETWEEN ? AND ? AND first_at > 0 ORDER BY id LIMIT 1000').bind(from, to),
    env.DB.prepare('SELECT student, lesson, first_at, last_at, times, done FROM submissions WHERE student BETWEEN ? AND ? LIMIT 14000').bind(from, to),
    env.DB.prepare("SELECT v FROM settings WHERE k = 'classes'")
  ]);
  return json({
    now: seconds(),
    course: COURSE.map(c => [c.r, c.w, [...c.k].length]),
    letters: new Set(COURSE.map(c => c.k).join('')).size,
    classes: JSON.parse(set.results[0]?.v || '[]'),
    students: who.results.map(r => ({ id: r.id, last: r.last_at, ...(JSON.parse(r.summary || 'null') || { l: null, k: 0 }) })),
    sent: sent.results.map(r => [r.student, r.lesson, r.first_at, r.last_at, r.times, JSON.parse(r.done)])
  });
}
