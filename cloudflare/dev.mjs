// 在自己的电脑上试 Cloudflare 版（登录、提交、老师后台）。不联网，数据放在内存里，关掉就没了。
//   node cloudflare/dev.mjs            打开 http://127.0.0.1:8788/   老师后台 http://127.0.0.1:8788/admin/#setup=test
// tests/account-check.cjs 也用它。它模仿 Cloudflare Pages 的网址规则和 D1，不是 Cloudflare 本身。
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { DatabaseSync } from 'node:sqlite'; import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const TYPES = { html: 'text/html; charset=utf-8', js: 'application/javascript', css: 'text/css; charset=utf-8', json: 'application/json', webp: 'image/webp', png: 'image/png', mp3: 'audio/mpeg', mp4: 'video/mp4', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };

export async function start({ port = 8788, setup = 'test', quiet = false } = {}) {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'dorama-site-'));
  execFileSync(process.execPath, ['cloudflare/build.mjs'], { cwd: root, env: { ...process.env, OUT: site }, stdio: quiet ? 'ignore' : 'inherit' });
  globalThis.FixedLengthStream ??= class extends TransformStream { constructor() { super(); } };
  fs.copyFileSync(site + '/_worker.js', site + '/_worker.mjs');
  const worker = (await import(pathToFileURL(site + '/_worker.mjs').href)).default;
  const routes = JSON.parse(fs.readFileSync(site + '/_routes.json', 'utf8'));
  const rule = list => list.map(r => new RegExp('^' + r.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$'));
  const include = rule(routes.include), exclude = rule(routes.exclude);

  // D1
  const sql = new DatabaseSync(':memory:');
  sql.exec(fs.readFileSync(path.join(root, 'cloudflare/schema.sql'), 'utf8'));
  const sha = x => crypto.createHash('sha256').update(x).digest('hex');
  if (setup) sql.prepare("INSERT INTO settings (k, v) VALUES ('setup', ?)").run(sha(setup));
  let broken = false;                         // 测试用：假装数据库坏了
  const statement = (text, args = []) => ({
    bind: (...a) => statement(text, a),
    go() {
      if (broken) throw new Error('D1 is down (test)');
      const numbered = /\?\d/.test(text), q = sql.prepare(text);
      const use = numbered ? [Object.fromEntries(args.map((v, i) => ['?' + (i + 1), v]))] : args;
      if (/^\s*SELECT|RETURNING/i.test(text)) return { results: q.all(...use).map(r => ({ ...r })), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(q.run(...use).changes) } };
    },
    async all() { return this.go(); },
    async run() { return this.go(); },
    async first() { return this.go().results[0] ?? null; }
  });
  const DB = { prepare: text => statement(text), async batch(list) {
    sql.exec('BEGIN');
    try { const out = list.map(s => s.go()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; }
  } };

  // Pages 的静态文件：/x.html → /x，/dir → /dir/，找不到 → 404.html
  const files = new Map();
  const ASSETS = { async fetch(req) {
    const url = new URL(req.url), p = decodeURIComponent(url.pathname), file = x => { const f = path.join(site, x); return f.startsWith(site) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null; };
    const to = x => new Response(null, { status: 308, headers: { Location: x + url.search } });
    if (/\/index(\.html)?$/.test(p)) return to(p.replace(/index(\.html)?$/, ''));
    if (p.endsWith('.html') && file(p)) return to(p.slice(0, -5));
    let f = p.endsWith('/') ? file(p + 'index.html') : file(p) || file(p + '.html');
    if (/^\/_(worker|routes|redirects)/.test(p)) f = null;
    if (!f && file(p + '/index.html')) return to(p + '/');
    if (!f) return new Response(fs.readFileSync(site + '/404.html'), { status: 404, headers: { 'Content-Type': TYPES.html } });
    if (!files.has(f)) { const data = fs.readFileSync(f); files.set(f, [data, '"' + sha(data).slice(0, 32) + '"']); }
    const [body, etag] = files.get(f);
    const headers = { 'Content-Type': TYPES[path.extname(f).slice(1)] || 'application/octet-stream', ETag: etag, 'Cache-Control': 'public, max-age=0, must-revalidate' };
    return req.headers.get('If-None-Match') === etag ? new Response(null, { status: 304, headers }) : new Response(req.method === 'HEAD' ? null : body, { headers });
  } };
  const env = { ASSETS, DB }, hits = { worker: 0, total: 0 };

  const server = http.createServer(async (q, s) => {
    const url = `http://${q.headers.host}${q.url}`, chunks = [];
    for await (const c of q) chunks.push(c);
    const headers = new Headers(); for (const [k, v] of Object.entries(q.headers)) headers.set(k, String(v));
    const req = new Request(url, { method: q.method, headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}), redirect: 'manual' });
    const p = new URL(url).pathname, viaWorker = include.some(r => r.test(p)) && !exclude.some(r => r.test(p));
    hits.total++; if (viaWorker) hits.worker++;
    try {
      const r = viaWorker ? await worker.fetch(req, env, { waitUntil: x => { x.catch(() => {}); } }) : await ASSETS.fetch(req);
      s.writeHead(r.status, Object.fromEntries(r.headers));
      if (r.body) for await (const c of r.body) { if (!s.write(c)) await new Promise(done => { s.once('drain', done); s.once('close', done); }); if (s.destroyed) break; }
      s.end();
    } catch (e) { if (!s.headersSent) s.writeHead(599); s.end(String(e)); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  return { url: `http://127.0.0.1:${server.address().port}/`, sql, env, hits, breakDb: x => { broken = x; },
    close: () => { server.closeAllConnections?.(); server.close(); fs.rmSync(site, { recursive: true, force: true }); } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await start({ port: Number(process.argv[2]) || 8788 });
  console.log(`学生：${url}（番号和密码都填 1）\n老师：${url}admin/#setup=test（第一次打开时设密码）`);
}
