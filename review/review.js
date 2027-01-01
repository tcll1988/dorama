/**
 * 復習：每课 10 题，单词和语法混着出，一屏一题。题目在 data.js。
 *
 * - 答错的第二天再出；答对的 3 天后、7 天后各再出一次，然后算记住。
 * - 课文、拼音、日语和录音都从教材里取。录音按了才响，声音和语速跟着「設定」。
 * - 开口说的题（思い出す、自分のこと、まねして言う）由学生自己判断，不打分。
 * - 记录只存在这台手机 / 电脑里（dorama-review-v1），「学習記録をリセット」时一起清空。
 * 全部关掉：index.html 删掉这三行（review.css、data.js、review.js），「復習」标签也一起消失。
 */
window.DoramaReview = (() => {
  const TEXT = {
    tab: '復習',
    nextText: '最後に、この課の単語と文法を10問で確かめましょう。',
    nextLink: '復習する',
    progress: '進みぐあい',
    pinyin: 'ピンイン',
    askPinyin: 'どの読み方が入る？',
    show: '答えを見る',
    again: 'もう一回',
    knew: '言えた',
    check: 'たしかめる',
    said: '声に出して言えた',
    listen: '聞く',
    listening: '聞いています',
    repeat: 'まねしたら、もう一回',
    listenAgain: 'もう一度聞く',
    done: 'できた',
    next: 'つぎへ',
    yours: 'あなたの答え：',
    sound: '音声を聞く',
    source: '教材で見る',
    own: '自分の文',
    score: '{total}問中 {ok}問できました！',
    perfect: '全部できました！',
    scoreNote: 'まちがえた問題は明日、できた問題は3日後と7日後に出ます。',
    perfectNote: 'できた問題は、3日後と7日後にまた出ます。',
    learned: 'この課の問題は、全部覚えました。',
    nothing: '今日の復習はありません',
    nextDay: 'つぎは {day} です。',
    tomorrow: 'あした',
    remembered: '覚えた',
    redo: 'もう一度やる',
    home: '今日の復習',
    homeLesson: '第{n}課',
    homeCount: '{n}問'
  };
  const TYPES = {
    say:   { name: '思い出す',       ask: '中国語で言ってから、答えを見よう' },
    word:  { name: 'かたまりで覚える', ask: 'どの言葉が入る？' },
    gram:  { name: 'えらぶ',         ask: 'どの言葉が入る？' },
    fix:   { name: 'まちがい直し',    ask: 'おかしい言葉を一つタップ' },
    order: { name: 'ならべる',       ask: '正しい順番にしよう' },
    mine:  { name: '自分のこと',      ask: '自分の文を作って、声に出そう' },
    copy:  { name: 'まねして言う',    ask: '文字を見てから、3回まねしよう' }
  };
  const GOOD = ['いいね！', 'その調子！', 'ばっちり！', 'よく覚えてたね！', 'すごい！', '完ぺき！', 'さすが！', 'やったね！'];
  const SOFT = ['おしい！', 'だいじょうぶ、ここで覚えよう！', 'いいところまで来てる！', 'もう一回、見てみよう！'];

  const KEY = 'dorama-review-v1';
  const STEPS = [1, 3, 7];   // 答错 → 1 天后；连续答对 1 次 → 3 天后、2 次 → 7 天后、3 次 → 记住
  const TIMES = 3;           // 跟读几遍
  const LOCK = 280;          // 换画面后这么多毫秒内的点击不算（防止连点两下跳过去）

  const escape = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
  const questionsOf = lesson => window.DRAMA_REVIEW?.[lesson] || [];
  const keyOf = (lesson, q) => [lesson, q.type, q.id].filter(Boolean).join('-');


  /* ---------- 日期和记录 ---------- */

  let log = {};
  try { log = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* 不能保存的浏览器 */ }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(log)); } catch { /* 只在打开期间记住 */ }
  }

  function day(add = 0) {
    const date = new Date();
    date.setDate(date.getDate() + add);
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  }

  const dayName = text => {
    if (text === day(1)) return TEXT.tomorrow;
    const [, month, date] = text.split('-').map(Number);
    return `${month}月${date}日`;
  };

  // 以前做过、今天该再出的题
  const isDue = record => !!record?.due && record.due <= day() && record.day !== day();

  function record(key, ok) {
    const old = log[key];
    if (ok && old && !isDue(old)) return;   // 还没到日子又做对了：不往后推
    const times = ok ? (old?.times || 0) + 1 : 0;
    log[key] = { times, due: times < STEPS.length ? day(STEPS[times]) : '', day: day(), ok };
    save();
  }


  /* ---------- 字和拼音 ---------- */

  // 「字~拼音~日语~按钮上的字」
  function pair(text) {
    const [zh, py = '', jp = '', label = ''] = text.replace(/^\*/, '').split('~');
    return { zh, py, jp, label: label || zh };
  }

  // 一个词 → 一个字一格
  const split = ({ zh, py }, n = 0) => [...zh].map((ch, i) => ({ ch, py: py.split(' ')[i] || '', n }));

  // 教材里的一句 → 一个字一格 { ch 字, py 拼音, n 第几个词 }；标点是 { mark }
  function cellsOf(id) {
    const words = Object.values(window.DRAMA_VOICE_DATA.entries[id])[0].words;
    const cells = words.flatMap((word, n) => word.punctuation ? [{ mark: word.text }] : word.chars.map(c => ({ ch: c.ch, py: c.py, n })));
    // 文法例句的录音是一个字一个字分的，词的分法在点读数据里
    const lengths = (window.DRAMA_TAP.words[id] || []).map(word => [...word].length);
    if (lengths.length) {
      let n = 0;
      let left = lengths[0];
      for (const cell of cells) {
        if (cell.mark) continue;
        if (!left) left = lengths[++n];
        cell.n = n;
        left -= 1;
      }
    }
    return cells;
  }

  const textOf = cells => cells.map(c => c.ch || '').join('');
  const pinyinOf = cells => cells.map(c => c.py).join('').toLowerCase();

  // 从第 from 格开始找 text，返回 [开始, 结束]（标点不算）
  function locate(cells, text, from = 0) {
    for (let start = from; start < cells.length; start++) {
      let at = start;
      let rest = text;
      while (rest && cells[at] && (cells[at].mark || rest.startsWith(cells[at].ch))) {
        if (cells[at].mark && at === start) break;
        if (cells[at].ch) rest = rest.slice(cells[at].ch.length);
        at += 1;
      }
      if (!rest) return [start, at];
    }
    return null;
  }

  const ruby = cell => `<ruby><span class="hanzi">${escape(cell.ch)}</span><rt lang="zh-Latn">${escape(cell.py)}</rt></ruby>`;

  // 一句话。hide = [开始, 结束]：这几格空着；filled：答完以后填上，标黄
  function lineHtml(cells, hide, filled) {
    const parts = [];
    cells.forEach((cell, i) => {
      if (cell.mark) {
        const last = parts.at(-1);
        if (last) last.mark = (last.mark || '') + cell.mark;
        else parts.push({ cells: [], mark: cell.mark });
        return;
      }
      const gap = !!hide && i >= hide[0] && i < hide[1];
      const last = parts.at(-1);
      if (last && !last.mark && last.n === cell.n && last.gap === gap) last.cells.push(cell);
      else if (last?.gap && gap) last.cells.push(cell);
      else parts.push({ cells: [cell], n: cell.n, gap });
    });
    return `<p class="rv-zh" lang="zh-Hans">${parts.map(part => {
      const word = part.gap && !filled ? '<span class="rv-gap" role="img" aria-label="空欄"></span>'
        : `<span class="rv-word${part.gap ? ' is-filled' : ''}">${part.cells.map(ruby).join('')}</span>`;
      return part.mark ? `<span class="rv-keep">${word}<span class="rv-mark">${escape(part.mark)}</span></span>` : word;
    }).join('')}</p>`;
  }

  // 说明里「」中有汉字、没有假名的是中文
  const whyHtml = text => escape(text).replace(/「([^「」]+)」/g, (all, inner) =>
    /[\u4e00-\u9fff]/.test(inner) && !/[\u3041-\u30ff]/.test(inner) ? `「<span lang="zh-Hans">${inner}</span>」` : all);

  function shuffle(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }


  /* ---------- 声音 ---------- */

  let audio;
  let playing = null;   // { button, done }

  function stop() {
    const last = playing;
    playing = null;
    last?.button?.classList.remove('is-on');
    if (audio && !audio.paused) audio.pause();
  }

  // 录音只在按了按钮以后响。读完（或读不出来）时叫 done，练习不会卡住
  function play(ctx, id, button, done) {
    stop();
    if (!audio) audio = document.createElement('audio');
    const me = playing = { button, done };
    const end = failed => {
      if (playing !== me) return;
      playing = null;
      button?.classList.remove('is-on');
      if (failed) ctx.failed?.();
      done?.();
    };
    const sound = ctx.sound(id);
    button?.classList.add('is-on');
    audio.onended = () => end(false);
    audio.onerror = () => end(true);
    audio.src = `${sound.audio}?v=${encodeURIComponent(sound.audioVersion)}`;
    audio.playbackRate = ctx.speed();
    audio.play().catch(error => { if (error?.name !== 'AbortError') end(true); });
  }

  // 答对时两个短音，当场合成，不用下载
  let synth;
  function chime() {
    try {
      synth ??= new (window.AudioContext || window.webkitAudioContext)();
      synth.resume?.();
      [[880, 0], [1318.5, .09]].forEach(([pitch, delay]) => {
        const tone = synth.createOscillator();
        const volume = synth.createGain();
        const start = synth.currentTime + delay;
        tone.frequency.value = pitch;
        volume.gain.setValueAtTime(.0001, start);
        volume.gain.exponentialRampToValueAtTime(.1, start + .01);
        volume.gain.exponentialRampToValueAtTime(.0001, start + .28);
        tone.connect(volume).connect(synth.destination);
        tone.start(start);
        tone.stop(start + .3);
      });
    } catch { /* 没有声音也能继续 */ }
  }


  /* ---------- 一课的复习 ---------- */

  let active = null;

  const SPEAKER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Zm4 3a7 7 0 0 1 0 8m3-11a11 11 0 0 1 0 14"/></svg>';
  const speaker = (name = TEXT.sound) => `<button type="button" class="rv-sound" data-rv="sound" aria-label="${escape(name)}">${SPEAKER}</button>`;
  const button = (action, label, main = true) => `<button type="button" class="rv-button${main ? ' is-main' : ''}" data-rv="${action}">${escape(label)}</button>`;
  const two = (left, right) => `<div class="rv-two">${left}${right}</div>`;

  function mount(slot, lesson, ctx) {
    dispose();
    if (!slot || !questionsOf(lesson).length) return;

    slot.innerHTML = `
      <section class="panel rv" aria-label="${escape(TEXT.tab)}">
        <h2 class="sr-only">${escape(TEXT.tab)}</h2>
        <div class="rv-head">
          <span class="rv-count"></span>
          <button type="button" class="pref-toggle" data-action="toggle-pref" data-pref="py" aria-pressed="${!document.body.classList.contains('hide-py')}">${escape(TEXT.pinyin)}</button>
          <div class="rv-bar" role="progressbar" aria-label="${escape(TEXT.progress)}" aria-valuemin="0"></div>
        </div>
        <div class="rv-stage" tabindex="-1"></div>
        <div class="rv-foot"></div>
        <p class="sr-only" aria-live="polite"></p>
      </section>`;
    const card = slot.firstElementChild;
    const [count, bar, stage, foot, live] = ['.rv-count', '.rv-bar', '.rv-stage', '.rv-foot', '[aria-live]'].map(name => card.querySelector(name));

    let round = [];        // [{ q, key, ok }]，ok 是 null 表示还没做
    let at = 0;
    let handlers = {};     // 这个画面上的按钮：data-rv 的名字 → 要做的事
    let freshAt = 0;       // 这个画面是什么时候出来的
    let praise = Math.floor(Math.random() * GOOD.length);

    const fullId = q => `drama-${lesson}-${q.id}`;
    const item = id => {
      const own = window.DRAMA_COURSE.find(l => l.id === lesson);
      return [...own.words, ...own.reading, ...(window.DRAMA_VOICE_DATA.grammar[lesson] || [])].find(one => one.id === id);
    };
    const japanese = q => q.jp || item(fullId(q)).jp;

    function screen(stageHtml, footHtml, actions, name = '') {
      if (stageHtml !== null) stage.innerHTML = stageHtml;
      foot.innerHTML = footHtml;
      card.dataset.screen = name;
      handlers = actions;
      freshAt = performance.now();
    }

    card.addEventListener('click', event => {
      const target = event.target.closest('[data-rv]');
      if (!target || target.disabled || performance.now() - freshAt < LOCK) return;
      handlers[target.dataset.rv]?.(target);
    });

    function head() {
      const done = round.filter(one => one.ok !== null).length;
      count.textContent = at < round.length ? `${at + 1} / ${round.length}` : '';
      bar.setAttribute('aria-valuemax', round.length);
      bar.setAttribute('aria-valuenow', done);
      bar.innerHTML = round.map((one, i) => `<i class="${one.ok ? 'is-ok' : one.ok === false ? 'is-ng' : i === at ? 'is-now' : ''}"></i>`).join('');
      bar.hidden = !round.length;
    }

    function settle(ok) {
      round[at].ok = ok;
      record(round[at].key, ok);
      if (ok) chime();
      head();
    }

    function forward() {
      stop();
      at += 1;
      open();
    }

    function open() {
      if (at < round.length) ask(); else finish();
      window.scrollTo({ top: 0, behavior: 'instant' });
      stage.focus({ preventScroll: true });
    }

    const titleHtml = q => `<span class="rv-type">${escape(TYPES[q.type].name)}</span>
      <p class="rv-ask">${escape(q.ask || (q.pinyin && q.hide ? TEXT.askPinyin : TYPES[q.type].ask))}</p>`;
    const meaning = text => `<p class="rv-meaning">${escape(text)}</p>`;

    // 选词、改错、排语序：答完后的说明
    function explain(q, ok, chosen) {
      settle(ok);
      const words = ok ? GOOD[praise++ % GOOD.length] : SOFT[praise++ % SOFT.length];
      const [kind, place] = q.id.split('-');
      const page = kind === 'g' ? `grammar/${place}` : kind === 'r' ? `reading/${place}` : 'words';
      const line = q.hide ? '' : lineHtml(cellsOf(fullId(q)));   // 选词题上面已经是完整的句子
      screen(null, `
        <div class="rv-answer ${ok ? 'is-ok' : 'is-ng'}">
          <div><h3>${escape(words)}</h3>${line}</div>
          ${speaker()}
          ${chosen ? `<p>${escape(TEXT.yours)}<b lang="zh-Hans">${escape(chosen)}</b></p>` : ''}
          <p>${whyHtml(q.why)}</p>
          ${ok ? '' : `<a href="#lesson/${lesson}/${page}">${escape(TEXT.source)}</a>`}
        </div>${button('next', TEXT.next)}`, {
        sound: target => play(ctx, fullId(q), target),
        next: forward
      }, 'answer');
      if (!ok) stage.querySelector('.rv-zh, .rv-slots')?.classList.add('is-shaking');
      live.textContent = `${words} ${textOf(cellsOf(fullId(q)))} ${q.why}`;
      const next = foot.querySelector('[data-rv="next"]');
      next.focus({ preventScroll: true });
      if (next.getBoundingClientRect().bottom > window.innerHeight - 8) next.scrollIntoView({ block: 'end', behavior: 'instant' });
    }

    const draw = {

      // 看日语说中文，再看答案
      say(q) {
        const cue = `${titleHtml(q)}<p class="rv-cue">${escape(japanese(q))}</p>`;
        screen(cue, button('show', TEXT.show), {
          show() {
            screen(`${cue}${lineHtml(cellsOf(fullId(q)))}${q.tip ? `<p class="rv-tip">${whyHtml(q.tip)}</p>` : ''}`,
              speaker() + two(button('again', TEXT.again, false), button('knew', TEXT.knew)), {
                sound: target => play(ctx, fullId(q), target),
                again() { settle(false); forward(); },
                knew() { settle(true); forward(); }
              }, 'shown');
            live.textContent = textOf(cellsOf(fullId(q)));
          }
        });
      },

      // 选词：词组和语法
      choose(q) {
        const cells = cellsOf(fullId(q));
        const hide = locate(cells, q.hide);
        const right = cells.slice(...hide).filter(c => c.ch).map(c => ({ ...c, py: c.py.toLowerCase() }));
        const options = shuffle([{ ok: true, cells: right }, ...q.other.map(text => ({ ok: false, cells: split(pair(text)) }))]);
        const sentence = filled => titleHtml(q) + lineHtml(cells, hide, filled) + meaning(japanese(q));
        screen(sentence(false), `<div class="rv-options">${options.map((option, i) => `
          <button type="button" class="rv-option" data-rv="option" data-n="${i}" lang="zh-Hans">${q.pinyin
            ? `<b lang="zh-Latn">${escape(pinyinOf(option.cells))}</b>` : option.cells.map(ruby).join('')}</button>`).join('')}</div>`, {
          option(target) {
            const option = options[target.dataset.n];
            stage.innerHTML = sentence(true);
            explain(q, option.ok, option.ok ? '' : q.pinyin ? pinyinOf(option.cells) : textOf(option.cells));
          }
        });
      },

      // 点出不对的词
      fix(q) {
        const cells = cellsOf(fullId(q));
        let from = 0;
        const words = q.bad.split('|').map(text => {
          if (text.startsWith('*')) return { wrong: true, cells: split(pair(text)) };
          const range = locate(cells, text, from);
          from = range[1];
          return { cells: cells.slice(...range).filter(c => c.ch) };
        });
        const sentence = state => `${titleHtml(q)}<div class="rv-zh">${words.map((word, i) => `
          <button type="button" class="rv-tile ${state(word, i)}" data-rv="word" data-n="${i}" lang="zh-Hans">${word.cells.map(ruby).join('')}</button>`).join('')}</div>${meaning(japanese(q))}`;
        screen(sentence(() => ''), '', {
          word(target) {
            const chosen = Number(target.dataset.n);
            stage.innerHTML = sentence((word, i) => word.wrong ? 'is-wrong' : i === chosen ? 'is-chosen' : '');
            explain(q, !!words[chosen].wrong);
          }
        });
      },

      // 排语序：点一下放上去，再点一下拿下来
      order(q) {
        const cells = cellsOf(fullId(q));
        let from = 0;
        const words = q.parts.split('|').map(text => {
          const range = locate(cells, text.replace('+', ''), from);
          from = range[1];
          return { fixed: text.endsWith('+'), cells: cells.slice(...range).filter(c => c.ch) };
        });
        const fixed = words.filter(word => word.fixed);
        const free = words.filter(word => !word.fixed);
        const right = textOf(cells);
        let tiles = shuffle(free);
        if (textOf(tiles.flatMap(t => t.cells)) === textOf(free.flatMap(t => t.cells))) tiles = [...tiles.slice(1), tiles[0]];
        const placed = [];
        const tileHtml = (i, action) => `
          <button type="button" class="rv-tile" data-rv="${action}" data-n="${i}" lang="zh-Hans">${q.pinyin
            ? `<b lang="zh-Latn">${escape(pinyinOf(tiles[i].cells))}</b>` : tiles[i].cells.map(ruby).join('')}</button>`;
        const paint = () => {
          stage.innerHTML = `${titleHtml(q)}${meaning(japanese(q))}<div class="rv-zh rv-slots">${fixed.map(word =>
            `<span class="rv-word" lang="zh-Hans">${word.cells.map(ruby).join('')}</span>`).join('')}${placed.map(i => tileHtml(i, 'back')).join('')}</div>`;
          foot.innerHTML = `<div class="rv-zh rv-tiles">${tiles.map((_, i) => placed.includes(i) ? '' : tileHtml(i, 'tile')).join('')}</div>${button('check', TEXT.check)}`;
          foot.querySelector('[data-rv="check"]').disabled = placed.length < tiles.length;
        };
        screen('', '', {
          tile(target) { placed.push(Number(target.dataset.n)); paint(); },
          back(target) { placed.splice(placed.indexOf(Number(target.dataset.n)), 1); paint(); },
          check() {
            const answer = textOf([...fixed, ...placed.map(i => tiles[i])].flatMap(word => word.cells));
            explain(q, answer === right || !!q.also?.includes(answer));
          }
        });
        paint();
      },

      // 换成自己的事
      mine(q) {
        const chosen = q.pick.map((_, i) => q.start?.[i] ?? 0);
        const paint = () => {
          const words = q.pick.map((row, i) => pair(row[chosen[i]]));
          const cells = q.say.split('|').flatMap((part, n) => {
            const own = part.match(/^\{(\d)\}$/);
            if (own) return split(words[own[1]], n);
            return part.includes('~') ? split(pair(part), n) : [{ mark: part }];
          });
          stage.innerHTML = titleHtml(q) + lineHtml(cells) + meaning(q.jp.replace(/\{(\d)\}/g, (_, i) => words[i].jp));
          foot.innerHTML = `${q.pick.map((row, i) => {
            const names = row.map(text => pair(text).label);
            const longest = Math.max(...names.map(name => [...name].length));
            const columns = longest > 2 ? (longest > 3 && names.length === 4 ? 2 : 0) : names.length <= 5 ? names.length : names.length <= 8 ? 4 : 5;
            return `${q.title ? `<p class="rv-row-title">${escape(q.title[i])}</p>` : ''}
              <div class="rv-pick${columns ? ' is-grid" style="grid-template-columns:repeat(' + columns + ',1fr)' : ''}">${names.map((name, n) => `
                <button type="button" data-rv="pick" data-row="${i}" data-n="${n}" aria-pressed="${chosen[i] === n}"${
                  q.differ && chosen[1 - i] === n ? ' disabled' : ''}${/[\u4e00-\u9fff]/.test(name) && !/[\u3041-\u30ff]/.test(name) ? ' lang="zh-Hans"' : ''}>${escape(name)}</button>`).join('')}</div>`;
          }).join('')}${button('said', TEXT.said)}`;
        };
        screen('', '', {
          pick(target) {
            const { row, n } = target.dataset;
            chosen[row] = Number(n);
            paint();
            foot.querySelector(`[data-row="${row}"][data-n="${n}"]`).focus({ preventScroll: true });
          },
          said() { settle(true); forward(); }
        });
        paint();
      },

      // 先看文字，再听着说 3 遍：读完才能按下一遍
      copy(q) {
        let times = 0;
        const dots = () => `<div class="rv-dots" role="img" aria-label="${times} / ${TIMES}">${Array.from({ length: TIMES }, (_, i) => `<i class="${i < times ? 'is-on' : ''}"></i>`).join('')}</div>`;
        const show = () => `${titleHtml(q)}${lineHtml(cellsOf(fullId(q)))}${meaning(japanese(q))}${q.tip ? `<p class="rv-tip">${whyHtml(q.tip)}</p>` : ''}${dots()}`;
        const listen = target => {
          target.disabled = true;
          target.textContent = TEXT.listening;
          play(ctx, fullId(q), null, () => {
            times += 1;
            stage.querySelector('.rv-dots').outerHTML = dots();
            if (times < TIMES) screen(null, button('listen', TEXT.repeat), { listen });
            else screen(null, two(button('more', TEXT.listenAgain, false), button('done', TEXT.done)), {
              more: () => play(ctx, fullId(q)),
              done() { settle(true); forward(); }
            }, 'copied');
            foot.querySelector('.is-main').focus({ preventScroll: true });
          });
        };
        screen(show(), button('listen', TEXT.listen), { listen });
      }
    };

    function ask() {
      const { q } = round[at];
      head();
      live.textContent = '';
      (draw[q.type] || draw.choose)(q);
    }

    function finish() {
      const ok = round.filter(one => one.ok).length;
      const dueOf = one => log[one.key]?.due;
      head();
      live.textContent = '';
      const note = ok < round.length ? TEXT.scoreNote : round.some(dueOf) ? TEXT.perfectNote : TEXT.learned;
      const rows = round.map((one, i) => {
        const text = one.q.id ? item(fullId(one.q)).ch : TEXT.own;
        return `<li class="${one.ok ? '' : 'is-ng'}"><span${one.q.id ? ' lang="zh-Hans"' : ''}>${escape(text)}</span>
          <small>${escape(dueOf(one) ? dayName(dueOf(one)) : TEXT.remembered)}</small>
          ${one.q.id ? speaker(`${TEXT.sound}：${text}`).replace('data-rv', `data-n="${i}" data-rv`) : ''}</li>`;
      }).join('');
      screen(`<p class="rv-score">${escape(ok < round.length ? fill(TEXT.score, { total: round.length, ok }) : TEXT.perfect)}</p>
        <p>${escape(note)}</p><ol class="rv-list">${rows}</ol>`, button('redo', TEXT.redo, false), {
        sound: target => play(ctx, fullId(round[target.dataset.n].q), target),
        redo
      }, 'result');
    }

    // 今天没有要做的题
    function rest() {
      const next = questionsOf(lesson).map(q => log[keyOf(lesson, q)]?.due).filter(Boolean).sort()[0];
      head();
      screen(`<p class="rv-score">${escape(TEXT.nothing)}</p><p>${escape(next ? fill(TEXT.nextDay, { day: dayName(next) }) : TEXT.learned)}</p>`,
        button('redo', TEXT.redo, false), { redo }, 'result');
    }

    function redo() {
      round = questionsOf(lesson).map(q => ({ q, key: keyOf(lesson, q), ok: null }));
      at = 0;
      open();
    }

    // 今天的题：没做过的、到日子的，加上今天已经做完的（中途离开，回来接着做）
    function start() {
      round = questionsOf(lesson).map(q => ({ q, key: keyOf(lesson, q) }))
        .filter(({ key }) => !log[key] || log[key].day === day() || isDue(log[key]))
        .map(one => ({ ...one, ok: log[one.key]?.day === day() ? log[one.key].ok : null }));
      round.sort((a, b) => (a.ok === null) - (b.ok === null));
      at = round.filter(one => one.ok !== null).length;
      if (!round.length) rest(); else if (at < round.length) ask(); else finish();
    }

    active = { start };
    start();
  }

  function dispose() {
    stop();
    active = null;
  }

  // レッスン一覧：有到日子的题时，写出是哪几课
  function homeHtml() {
    const lessons = Object.keys(window.DRAMA_REVIEW || {}).map(Number)
      .map(lesson => ({ lesson, n: questionsOf(lesson).filter(q => isDue(log[keyOf(lesson, q)])).length }))
      .filter(one => one.n);
    return lessons.length ? `
        <nav class="rv-home" aria-label="${escape(TEXT.home)}"><b>${escape(TEXT.home)}</b>${lessons.map(({ lesson, n }) => `
          <a href="#lesson/${lesson}/review">${escape(fill(TEXT.homeLesson, { n: lesson }))}<small>${escape(fill(TEXT.homeCount, { n }))}</small></a>`).join('')}
        </nav>` : '';
  }

  return {
    tab: TEXT.tab,
    next: { text: TEXT.nextText, link: TEXT.nextLink },
    count: lesson => questionsOf(lesson).length,
    mount, dispose, homeHtml,
    reset() {
      log = {};
      try { localStorage.removeItem(KEY); } catch { /* 不能保存的浏览器 */ }
      active?.start();
    },
    // 检查题目用（tests/study-check.js）
    check: { cellsOf, textOf, locate, pair, keyOf }
  };
})();
