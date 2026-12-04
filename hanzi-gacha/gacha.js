(() => {
  'use strict';

  const course = window.DRAMA_COURSE;
  const catalog = window.DRAMA_VOICE_DATA.entries;
  const config = window.DRAMA_CONFIG;
  const storageKey = 'dorama-word-gacha-v1';
  const voices = ['female', 'male'];
  const allWords = new Map(course.flatMap(lesson => lesson.words.map(word => [word.id, word])));
  const $ = selector => document.querySelector(selector);
  const audio = new Audio();
  audio.preload = 'none';
  let audioRequest = 0;
  let cannotSave = false;

  function read(key) {
    try {
      return JSON.parse(localStorage.getItem(key)) || {};
    } catch {
      return {};
    }
  }

  const saved = read(storageKey);
  const owned = new Set(Array.isArray(saved.owned) ? saved.owned.filter(id => allWords.has(id)) : []);
  const review = new Map();
  for (const id of allWords.keys()) {
    const entry = saved.review?.[id];
    if (!entry || typeof entry !== 'object') continue;
    review.set(id, { correct: validCount(entry.correct), retry: entry.retry === true });
  }
  let coins = validCount(saved.coins, 3);

  function validCount(value, fallback = 0) {
    return Number.isSafeInteger(value) && value >= 0 ? value : fallback;
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ coins, owned: [...owned], review: Object.fromEntries(review) }));
    } catch {
      cannotSave = true;
      notice('このブラウザでは進み具合を保存できません。このページを開いている間は遊べます。');
    }
  }

  const params = new URLSearchParams(location.search);
  const prefs = read('drama-preferences');
  const returnView = ['reading', 'words', 'grammar'].includes(params.get('from')) ? params.get('from') : 'words';
  let lesson = course.find(item => item.id === Number(params.get('lesson'))) || course[0];
  let voice = voices.includes(params.get('voice')) ? params.get('voice') : prefs.voice;
  if (!voices.includes(voice)) voice = 'female';
  const speed = config.speeds.some(item => item.value === prefs.speed) ? prefs.speed : config.defaultSpeed;
  let view = 'draw';
  let mode = 'meaning';
  let question;
  let previousId;
  const seen = new Set();
  const machine = $('#machine'), knob = $('#knob'), opener = $('#open-capsule');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const palette = ['#f07577','#e6a842','#67b7a4','#9e95db','#ed9862'];
  let phase = 'idle', pending = null, machineToken = 0, gesture = null, swallowClickUntil = 0;
  let sound;
  function clickSound(kind) {
    if (!$('#machine-sound').checked || motion.matches) return;
    try {
      const Factory = window.AudioContext || window.webkitAudioContext;
      if (!Factory) return;
      sound ||= new Factory();
      if (sound.state==='suspended') sound.resume().catch(()=>{});
      const at=sound.currentTime, low=kind==='drop';
      for (let i=0;i<(kind==='turn'?3:1);i++) {
        const tone=sound.createOscillator(), gain=sound.createGain(), t=at+i*.074;
        tone.type=low?'sine':'triangle';
        tone.frequency.setValueAtTime(low?224:kind==='open'?540:295-i*25,t);
        tone.frequency.exponentialRampToValueAtTime(low?85:125,t+.065);
        gain.gain.setValueAtTime(.0001,t);
        gain.gain.exponentialRampToValueAtTime(low?.12:.055,t+.006);
        gain.gain.exponentialRampToValueAtTime(.0001,t+.09);
        tone.connect(gain);gain.connect(sound.destination);
        tone.start(t);tone.stop(t+.10);
      }
    } catch (_) {}
  }
  function resetMachine() {
    machineToken++; pending=null; phase='idle'; gesture=null; swallowClickUntil=0;
    knob.style.removeProperty('--turn');
    knob.removeAttribute('data-moving');
    machine.dataset.phase='idle';
    opener.hidden=true;opener.disabled=false;
  }


  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(label, className, action) {
    const node = element('button', className, label);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }

  function notice(message = '') {
    $('#notice').textContent = message || (cannotSave ? '進み具合は、このページを開いている間だけ保持されます。' : '');
  }

  function stopAudio() {
    audioRequest++;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }

  async function play(item) {
    stopAudio();
    notice();
    const request = audioRequest;
    const choices = catalog[item.id];
    // Dialogue recordings keep the voice of the speaker in the original lesson.
    const entry = choices?.[voice] || Object.values(choices || {})[0];
    if (!entry) {
      notice('この単語の音声は利用できません。');
      return;
    }
    audio.src = `../${entry.audio}?v=${encodeURIComponent(entry.audioVersion)}`;
    audio.playbackRate = speed;
    try {
      await audio.play();
    } catch {
      if (request === audioRequest) notice('音声を再生できませんでした。もう一度押してください。');
    }
  }

  audio.addEventListener('error', () => {
    if (audio.getAttribute('src')) notice('音声を読み込めませんでした。もう一度押してください。');
  });

  function updateLinks() {
    $('#back-link').href = `../index.html#lesson/${lesson.id}/${returnView}`;
    params.set('lesson', String(lesson.id));
    params.set('voice', voice);
    try {
      history.replaceState(null, '', `?${params}`);
    } catch {
      // A folder opened directly can restrict URL updates; the lesson still works.
    }
  }

  function wallet() {
    $('#coin-count').textContent = `${coins} コイン`;
  }

  function wordDetails(word, titleId) {
    const title = element('h2', '', word.ch);
    title.id = titleId;
    title.lang = 'zh-Hans';
    title.tabIndex = -1;
    const pinyin = element('p', 'pinyin', word.py);
    pinyin.lang = 'zh-Latn';
    const head = element('div', 'word-details');
    head.append(title, pinyin, element('p', 'gloss', word.jp),
      button('▶ 発音を聞く', 'secondary word-audio', () => play(word)));
    return head;
  }

  function exampleFor(word) {
    for (const line of lesson.reading) {
      const recording = Object.values(catalog[line.id] || {})[0];
      let start = 0;
      for (const part of recording?.words || []) {
        if (part.text === word.ch) return { line, start };
        start += part.text.length;
      }
      start = line.ch.indexOf(word.ch);
      if (word.ch.length > 1 && start >= 0) return { line, start };
    }
    return null;
  }

  function displayWord(panel, word, titleId, label) {
    panel.replaceChildren();
    if (label) panel.append(element('p', 'word-note', label));
    panel.append(wordDetails(word, titleId));
    const match = exampleFor(word);
    if (!match) return;
    const { line, start } = match;
    const example = element('div', 'example');
    const text = element('p', 'example-cn');
    text.lang = 'zh-Hans';
    text.append(line.ch.slice(0, start), element('mark', '', word.ch), line.ch.slice(start + word.ch.length));
    example.append(element('h3', '', '本文ではこう使う'), text, element('p', '', line.jp),
      button('▶ 本文の一文を聞く', 'secondary', () => play(line)));
    panel.append(example);
  }

  function renderDraw(revealed) {
    const count = lesson.words.filter(word => owned.has(word.id)).length;
    const complete = count === lesson.words.length;
    const idle=phase==='idle', canDraw=idle && !complete && coins>0;
    machine.dataset.phase=phase;
    knob.disabled=!canDraw;
    opener.hidden=phase!=='ready' && phase!=='opening';
    opener.disabled=phase!=='ready';
    $('#draw-button').disabled = !canDraw;
    $('#draw-button').hidden = !idle;
    $('#machine-status').textContent = phase==='rolling' ? 'ガラガラ… カプセルが出ます。' :
      phase==='ready' ? 'カプセルが出ました。「開ける」を押しましょう。' :
      phase==='opening' ? 'カプセルを開けています…' :
      complete ? 'この課のガチャはコンプリート！' :
      coins<1 ? 'コインがありません。復習に挑戦しましょう。' :
      'つまみを右に回すか、押してスタート。';
    $('#draw-button').textContent = complete ? 'この課のカードをコンプリート！' : 'ガチャを回す · 1コイン';
    $('#to-review').hidden = !idle || (!complete && coins > 0);
    $('#to-review').textContent = complete ? '集めた単語を復習する' : '復習してコインをためる';
    $('#draw-hint').textContent = complete ? '図鑑でカードを見直せます。' : coins === 0 ? '復習で1問正解すると、もう1回引けます。' : 'この課の、まだ持っていないカードが出ます。機械は1回1コインです。';
    const panel = $('#draw-result');
    panel.classList.toggle('is-revealed', Boolean(revealed));
    const lastId = [...owned].findLast(id => lesson.words.some(word => word.id === id));
    const word = revealed || allWords.get(lastId);
    $('#draw-progress').textContent = `第${lesson.id}課 · ${count} / ${lesson.words.length} 枚`;
    updateMeter('#draw-meter', count);
    if (!idle) {
      panel.replaceChildren(element('div','empty-card',phase==='ready'?'カプセルを開けると単語が出ます。':'どの単語が出るかな？'));
    } else if (word) {
      displayWord(panel, word, 'draw-word', revealed ? '新しいカード' : '');
    } else {
      const empty = element('div', 'empty-card');
      const art = element('div', 'card-stack');
      art.setAttribute('aria-hidden', 'true');
      art.append(element('span', 'capsule-mark'));
      empty.append(art, element('h2', '', '最初のカードを引こう'),
        element('p', '', 'カードで意味や発音を確かめられます。'));
      panel.replaceChildren(empty);
    }
  }

  function updateMeter(selector, count) {
    const meter = $(selector);
    meter.max = lesson.words.length;
    meter.value = count;
  }

  function choose(items) {
    return items[Math.floor(Math.random() * items.length)];
  }

  function draw() {
    const remaining = lesson.words.filter(word => !owned.has(word.id));
    if (phase!=='idle' || !remaining.length || coins<1 || view!=='draw') return;
    stopAudio();
    pending=choose(remaining);
    machine.style.setProperty('--capsule',choose(palette));
    phase='rolling';
    const token=++machineToken;
    knob.setAttribute('data-moving','');
    notice();
    clickSound('turn');
    renderDraw();
    setTimeout(()=>{
      if(token!==machineToken) return;
      knob.style.removeProperty('--turn');knob.removeAttribute('data-moving');
      phase='ready';clickSound('drop');renderDraw();
      opener.focus({preventScroll:true});
    },motion.matches?30:1170);
  }

  function openCapsule() {
    if(phase!=='ready' || !pending || coins<1) return;
    const word=pending, token=machineToken;
    phase='opening';
    clickSound('open');
    renderDraw();
    setTimeout(()=>{
      if(token!==machineToken) return;
      phase='idle';pending=null;
      owned.add(word.id);coins--;question=null;
      wallet();save();renderDraw(word);
      const heading=$('#draw-word');
      heading?.focus({preventScroll:true});
      heading?.scrollIntoView({block:'nearest',behavior:'instant'});
    },motion.matches?20:390);
  }

  function angle(event, center) {
    return Math.atan2(event.clientY-center.y,event.clientX-center.x)*180/Math.PI;
  }

  knob.addEventListener('pointerdown',event=>{
    if(knob.disabled || event.button!==0 || !event.isPrimary) return;
    const r=knob.querySelector('.knob-dial').getBoundingClientRect();
    const center={x:r.left+r.width/2,y:r.top+r.height/2};
    gesture={id:event.pointerId,center,last:angle(event,center),turn:0,travel:0};
    knob.setPointerCapture?.(event.pointerId);
  });
  knob.addEventListener('pointermove',event=>{
    if(!gesture||gesture.id!==event.pointerId) return;
    const next=angle(event,gesture.center);
    const diff=((next-gesture.last+540)%360)-180;
    gesture.last=next;
    gesture.turn=Math.max(-30,Math.min(200,gesture.turn+diff));
    gesture.travel+=Math.abs(diff);
    if(!motion.matches) knob.style.setProperty('--turn',`${gesture.turn}deg`);
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) knob.addEventListener(type,event=>{
    if(!gesture||gesture.id!==event.pointerId) return;
    const {turn,travel}=gesture;
    gesture=null;
    if(travel>=14) swallowClickUntil=performance.now()+400;
    if(type==='pointerup' && turn>=43) draw();
    if(phase==='idle') knob.style.removeProperty('--turn');
  });
  knob.addEventListener('click',e=>{
    if(e.detail!==0 && performance.now()<swallowClickUntil) return;
    draw();
  });
  opener.addEventListener('click',openCapsule);

  function renderCollection() {
    const count = lesson.words.filter(word => owned.has(word.id)).length;
    $('#collection-progress').textContent = `第${lesson.id}課 ${count} / ${lesson.words.length} 枚 · 全レッスン ${owned.size} / ${allWords.size} 枚`;
    updateMeter('#collection-meter', count);
    const tiles = lesson.words.map(word => {
      if (!owned.has(word.id)) return element('div', 'collection-card locked', '未獲得');
      const tile = button('', 'collection-card', () => {
        displayWord($('#dialog-card'), word, 'dialog-word', `第${lesson.id}課のカード`);
        $('#word-dialog').showModal();
      });
      const hanzi = element('strong', '', word.ch);
      hanzi.lang = 'zh-Hans';
      tile.append(hanzi, element('span', '', word.jp));
      if (review.get(word.id)?.retry) tile.append(element('small', '', '要復習'));
      return tile;
    });
    $('#collection-grid').replaceChildren(...tiles);
  }

  function shuffle(items) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function answerLabel(word) {
    return mode === 'meaning' ? word.jp : word.ch;
  }

  function newQuestion() {
    stopAudio();
    const collected = lesson.words.filter(word => owned.has(word.id));
    const pool = collected.length ? collected : lesson.words;
    let available = pool.filter(word => !seen.has(word.id));
    if (!available.length) {
      seen.clear();
      available = pool.length > 1 ? pool.filter(word => word.id !== previousId) : pool;
    }
    const needsReview = available.filter(word => review.get(word.id)?.retry);
    const candidates = needsReview.length ? needsReview : available;
    const fewestCorrect = Math.min(...candidates.map(word => review.get(word.id)?.correct || 0));
    const word = choose(candidates.filter(word => (review.get(word.id)?.correct || 0) === fewestCorrect));
    seen.add(word.id);
    previousId = word.id;

    const distinct = new Set([answerLabel(word).normalize('NFKC').trim()]);
    const distractors = [];
    const pronunciation = value => value.py.normalize('NFC').toLowerCase().replace(/\s+/g, '');
    for (const candidate of shuffle(lesson.words)) {
      const label = answerLabel(candidate).normalize('NFKC').trim();
      if (distinct.has(label) || (mode === 'listening' && pronunciation(candidate) === pronunciation(word))) continue;
      distinct.add(label);
      distractors.push(candidate);
      if (distractors.length === 3) break;
    }
    question = { word, options: shuffle([word, ...distractors]), answer: null };
    renderQuestion();
  }

  function markAnswer(chosen) {
    if (question.answer) return;
    const correct = chosen === question.word;
    const id = question.word.id;
    const record = review.get(id) || { correct: 0, retry: false };
    question.answer = chosen;
    if (correct) {
      record.correct++;
      coins++;
      wallet();
    }
    record.retry = !correct;
    review.set(id, record);
    save();
    renderQuestion();
    $('#answer-feedback').focus({ preventScroll: true });
    $('#answer-feedback').scrollIntoView({ block: 'nearest' });
  }

  function renderQuestion() {
    const { word, options, answer } = question;
    $('#review-scope').textContent = lesson.words.some(item => owned.has(item.id)) ? '集めたカードから出題 · 正解で1コイン' : 'この課の単語から出題 · 正解で1コイン';
    const prompt = element('div', 'question-stage');
    prompt.append(element('p', 'question-prompt', mode === 'meaning' ? 'この単語の意味は？' : '音声を聞いて、単語を選びましょう。'));
    if (mode === 'meaning') {
      const hanzi = element('p', 'question-word', word.ch);
      hanzi.lang = 'zh-Hans';
      prompt.append(hanzi);
    } else {
      prompt.append(button('▶ 問題を聞く', 'secondary', () => play(word)));
    }
    const content = [prompt];
    const answers = element('div', 'answers');
    for (const option of options) {
      const choice = button(answerLabel(option), 'secondary answer', () => markAnswer(option));
      choice.disabled = Boolean(answer);
      if (mode === 'listening') choice.lang = 'zh-Hans';
      if (answer && option === word) choice.classList.add('correct');
      if (answer === option && option !== word) choice.classList.add('incorrect');
      answers.append(choice);
    }
    content.push(answers);
    if (answer) {
      const feedback = element('div', 'feedback');
      feedback.id = 'answer-feedback';
      feedback.tabIndex = -1;
      feedback.append(element('strong', '', answer === word ? '正解！ 1コイン獲得' : '正解を聞いて、もう一度覚えよう。'),
        wordDetails(word, 'review-word'));
      const actions = element('div', 'feedback-actions');
      actions.append(button('次の問題', 'primary', () => {
        newQuestion();
        $('#question button').focus();
      }), button('ガチャに戻る', 'secondary', () => showView('draw', true)));
      feedback.append(actions);
      content.push(feedback);
    }
    $('#question').replaceChildren(...content);
  }

  function showView(next, focus = false) {
    stopAudio();
    notice();
    resetMachine();
    view = next;
    for (const tab of document.querySelectorAll('[data-view]')) {
      const active = tab.dataset.view === view;
      tab.setAttribute('aria-pressed', String(active));
      $(`#view-${tab.dataset.view}`).hidden = !active;
      if (active && focus) tab.focus();
    }
    if (view === 'draw') renderDraw();
    if (view === 'collection') renderCollection();
    if (view === 'review' && !question) newQuestion();
    else if (view === 'review') renderQuestion();
  }

  for (const item of course) {
    const option = element('option', '', `第${item.id}課　${item.japanese}`);
    option.value = String(item.id);
    $('#lesson-select').append(option);
  }
  $('#lesson-select').value = String(lesson.id);
  $('#voice-select').value = voice;
  $('#lesson-select').addEventListener('change', event => {
    lesson = course.find(item => item.id === Number(event.target.value)) || lesson;
    seen.clear();
    previousId = undefined;
    question = null;
    updateLinks();
    showView(view);
  });
  $('#voice-select').addEventListener('change', event => {
    voice = event.target.value;
    stopAudio();
    notice();
    updateLinks();
  });
  for (const tab of document.querySelectorAll('[data-view]')) {
    tab.addEventListener('click', () => showView(tab.dataset.view));
  }
  for (const control of document.querySelectorAll('[data-go]')) {
    control.addEventListener('click', () => showView(control.dataset.go, true));
  }
  for (const control of document.querySelectorAll('[data-mode]')) {
    control.addEventListener('click', () => {
      if (mode === control.dataset.mode) return;
      mode = control.dataset.mode;
      for (const button of document.querySelectorAll('[data-mode]')) {
        button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
      }
      seen.clear();
      previousId = undefined;
      newQuestion();
    });
  }
  $('#draw-button').addEventListener('click', draw);
  $('#to-review').addEventListener('click', () => showView('review', true));
  $('#word-dialog').addEventListener('close', stopAudio);
  window.addEventListener('pagehide', stopAudio);
  updateLinks();
  wallet();
  renderDraw();
})();
