// Loads the scripts index.html loads and checks the shipped course.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function loadPage(root) {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  if (/<script\b[^>]*type\s*=\s*["']module["']/i.test(html)) {
    throw new Error('index.html uses an ES module script');
  }
  const sources = [...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/gi)].map(match => match[1].split('?')[0]);
  if (sources.some(src => src.includes('grammar-audio.js'))) {
    throw new Error('index.html still loads a separate grammar audio table');
  }
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const src of sources) {
    const code = fs.readFileSync(path.join(root, src), 'utf8');
    if (/\brequire\s*\(/.test(code) || /\bmodule\.exports\b/.test(code)) {
      throw new Error(src + ' uses Node module or require');
    }
    vm.runInContext(code, sandbox, { filename: src });
  }
  if (!sandbox.DRAMA_COURSE || !sandbox.DRAMA || typeof sandbox.DRAMA.resolveHash !== 'function') {
    throw new Error('scripts did not install the course');
  }
  return { sandbox, sources };
}

function fileOk(root, rel) {
  if (typeof rel !== 'string' || rel === '' || rel.includes('..') || rel.startsWith('/') || rel.startsWith('\\') || /^[a-z][a-z0-9+.-]*:/i.test(rel) || path.isAbsolute(rel)) {
    return false;
  }
  const file = path.join(root, rel);
  return fs.existsSync(file) && fs.statSync(file).isFile() && fs.statSync(file).size > 0;
}

