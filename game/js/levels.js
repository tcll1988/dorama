/* 「ドラマで中国語を学ぼう」の course-data.js（window.DRAMA_COURSE）から、課ごとのステージを作る。
   漢字・ピンイン・日本語の意味は教材のデータをそのまま使う（ここでは変更しない）。
   録音は教材の「単語」ページと同じもの：voice-data.js（window.DRAMA_VOICE_DATA）を単語IDで引く
   （audio/female/lessonNN/word-NN.mp3 または audio/male/…）。TTS・読み上げは使わない。 */
(function () {
  'use strict';
  var COURSE = window.DRAMA_COURSE || [];
  var VOICE = (window.DRAMA_VOICE_DATA && window.DRAMA_VOICE_DATA.entries) || {};
  var CFG = window.DRAMA_GAME_CONFIG || {};
  var OV = window.DRAMA_GAME_OVERRIDES || {};
  var EXCLUDE = CFG.excludeWords || OV.EXCLUDE || {};
  function hanCount(h) { return (h.match(/[\u3400-\u9fff]/g) || []).length; }

  // 声：設定 → URLの ?voice= → 教材ページの設定（drama-preferences は読むだけ）→ 女性
  function pickVoice() {
    if (CFG.voice === 'female' || CFG.voice === 'male') return CFG.voice;
    var v = null;
    try { v = new URLSearchParams(location.search).get('voice'); } catch (e) { }
    if (v === 'female' || v === 'male') return v;
    try { var p = JSON.parse(localStorage.getItem('drama-preferences') || 'null'); if (p && (p.voice === 'female' || p.voice === 'male')) return p.voice; } catch (e) { }
    return 'female';
  }
  var voice = pickVoice();
  function audioEntry(id) { var c = VOICE[id]; return c ? (c[voice] || c.female || c.male || null) : null; }

  function excluded(id, kind) { var x = EXCLUDE[id]; return !!x && (x.indexOf('all') >= 0 || x.indexOf(kind) >= 0); }
  function toWord(e, lesson) {
    var py = e.py, syl;
    if (OV.SYL && OV.SYL[e.id]) {
      syl = OV.SYL[e.id].map(function (a, i) { return { base: a[0], tone: a[1], sep: '', cap: false, erhua: /r$/.test(a[0]) && a[0] !== 'er' }; });
      if (window.Pinyin.render(syl) !== py) syl = null; // 表記と合わないときは使わない
    } else syl = window.Pinyin.segment(py, hanCount(e.ch));
    var a = audioEntry(e.id);
    var listenable = !!(a && a.audio) && !excluded(e.id, 'listen');
    return {
      id: e.id, h: e.ch, pinyin: py, ja: e.jp, lesson: lesson.id, entry: e,
      syl: syl || [], plain: syl ? window.Pinyin.plain(syl) : py,
      nsyl: syl ? syl.length : hanCount(e.ch),
      toneable: !!syl && syl.some(function (s) { return s.tone >= 1 && s.tone <= 4; }) && !excluded(e.id, 'tone'),
      meaningOk: !excluded(e.id, 'meaning'),
      listenable: listenable, hasAudio: !!(a && a.audio),
      audio: a ? a.audio + (a.audioVersion ? '?v=' + a.audioVersion : '') : ''
    };
  }
  var data = null;
  function build() {
    if (data) return data;
    var words = [], stages = [];
    COURSE.forEach(function (L, i) {
      var ws = (L.words || []).filter(function (e) { return !excluded(e.id, 'all'); }).map(function (e) { return toWord(e, L); });
      ws.forEach(function (w) { w.s = i; });
      stages.push({ name: '第' + L.id + '話　' + L.title, lesson: L.id, title: L.title, ja: L.japanese, words: ws });
      words = words.concat(ws);
    });
    data = { level: 1, words: words, stages: stages };
    return data;
  }
  window.GameLevels = {
    build: build, voice: function () { return voice; },
    counts: function () { return { 1: build().words.length }; },
    audioSrc: function (w) { return '../' + w.audio; },
    noAudio: function () { return build().words.filter(function (w) { return !w.hasAudio; }); }
  };
})();
