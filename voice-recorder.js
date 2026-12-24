/* 「役で会話する」の録音（2026-12-24 先生の希望で追加）。
   録音はこのページのメモリーの中だけに置く。保存も送信もしない。採点もしない。使うのは lesson11-trial.js だけ。 */
window.DoramaRecorder = (() => {
  'use strict';
  let stream = null, rec = null, context = null, raf = 0, job = 0, limit = 0;
  // パソコンに保存した教材（file:）では、録音のたびに許可を聞かれることがあるので、練習の間はマイクをつないだままにする。
  // ほかでは1回ごとに切る（iPhone で相手の声が小さくなるのを防ぐ）。
  const hold = () => window.location.protocol === 'file:', MAX = 30000;
  const can = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (_) { /* 対応していないブラウザー */ } };
  const live = () => !!stream && stream.getTracks().some(t => t.readyState === 'live');
  const release = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; session('auto'); };
  // 声の大きさの表示。動かなくても録音はできる。
  function meter(show) {
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      context = new Context();
      if (context.state === 'suspended') context.resume().catch(() => {});
      const node = context.createAnalyser(); node.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(node);
      const data = new Uint8Array(node.fftSize);
      const step = () => {
        node.getByteTimeDomainData(data);
        let sum = 0; for (const v of data) sum += (v - 128) * (v - 128);
        show(Math.min(1, Math.sqrt(sum / data.length) / 128 * 6));
        raf = requestAnimationFrame(step);
      };
      step();
    } catch (_) { /* 表示だけなので続ける */ }
  }
  function calm() { cancelAnimationFrame(raf); clearTimeout(limit); if (context) context.close().catch(() => {}); context = null; }
  async function start(show, over) {
    const mine = ++job;
    calm(); session('play-and-record');
    if (!live()) {
      const got = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: false, noiseSuppression: true, autoGainControl: true}});
      if (mine !== job) { got.getTracks().forEach(t => t.stop()); throw new DOMException('', 'AbortError'); }
      stream = got;
    }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']
      .find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
    const r = rec = new MediaRecorder(stream, type ? {mimeType: type} : undefined), parts = [];
    r.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
    r.whole = new Promise(ok => { r.onstop = () => ok(new Blob(parts, {type: r.mimeType || type || 'audio/webm'})); r.onerror = () => ok(new Blob([])); });
    r.start(); meter(show); limit = setTimeout(over, MAX);
  }
  // → {url} か {quiet:true}（声が入っていない）か null（途中でやめた）
  async function finish() {
    const r = rec, mine = job; rec = null; calm();
    if (!r) return null;
    if (r.state !== 'inactive') r.stop();
    const blob = await r.whole;
    if (!hold()) release();
    const out = blob.size ? await tidy(blob) : {quiet: true};
    if (mine !== job) { if (out.url) URL.revokeObjectURL(out.url); return null; }
    return out;
  }
  function cancel(all) {
    job++; calm();
    const r = rec; rec = null;
    if (r) { r.ondataavailable = null; try { if (r.state !== 'inactive') r.stop(); } catch (_) { /* もう止まっている */ } }
    if (all || !hold()) release();
  }
  // 前後の無音を切り、大きさをお手本に近づけて、どのブラウザーでも鳴る WAV にする。
  async function tidy(blob) {
    try {
      const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext, raw = await blob.arrayBuffer(), c = new Offline(1, 1, 44100);
      const sound = await new Promise((ok, no) => { const p = c.decodeAudioData(raw, ok, no); if (p && p.catch) p.catch(no); });
      return cut(sound.getChannelData(0), sound.sampleRate);
    } catch (_) { return {url: URL.createObjectURL(blob)}; }
  }
  function cut(d, hz) {
    const w = Math.round(hz * .02), level = []; let top = 0, peak = 0;
    for (let i = 0; i + w <= d.length; i += w) { let s = 0; for (let k = i; k < i + w; k++) s += d[k] * d[k]; const v = Math.sqrt(s / w); level.push(v); if (v > top) top = v; }
    if (top < .006) return {quiet: true};
    const floor = Math.max(top * .08, .003), first = level.findIndex(v => v > floor); let last = level.length - 1;
    while (last > first && level[last] <= floor) last--;
    const from = Math.max(0, first * w - Math.round(hz * .15)), to = Math.min(d.length, (last + 1) * w + Math.round(hz * .25));
    for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(d[i]));
    const gain = Math.min(10, .8 / peak), n = to - from, v = new DataView(new ArrayBuffer(44 + n * 2));
    const put = (p, x) => { for (let i = 0; i < x.length; i++) v.setUint8(p + i, x.charCodeAt(i)); };
    put(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, hz, true); v.setUint32(28, hz * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[from + i] * gain)) * 32767, true);
    return {url: URL.createObjectURL(new Blob([v.buffer], {type: 'audio/wav'}))};
  }
  return {can, start, finish, cancel};
})();
