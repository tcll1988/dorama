// Cloudflare 的建站步骤：把仓库原样复制到 _site，再做 Cloudflare 需要的几件事。GitHub 上的文件不改。
// 在仓库的最上层执行：node cloudflare/build.mjs
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
const OUT = process.env.OUT || '_site', CHUNK = 2 ** 21, LIMIT = 25 * 2 ** 20;
const SITES = JSON.parse(process.env.SITES || '{}'), OLD = 'https://tcll1988.github.io/';
const skip = new Set(['.git', '.github', '.wrangler', 'node_modules', 'cloudflare', '_site', path.basename(OUT)]);
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync('.')) if (!skip.has(f)) fs.cpSync(f, path.join(OUT, f), { recursive: true });
const big = {}; let links = 0, count = 0, hop = false;
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
  const p = path.join(d, e.name);
  if (e.isDirectory()) { walk(p); continue; }
  count++;
  // 1 网站之间的互链指向这边的副本
  if (/\.(html|js)$/.test(e.name)) {
    const a = fs.readFileSync(p, 'utf8'); if (!a.includes(OLD)) continue;
    let b = a;
    for (const [r, u] of Object.entries(SITES)) b = b.replaceAll(new RegExp((OLD + r).replaceAll('.', '\\.') + '(?![\\w.-])', 'g'), u);
    b = b.replace(/(["'])https:\/\/tcll1988\.github\.io\/\1/g, (m, q) => { hop = true; return q + '/' + q; });
    if (b !== a) { fs.writeFileSync(p, b); links++; }
  }
  // 2 大的录音和视频切成小段，由 _worker.js 拼回；超过 25 MiB 的整文件放不上去，只留小段
  if (/\.(mp3|mp4)$/i.test(e.name)) {
    const size = fs.statSync(p).size; if (size <= CHUNK) continue;
    const id = Object.keys(big).length, buf = fs.readFileSync(p), dir = `${OUT}/_part/${id}`;
    fs.mkdirSync(dir, { recursive: true });
    for (let i = 0; i * CHUNK < size; i++) fs.writeFileSync(`${dir}/${i}.bin`, buf.subarray(i * CHUNK, (i + 1) * CHUNK));
    big['/' + path.relative(OUT, p).split(path.sep).join('/')] = [id, size];
    if (size > LIMIT) fs.rmSync(p);
  }
} };
walk(OUT);
if (hop) fs.writeFileSync(OUT + '/_redirects', Object.entries(SITES).map(([r, u]) => `/${r}/* ${u}/:splat 302\n`).join(''));
// 3 找不到的网址回答 404（Cloudflare 默认会显示首页）
if (!fs.existsSync(OUT + '/404.html')) fs.writeFileSync(OUT + '/404.html', '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>404</title><p>ページが見つかりません。</p><p><a href="/">トップへ</a></p></html>');

// 4 每课有几句、几个单词、写哪些字：服务器用它数「学了多少」
const box = { window: {} }; vm.createContext(box);
for (const f of ['course-data.js', 'kanji-write/data.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), box, { filename: f });
const { DRAMA_COURSE, DRAMA_KANJI } = box.window;
const total = (lesson, list, kind) => {
  list.forEach((x, i) => { if (x.id !== `drama-${lesson}-${kind}-${i + 1}`) throw new Error(`${x.id}：条目的 id 和 cloudflare/worker.js 里数数的方法对不上`); });
  return list.length;
};
const course = DRAMA_COURSE.map((l, i) => {
  if (l.id !== i + 1) throw new Error(`第 ${i + 1} 课的 id 是 ${l.id}`);
  return { r: total(l.id, l.reading, 'r'), w: total(l.id, l.words, 'w'), k: (DRAMA_KANJI.lessons[l.id] || []).join('') };
});

// 5 服务器程序，和「哪些文件不用登录也能读」。没列在 open 里的都要登录
fs.writeFileSync(OUT + '/_worker.js', fs.readFileSync('cloudflare/worker.js', 'utf8')
  .replace('/*BIG*/{}', () => JSON.stringify(big)).replace('/*COURSE*/[]', () => JSON.stringify(course)));
const open = ['/account/*', '/icons/*', '/media/home/*', '/manifest.webmanifest', '/*.css', '/app.js', '/config.js', '/motion.js',
  '/player-core.js', '/lesson-video.js', '/lesson-video-ui.js', '/lesson-video-resume.js', '/lesson11-trial.js', '/voice-recorder.js',
  '/kanji-write/*', '/game/js/*', '/hanzi-gacha/gacha.js', '/hanzi-gacha/capsule-machine.webp'];
fs.writeFileSync(OUT + '/_routes.json', JSON.stringify({ version: 1, include: ['/*'], exclude: open }));
console.log(`files ${count}, relinked ${links}, split ${Object.keys(big).length}, lessons ${course.length}`);
