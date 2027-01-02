/*
 * ================================================================
 *  app.js — 页面程序（一般不需要改）
 * ================================================================
 *  读取配置和数据文件，生成页面：
 *    config.js            页面文字、语速、配色   ← 平时改这个
 *    course-data.js       课文和单词（由 tools/build-course.py 生成）
 *    reading-alignment.js 逐字高亮用的时间数据
 *    voice-data.js        当前男女声路径、时间戳和语法朗读条目
 *    grammar-guide.js     面向初学者的语法提示与例句分组
 *    tap-data.js          点读：每个词的录音、文法例句的分词、本文里的文法标记
 *  motion.js 是三个动效，kanji-write/ 是写汉字练习，grammar-map/ 是文法页的思维导图，
 *  review/ 是每课的「復習」标签；没有它们时页面照样能用。
 *
 *  本文件分为 7 段，按顺序阅读即可：
 *    1. 工具函数          2. 设置的保存与读取     3. 网址（路由）
 *    4. 页面模板（HTML）   5. 画面渲染             6. 音频播放（6b 点读）
 *    7. 按钮事件与启动
 *
 *  不使用任何外部库；直接双击 index.html 或放到网站上都能运行。
 * ================================================================
 */
(() => {
  'use strict';

  const course = window.DRAMA_COURSE;
  const config = window.DRAMA_CONFIG;
  const T = config.text;
  const voiceData = window.DRAMA_VOICE_DATA;
  const grammarGuide = window.DRAMA_GRAMMAR_GUIDE;
  const tap = window.DRAMA_TAP || { words: {}, sounds: {}, points: {}, pointNames: {}, explain: {}, say: {} };
  const VIEWS = ['reading', 'words', 'grammar'];
  const PAGES = window.DoramaReview ? [...VIEWS, 'review'] : VIEWS;   // 标签：复习（review/）不在 config.js 里
  const STORAGE_KEY = 'drama-preferences';
  const PROGRESS_KEY = 'drama-progress-v1';


  // 文法例句的录音时间是逐字的：按 tap-data.js 的分词合成一个个词，点读和高亮都以词为单位。
  for (const [id, cut] of Object.entries(tap.words)) {
    for (const entry of Object.values(voiceData.entries[id] || {})) {
      const chars = entry.words.filter(w => !w.punctuation);
      if (chars.map(w => w.text).join('') !== cut.join('')) continue;
      const grouped = [];
      let n = 0;
      let left = 0;
      for (const w of entry.words) {
        if (w.punctuation) { grouped.push(w); continue; }
        if (left === 0) {
          left = cut[n++].length;
          grouped.push({ text: '', chars: [], start: w.start, end: w.end });
        }
        const word = grouped[grouped.length - 1];
        word.text += w.text;
        word.chars.push(...w.chars);
        word.end = w.end;
        left -= w.text.length;
      }
      entry.words = grouped;
    }
  }


  /* ============================================================
   * 1. 工具函数
   * ============================================================ */

  const $  = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  // 把文字放进 HTML 前先转义，防止特殊符号破坏页面
  const escape = value => String(value ?? '').replace(/[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const pad = n => String(n).padStart(2, '0');

  // 把 config.js 里的 {n}、{title} 等占位符换成实际内容
  const fill = (template, values = {}) =>
    String(template).replace(/\{(\w+)\}/g, (all, key) => (key in values ? values[key] : all));

  // 线条图标（SVG 路径）
  const ICONS = {
    book:   'M3 4h6a4 4 0 0 1 3 1 4 4 0 0 1 3-1h6v15h-6a4 4 0 0 0-3 1 4 4 0 0 0-3-1H3V4Zm9 1v15',
    words:  'M4 4h16v16H4zM8 9h8M8 13h5M8 17h3',
    game:   'M6 9h12a4 4 0 0 1 3.8 5.2l-1.1 3.4a2.5 2.5 0 0 1-4.2.9L14.5 16h-5l-2 2.5a2.5 2.5 0 0 1-4.2-.9L2.2 14.2A4 4 0 0 1 6 9Zm2 2v3m-1.5-1.5h3m6.5-.5h.01m2 2h.01',
    arrow:  'M4 12h15m-6-6 6 6-6 6',
    play:   'm8 5 11 7-11 7V5Z',
    pause:  'M8 5v14M16 5v14',
    sound:  'M11 5 6 9H3v6h3l5 4V5Zm4 3a7 7 0 0 1 0 8m3-11a11 11 0 0 1 0 14',
    repeat: 'M4 9a8 8 0 0 1 13-4l3 3m0-5v5h-5M20 15a8 8 0 0 1-13 4l-3-3m0 5v-5h5',
    close:  'm6 6 12 12M6 18 18 6',
    bulb:   'M8 16a7 7 0 1 1 8 0v3H8v-3Zm1 6h6'
  };
  const TAB_ICONS = { reading: 'book', words: 'words', grammar: 'bulb', review: 'repeat', game: 'game' };
  const tabName = page => page === 'review' ? window.DoramaReview.tab : T.tabs[page];
  const icon = name =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name] || ICONS.book}"/></svg>`;

  const speedLabel = value => (config.speeds.find(s => s.value === value) || { label: value + '×' }).label;
  const repeatOptions = config.repeats || [
    { value: 1, label: '1回' },
    { value: 3, label: '3回' },
    { value: 5, label: '5回' },
    { value: 0, label: '∞' }
  ];
  const pauseOptions = config.pauses || [
    { value: false, label: 'なし' },
    { value: true,  label: 'あり' }
  ];
  const repeatLabel = value => (repeatOptions.find(r => r.value === value) || repeatOptions[0]).label;


  /* ============================================================
   * 1b. 声調・発音ヘルパー（零基础初学者向けの声調折れ線と日本語発音ヒント）
   * ============================================================ */

  const TONE_META = {
    1: { num: '1声', name: '高く平ら', desc: '高い音をまっすぐキープ', svg: '<path d="M4 7 L36 7" stroke="#2456a6" stroke-width="3" stroke-linecap="round"/>' },
    2: { num: '2声', name: '下から上げる', desc: '「えっ？」と聞き返すように上げる', svg: '<path d="M4 21 L36 7" stroke="#18744e" stroke-width="3" stroke-linecap="round"/>' },
    3: { num: '3声', name: '低く抑える', desc: '低い音に落として少し上げる', svg: '<path d="M4 13 L18 23 L36 11" stroke="#b66900" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' },
    4: { num: '4声', name: '上から下げる', desc: '上から一気に強く振り下ろす', svg: '<path d="M4 6 L36 23" stroke="#c93b2b" stroke-width="3" stroke-linecap="round"/>' },
    0: { num: '軽声', name: '軽く添える', desc: '力を抜いて短く軽く置く', svg: '<circle cx="20" cy="15" r="3.5" fill="#647087"/>' }
  };

  function detectTone(py) {
    const s = String(py || '');
    if (/[āēīōūǖĀĒĪŌŪǕ]/.test(s)) return 1;
    if (/[áéíóúǘÁÉÍÓÚǗ]/.test(s)) return 2;
    if (/[ǎěǐǒǔǚǍĚǏǑǓǙ]/.test(s)) return 3;
    if (/[àèìòùǜÀÈÌÒÙǛ]/.test(s)) return 4;
    return 0;
  }

  function toneSvg(tone) {
    const meta = TONE_META[tone] || TONE_META[0];
    return `<svg class="tone-curve tone-${tone}" viewBox="0 0 40 28" aria-hidden="true">
      <line x1="2" y1="6" x2="38" y2="6" stroke="#e3e8f0" stroke-width="1" stroke-dasharray="2 2"/>
      <line x1="2" y1="22" x2="38" y2="22" stroke="#e3e8f0" stroke-width="1" stroke-dasharray="2 2"/>
      ${meta.svg}
    </svg>`;
  }

  // 解析单句中的音节与日本人初学者常见发音难点
  function analyzePronunciation(line) {
    const entry = audioEntry(line);
    const chars = [];
    if (entry && Array.isArray(entry.words)) {
      entry.words.forEach(w => {
        if (!w.punctuation && Array.isArray(w.chars)) {
          w.chars.forEach(c => chars.push({ ch: c.ch, py: c.py, tone: detectTone(c.py) }));
        }
      });
    } else if (line.ch) {
      const pys = String(line.py || '').trim().split(/\s+/).filter(Boolean);
      [...line.ch].filter(c => !/[，。！？、；：“”‘’（）…—\s]/.test(c)).forEach((ch, idx) => {
        const py = pys[idx] || '';
        chars.push({ ch, py, tone: detectTone(py) });
      });
    }

    const tips = [];
    const seen = new Set();
    const addTip = (key, title, body) => {
      if (!seen.has(key)) { seen.add(key); tips.push({ title, body }); }
    };

    // 检查 3声 + 3声 变调
    for (let i = 0; i < chars.length - 1; i++) {
      if (chars[i].tone === 3 && chars[i + 1].tone === 3) {
        addTip('sandhi3', `3声＋3声の連続（${chars[i].ch}${chars[i + 1].ch}）`,
          `「${chars[i].ch}（${chars[i].py}）」の後ろに同じ3声が続くため、前の「${chars[i].ch}」は第2声（↗ 下から上げる）のように発音すると自然につながります。`);
      }
    }

    for (let i = 0; i < chars.length; i++) {
      const { ch, py, tone } = chars[i];
      const low = String(py || '').toLowerCase();
      const plain = low.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

      if ((ch === '不' || ch === '一') && chars[i + 1]?.tone === 4) {
        addTip('bu-yi-4', `「${ch}」の声調変化（後ろが4声）`,
          `後ろに強く下げる第4声（${chars[i + 1].ch}）が来るため、「${ch}」は下から上げる第2声（↗）で読みます。`);
      }
      if (/^(zh|ch|sh|r)/.test(plain)) {
        addTip('retroflex', `そり舌音 zh / ch / sh / r（${ch}：${py}）`,
          `舌先を少し後ろ（上あごのくぼみあたり）に浮かせて発音します。日本語の「ジ・チ・シ・リ」より奥で響かせるのがコツです。`);
      }
      if (/^(j|q|x)/.test(plain)) {
        addTip('jqx', `舌面音 j / q / x（${ch}：${py}）`,
          `舌先を「下の歯の裏」に軽くつけたまま、口を横に引いて発音します（${plain.startsWith('q') ? 'q は息を強く吐き出します' : '舌先を上に浮かさないのがポイントです'}）。`);
      }
      if (/^(p|t|k|c|ch|q)/.test(plain)) {
        addTip('aspirated', `息を強く出す音（有気音）（${ch}：${py}）`,
          `口の前にティッシュをかざすと揺れるくらい、「息」を強く吐き出しながら発音します。`);
      }
      if (/[üǖǘǚǜ]/.test(low) || /^(yu|ju|qu|xu)/.test(plain)) {
        addTip('umlaut', `口を丸める「ü」の音（${ch}：${py}）`,
          `唇を「ウ」の形に丸く突き出したまま動かさずに、「イ」と声を出します。`);
      }
      if (/^(h|g|k|zh|ch|sh|r|l|d|t|n|m|z|c|s)?e$/.test(plain) && tone !== 0 && ch !== '耶') {
        addTip('vowel-e', `母音「e」の発音（${ch}：${py}）`,
          `日本語の「エ」ではなく、口をあまり横に開けずに、喉の奥で「ウ」と「オ」の間の音を出すときれいに聞こえます。`);
      }
      if (/r$/.test(plain) && plain.length > 2) {
        addTip('erhua', `儿化音（-r）（${ch}：${py}）`,
          `音の最後に舌先をくるっと上あごの方へ巻き上げて添えます（英語の r に似た響きです）。`);
      }
    }

    if (!tips.length) {
      addTip('general-tone', '声調（音の高低）のコツ',
        '日本語よりも音の高低差をはっきりつけましょう。特に第1声（高くキープ）と第4声（上から一気に下げる）を意識すると中国語らしく響きます。');
    }

    return { chars, tips };
  }

  function pronPanelHtml(line, index) {
    const { chars, tips } = analyzePronunciation(line);
    const charBoxes = chars.map(c => {
      const meta = TONE_META[c.tone] || TONE_META[0];
      return `<div class="tone-box">
        <span class="tone-char" lang="zh-Hans">${escape(c.ch)}</span>
        <span class="tone-py" lang="zh-Latn">${escape(c.py)}</span>
        ${toneSvg(c.tone)}
        <span class="tone-tag tone-tag-${c.tone}">${escape(meta.num)}</span>
      </div>`;
    }).join('');
    const tipItems = tips.map(t => `<li><b>${escape(t.title)}</b><span>${escape(t.body)}</span></li>`).join('');
    return `
      <div class="pron-panel" id="pron-panel-${index}" hidden>
        <div class="pron-panel-head">
          <span>${escape(T.toneBarLabel || '声調の高低ライン')}</span>
          <button type="button" class="pron-more-link" data-action="pron-guide">${escape(T.pronGuideBtn)} →</button>
        </div>
        <div class="tone-strip">${charBoxes}</div>
        <ul class="pron-tips-list">${tipItems}</ul>
      </div>`;
  }

  function pronDialogHtml() {
    const toneCards = [1, 2, 3, 4, 0].map(t => {
      const m = TONE_META[t];
      const ex = t === 1 ? '高 (gāo) / 妈 (mā)' : t === 2 ? '忙 (máng) / 茶 (chá)' : t === 3 ? '你 (nǐ) / 好 (hǎo)' : t === 4 ? '是 (shì) / 去 (qù)' : '吗 (ma) / 呢 (ne)';
      return `<div class="guide-tone-card">
        <div class="guide-tone-top">
          <span class="tone-tag tone-tag-${t}">${escape(m.num)}</span>
          <b>${escape(m.name)}</b>
        </div>
        ${toneSvg(t)}
        <p>${escape(m.desc)}</p>
        <small lang="zh-Hans">例：${escape(ex)}</small>
      </div>`;
    }).join('');

    return `
      <div class="dialog-head">
        <h2 id="pron-title">${escape(T.pronGuideTitle || 'はじめての発音・声調ガイド')}</h2>
        <button type="button" class="icon-button" data-action="pron-close" aria-label="${escape(T.closeDialog)}">${icon('close')}</button>
      </div>
      <p class="pron-dialog-intro">中国語は「音の高低（4つの声調）」と「息の出し方・舌の位置」をつかむと、1年生・初学者でも自信を持って声に出せるようになります。</p>
      <h3 class="pron-subhead">1. 4つの声調と軽声（音の高低イメージ）</h3>
      <div class="guide-tone-grid">${toneCards}</div>
      <h3 class="pron-subhead">2. 日本人が最初に迷いやすい6つのポイント</h3>
      <ul class="guide-sound-list">
        <li><b>3声＋3声の連続（例：你好 nǐ hǎo）</b><p>3声が2つ続くとき、前の3声は「第2声（↗ 下から上げる）」のように「ニー↗・ハオ↘」と読むとスムーズに発音できます。</p></li>
        <li><b>zh / ch / sh / r（そり舌音：是 shì・吃 chī・日本 Rìběn）</b><p>舌先を少し後ろ（上あごの奥のくぼみ）に浮かせて「ヂ・チ・シ・リ」と出します。</p></li>
        <li><b>j / q / x（舌面音：去 qù・谢谢 xièxie・好き xǐhuan）</b><p>舌先を「下の歯の裏」につけて、口を横に引いて発音します。</p></li>
        <li><b>息を強く出す有気音（p / t / k / c / ch / q）</b><p>「他 tā」「看 kàn」「去 qù」などは、口の前でティッシュが揺れるくらい強く息を吐き出します。</p></li>
        <li><b>ü（yu / ju / qu / xu：去 qù・留学 liúxué）</b><p>口を「ウ」のように丸く突き出したまま動かさず、「イ」と声を出します。</p></li>
        <li><b>単母音「e」（喝 hē・和 hé・个 gè）</b><p>日本語の「エ」ではなく、口をあまり開けずに喉の奥で「ウ」と「オ」の間の音を出します。</p></li>
      </ul>
      <p class="local-note">各文の「💡 発音のコツ」ボタンを押すと、その文の1字ずつの声調折れ線と発音ポイントが表示されます。</p>
      <button type="button" class="primary" data-action="pron-close">${escape(T.helpClose)}</button>`;
  }


  /* ============================================================
   * 2. 设置与学习进度的保存与读取
   *    保存在浏览器的 localStorage 里；无法保存时照常使用。
   * ============================================================ */

  const prefs = {
    py: true,
    jp: true,
    speed: config.defaultSpeed,
    voice: 'female',
    repeat: config.defaultRepeat ?? 1,
    pause: config.defaultPause ?? false
  };
  const progress = { lastLesson: 0, lastView: 'reading', counts: {} };
  let canSave = true;

  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        for (const key of ['py', 'jp', 'pause']) {
          if (typeof saved[key] === 'boolean') prefs[key] = saved[key];
        }
        if (config.speeds.some(s => s.value === saved.speed)) prefs.speed = saved.speed;
        if (['male', 'female'].includes(saved.voice)) prefs.voice = saved.voice;
        if (repeatOptions.some(r => r.value === saved.repeat)) prefs.repeat = saved.repeat;
      }
      const savedProg = JSON.parse(localStorage.getItem(PROGRESS_KEY) || 'null');
      if (savedProg && typeof savedProg === 'object') {
        if (Number.isInteger(savedProg.lastLesson) && savedProg.lastLesson >= 1 && savedProg.lastLesson <= course.length) {
          progress.lastLesson = savedProg.lastLesson;
        }
        if (PAGES.includes(savedProg.lastView)) progress.lastView = savedProg.lastView;
        if (savedProg.counts && typeof savedProg.counts === 'object') progress.counts = { ...savedProg.counts };
      }
    } catch {
      canSave = false;
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      if (canSave) notify(T.msgCannotSave);
      canSave = false;
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
    } catch {
      /* localStorage が使えない環境ではメモリ上のみ保持 */
    }
  }

  function lessonStats(targetLesson) {
    const items = [...(targetLesson.reading || []), ...(targetLesson.words || [])];
    const total = items.length;
    const done = items.filter(item => (progress.counts[item.id] || 0) > 0).length;
    const mastered = items.filter(item => (progress.counts[item.id] || 0) >= 3).length;
    return { done, total, mastered };
  }

  function viewStats(targetLesson, targetView) {
    const items = itemsFor(targetLesson, targetView);
    const total = items.length;
    const done = items.filter(item => (progress.counts[item.id] || 0) > 0).length;
    return { done, total };
  }

  function recordListen(item) {
    if (!item?.id) return;
    progress.counts[item.id] = (progress.counts[item.id] || 0) + 1;
    saveProgress();
    updateProgressUI(item.id);
  }

  // 「前回の続き」：最后打开的课和标签页（只看视频、没点录音时也会记住）
  function recordVisit() {
    if (progress.lastLesson === lesson.id && progress.lastView === view) return;
    progress.lastLesson = lesson.id;
    progress.lastView = view;
    saveProgress();
  }

  function listenBadgeHtml(item) {
    const count = progress.counts[item?.id] || 0;
    const cls = count >= 3 ? 'is-mastered' : count > 0 ? 'is-listened' : 'is-empty';
    const text = count > 0 ? (count >= 3 ? '★ ' : '♪ ') + fill(T.timesListened || '{n}回', { n: count }) : '';
    return `<span class="listen-badge ${cls}" data-listen-id="${escape(item?.id || '')}">${escape(text)}</span>`;
  }

  function updateProgressUI(itemId) {
    if (itemId) {
      const count = progress.counts[itemId] || 0;
      $$(`[data-listen-id="${itemId}"]`).forEach(badge => {
        badge.className = `listen-badge ${count >= 3 ? 'is-mastered' : count > 0 ? 'is-listened' : 'is-empty'}`;
        badge.textContent = count > 0 ? (count >= 3 ? '★ ' : '♪ ') + fill(T.timesListened || '{n}回', { n: count }) : '';
      });
    }
    const summaryEl = $('#view-progress-summary');
    if (summaryEl && lesson) {
      const vs = viewStats(lesson, view);
      summaryEl.textContent = vs.done > 0 ? ' · ' + fill(T.listenedCount || '聞いた数 {done}/{total}', vs) : '';
    }
    $('#sidebar').innerHTML = sidebarHtml();
  }


  /* ============================================================
   * 3. 网址（路由）
   *    （空）或 #home      → レッスン一覧（前回の続き・14課）
   *    #lesson/3/reading → 第3课 本文      #lesson/3/words → 第3课 単語
   *    #lesson/3/grammar → 第3课 文法      #lesson/3/review → 第3课 復習
   *    #lesson/3/grammar/2/1 → 第3课 文法的第2点（从本文第1句点过来的，页面上有返回的链接）
   *    #lesson/3/reading/1   → 回到第3课 本文的第1句
   *    已删除的页面（教材・発音、練習、発音・声調）的旧链接
   *    会跳到同一课的本文页。
   * ============================================================ */

  const url = (id, view = 'reading') => `#lesson/${id}/${view}`;

  function resolveHash(hash) {
    const value = String(hash || '');
    if (['', '#', '#home'].includes(value)) return { id: 0, view: 'home' };
    const removed = value.match(/^#lesson\/(\d+)\/(homework|practice|pronunciation)(?:\/.*)?$/);
    if (removed) return { id: Number(removed[1]), view: 'reading', redirectedFrom: removed[2] };
    const parts = value.match(/^#lesson\/(\d+)\/(reading|words|grammar|review)(?:\/.*)?$/);
    if (!parts) return { id: 1, view: 'reading' };
    if (parts[2] === 'review') return { id: Number(parts[1]), view: PAGES.includes('review') ? 'review' : 'reading' };
    const extra = value.split('/').slice(3).map(Number).filter(n => Number.isInteger(n) && n > 0);
    return parts[2] === 'grammar' ? { id: Number(parts[1]), view: 'grammar', section: extra[0], from: extra[1] }
      : { id: Number(parts[1]), view: parts[2], line: extra[0] };
  }

  function itemsFor(currentLesson, currentView) {
    return currentView === 'grammar'
      ? voiceData.grammar[currentLesson.id] || []
      : currentLesson[currentView] || [];
  }

  function audioEntry(item, voice = prefs.voice) {
    const choices = voiceData.entries[item?.id];
    return choices?.[voice] || (choices ? Object.values(choices)[0] : null);
  }

  // 包含单词和语法的两种声音，以及会话中每个角色的声音。
  function playablePaths(lessons) {
    const paths = [];
    for (const lesson of lessons) {
      for (const view of VIEWS) {
        for (const line of itemsFor(lesson, view)) {
          for (const entry of Object.values(voiceData.entries[line.id] || {})) paths.push(entry.audio);
        }
      }
    }
    return paths;
  }


  /* ============================================================
   * 4. 页面模板 —— 每个函数返回一段 HTML
   * ============================================================ */

  let lesson;   // 当前课（一覧页面时为 null）
  let view;     // 当前页面：'home'、'reading'、'words' 或 'grammar'
  let jump = {};  // 从本文跳到文法的哪一点、从第几句来的（见第3段「网址」）

  // 每课学到哪里的小标签（左栏和一覧共用）
  function progressBadgeHtml(l) {
    const st = lessonStats(l);
    if (st.total > 0 && st.done >= st.total) {
      return `<span class="lesson-prog is-done">${st.mastered >= st.total ? '★ ' : '✓ '}${escape(T.doneBadge)}</span>`;
    }
    return st.done > 0 ? `<span class="lesson-prog is-partial">${st.done}/${st.total}</span>` : '';
  }

  // レッスン一覧（打开网站时的第一页）
  const thumb = id => `media/home/${pad(id)}.webp`;
  function homeHtml() {
    const last = course.find(l => l.id === progress.lastLesson);
    const resume = last ? `
      <a class="home-resume" href="${url(last.id, progress.lastView)}">
        <img src="${thumb(last.id)}" alt="" width="320" height="180">
        <span class="home-resume-text">
          <small>${escape(T.resumeLabel)}</small>
          <b>${escape(fill(T.lessonName, { n: last.id }))} <span lang="zh-Hans">${escape(last.title)}</span></b>
          <span>${escape(tabName(progress.lastView))} · ${escape(fill(T.listenedCount, lessonStats(last)))}</span>
        </span>
        <span class="home-resume-go">${icon('arrow')}</span>
      </a>` : '';
    return `
      <section class="home">
        <h1>${escape(T.siteTitle)}</h1>
        ${resume}
        ${window.DoramaReview?.homeHtml() ?? ''}${window.GuideVideo?.entryHtml() ?? ''}<h2>${escape(T.lessonList)}<small>${escape(fill(T.lessonCount, { total: course.length }))}</small></h2>
        <nav class="home-list" aria-label="${escape(T.lessonList)}">${course.map(l => `
          <a class="home-lesson" href="${url(l.id)}">
            <img src="${thumb(l.id)}" alt="" width="320" height="180" loading="lazy" decoding="async">
            <span>
              <small>${escape(fill(T.lessonName, { n: l.id }))}</small>
              <b lang="zh-Hans">${escape(l.title)}</b>
              <span class="home-jp">${escape(l.japanese)}</span>
            </span>
            ${progressBadgeHtml(l)}
          </a>`).join('')}
        </nav>
      </section>`;
  }

  // 左侧课程列表（只在电脑宽度显示；手机・平板用「‹ 一覧」回到レッスン一覧）
  function sidebarHtml() {
    const links = course.map(l => `
      <a class="lesson-link ${l.id === lesson?.id ? 'active' : ''}" href="${url(l.id)}" ${l.id === lesson?.id ? 'aria-current="page"' : ''}>
        <span class="lesson-number">${pad(l.id)}</span>
        <span class="lesson-info">
          <span class="lesson-name" lang="zh-Hans">${escape(l.title)}</span>
          <span class="lesson-jp">${escape(l.japanese)}</span>
        </span>
        ${progressBadgeHtml(l)}
      </a>`).join('');
    return `
      <a class="brand" href="#home">
        <span class="brand-mark" lang="zh-Hans">${escape(T.brandMark)}</span>
        <span>
          <span class="brand-name">${escape(T.brandName)}</span>
          <span class="brand-sub">${escape(T.siteTitle)}</span>
        </span>
      </a>
      <div class="course-label"><span>${escape(T.lessonList)}</span><span>${escape(fill(T.lessonCount, { total: course.length }))}</span></div>
      <nav class="lesson-nav" aria-label="${escape(T.lessonList)}">${links}</nav>
      <div class="sidebar-bottom"><b aria-hidden="true">●</b> ${escape(T.sidebarNote)}</div>`;
  }

  // 顶栏
  function topbarHtml() {
    return `
      <a class="back-home" href="#home" aria-label="${escape(T.backHomeLabel)}"><span aria-hidden="true">‹</span>${escape(T.backHome)}</a>
      <div class="crumb"><a class="crumb-site" href="#home">${escape(T.siteTitle)}</a><span class="crumb-sep" aria-hidden="true">/</span><span id="crumb-lesson"></span></div>
      <div class="topbar-actions">
        <button type="button" class="pron-guide-button" data-action="pron-guide" aria-label="${escape(T.pronGuideBtn || '発音・声調のコツ')}">
          <span class="pron-guide-icon" aria-hidden="true">♪</span><span class="pron-guide-label">${escape(T.pronGuideBtn || '発音・声調のコツ')}</span>
        </button>
        <button class="help-button" data-action="help" aria-label="${escape(T.help)}"><span class="help-mark" aria-hidden="true">?</span><span class="help-label">${escape(T.help)}</span></button>
      </div>`;
  }

  // 课标题
  function headingHtml() {
    return `
      <section class="lesson-heading">
        <div>
          <div class="eyebrow">LESSON ${pad(lesson.id)}<span class="tag">${escape(T.levelTag)}</span></div>
          <div class="title-line">
            <h1 lang="zh-Hans">${escape(lesson.title)}</h1>
            <span class="title-jp">${escape(lesson.japanese)}</span>
          </div>
          <p class="lesson-caption">${escape(T.caption)}</p>
        </div>
        <div class="lesson-index" aria-hidden="true">${pad(lesson.id)}<span> / ${course.length}</span></div>
      </section>`;
  }

  // 标签栏（本文 / 単語 / 文法 / 復習）
  function tabsHtml() {
    const tabs = PAGES.map(v => `
      <a class="tab ${v === view ? 'active' : ''}" href="${url(lesson.id, v)}" ${v === view ? 'aria-current="page"' : ''}>
        ${icon(TAB_ICONS[v])}${escape(tabName(v))}<small>${v === 'grammar' ? lesson.grammar.length
          : v === 'review' ? window.DoramaReview.count(lesson.id) : itemsFor(lesson, v).length}</small>
      </a>`).join('');
    return `<div class="lesson-actions"><nav class="tabs" aria-label="学習メニュー">${tabs}</nav></div>`;
  }

  // 单词页最后：用这一课的单词玩游戏
  function gamesHtml() {
    return `
      <section class="lesson-games">
        <h3>${escape(T.gamesTitle)}</h3>
        <nav aria-label="${escape(T.gamesTitle)}">
          <a class="tab-game" href="${escape(gameUrl('game'))}">${icon('game')}${escape(T.tabs.game)}</a>
          <a class="tab-game tab-gacha" href="${escape(gameUrl('hanzi-gacha'))}">${escape(T.tabs.gacha)}</a>
        </nav>
      </section>`;
  }

  function gameUrl(directory) {
    const query = new URLSearchParams({ lesson: lesson.id, voice: prefs.voice });
    if (directory === 'hanzi-gacha') query.set('from', view);
    return `${directory}/index.html?${query}`;
  }

  // 显示设置：ピンイン・日本語 是一按就切换的按钮；
  // スピード / くり返し / 読む間 / 音声 收在「設定」里，用同一种「分段按钮」。
  // 每个按钮带 data-action="set-pref"、data-pref（设置名）、data-value（值）。
  function settingHtml(key, title, options) {
    const buttons = options.map(o => `
      <button type="button" class="seg-option" data-action="set-pref" data-pref="${key}" data-value="${o.value}"
        aria-pressed="${prefs[key] === o.value}">${escape(o.label)}</button>`).join('');
    return `
      <div class="setting" role="group" aria-label="${escape(title)}">
        <span class="setting-title">${escape(title)}</span>
        <div class="seg">${buttons}</div>
      </div>`;
  }

  function settingsHtml() {
    const toggle = (key, label) => `
      <button type="button" class="pref-toggle" data-action="toggle-pref" data-pref="${key}" aria-pressed="${prefs[key]}">${escape(label)}</button>`;
    return `
      <div class="study-settings">
        ${toggle('py', T.pinyin)}${toggle('jp', T.japanese)}
        <button type="button" class="more-settings" data-action="toggle-settings" aria-expanded="false" aria-controls="more-settings">
          <span aria-hidden="true">⚙</span>${escape(T.settings)}<span id="settings-state"></span>
        </button>
        <div class="display-tools" id="more-settings" hidden>
          ${view === 'reading' ? '' : settingHtml('voice', T.voice, [
            { value: 'female', label: T.femaleVoice }, { value: 'male', label: T.maleVoice }
          ])}
          ${settingHtml('speed', T.speed, config.speeds)}
          ${settingHtml('repeat', T.repeatCount, repeatOptions)}
          ${settingHtml('pause', T.shadowGap, pauseOptions)}
        </div>
      </div>`;
  }

  // 汉字上方逐字标拼音（有时间数据的句子）
  function alignedTextHtml(line) {
    const alignment = audioEntry(line);
    if (!alignment) {
      return `<p class="cn" lang="zh-Hans">${escape(line.ch)}</p>${line.py ? `<p class="py" lang="zh-Latn">${escape(line.py)}</p>` : ''}`;
    }
    // 只有一个词的行（和単語页）点哪里都读整行，不用再分词
    const single = view === 'words' || alignment.words.filter(w => !w.punctuation).length === 1;
    const firstWord = alignment.words.findIndex(w => !w.punctuation);
    const words = alignment.words.map((word, i) => word.punctuation
      ? `<span class="reading-punctuation">${escape(word.text)}</span>`
      : `<span class="reading-word" data-word="${i}"${single ? '' : ` role="button" tabindex="${i === firstWord ? 0 : -1}" aria-label="${escape(word.text)}"`}>${word.chars.map(pair =>
          `<ruby><span class="hanzi">${escape(pair.ch)}</span><rt lang="zh-Latn">${escape(pair.py)}</rt></ruby>`).join('')}</span>`);
    // 标点和前面的词放在一起，换行时不会单独掉到下一行
    const parts = [];
    alignment.words.forEach((word, i) => {
      if (word.punctuation && parts.length) parts.push(`<span class="reading-keep">${parts.pop()}${words[i]}</span>`);
      else parts.push(words[i]);
    });
    return `<p class="cn ruby-line" lang="zh-Hans">${parts.join('')}</p>`;
  }

  // 一句会话 / 一个单词
  function lineHtml(line, i) {
    const student = config.studentSpeakers.some(name => (line.speaker || '').includes(name));
    const speakerName = line.speaker || line.dialogueRole;
    const points = view === 'reading' ? tap.points[line.id] || [] : [];
    const speaker = speakerName
      ? `<span class="speaker ${student ? 'speaker-student' : 'speaker-partner'}">${escape(speakerName)}</span>${points.map(n => `
          <a class="point-link" href="${url(lesson.id, 'grammar')}/${n}/${i + 1}"
            aria-label="${escape(fill(T.pointLinkLabel, { point: pointName(n) }))}"><small>${escape(T.tabs.grammar)}</small><span>${escape(pointName(n))}</span></a>`).join('')}` : '';
    return `
      <article class="sentence ${view === 'words' && line.ch.length > 5 ? 'is-long' : ''}" data-segment="${i}">
        <span class="sentence-num">${pad(i + 1)}</span>
        <div class="sentence-body">
          ${speaker}
          ${alignedTextHtml(line)}
          ${line.jp ? `<p class="jp">${escape(line.jp)}</p>` : ''}
          ${audioEntry(line) ? '' : `<small class="missing-audio">${escape(T.noAudio)}</small>`}
        </div>
        <button type="button" class="pron-chip" data-action="toggle-pron" data-index="${i}" aria-expanded="false" aria-controls="pron-panel-${i}">
          ${icon('bulb')}<span class="pron-chip-label">${escape(T.pronTipBtn)}</span>
        </button>
        <div class="line-play-box">
          <button type="button" class="icon-button line-play" data-action="play-line" data-index="${i}"
            aria-label="${escape(fill(T.playLine, { n: i + 1, title: line.ch }))}" ${audioEntry(line) ? '' : 'disabled'}>${icon('play')}</button>
          ${listenBadgeHtml(line)}
        </div>
        ${pronPanelHtml(line, i)}
      </article>`;
  }

  // 本文页下方的电视剧介绍
  function cultureHtml() {
    if (!lesson.drama?.length) return '';
    return `
      <details class="culture-card">
        <summary>${escape(T.cultureTitle)}</summary>
        ${lesson.drama.map(p => `<p>${escape(p)}</p>`).join('')}
        <small>${escape(T.cultureNote)}</small>
      </details>`;
  }

  // 右栏：学习提示（只在电脑宽度显示）
  function railHtml() {
    const t = T[view];
    return `
      <aside class="rail" aria-label="学習のサポート">
        <section class="panel guide-card">
          <h3>${icon('bulb')}${escape(T.hintTitle)}</h3>
          <ol class="guide-list">${T.hints.map((h, i) => `<li><span class="step-badge">${i + 1}</span>${escape(h)}</li>`).join('')}</ol>
          <button type="button" class="secondary wide rail-pron-btn" data-action="pron-guide">♪ ${escape(T.pronGuideBtn || '発音・声調のコツ')}</button>
          <p class="tip"><b>${escape(t.tipTitle)}</b><br>${escape(t.tipBody)}</p>
        </section>
      </aside>`;
  }

  const pointName = n => tap.pointNames[`${lesson.id}-${n}`] || String(n);

  // 提示里「」中的中文、句型里的中文：有录音的可以点
  const sayHtml = (text, shown = text) => tap.say[text]
    ? `<span class="tap-word" data-say="${escape(tap.say[text])}" lang="zh-Hans">${escape(shown)}</span>` : escape(shown);
  const quotedHtml = text => String(text ?? '').split(/(「[^「」]+」)/).map((part, i) =>
    i % 2 ? `「${sayHtml(part.slice(1, -1))}」` : escape(part)).join('');

  // 从本文点文法过来时，回到原来那一句的链接
  const backToTextHtml = () => `
    <a class="back-to-text" href="${url(lesson.id)}/${jump.from}"><span aria-hidden="true">‹</span>${escape(T.backToText)}</a>`;

  function grammarHtml(items) {
    const guides = grammarGuide[lesson.id];
    const navigation = guides.length > 1 ? `<nav class="grammar-nav" aria-label="${escape(T.grammarTopics)}">
      <span>${escape(T.grammarTopics)}</span>
      ${guides.map((guide, index) => `<button class="grammar-topic" data-action="grammar-jump" data-section="${index}"
        aria-controls="grammar-section-${index}"><span>${index + 1}</span>${escape(guide.title)}</button>`).join('')}
    </nav>` : '';
    return navigation + lesson.grammar.map((section, index) => {
      const guide = guides[index];
      const entries = items.map((item, i) => ({ item, i })).filter(({ item }) => item.section === index + 1);
      let offset = 0;
      const groups = guide.groups.map(group => {
        const rows = entries.slice(offset, offset + group.count);
        offset += group.count;
        return `<div class="grammar-group">
          <div class="grammar-group-heading">
            <h4>${escape(group.title)}</h4>
            ${group.pattern ? `<div class="grammar-pattern" role="group" aria-label="${escape(T.grammarPattern)}">${group.pattern.map((part, i) =>
              `${i ? '<span class="pattern-plus" aria-hidden="true">＋</span>' : ''}<span class="pattern-part">${sayHtml(part)}</span>`).join('')}</div>` : ''}
            ${group.hint ? `<p>${quotedHtml(group.hint)}</p>` : ''}
          </div>
          <div class="segments">${rows.map(({ item, i }) => lineHtml(item, i)).join('')}</div>
        </div>`;
      }).join('');
      return `<section class="grammar-section" id="grammar-section-${index}" aria-labelledby="grammar-title-${index}">
        <div class="grammar-section-heading">
          ${jump.from && jump.section === index + 1 ? backToTextHtml() : ''}
          <span class="grammar-point">POINT ${pad(index + 1)}</span>
          <h3 id="grammar-title-${index}" tabindex="-1">${escape(guide.title)}</h3>
          <p class="grammar-goal">${quotedHtml(guide.goal)}</p>
          <p class="grammar-tip"><b>${escape(T.grammarKey)}</b>${quotedHtml(guide.tip)}</p>
          <button class="secondary grammar-listen" data-action="play-section" data-section="${index}"
            aria-label="${escape(fill(T.grammarListenLabel, { title: guide.title }))}">${icon('play')}${escape(T.grammarListen)}<small>${entries.length}</small></button>
        </div>
        ${groups}
        <div class="grammar-map-slot" data-section="${index}"></div>
        <details class="grammar-explanation">
          <summary>${escape(T.grammarExplanation)}</summary>
          <div class="grammar-source"><h4>${escape(section.title)}</h4>${tap.explain[`${lesson.id}-${index + 1}`] || section.html.replace(/ data-audio="[^"]*"/g, '')}</div>
        </details>
        ${jump.from && jump.section === index + 1 ? backToTextHtml() : ''}
      </section>`;
    }).join('');
  }

  // 本文页最上面：视频、「全文を聞く」和「役で会話する」。
  // 视频和会话练习由 lesson-video-ui.js / lesson11-trial.js 放进 #drama-video-slot。
  function mediaHtml() {
    return `
      <div class="lesson-media">
        <div id="drama-video-slot" data-lesson="${lesson.id}"></div>
        <button type="button" class="listen-all" data-action="play-all">${icon('sound')}${escape(T.reading.playAll)}</button>
      </div>`;
  }

  // 本文、单词和语法页面共用播放与显示设置。
  function studyHtml() {
    const t = T[view];
    const isWords = view === 'words';
    const nextView = isWords ? 'grammar' : view === 'grammar' ? (PAGES.includes('review') ? 'review' : 'reading') : 'words';
    const next = nextView === 'review' ? window.DoramaReview.next : { text: t.nextText, link: t.nextLink };
    const items = itemsFor(lesson, view);
    const vs = viewStats(lesson, view);
    const progText = vs.done > 0 ? ' · ' + fill(T.listenedCount, vs) : '';
    const head = view === 'grammar' ? `
          <div class="panel-title">
            <div><h2>${escape(t.heading)}</h2><p>${escape(t.intro)}</p></div>
            <button class="secondary" data-action="play-all">${icon('play')}${escape(t.playAll)}</button>
          </div>` : `<h2 class="sr-only">${escape(t.heading)}</h2>`;
    return `
      <div class="study-layout ${view === 'grammar' ? 'grammar-layout' : ''}">
        <div class="study-main">
        ${view === 'reading' ? mediaHtml() : ''}
        <section class="panel">
          ${head}
          <div class="study-head">
            ${isWords ? `<button type="button" class="secondary words-play" data-action="play-all">${icon('play')}${escape(t.playAll)}</button>` : ''}
            ${settingsHtml()}
            ${view === 'grammar' ? '' : `<p class="tap-hint">${escape(T.tapHint)}</p>
            <span class="count-label">${escape(fill(t.count, { n: items.length }))}<span id="view-progress-summary">${escape(progText)}</span></span>`}
          </div>
          ${view === 'grammar' ? grammarHtml(items) :
            `<div class="segments ${isWords ? 'word-list' : ''}">${items.map(lineHtml).join('')}</div>`}
          ${view === 'reading' ? cultureHtml() : ''}
          ${isWords ? `<div id="kanji-write-slot"></div>${gamesHtml()}` : ''}
          <div class="next-step">
            <p>${escape(next.text)}</p>
            <a class="secondary" href="${url(lesson.id, nextView)}">${escape(next.link)} ${icon('arrow')}</a>
          </div>
        </section>
        </div>
        ${view === 'grammar' ? '' : railHtml()}
      </div>`;
  }

  // 页面底部：上一课 / 下一课
  function bottomNavHtml() {
    const prev = lesson.id > 1
      ? `<a class="text-link" href="${url(lesson.id - 1)}">${escape(fill(T.prevLesson, { n: lesson.id - 1 }))}</a>`
      : `<span class="text-link">${escape(fill(T.allLessons, { total: course.length }))}</span>`;
    const next = lesson.id < course.length
      ? `<a class="text-link" href="${url(lesson.id + 1)}">${escape(fill(T.nextLesson, { n: lesson.id + 1 }))}</a>` : '';
    return `<div class="bottom-nav">${prev}${next}</div>`;
  }

  // 「使い方」对话框的内容
  function helpHtml() {
    return `
      <div class="dialog-head">
        <h2 id="help-title">${escape(T.helpTitle)}</h2>
        <button type="button" class="icon-button" data-action="help-close" aria-label="${escape(T.closeDialog)}">${icon('close')}</button>
      </div>${window.GuideVideo?.entryHtml() ?? ''}
      <ol class="help-steps">${T.helpSteps.map(s => `<li><b>${escape(s.title)}</b><p>${escape(s.body)}</p></li>`).join('')}</ol>
      <div class="help-footer-row">
        <p class="local-note">${escape(T.helpNote)}</p>
        <button type="button" class="text-reset-btn" data-action="reset-progress">${escape(T.resetProgress || '学習記録をリセット')}</button>
      </div>
      <button type="button" class="primary" data-action="help-close">${escape(T.helpClose)}</button>`;
  }

  // 底部播放条
  function playerHtml() {
    const item = player.queue[player.index];
    const mode = player.continuous ? (player.range ? T.playModeSection : T.playModeAll) : T.playModeOne;
    const start = player.range?.start ?? 0;
    const end = player.range?.end ?? player.queue.length - 1;
    const last = player.index >= end;
    const repInfo = prefs.repeat === 0
      ? fill(T.repeatLoopStep || '（{current}回目・∞）', { current: player.repCount })
      : prefs.repeat > 1
        ? fill(T.repeatStep || '（{current}/{total}回目）', { current: player.repCount, total: prefs.repeat })
        : '';
    return `
      <button type="button" class="icon-button play-main" data-action="player-toggle" aria-label="${escape(player.playing ? T.pause : T.play)}">${icon(player.playing ? 'pause' : 'play')}</button>
      <div class="player-label">
        <b lang="zh-Hans">${escape(item.ch)}</b>
        <small>${escape(mode)}${escape(repInfo)} · ${player.index - start + 1} / ${end - start + 1}</small>
        ${audioEntry(item) ? `<span id="word-position" class="word-position">${player.inGap ? escape(T.shadowPrompt || '🗣️ まねして声に出してみよう…') : ''}</span>` : ''}
      </div>
      <div class="player-controls">
        <button type="button" class="repeat-cycle ${prefs.repeat !== 1 ? 'is-active' : ''}" data-action="repeat-cycle" aria-label="${escape(fill(T.changeRepeat || 'くり返し（いま {repeat}）', { repeat: repeatLabel(prefs.repeat) }))}">↻ ${escape(repeatLabel(prefs.repeat))}</button>
        <button type="button" class="speed-cycle" data-action="speed-cycle" aria-label="${escape(fill(T.changeSpeed, { speed: speedLabel(prefs.speed) }))}">${escape(speedLabel(prefs.speed))}</button>
        <button type="button" class="icon-button repeat" data-action="player-repeat" aria-label="${escape(T.repeat)}">${icon('repeat')}</button>
        <button type="button" class="icon-button" data-action="player-next" aria-label="${escape(T.next)}" ${last ? 'disabled' : ''}>${icon('arrow')}</button>
      </div>
      <button type="button" class="icon-button player-close" data-action="player-close" aria-label="${escape(T.close)}">${icon('close')}</button>`;
  }


  /* ============================================================
   * 5. 画面渲染
   * ============================================================ */

  function applyColors() {
    const map = {
      main: '--blue', mainDark: '--blue-dark', mainPale: '--pale', text: '--navy',
      muted: '--muted', line: '--line', page: '--bg', highlight: '--highlight'
    };
    for (const [key, cssVar] of Object.entries(map)) {
      if (config.colors?.[key]) document.documentElement.style.setProperty(cssVar, config.colors[key]);
    }
  }

  function applyPrefs() {
    document.body.classList.toggle('hide-py', !prefs.py);
    document.body.classList.toggle('hide-jp', !prefs.jp);
    const state = $('#settings-state');
    if (!state) return;
    const parts = [];
    if (view !== 'reading') parts.push(prefs.voice === 'male' ? T.maleVoice : T.femaleVoice);
    parts.push(speedLabel(prefs.speed));
    if (prefs.repeat !== 1) parts.push(repeatLabel(prefs.repeat));
    if (prefs.pause) parts.push(T.shadowGap);
    state.textContent = parts.join('・');
    // 手机上只在改过设置时显示，平时不占地方
    state.classList.toggle('is-default', prefs.speed === config.defaultSpeed && prefs.repeat === 1 && !prefs.pause
      && (view === 'reading' || prefs.voice === 'female'));
  }

  let homeScroll = 0;   // 从课里回到一覧时，停在原来的位置

  function render() {
    window.DoramaVideo?.dispose();
    window.DoramaWrite?.dispose();
    window.DoramaReview?.dispose();
    stopAudio();
    const resolved = resolveHash(location.hash);
    if (resolved.redirectedFrom) history.replaceState(null, '', url(resolved.id));
    const home = resolved.view === 'home';
    jump = resolved;
    lesson = home ? null : course.find(l => l.id === resolved.id) || course[0];
    view = resolved.view;
    document.body.classList.toggle('is-home', home);
    $('#main').classList.toggle('dv-reading', view === 'reading');
    if (home) {
      document.title = `${T.brandName} | ${T.siteTitle}`;
      $('#crumb-lesson').textContent = T.brandName;
      $('#sidebar').innerHTML = sidebarHtml();
      $('#main').innerHTML = homeHtml();
      window.scrollTo({ top: homeScroll, behavior: 'instant' });
      return;
    }

    recordVisit();
    const name = fill(T.lessonName, { n: lesson.id });
    document.title = `${name} ${lesson.title} · ${T.brandName}`;
    $('#sidebar').innerHTML = sidebarHtml();
    $('#crumb-lesson').innerHTML = `${escape(name)}<small>${escape(lesson.japanese)}</small>`;
    $('#main').innerHTML = headingHtml() + tabsHtml() + (view === 'review' ? '<div id="review-slot"></div>' : studyHtml()) + bottomNavHtml();
    const slot = $('#drama-video-slot');
    window.DoramaVideo?.mount(slot, lesson.id, { stopAudio });
    if (slot) $('.dv', slot)?.after($('.listen-all'));   // 读屏和 Tab 的顺序：视频 → 全文を聞く → 役で会話する

    // 每课的復習（review/）
    window.DoramaReview?.mount($('#review-slot'), lesson.id, {
      sound: id => audioEntry({ id }),
      speed: () => prefs.speed,
      failed: () => notify(T.msgLoadFailed)
    });

    // 文法页每个语法点最后的思维导图（grammar-map/）
    window.DoramaMap?.mount($('#main'), lesson.id, itemsFor(lesson, 'grammar'));

    // 単語页最后的写汉字练习（kanji-write/）
    window.DoramaWrite?.mount($('#kanji-write-slot'), lesson.id, {
      sound: key => wordSound(key, prefs.voice),
      speed: () => prefs.speed,
      stop: () => { window.DoramaVideo?.pause(); stopAudio(); }
    });

    applyPrefs();
    window.scrollTo({ top: 0, behavior: 'instant' });
    showJumpTarget();
  }

  // 本文 ⇄ 文法：直接停在那一点 / 那一句，并把焦点放过去
  function showJumpTarget() {
    if (view === 'grammar' && jump.section) {
      const heading = $(`#grammar-title-${jump.section - 1}`);
      heading?.focus({ preventScroll: true });
      (jump.from ? $('.back-to-text') : heading)?.scrollIntoView({ block: 'start', behavior: 'instant' });
      return !!heading;
    }
    if (view === 'reading' && jump.line) {
      const row = $(`.sentence[data-segment="${jump.line - 1}"]`);
      if (!row) return false;
      row.classList.add('is-back');
      row.scrollIntoView({ block: 'center', behavior: 'instant' });
      ($('[data-word][tabindex="0"]', row) || $('.line-play', row))?.focus({ preventScroll: true });
      return true;
    }
    return false;
  }

  // 屏幕下方的短提示
  let toastTimer;
  function notify(message) {
    const box = $('#status');
    if (!box) return;
    clearTimeout(toastTimer);
    box.textContent = message;
    toastTimer = setTimeout(() => { box.textContent = ''; }, 3000);
  }

  // 改变一项显示设置（ピンイン・日本語訳・スピード・くり返し・読む間・音声），并同步所有按钮
  function setPref(key, value) {
    if (key === 'speed') {
      if (!config.speeds.some(s => s.value === value)) return;
      if (audio) audio.playbackRate = value;
    } else if (key === 'repeat') {
      if (!repeatOptions.some(r => r.value === value)) return;
    } else if (key === 'pause') {
      if (typeof value !== 'boolean') return;
    } else if (key === 'voice') {
      if (!['male', 'female'].includes(value)) return;
      if (value === prefs.voice) return;
    } else if (key !== 'py' && key !== 'jp') {
      return;
    }
    prefs[key] = value;
    savePrefs();
    if (key === 'voice') {
      stopAudio();
      // 保留学生的展开状态、焦点和阅读位置，只替换与声音相关的字词。
      itemsFor(lesson, view).forEach((item, i) => {
        const text = $(`.sentence[data-segment="${i}"] .cn`);
        if (text) text.outerHTML = alignedTextHtml(item);
      });
      const battleTab = $('.tab-game:not(.tab-gacha)');
      const gachaTab = $('.tab-gacha');
      if (battleTab) battleTab.href = gameUrl('game');
      if (gachaTab) gachaTab.href = gameUrl('hanzi-gacha');
    }
    applyPrefs();
    $$(`[data-action="set-pref"][data-pref="${key}"]`).forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.value === String(value))));
    $$(`[data-action="toggle-pref"][data-pref="${key}"]`).forEach(b => b.setAttribute('aria-pressed', String(value)));
    if ((key === 'speed' || key === 'repeat') && player.queue.length) updatePlayer();
    window.DoramaMotion?.choose(key);   // 动效：选中的白底滑过去（motion.js）
  }


  /* ============================================================
   * 6. 音频播放
   *    同一时间只有一个音频；播放时逐字高亮，并显示底部播放条。
   * ============================================================ */

  let audio;
  const player = {
    queue: [],
    index: 0,
    continuous: false,
    playing: false,
    session: 0,
    range: null,
    repCount: 1,
    gapTimer: null,
    inGap: false,
    host: null      // 「教科書の説明」里点的那一句（平时是 null，高亮列表里的句子）
  };
  let followFrame = null;
  let currentWord = null;

  function clearGapTimer() {
    if (player.gapTimer !== null) {
      clearTimeout(player.gapTimer);
      player.gapTimer = null;
    }
    player.inGap = false;
  }

  function clearWord() {
    if (currentWord) {
      currentWord.classList.remove('current-word');
      currentWord.removeAttribute('aria-current');
      currentWord = null;
    }
    const label = $('#word-position');
    if (label && !player.inGap) label.textContent = '';
  }

  function cancelFollow() {
    if (followFrame !== null) {
      window.cancelAnimationFrame?.(followFrame);
      followFrame = null;
    }
  }

  // 根据播放时间找到正在读的词并高亮
  function syncWord() {
    if (player.inGap) {
      const label = $('#word-position');
      if (label) label.textContent = T.shadowPrompt || '🗣️ まねして声に出してみよう…';
      return;
    }
    const alignment = audioEntry(player.queue[player.index]);
    if (!alignment) { clearWord(); return; }
    const time = audio.currentTime;
    const wordIndex = alignment.words.findIndex(w => !w.punctuation && time >= w.start && time < w.end);
    const row = player.host || $(`.sentence[data-segment="${player.index}"]`);
    const target = wordIndex < 0 || !row ? null : $(`[data-word="${wordIndex}"]`, row);
    if (target !== currentWord) {
      clearWord();
      currentWord = target;
      if (target) {
        target.classList.add('current-word');
        target.setAttribute('aria-current', 'true');
        // 正在读的词离开屏幕时才滚动（顶栏、标签、播放条的高度要留出来）
        const rect = target.getBoundingClientRect();
        const top = $('.lesson-actions').getBoundingClientRect().bottom + 6;
        const bar = $('#player').getBoundingClientRect().height || 0;
        if (rect.height > 0 && (rect.top < top || rect.bottom > window.innerHeight - bar - 40)) {
          target.scrollIntoView({ block: 'center', behavior: 'auto' });
        }
      }
    }
    const label = $('#word-position');
    if (label) label.textContent = wordIndex >= 0 ? fill(T.nowSpeaking, { word: alignment.words[wordIndex].text }) : '';
  }

  function startFollow() {
    cancelFollow();
    syncWord();
    if (!window.requestAnimationFrame) return;
    const tick = () => {
      syncWord();
      followFrame = player.playing ? window.requestAnimationFrame(tick) : null;
    };
    followFrame = window.requestAnimationFrame(tick);
  }

  function stopAudio() {
    stopWord();
    if (!audio) return;
    player.session++;
    clearGapTimer();
    cancelFollow();
    clearWord();
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    player.queue = [];
    player.playing = false;
    player.repCount = 1;
    player.host = null;
    $('#player').hidden = true;
    document.body.classList.remove('has-player');
    $$('.is-playing').forEach(el => el.classList.remove('is-playing'));
    $$('.line-play').forEach(b => { b.innerHTML = icon('play'); });
  }

  // items: 句子数组   start: 从第几句开始   all: 是否连续播放   isAutoRepeat: 是否同一句自动重复
  // host: 在「教科書の説明」里点的那一句（高亮显示在那里）
  async function play(items, start, all, range = null, isAutoRepeat = false, host = null) {
    window.DoramaVideo?.pause();
    stopWord();
    player.session++;
    const session = player.session;
    clearGapTimer();
    cancelFollow();
    clearWord();
    audio.pause();
    player.queue = items;
    player.index = start;
    player.continuous = all;
    player.range = range;
    player.host = host;
    player.repCount = isAutoRepeat ? (player.repCount + 1) : 1;
    const end = range?.end ?? items.length - 1;
    if (all && !isAutoRepeat) while (player.index <= end && !audioEntry(items[player.index])) player.index++;
    if (player.index > end) { stopAudio(); return; }
    const item = items[player.index];
    const entry = audioEntry(item);
    if (!entry) { notify(T.msgNoAudio); stopAudio(); return; }
    audio.src = entry.audio + `?v=${encodeURIComponent(entry.audioVersion)}`;
    audio.playbackRate = prefs.speed;
    player.playing = true;
    updatePlayer();
    startFollow();
    try {
      await audio.play();
      if (session === player.session) recordListen(item);
    } catch {
      if (session !== player.session) return;
      player.playing = false;
      cancelFollow();
      clearWord();
      updatePlayer();
      notify(audio.error ? T.msgLoadFailed : T.msgPlayFailed);
    }
  }

  async function togglePause() {
    if (player.inGap) {
      clearGapTimer();
      player.playing = false;
      updatePlayer();
      return;
    }
    if (player.playing) {
      audio.pause();
      player.playing = false;
      cancelFollow();
      updatePlayer();
      return;
    }
    const session = player.session;
    try {
      await audio.play();
      if (session !== player.session) return;
      player.playing = true;
      updatePlayer();
      startFollow();
    } catch {
      if (session === player.session) notify(audio.error ? T.msgLoadFailed : T.msgPlayFailed);
    }
  }

  function updatePlayer() {
    if (!player.queue.length) return;
    const box = $('#player');
    box.hidden = false;
    document.body.classList.add('has-player');
    box.innerHTML = playerHtml();
    $$('.tap-line').forEach(line => line.classList.toggle('is-playing', line === player.host));
    $$('.sentence').forEach((row, i) => {
      const active = !player.host && i === player.index;
      row.classList.toggle('is-playing', active);
      const button = $('.line-play', row);
      if (button) button.innerHTML = icon(active && player.playing ? 'sound' : 'play');
    });
    syncWord();
  }

  function proceedAfterClip() {
    const targetRepeats = prefs.repeat;
    const shouldRepeatSame = targetRepeats === 0 || player.repCount < targetRepeats;
    if (shouldRepeatSame) {
      play(player.queue, player.index, player.continuous, player.range, true, player.host);
      return;
    }
    const end = player.range?.end ?? player.queue.length - 1;
    const more = player.queue.slice(player.index + 1, end + 1).some(x => audioEntry(x));
    if (player.continuous && more) {
      play(player.queue, player.index + 1, true, player.range, false);
    } else {
      player.playing = false;
      updatePlayer();
    }
  }

  function onAudioEnded() {
    cancelFollow();
    clearWord();
    const targetRepeats = prefs.repeat;
    const shouldRepeatSame = targetRepeats === 0 || player.repCount < targetRepeats;
    const end = player.range?.end ?? player.queue.length - 1;
    const more = player.queue.slice(player.index + 1, end + 1).some(x => audioEntry(x));
    if (prefs.pause && (shouldRepeatSame || (player.continuous && more))) {
      const entry = audioEntry(player.queue[player.index]);
      const gapMs = Math.min(4000, Math.max(1500, Math.round(((entry?.duration || 1.8) / (prefs.speed || 1)) * 1050)));
      player.inGap = true;
      updatePlayer();
      const session = player.session;
      player.gapTimer = setTimeout(() => {
        if (session !== player.session) return;
        player.gapTimer = null;
        player.inGap = false;
        proceedAfterClip();
      }, gapMs);
      return;
    }
    proceedAfterClip();
  }


  /* ============================================================
   * 6b. 点读：点一个词读这个词，点这一行的其他地方读整句
   *     词的录音在 tap-data.js 的 sounds 里；没有录音的词就读整句。
   * ============================================================ */

  let wordAudio;
  let tappedWord = null;

  function stopWord() {
    if (tappedWord) {
      tappedWord.classList.remove('current-word');
      tappedWord = null;
    }
    if (wordAudio && !wordAudio.paused) wordAudio.pause();
  }

  // 本文用说这句话的人的声音，其他页面用「設定」里选的声音
  function wordSound(key, voice) {
    const sound = tap.sounds[key] || key;   // 提示里的整句直接写录音编号
    const choices = typeof sound === 'string' ? voiceData.entries[sound] : sound;
    return choices ? choices[voice] || Object.values(choices)[0] : null;
  }

  // element 是哪个词 → 「词|拼音」和声音
  function soundOf(element) {
    if (element.dataset.say) return wordSound(element.dataset.say, prefs.voice);
    const item = element.closest('.tap-line') ? { id: element.closest('.tap-line').dataset.line }
      : itemsFor(lesson, view)[Number(element.closest('.sentence')?.dataset.segment)];
    const choices = voiceData.entries[item?.id];
    const words = audioEntry(item)?.words.filter(w => !w.punctuation);
    if (!words) return null;
    // 列表里的 data-word 含标点，「教科書の説明」里的只数词
    const word = element.closest('.tap-line') ? words[Number(element.dataset.word)]
      : audioEntry(item).words[Number(element.dataset.word)];
    const voice = view === 'reading' ? Object.keys(choices)[0] : prefs.voice;
    return word && wordSound(`${word.text}|${word.chars.map(c => c.py.toLowerCase()).join(' ')}`, voice);
  }

  async function playWord(element, sound) {
    window.DoramaVideo?.pause();
    stopAudio();
    tappedWord = element;
    element.classList.add('current-word');
    wordAudio.src = `${sound.audio}?v=${encodeURIComponent(sound.audioVersion)}`;
    wordAudio.playbackRate = prefs.speed;
    try {
      await wordAudio.play();
    } catch (error) {
      if (tappedWord !== element || error?.name === 'AbortError') return;
      stopWord();
      notify(wordAudio.error ? T.msgLoadFailed : T.msgPlayFailed);
    }
  }

  // 点到中文（或这一行的空白处）时读出来；处理了就返回 true
  function tapToHear(target, clicks = 1) {
    if (!lesson || target.closest('a, button, summary, input, .pron-panel')) return false;
    // 用鼠标拖着选文字时不出声；连点两下（想再听一遍）时照样读
    if (window.getSelection?.()?.toString()) {
      if (clicks < 2) return false;
      window.getSelection().removeAllRanges();
    }
    const row = target.closest('.sentence');
    // 「教科書の説明」：同一段（或表格的同一行）里只有一句中文时，点旁边的拼音和日语也读这一句
    const block = target.closest('.grammar-source p, .grammar-source tr');
    const nearby = block ? $$('.tap-line', block) : [];
    const line = target.closest('.tap-line') || (nearby.length === 1 ? nearby[0] : null);
    const word = target.closest('.reading-word[role="button"], .tap-word');
    if (!row && !line && !word) return false;
    const onlyWord = line?.contains(word) && $$('.tap-word', line).length === 1;
    const sound = word && !onlyWord ? soundOf(word) : null;
    if (sound) { playWord(word, sound); return true; }
    const items = itemsFor(lesson, view);
    if (line) {
      const index = items.findIndex(item => item.id === line.dataset.line);
      play(items, index, false, { start: index, end: index }, false, line);
      return true;
    }
    if (row && audioEntry(items[Number(row.dataset.segment)])) {
      play(items, Number(row.dataset.segment), false);
      return true;
    }
    return false;
  }

  // 键盘：Tab 到一行，← → 换词，Enter / 空格 读
  function wordKeys(event) {
    const word = event.target.closest?.('.reading-word[role="button"]');
    if (!word || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      tapToHear(word);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const words = $$('.reading-word[role="button"]', word.closest('.sentence'));
      const next = words[words.indexOf(word) + (event.key === 'ArrowRight' ? 1 : -1)];
      if (!next) return;
      event.preventDefault();
      word.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }
  }


  /* ============================================================
   * 7. 按钮事件与启动
   *    所有按钮都带 data-action="…"，在这里统一处理。
   * ============================================================ */

  let lastFocus = null;

  const actions = {
    'help':           () => { lastFocus = document.activeElement; $('#help-dialog').showModal(); },
    'help-close':     () => $('#help-dialog').close(),
    'pron-guide':     () => {
      lastFocus = document.activeElement;
      const dlg = $('#pron-dialog');
      if (dlg) {
        if (!dlg.innerHTML) dlg.innerHTML = pronDialogHtml();
        dlg.showModal();
      }
    },
    'pron-close':     () => $('#pron-dialog')?.close(),
    'toggle-pron':    button => {
      const idx = button.dataset.index;
      const panel = $(`#pron-panel-${idx}`);
      if (!panel) return;
      const open = panel.hidden;
      panel.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      button.classList.toggle('is-open', open);
    },
    'reset-progress': () => {
      progress.counts = {};
      progress.lastLesson = lesson ? lesson.id : 0;
      progress.lastView = lesson ? view : 'reading';
      saveProgress();
      window.DoramaWrite?.reset();
      window.DoramaReview?.reset();
      if (!lesson) $('#main').innerHTML = homeHtml();
      updateProgressUI();
      $$('[data-listen-id]').forEach(badge => {
        badge.className = 'listen-badge is-empty';
        badge.textContent = '';
      });
      notify(T.msgResetDone || '学習記録をリセットしました。');
    },
    'set-pref':       button => {
      const raw = button.dataset.value;
      setPref(button.dataset.pref, button.dataset.pref === 'voice' ? raw :
        raw === 'true' ? true : raw === 'false' ? false : Number(raw));
    },
    'toggle-settings': button => {
      const box = $('#more-settings');
      box.hidden = !box.hidden;
      button.setAttribute('aria-expanded', String(!box.hidden));
    },
    'toggle-pref':    button => setPref(button.dataset.pref, !prefs[button.dataset.pref]),
    'speed-cycle':    () => {
      const i = config.speeds.findIndex(s => s.value === prefs.speed);
      const nextSpeed = config.speeds[(i + 1) % config.speeds.length].value;
      setPref('speed', nextSpeed);
      notify(fill(T.msgSpeed, { speed: speedLabel(nextSpeed) }));
    },
    'repeat-cycle':   () => {
      const i = repeatOptions.findIndex(r => r.value === prefs.repeat);
      const nextRepeat = repeatOptions[(i + 1) % repeatOptions.length].value;
      setPref('repeat', nextRepeat);
      notify(fill(T.msgRepeat || 'くり返し再生：{repeat}', { repeat: repeatLabel(nextRepeat) }));
    },
    'play-line':      button => play(itemsFor(lesson, view), Number(button.dataset.index), false),
    'play-all':       () => play(itemsFor(lesson, view), 0, true),
    'grammar-jump':   button => {
      stopAudio();
      const heading = $(`#grammar-title-${button.dataset.section}`);
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: 'start', behavior: 'instant' });
    },
    'play-section':   button => {
      const items = itemsFor(lesson, 'grammar');
      const section = Number(button.dataset.section) + 1;
      const indices = items.flatMap((item, i) => item.section === section ? [i] : []);
      if (indices.length) play(items, indices[0], true, { start: indices[0], end: indices.at(-1) });
    },
    'player-toggle':  () => togglePause(),
    'player-repeat':  () => play(player.queue, player.index, false, player.range, false, player.host),
    'player-next':    () => play(player.queue, player.index + 1, player.continuous, player.range),
    'player-close':   () => stopAudio()
  };

  function boot() {
    if (typeof document === 'undefined' || !document.querySelector?.('#main')) return;  // 测试环境里不启动

    loadPrefs();
    applyColors();
    $('#topbar').innerHTML = topbarHtml();
    $('#help-dialog').innerHTML = helpHtml();
    if ($('#pron-dialog')) $('#pron-dialog').innerHTML = pronDialogHtml();
    $('.skip').textContent = T.skipLink;
    $('#footer').innerHTML = `<span>${escape(T.brandName)} <span class="footer-dot">·</span> ${escape(T.siteTitle)}</span><span>${escape(T.footerNote)}</span>`;

    // 点读单词用另一个播放器，不影响下面播放条的状态
    wordAudio = document.createElement('audio');
    wordAudio.addEventListener('ended', stopWord);

    audio = new Audio();
    audio.preload = 'metadata';
    audio.addEventListener('timeupdate', () => { if (player.queue.length) syncWord(); });
    audio.addEventListener('seeked', () => { if (player.queue.length) syncWord(); });
    audio.addEventListener('ended', onAudioEnded);
    audio.addEventListener('error', () => {
      if (!player.queue.length) return;
      player.playing = false;
      cancelFollow();
      updatePlayer();
      clearWord();
      notify(T.msgLoadFailed);
    });

    // 点击：按 data-action 分发
    document.addEventListener('click', event => {
      const button = event.target.closest('[data-action]');
      if (!button) { tapToHear(event.target, event.detail); return; }
      if (button.disabled) return;
      const handler = actions[button.dataset.action];
      if (handler) { event.preventDefault(); handler(button); }
    });
    document.addEventListener('keydown', wordKeys);
    // 「本文へスキップ」
    $('.skip').addEventListener('click', event => {
      event.preventDefault();
      $('#main').focus({ preventScroll: true });
      $('#main').scrollIntoView({ block: 'start' });
    });
    $('#help-dialog').addEventListener('close', () => lastFocus?.focus());
    $('#help-dialog').addEventListener('click', event => { if (event.target === event.currentTarget) event.currentTarget.close(); });
    $('#pron-dialog')?.addEventListener('close', () => lastFocus?.focus());
    $('#pron-dialog')?.addEventListener('click', event => { if (event.target === event.currentTarget) event.currentTarget.close(); });
    $('#main').addEventListener('click', event => { if (event.target.closest('.home a')) homeScroll = window.scrollY; });
    window.addEventListener('pagehide', () => stopAudio());
    const go = () => { render(); if (!jump.section && !jump.line) $('#main').focus({ preventScroll: true }); };
    window.addEventListener('hashchange', () => { if (window.DoramaMotion) window.DoramaMotion.navigate(go); else go(); });   // 动效（motion.js）

    render();
    window.DoramaMotion?.settle();
  }

  // 给测试脚本用的接口
  window.DRAMA = { tabs: VIEWS.map(v => T.tabs[v]), resolveHash, playablePaths, itemsFor, audioEntry, wordSound,
    speeds: config.speeds.map(s => s.value) };
  boot();
})();
