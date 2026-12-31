/*
 * 写汉字练习（2026-12-31）：単語页最后的「日本の漢字とちがう字を書く」。
 * 只收中国和日本写法不一样的字。用手指按笔顺写，先「なぞる」，再「見ないで書く」。
 *
 *  - 哪一课写哪些字：data.js（由 tools/kanji-write/build.py 生成）
 *  - 笔画：strokes/NN.js；判断笔顺：hanzi-writer.min.js。两者都在开始练习时才读入
 *  - 学习记录单独存在 drama-writing-v1，不碰原来的 drama-preferences / drama-progress-v1
 *  - app.js 只在三处用到它：単語页的位置、mount、「学習記録をリセット」。
 *    index.html 里删掉 kanji-write 的三行，页面就和以前一样
 */
(() => {
  'use strict';
  const DATA = window.DRAMA_KANJI;
  const BASE = 'kanji-write/';
  const VERSION = '1';                 // 改了 strokes/ 或 hanzi-writer 时加 1
  const KEY = 'drama-writing-v1';      // 字 -> { t: 描过几次, r: 不看范字写对几次, w: 上次写错了 }
  const SVG = 'http://www.w3.org/2000/svg';
  const strokes = {};                  // 字 -> { s: 笔画, m: 书写的线, j: 日本的字形 }
  const loading = {};
  window.DRAMA_STROKES = part => Object.assign(strokes, part);

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (className, text, action, hook) => {
    const node = el('button', className, text);
    node.type = 'button';
    node.dataset.kw = hook;
    node.addEventListener('click', action);
    return node;
  };
  const line = d => {
    const span = el('span', 'kw-icon');
    span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    return span;
  };
  const ICON = { sound: 'M11 5 6 9H3v6h3l5 4V5Zm4 3a7 7 0 0 1 0 8m3-11a11 11 0 0 1 0 14', close: 'm6 6 12 12M6 18 18 6' };

  /* ---------- 记录 ---------- */

  let records = {};
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    for (const ch of Object.keys(DATA?.chars || {})) {
      const r = saved?.[ch];
      if (r && typeof r === 'object') records[ch] = { t: Number(r.t) || 0, r: Number(r.r) || 0, w: r.w === true };
    }
  } catch { /* 不能保存的浏览器：只在这一页里记住 */ }
  const record = ch => records[ch] || { t: 0, r: 0, w: false };
  function save(ch, change) {
    records[ch] = { ...record(ch), ...change };
    try { localStorage.setItem(KEY, JSON.stringify(records)); } catch { /* 同上 */ }
  }
  const missed = () => Object.keys(records).filter(ch => records[ch].w);

  /* ---------- 笔画和例词 ---------- */

  function script(path) {
    loading[path] ??= new Promise((resolve, reject) => {
      const node = document.createElement('script');
      node.src = `${BASE}${path}?v=${VERSION}`;
      node.onload = resolve;
      node.onerror = () => { node.remove(); delete loading[path]; reject(new Error(path)); };
      document.head.append(node);
    });
    return loading[path];
  }
  const ready = ch => Promise.all([
    window.HanziWriter || script('hanzi-writer.min.js'),
    strokes[ch] || script(`strokes/${String(DATA.chars[ch][2]).padStart(2, '0')}.js`)
  ]);

  // 例词：这一课的单词（短的优先）→ 只在文法里出现的字用点读的词 → 其他课的单词
  function wordFor(ch, lessonId) {
    const pick = words => words.filter(w => w.ch.includes(ch)).sort((a, b) => a.ch.length - b.ch.length)[0];
    const course = window.DRAMA_COURSE;
    const own = pick(course.find(l => l.id === lessonId).words);
    if (own) return { ch: own.ch, py: own.py, jp: own.jp, sound: own.id };
    const extra = DATA.chars[ch][4];
    if (extra) return { ch: extra[0].split('|')[0], py: extra[1], jp: extra[2], sound: extra[0] };
    const other = pick(course.flatMap(l => l.words));
    return { ch: other.ch, py: other.py, jp: other.jp, sound: other.id };
  }

  /* ---------- 图 ---------- */

  function shape(tag, attributes, parent) {
    const node = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    parent?.append(node);
    return node;
  }
  function glyph(outlines, label) {
    const svg = shape('svg', { viewBox: '0 0 1024 1024', role: 'img', 'aria-label': label, class: 'kw-glyph' });
    const group = shape('g', { transform: 'translate(0 900) scale(1 -1)' }, svg);
    outlines.forEach(d => shape('path', { d }, group));
    return svg;
  }

  // 日本和中国的字并排
  function comparison(ch) {
    const [kind, forms, , note] = DATA.chars[ch];
    const box = el('div', 'kw-compare');
    const side = (name, svgs, lang) => {
      const figure = el('figure', `kw-side is-${lang}`);
      const row = el('div', 'kw-glyphs');
      row.append(...svgs);
      figure.append(row, el('figcaption', '', name));
      return figure;
    };
    const pair = el('div', 'kw-pair');
    pair.append(
      side('日本', strokes[ch].j.map(([form, outline]) => glyph(outline, `日本の「${form}」`)), 'ja'),
      side('中国', [glyph(strokes[ch].s, `中国の「${ch}」`)], 'zh'));
    const several = [...forms].length > 1;
    box.append(pair, el('p', 'kw-note', note ||
      (kind === 'f' ? `日本の「${[...forms].join('・')}」は、中国では${several ? 'どちらも' : ''}「${ch}」と書きます。` : '形が少しちがいます。')));
    return box;
  }

  /* ---------- 写字的格子 ---------- */

  function pad(ch, memory, hooks) {
    const box = el('div', 'kw-pad');
    box.dataset.kwPad = ch;
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', '書くところ。指やマウスで1画ずつ書きます');
    shape('path', { d: 'M512 40V984M40 512H984', class: 'kw-guide' },
      box.appendChild(shape('svg', { viewBox: '0 0 1024 1024', 'aria-hidden': 'true' })));
    const target = box.appendChild(el('div', 'kw-target'));
    const item = strokes[ch];
    let writer = null;
    let turn = 0;       // 正在看第几次笔顺（中途重写时，旧的那次不再继续）
    const color = name => getComputedStyle(box).getPropertyValue(name).trim();
    const size = () => Math.round(target.clientWidth) || 300;

    function quiz() {
      hooks.stroke(0, item.s.length);
      writer.quiz({
        leniency: 1.25,
        showHintAfterMisses: memory ? 3 : 2,
        onCorrectStroke: state => hooks.stroke(state.strokeNum + 1, item.s.length),
        onMistake: state => hooks.miss(state.mistakesOnStroke),
        onComplete: state => hooks.done(state.totalMistakes)
      });
    }
    return {
      node: box,
      start() {
        writer = window.HanziWriter.create(target, ch, {
          width: size(), height: size(), padding: 0,
          showCharacter: false, showOutline: !memory,
          strokeColor: color('--navy') || '#16253b', outlineColor: color('--line') || '#dfe3ea',
          drawingColor: color('--blue') || '#21519e', highlightColor: '#e0a21b',
          drawingWidth: 34, strokeAnimationSpeed: 1.2, delayBetweenStrokes: 220,
          charDataLoader: () => ({ strokes: item.s, medians: item.m })
        });
        quiz();
      },
      again() {
        turn += 1;
        writer.cancelQuiz();
        writer.hideCharacter({ duration: 0 });
        if (memory) writer.hideOutline({ duration: 0 });
        quiz();
      },
      watch() {
        const mine = turn += 1;
        writer.cancelQuiz();
        if (memory) writer.showOutline({ duration: 0 });
        writer.animateCharacter({
          onComplete: result => {
            if (result?.canceled) return;
            setTimeout(() => { if (mine === turn && box.isConnected) hooks.watched(); }, 700);
          }
        });
      },
      resize() { if (writer && target.clientWidth) writer.updateDimensions({ width: size(), height: size() }); }
    };
  }

  /* ---------- 练习（全屏的对话框） ---------- */

  function practice(lessonId, ctx, repaint) {
    const dialog = el('dialog', 'kw-dialog');
    dialog.lang = 'ja';
    dialog.setAttribute('aria-labelledby', 'kw-title');
    const audio = document.createElement('audio');
    let list = [];
    let memory = false;
    let index = 0;
    let results = [];
    let current = null;
    let single = false;
    let opener = null;

    // 录音：用网站原来的录音和「設定」里的声音・语速
    async function hear(word, node) {
      const sound = ctx.sound(word.sound);
      if (!sound) return;
      audio.src = `${sound.audio}?v=${encodeURIComponent(sound.audioVersion)}`;
      audio.playbackRate = ctx.speed();
      node.setAttribute('aria-pressed', 'true');
      const off = () => node.setAttribute('aria-pressed', 'false');
      audio.onended = audio.onpause = audio.onerror = off;
      try { await audio.play(); } catch { off(); }
    }

    function open(chars, mode, from, one = false) {
      [list, memory, single, index, results] = [chars, mode, one, 0, []];
      opener = from || opener;
      ctx.stop();
      if (!dialog.open) dialog.showModal();
      show();
    }

    function head(done) {
      const box = el('div', 'kw-head');
      const row = el('div', 'kw-head-row');
      const title = el('h2', '', memory ? '見ないで書く' : 'なぞって書く');
      title.id = 'kw-title';
      title.tabIndex = -1;
      const close = button('icon-button kw-close', '', () => dialog.close(), 'close');
      close.setAttribute('aria-label', '書く練習を閉じる');
      close.append(line(ICON.close));
      row.append(title, el('span', 'kw-count', `${done ? list.length : index + 1} / ${list.length}字`), close);
      const track = el('div', 'kw-track');
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-label', '書いた字');
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', String(list.length));
      track.setAttribute('aria-valuenow', String(results.length));
      list.forEach((_, i) => track.append(el('span', !results[i] ? '' : results[i].ok ? 'is-right' : 'is-wrong')));
      box.append(row, track);
      return box;
    }

    // 例词。不看范字写的时候，要写的字换成□
    function prompt(ch, word) {
      const box = el('div', 'kw-prompt');
      const copy = el('div', 'kw-prompt-copy');
      const text = el('p', 'kw-word');
      text.lang = 'zh-Hans';
      for (const part of word.ch) {
        const mark = part === ch ? el('mark', memory ? 'is-blank' : '', memory ? '' : part) : document.createTextNode(part);
        if (part === ch && memory) mark.setAttribute('aria-label', '書く字');
        text.append(mark);
      }
      const pinyin = el('p', 'kw-py', word.py);
      pinyin.lang = 'zh-Latn';
      const title = el('div', 'kw-word-line');
      title.append(text, pinyin);
      copy.append(title, el('p', 'kw-jp', word.jp));
      const listen = button('kw-listen', '', () => hear(word, listen), 'listen');
      listen.setAttribute('aria-label', `「${memory ? word.jp : word.ch}」を聞く`);
      listen.setAttribute('aria-pressed', 'false');
      listen.append(line(ICON.sound));
      box.append(copy, listen);
      return {
        node: box, listen,
        reveal() {
          box.querySelectorAll('.is-blank').forEach(mark => {
            mark.className = '';
            mark.removeAttribute('aria-label');
            mark.textContent = ch;
          });
        }
      };
    }

    function show() {
      audio.pause();
      current = null;
      const ch = list[index];
      const body = el('div', 'kw-body');
      body.append(el('p', 'kw-loading', 'お手本を読み込んでいます…'));
      dialog.replaceChildren(head(false), body);
      dialog.scrollTop = 0;
      dialog.querySelector('h2').focus({ preventScroll: true });
      const here = () => dialog.open && body.isConnected;
      ready(ch).then(() => {
        if (!here()) return;
        write(ch, body);
        list.slice(index + 1).forEach(next => ready(next).catch(() => {}));
      }, () => {
        if (!here()) return;
        const box = el('div', 'kw-loading');
        box.append(el('p', '', 'お手本を読み込めませんでした。通信を確かめてください。'), button('secondary', 'もう一度読み込む', show, 'retry'));
        body.replaceChildren(box);
      });
    }

    function write(ch, body) {
      const word = wordFor(ch, lessonId);
      const card = prompt(ch, word);
      const feedback = el('p', 'kw-feedback');
      feedback.setAttribute('role', 'status');
      const after = el('div', 'kw-after');
      let helped = false;
      let finished = false;
      const say = (text, result = '') => { feedback.textContent = text; feedback.dataset.result = result; };
      const forward = () => { index += 1; if (index < list.length) show(); else finish(); };

      const next = button('primary kw-next', index === list.length - 1 ? '結果を見る' : '次の字へ', forward, 'next');
      next.hidden = true;
      const skip = button('kw-skip', 'とばす', () => { results.push({ ch, ok: false, skipped: true }); forward(); }, 'skip');

      const paper = pad(ch, memory, {
        stroke(n, total) {
          if (!finished && n < total) say(n ? `${n} / ${total}画` : `1画目から書きましょう（全部で${total}画）`);
        },
        miss(count) { say(count >= (memory ? 3 : 2) ? '光った線が、次の1画です' : 'もう一回！', 'wrong'); },
        done(mistakes) {
          const ok = !memory || (!helped && mistakes <= Math.max(1, Math.floor(strokes[ch].s.length / 5)));
          if (!finished) {
            finished = true;
            const old = record(ch);
            save(ch, memory ? { r: old.r + (ok ? 1 : 0), w: !ok } : { t: old.t + 1 });
            results.push({ ch, ok });
            dialog.querySelector('.kw-head').replaceWith(head(false));
            next.hidden = false;
            skip.hidden = true;
            card.reveal();
            if (memory) after.append(comparison(ch));
          }
          say(ok ? '書けました！' : '最後まで書けました。もう一度練習しましょう', ok ? 'right' : 'wrong');
          hear(word, card.listen);
        },
        watched() {
          if (finished) say('もう一度、1画目からどうぞ');
          paper.again();
        }
      });

      const tools = el('div', 'kw-tools');
      tools.append(
        button('secondary', '書き順を見る', () => { if (!finished) helped = true; say('書き順を見ています'); paper.watch(); }, 'watch'),
        button('secondary', '書き直す', () => { if (finished) say('もう一度、1画目からどうぞ'); paper.again(); }, 'again'),
        skip, next);
      const info = el('div', 'kw-info');
      info.append(card.node);
      if (!memory) info.append(comparison(ch));
      const desk = el('div', 'kw-desk');
      desk.append(paper.node, feedback, tools);
      const columns = el('div', `kw-columns${memory ? '' : ' has-compare'}`);
      columns.append(info, desk, after);
      body.replaceChildren(columns);
      current = paper;
      paper.start();
    }

    function finish() {
      audio.pause();
      current = null;
      const wrong = results.filter(r => !r.ok).map(r => r.ch);
      const traced = results.filter(r => !r.skipped).map(r => r.ch);
      const body = el('div', 'kw-body kw-result');
      body.append(el('p', 'kw-score', `${results.length - wrong.length} / ${list.length}字 ${memory ? '書けました' : 'なぞりました'}`));
      const cells = el('ul', 'kw-cells');
      results.forEach(r => {
        const cell = el('li', r.ok ? 'is-right' : 'is-wrong', r.ch);
        cell.lang = 'zh-Hans';
        cell.setAttribute('aria-label', `${r.ch}（${r.ok ? '書けた' : r.skipped ? 'とばした' : 'もう一度'}）`);
        cells.append(cell);
      });
      body.append(cells);
      if (memory && results.some(r => !r.ok && !r.skipped)) body.append(el('p', 'kw-note', 'まちがえた字は、単語のページの「まちがえた字」から、いつでも書き直せます。'));
      const actions = el('div', 'kw-actions');
      if (!memory && traced.length) actions.append(button('primary', `この${traced.length}字を見ないで書く`, () => open(traced, true, null, single), 'recall'));
      if (memory && wrong.length) actions.append(button('primary', `もう一度書く（${wrong.length}字）`, () => open(wrong, true, null, single), 'retry-wrong'));
      actions.append(button('secondary', '単語のページにもどる', () => dialog.close(), 'back'));
      body.append(actions);
      dialog.replaceChildren(head(true), body);
      dialog.scrollTop = 0;
      dialog.querySelector('h2').focus({ preventScroll: true });
    }

    const resize = () => current?.resize();
    const leave = () => { if (dialog.open) dialog.close(); };
    window.addEventListener('resize', resize);
    window.addEventListener('hashchange', leave);
    window.addEventListener('pagehide', leave);
    dialog.addEventListener('close', () => {
      audio.pause();
      current = null;
      dialog.replaceChildren();
      repaint();
      if (!dialog.isConnected) return;
      const back = opener?.isConnected ? opener : document.querySelector(`[data-kw="${opener?.dataset.kw}"]${opener?.dataset.char ? `[data-char="${opener.dataset.char}"]` : ''}`);
      back?.focus({ preventScroll: true });
    });
    return {
      dialog, open,
      dispose() {
        leave();
        window.removeEventListener('resize', resize);
        window.removeEventListener('hashchange', leave);
        window.removeEventListener('pagehide', leave);
      }
    };
  }

  /* ---------- 単語页最后的卡片 ---------- */

  let active = null;

  // ctx：sound(录音编号) → 录音；speed() → 语速；stop() → 停下正在放的声音
  function mount(slot, lessonId, ctx) {
    active?.dispose();
    active = null;
    if (!slot || !DATA?.lessons[lessonId] || typeof HTMLDialogElement === 'undefined') return;
    const [text, grammar] = DATA.lessons[lessonId].map(part => [...part]);
    const all = [...text, ...grammar];
    const run = active = practice(lessonId, ctx, paint);

    function tile(ch) {
      const [, forms] = DATA.chars[ch];
      const node = button('kw-tile', '', () => run.open([ch], false, node, true), 'tile');
      node.dataset.char = ch;
      const zh = el('span', 'kw-tile-zh', ch);
      zh.lang = 'zh-Hans';
      const ja = el('span', 'kw-tile-ja', [...forms].join('・'));
      ja.lang = 'ja';
      node.append(zh, ja);
      const { r } = record(ch);
      if (r) node.append(el('span', 'kw-tile-done', '✓'));
      node.setAttribute('aria-label', `中国の${ch}、日本の${[...forms].join('・')}。この字を書く${r ? '（書けた）' : ''}`);
      return node;
    }
    function tiles(chars) {
      const box = el('div', 'kw-tiles');
      box.append(...chars.map(tile));
      return box;
    }
    function paint() {
      const card = el('div', 'kw-card');
      card.append(el('h3', '', '日本の漢字とちがう字を書く'), el('p', 'kw-lead', '大きい字が中国、小さい字が日本の漢字です。'), tiles(text));
      if (grammar.length) card.append(el('p', 'kw-lead', '文法の例文に出てくる字'), tiles(grammar));
      const actions = el('div', 'kw-actions');
      const trace = button('primary', `${all.length}字をなぞって書く`, () => run.open(all, false, trace), 'trace');
      const recall = button('secondary', '見ないで書く', () => run.open(all, true, recall), 'memory');
      actions.append(trace, recall);
      const again = missed();
      if (again.length) {
        const retry = button('secondary', `まちがえた字（全${window.DRAMA_COURSE.length}課）${again.length}字`, () => run.open(missed(), true, retry), 'missed');
        actions.append(retry);
      }
      card.append(actions);
      const credit = el('p', 'kw-credit', '書き順：animCJK（Arphic Public License）・Hanzi Writer（MIT License） ');
      const licence = el('a', '', 'ライセンス');
      licence.href = `${BASE}licenses/README.txt`;
      credit.append(licence);
      card.append(credit);
      slot.replaceChildren(card, run.dialog);
    }
    run.paint = paint;
    paint();
  }

  window.DoramaWrite = {
    mount,
    dispose() { active?.dispose(); active = null; },
    reset() {
      records = {};
      try { localStorage.removeItem(KEY); } catch { /* 不能保存的浏览器 */ }
      active?.paint();
    }
  };
})();