function check(root) {
  const failures = [];
  const note = message => failures.push(message);
  let loaded;
  try {
    loaded = loadPage(root);
  } catch (error) {
    return ['load failed: ' + error.message];
  }
  const { sandbox, sources } = loaded;
  const course = sandbox.DRAMA_COURSE;
  const api = sandbox.DRAMA;
  if (!Array.isArray(course) || course.length !== 14) note('expected 14 lessons');
  if (course[0] && course[0].reading[0].ch !== '你好！') note('lesson 1 first line is ' + (course[0] && course[0].reading[0].ch));
  if (JSON.stringify(api.tabs) !== JSON.stringify(['本文', '単語', '文法'])) note('tabs ' + JSON.stringify(api.tabs));
  // Removed pages redirect to the same lesson's 本文.
  for (const [hash, id] of [['#lesson/8/homework', 8], ['#lesson/3/homework/2', 3], ['#lesson/5/practice', 5], ['#lesson/6/practice/2', 6], ['#lesson/9/practice/3/4', 9], ['#lesson/2/pronunciation', 2]]) {
    const hit = api.resolveHash(hash);
    if (!hit || hit.id !== id || hit.view !== 'reading' || !hit.redirectedFrom) note('redirect ' + hash + ' ' + JSON.stringify(hit));
  }
  const words = api.resolveHash('#lesson/4/words');
  if (!words || words.id !== 4 || words.view !== 'words') note('words route ' + JSON.stringify(words));
  const grammarRoute = api.resolveHash('#lesson/4/grammar');
  if (grammarRoute.id !== 4 || grammarRoute.view !== 'grammar' || grammarRoute.redirectedFrom) note('grammar route');
  const app0 = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  for (const gone of ["'practice'", '練習する', 'この課の練習', 'start_drama_practice']) {
    if (app0.includes(gone)) note('app.js still contains ' + gone);
  }
  const html0 = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  if (html0.includes('grammar.css') || html0.includes('練習')) note('index.html still mentions grammar/practice');

  const inventory = JSON.parse(fs.readFileSync(path.join(__dirname, 'v4-inventory.json'), 'utf8'));
  let readings = 0, wordCount = 0, grammar = 0, exercises = 0;
  course.forEach((lesson, index) => {
    const want = inventory.lessons[index];
    readings += lesson.reading.length;
    wordCount += lesson.words.length;
    grammar += lesson.grammar.length;
    exercises += lesson.exercises.length;
    if (!want || want.id !== lesson.id) note('lesson order ' + lesson.id);
    if (want && JSON.stringify(lesson.reading.map(line => line.ch)) !== JSON.stringify(want.reading)) note('dialogue changed in lesson ' + lesson.id);
    if (want && JSON.stringify(lesson.words.map(word => word.ch)) !== JSON.stringify(want.words)) note('headwords changed in lesson ' + lesson.id);
    if (want && JSON.stringify(lesson.exercises.map(q => q.prompts || [])) !== JSON.stringify(want.prompts)) note('prompts changed in lesson ' + lesson.id);
    if (want && JSON.stringify(lesson.exercises.map(q => q.answer)) !== JSON.stringify(want.answers)) note('answers changed in lesson ' + lesson.id);
    lesson.grammar.forEach((section, sectionIndex) => {
      const expected = want && want.grammar[sectionIndex];
      if (expected && section.html.replace(/ data-audio="[^"]*"/g, '') !== expected.html) note('grammar text changed in lesson ' + lesson.id + ' section ' + sectionIndex);
      if (expected && section.title !== expected.title) note('grammar title changed in lesson ' + lesson.id);
    });
  });
  if (readings !== 64) note('readings ' + readings);
  if (wordCount !== 114) note('words ' + wordCount);
  if (grammar !== 25) note('grammar sections ' + grammar);
  if (exercises !== 464) note('exercises ' + exercises);

  const paths = api.playablePaths(course);
  if (paths.length !== 586 || new Set(paths).size !== 586) note('expected 586 unique playable audio paths');
  const bad = [...new Set(paths.filter(rel => !fileOk(root, rel)))];
  if (bad.length) note('missing audio ' + bad.slice(0, 8).join(', '));
  if (course[0] && !fileOk(root, api.audioEntry(course[0].reading[0]).audio)) note('lesson 1 first audio missing');

  const lesson14 = course.find(lesson => lesson.id === 14);
  const happyLine = lesson14 && lesson14.reading.find(line => line.ch.includes('天天开心'));
  const happyWord = lesson14 && lesson14.words.find(word => word.ch === '天天开心');
  // 2026-09-23 起本文・単語使用 textbook-audio 音频包，天天开心 也有录音了
  if (!happyLine || !happyLine.audio) note('天天开心 reading audio missing');
  if (!happyWord || !happyWord.audio) note('天天开心 word audio missing');
  const voices = sandbox.DRAMA_VOICE_DATA;
  if (!voices?.entries || !voices?.grammar) return [...failures, 'missing voice catalog'];
  let grammarItems = 0;
  for (const lesson of course) for (const kind of ['reading', 'words', 'grammar']) for (const item of api.itemsFor(lesson, kind)) {
    if (kind === 'grammar') {
      grammarItems++;
      if (!lesson.grammar[item.section - 1]) note('invalid grammar section ' + item.id);
    }
    const choices = voices.entries[item.id] || {};
    const expectedVoices = kind === 'reading'
      ? [item.speaker.includes('山本') ? 'female' : 'male'] : ['female', 'male'];
    if (JSON.stringify(Object.keys(choices).sort()) !== JSON.stringify(expectedVoices.sort())) note('voice choices ' + item.id);
    for (const voice of expectedVoices) {
      const entry = api.audioEntry(item, voice);
      if (!entry) { note('no voice alignment ' + item.id); continue; }
      if (!entry.audio.startsWith(`audio/${voice}/`)) note('wrong voice path ' + item.id);
      if (entry.words.map(w => w.text).join('') !== item.ch) note('alignment text ' + item.id);
      let previous = 0;
      for (const word of entry.words.filter(w => !w.punctuation)) {
        if (!(word.start >= previous - .001 && word.end > word.start && word.end <= entry.duration + .01)) note('bad alignment times ' + voice + ' ' + item.id);
        if (word.chars.some(c => !c.py || !c.ch)) note('missing ruby ' + item.id);
        previous = word.end;
      }
      if (fileOk(root, entry.audio)) {
        const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, entry.audio))).digest('hex');
        if (hash !== entry.sha256 || !hash.startsWith(entry.audioVersion)) note('audio hash ' + entry.audio);
      }
    }
  }
  if (grammarItems !== 147) note('grammar audio items ' + grammarItems);
  // 点读：每个词都有录音，剪出的录音文件和指纹一致，说明的文字和教材原文完全一样
  const tap = sandbox.DRAMA_TAP;
  if (!tap) note('missing tap-data.js');
  else {
    const files = new Set();
    for (const [key, sound] of Object.entries(tap.sounds)) {
      if (typeof sound === 'string') { if (!voices.entries[sound]) note('tap sound ' + key); continue; }
      for (const [voice, clip] of Object.entries(sound)) {
        if (!clip.audio.startsWith(`audio/tap/${voice}/`) || !fileOk(root, clip.audio)) { note('tap clip ' + key + ' ' + voice); continue; }
        files.add(clip.audio);
        const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, clip.audio))).digest('hex');
        if (!hash.startsWith(clip.audioVersion)) note('tap clip hash ' + clip.audio);
      }
    }
    if (files.size !== 197) note('tap clips ' + files.size);
    for (const lesson of course) {
      for (const kind of ['reading', 'grammar']) for (const item of api.itemsFor(lesson, kind)) for (const [voice, entry] of Object.entries(voices.entries[item.id])) {
        for (const word of entry.words.filter(w => !w.punctuation)) {
          const key = word.text + '|' + word.chars.map(c => c.py.toLowerCase()).join(' ');
          const choices = typeof tap.sounds[key] === 'string' ? voices.entries[tap.sounds[key]] : tap.sounds[key];
          if (!choices || !choices[voice]) note('no tap sound ' + voice + ' ' + item.id + ' ' + key);
        }
      }
      lesson.grammar.forEach((section, index) => {
        const strip = html => html.replace(/ data-audio="[^"]*"/g, '').replace(/<\/?span[^>]*>/g, '');
        if (strip(tap.explain[lesson.id + '-' + (index + 1)] || '') !== strip(section.html)) note('tap explanation text ' + lesson.id + '/' + (index + 1));
      });
    }
    for (const [id, points] of Object.entries(tap.points)) {
      const lesson = course[Number(id.split('-')[1]) - 1];
      if (!lesson.reading.some(line => line.id === id)) note('tap point line ' + id);
      for (const n of points) if (!lesson.grammar[n - 1] || !tap.pointNames[lesson.id + '-' + n]) note('tap point ' + id + ' ' + n);
    }
  }
  const guides = sandbox.DRAMA_GRAMMAR_GUIDE;
  for (const lesson of course) {
    if (!Array.isArray(guides?.[lesson.id]) || guides[lesson.id].length !== lesson.grammar.length) {
      note('missing grammar guides ' + lesson.id); continue;
    }
    guides[lesson.id].forEach((guide, index) => {
      const count = api.itemsFor(lesson, 'grammar').filter(item => item.section === index + 1).length;
      if (!guide.title || !guide.goal || !guide.tip || !guide.groups.length) note('incomplete grammar guide ' + lesson.id);
      if (guide.groups.some(group => !group.title || !Number.isInteger(group.count) || group.count < 1)) note('invalid grammar group ' + lesson.id);
      if (guide.groups.reduce((sum, group) => sum + group.count, 0) !== count) note('grammar group count ' + lesson.id + '/' + (index + 1));
    });
  }
  // 写汉字练习：每个字都有笔画、日本的字形和有录音的例词
  const kanji = sandbox.DRAMA_KANJI;
  if (!kanji) note('missing kanji-write/data.js');
  else {
    const strokes = {};
    for (const name of fs.readdirSync(path.join(root, 'kanji-write/strokes'))) {
      new Function('DRAMA_STROKES', fs.readFileSync(path.join(root, 'kanji-write/strokes', name), 'utf8'))(part => {
        for (const ch in part) strokes[ch] = { ...part[ch], file: name };
      });
    }
    for (const [ch, [kind, forms, file, , word]] of Object.entries(kanji.chars)) {
      const item = strokes[ch];
      if (!item || item.file !== String(file).padStart(2, '0') + '.js') { note('kanji strokes ' + ch); continue; }
      if (item.s.length !== item.m.length || item.j.map(form => form[0]).join('') !== forms) note('kanji shape ' + ch);
      if ((kind === 'f') === (forms === ch)) note('kanji kind ' + ch);
      if (word && !(api.wordSound(word[0], 'female') && word[0].split('|')[0].includes(ch))) note('kanji word ' + ch);
      if (!word && !course.some(l => l.words.some(w => w.ch.includes(ch)))) note('kanji without a word ' + ch);
    }
    for (const lesson of course) {
      const [text, grammar] = kanji.lessons[lesson.id] || ['', ''];
      const own = [...lesson.words, ...lesson.reading].map(item => item.ch).join('');
      const examples = api.itemsFor(lesson, 'grammar').map(item => item.ch).join('');
      if (!text || Object.keys(kanji.chars).some(ch => own.includes(ch) !== text.includes(ch))) note('kanji of lesson ' + lesson.id);
      if ([...grammar].some(ch => !examples.includes(ch))) note('grammar kanji of lesson ' + lesson.id);
    }
  }
  // 文法页的思维导图：每个语法点一张，图里的每一句正好对应一条录音
  const maps = sandbox.DRAMA_GRAMMAR_MAP;
  if (!maps || !sandbox.DoramaMap) note('missing grammar-map');
  else {
    const bare = text => text.replace(/[。，？！、（）() ]/g, '');
    const points = course.flatMap(lesson => lesson.grammar.map((_, index) => [lesson, index + 1]));
    if (Object.keys(maps).length !== points.length) note('grammar maps ' + Object.keys(maps).length);
    for (const [lesson, number] of points) {
      const point = lesson.id + '-' + number;
      const recorded = api.itemsFor(lesson, 'grammar').filter(item => item.section === number).map(item => bare(item.ch));
      const drawn = maps[point] ? sandbox.DoramaMap.texts(point) : [];
      if (drawn.sort().join() !== recorded.sort().join()) note('grammar map ' + point);
    }
  }
  // 每课的復習：10 题，要遮的词、错句、语序都和教材里的那一句对得上，都有录音
  const review = sandbox.DRAMA_REVIEW;
  if (!review || !sandbox.DoramaReview) note('missing review');
  else {
    const { cellsOf, textOf, locate, pair, keyOf } = sandbox.DoramaReview.check;
    const keys = new Set();
    for (const lesson of course) {
      const list = review[lesson.id] || [];
      const items = ['words', 'reading', 'grammar'].flatMap(view => api.itemsFor(lesson, view));
      if (list.length !== 10) note('review of lesson ' + lesson.id + ' has ' + list.length + ' questions');
      for (const q of list) {
        const key = keyOf(lesson.id, q);
        const wrong = message => note('review ' + key + ': ' + message);
        const words = [...(q.other || []), ...(q.bad || '').split('|').filter(w => w.includes('~')), ...(q.say || '').split('|').filter(w => w.includes('~')), ...(q.pick || []).flat()].map(pair);
        if (keys.has(key)) wrong('used twice');
        keys.add(key);
        for (const word of words) if (word.zh && [...word.zh].length !== word.py.split(' ').length) wrong('pinyin of ' + word.zh);
        if (q.type === 'mine') {
          if (q.pick.some((_, i) => !q.say.includes('{' + i + '}') || !q.jp.includes('{' + i + '}'))) wrong('{0} {1}');
          continue;
        }
        const item = items.find(one => one.id === 'drama-' + lesson.id + '-' + q.id);
        if (!item || !api.audioEntry(item)) { wrong('not in the textbook'); continue; }
        if (!q.jp && !item.jp) wrong('no Japanese');
        const cells = cellsOf(item.id);
        const text = textOf(cells);
        if (q.type === 'word' || q.type === 'gram') {
          if (text.split(q.hide).length !== 2 || !locate(cells, q.hide)) wrong(q.hide + ' must be in the sentence once');
          if (q.other.length !== 2 || new Set([q.hide, ...q.other.map(w => pair(w).zh)]).size !== 3) wrong('needs three different words');
        }
        if (q.type === 'fix') {
          const parts = q.bad.split('|');
          let from = 0;
          if (parts.filter(w => w.startsWith('*')).length !== 1) wrong('needs one *');
          for (const part of parts.filter(w => !w.startsWith('*'))) from = locate(cells, part, from)?.[1] ?? wrong(part + ' is not in the sentence') ?? from;
        }
        if (q.type === 'order' && q.parts.replace(/[|+]/g, '') !== text) wrong('parts are not the sentence');
        if (q.also?.some(one => [...one].sort().join('') !== [...text].sort().join(''))) wrong('also');
        if (['word', 'gram', 'fix', 'order'].includes(q.type) && !q.why) wrong('no explanation');
      }
    }
  }
  const config = sandbox.DRAMA_CONFIG;
  if (!config || !config.text || config.text.noAudio !== '教材音声なし') note('missing no-audio label in config.js');
  // 语速档位：来自 config.js，默认值必须在档位里
  if (!config || !Array.isArray(config.speeds) || config.speeds.length < 2) note('config.speeds needs at least two options');
  else {
    if (!config.speeds.some(s => s.value === config.defaultSpeed)) note('defaultSpeed is not one of speeds');
    if (config.speeds.some(s => !(s.value > 0 && s.value <= 2) || !s.label)) note('bad speed option ' + JSON.stringify(config.speeds));
    if (JSON.stringify(api.speeds) !== JSON.stringify(config.speeds.map(s => s.value))) note('app speeds ' + JSON.stringify(api.speeds));
  }
  // config.js 里每个 {占位符} 都要保留，否则页面会显示原样文字
  const placeholders = { lessonCount: ['total'], lessonName: ['n'], prevLesson: ['n'], nextLesson: ['n'], playLine: ['n', 'title'], nowSpeaking: ['word'], msgSpeed: ['speed'] };
  for (const [key, names] of Object.entries(placeholders)) {
    for (const name of names) if (!String(config && config.text[key]).includes('{' + name + '}')) note('config.text.' + key + ' lost {' + name + '}');
  }
  for (const view of ['reading', 'words', 'grammar']) if (!config || !config.text[view] || !config.text[view].count.includes('{n}')) note('config.text.' + view + '.count lost {n}');
  if (!sources.includes('voice-data.js') || sources.indexOf('voice-data.js') > sources.indexOf('app.js')) note('voice-data.js must load before app.js');
  if (!sources.includes('tap-data.js') || sources.indexOf('tap-data.js') > sources.indexOf('app.js')) note('tap-data.js must load before app.js');
  if (!sources.includes('config.js') || sources.indexOf('config.js') > sources.indexOf('app.js')) note('config.js must load before app.js');
  if (!sources.includes('voice-recorder.js') || sources.indexOf('voice-recorder.js') > sources.indexOf('lesson11-trial.js')) note('voice-recorder.js must load before lesson11-trial.js');
  if (!sources.includes('motion.js') || sources.indexOf('motion.js') > sources.indexOf('app.js')) note('motion.js must load before app.js');
  if (!sources.includes('kanji-write/kanji-write.js') || sources.indexOf('kanji-write/kanji-write.js') > sources.indexOf('app.js')) note('kanji-write.js must load before app.js');
  if (!sources.includes('grammar-map/grammar-map.js') || sources.indexOf('grammar-map/grammar-map.js') > sources.indexOf('app.js')) note('grammar-map.js must load before app.js');
  if (!sources.includes('review/review.js') || sources.indexOf('review/review.js') > sources.indexOf('app.js')) note('review.js must load before app.js');
  // 使い方動画：视频文件都在，章节按时间排好，写了声音的名字；Cloudflare 的副本只收 25 MiB 以内的文件
  const guide = sandbox.GuideVideo && sandbox.GuideVideo.VIDEO;
  if (!guide || sources.indexOf('guide-video/guide-video.js') > sources.indexOf('app.js')) note('guide-video.js must load before app.js');
  else {
    for (const url of [guide.src, guide.poster]) if (!fs.existsSync(path.join(root, url.split('?')[0]))) note('missing ' + url);
    const size = fs.statSync(path.join(root, guide.src.split('?')[0])).size;
    if (size >= 25 * 1024 * 1024) note('guide video is ' + size + ' bytes');
    if (guide.chapters[0][0] !== 0 || guide.chapters.some(([t], i, all) => i && t <= all[i - 1][0])) note('guide video chapters');
    if (!guide.credit.length || guide.credit.some(name => !name.startsWith('VOICEVOX:'))) note('guide video credit');
  }
  if (!sources.includes('course-data.js') || !sources.includes('app.js')) note('page scripts ' + sources.join(','));
  return failures;
}

function main() {
  const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
  const failures = check(root);
  if (failures.length) {
    failures.forEach(message => console.log('FAIL ' + message));
    console.log('FAIL ' + failures.length);
    process.exit(1);
  }
  console.log('PASS ' + root);
}

module.exports = { loadPage, check };

if (require.main === module) main();
