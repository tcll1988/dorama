/* Gemini playback core, with seek/cleanup hardening. */
window.DoramaRange = function (video, onEnd) {
  let gen = 0, raf = 0, active = false, stopAt = Infinity, pending = null;
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    video.removeEventListener('timeupdate', onTick);
    video.removeEventListener('ended', onTick);
    document.removeEventListener('visibilitychange', onHide);
    pending?.();
  };
  const emit = k => {
    active = false;
    video.muted = true;
    video.pause();
    stop();
    onEnd?.(k);
  };
  const finish = g => { if (active && g === gen) emit('done'); };
  const onTick = () => {
    if (active && (video.ended || video.currentTime >= stopAt - .03)) finish(gen);
  };
  const loop = g => {
    if (!active || g !== gen) return;
    onTick();
    if (active && g === gen) raf = requestAnimationFrame(() => loop(g));
  };
  const onHide = () => { if (active && document.hidden) emit('paused'); };
  const until = (name, check) => new Promise(resolve => {
    const end = ok => {
      clearTimeout(timer);
      video.removeEventListener(name, handle);
      pending = null;
      resolve(ok);
    };
    const handle = () => { if (check()) end(true); };
    const timer = setTimeout(() => end(false), 8000);
    pending = () => end(false);
    video.addEventListener(name, handle);
    handle();
  });
  return {
    async play(start, stopTime) {
      const g = ++gen;
      stop();
      active = true;
      stopAt = stopTime;
      video.muted = true;
      video.pause();
      document.addEventListener('visibilitychange', onHide);
      try {
        if (video.readyState < 1) {
          const meta = until('loadedmetadata', () => video.readyState >= 1);
          if (video.preload === 'none') { video.preload = 'metadata'; video.load(); }
          if (!await meta) throw Error('metadata');
        }
        if (g !== gen || !active) return;
        const t = Math.min(Math.max(0,start), Math.max(0,video.duration - .04));
        video.currentTime = t;
        if (video.seeking && !await until('seeked', () => !video.seeking)) throw Error('seek');
        if (g !== gen || !active) return;
        video.muted = false;
        const play = video.play();
        video.addEventListener('timeupdate', onTick);
        video.addEventListener('ended', onTick);
        raf = requestAnimationFrame(() => loop(g));
        await play;
      } catch (_) {
        if (g === gen && active) emit('error');
      }
    },
    cancel() { gen++; active = false; stop(); video.pause(); }
  };
};
