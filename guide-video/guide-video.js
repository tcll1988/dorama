/**
 * 「使い方動画」：第一次来的学生看的使用说明视频。
 *
 * 入口是 class="gv-entry" 的按钮，レッスン一覧和「使い方」说明里各放一个（app.js 调用 entryHtml()）。
 * 点了才打开窗口，按播放才读取视频，不自动播放。手机上播放时用全屏，字幕才看得清。
 * 换视频：换 guide.mp4 和 poster.jpg，改下面 VIDEO 里的长度、章节和 ?v= 后面的数字。
 *   视频要小于 25 MiB（Cloudflare 的副本单个文件的上限）。
 * 声音是 VOICEVOX，条件是写明声音的名字，credit 两行请留着。
 * 全部关掉：index.html 删掉这两行（guide-video.css、guide-video.js）。
 */
window.GuideVideo = (() => {
  const VIDEO = {
    src: 'guide-video/guide.mp4?v=1',
    poster: 'guide-video/poster.jpg?v=1',
    length: '8分23秒',
    size: '約26MB',
    credit: ['VOICEVOX:雀松朱司', 'VOICEVOX:春日部つむぎ'],
    chapters: [   // [从第几秒开始, 名称]
      [0, 'はじめに'], [16.2, 'レッスンを選ぶ'], [50.9, 'アニメを見る'], [96.8, '中国語を聞く'],
      [154.9, '表示と設定'], [190.5, '発音のコツ'], [216.4, '役で会話する'], [295.9, '単語と漢字'],
      [342.7, 'ゲームで遊ぶ'], [388.4, '文法と図'], [429.7, '復習と学習記録']
    ]
  };
  const TEXT = {
    title: '使い方動画',
    sub: `はじめての方へ・${VIDEO.length}`,
    hint: '見たいところを押すと、そこから再生します。',
    phone: 'スマホは横向きにすると、大きく見られます。',
    size: `${VIDEO.size}・Wi-Fi環境おすすめ`,
    chapters: '動画の内容',
    close: '閉じる',
    credit: '音声',
    failed: '動画を読み込めませんでした。通信環境を確かめて、もう一度押してください。'
  };

  // 打开视频前，让页面正在放的声音停下（每个网站不一样）
  const quiet = () => {
    window.DoramaVideo?.pause?.();
    document.querySelector('#player:not([hidden]) [data-action="player-close"]')?.click();
  };

  const svg = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const entryHtml = () => `
        <button type="button" class="gv-entry" data-guide-video aria-haspopup="dialog">
          <span class="gv-mark">${svg('m9 6 9 6-9 6V6Z')}</span>
          <span class="gv-words"><b>${TEXT.title}</b><small>${TEXT.sub}</small></span>
        </button>`;

  let dialog, video, note, marks, opener, leftFull = false;
  const phone = () => window.matchMedia('(max-width: 700px), (max-height: 500px)').matches;

  async function fillScreen() {   // iPhone 播放时自己会全屏
    if (document.fullscreenElement || !video.requestFullscreen) return;
    try {
      await video.requestFullscreen();
      await screen.orientation?.lock?.('landscape');
    } catch { /* 不能全屏或不能转向时，就在窗口里播放 */ }
  }

  function playFrom(seconds) {
    note.textContent = '';
    if (video.error) video.load();
    if (video.readyState >= 1) video.currentTime = seconds;
    else video.addEventListener('loadedmetadata', () => { video.currentTime = seconds; }, { once: true });
    video.play()?.catch(() => { /* 读取失败时由 error 事件提示 */ });
    if (phone()) fillScreen();
  }

  const shut = () => { video.pause(); dialog.close(); };   // 先停声音，再关窗口（按 Esc 关时由 close 事件停）

  function build() {
    dialog = document.createElement('dialog');
    dialog.className = 'gv-dialog';
    dialog.setAttribute('aria-labelledby', 'gv-title');
    dialog.innerHTML = `
      <div class="gv-head">
        <h2 id="gv-title">${TEXT.title}</h2>
        <button type="button" class="gv-close" aria-label="${TEXT.close}">${svg('m6 6 12 12M6 18 18 6')}</button>
      </div>
      <div class="gv-body">
        <div class="gv-stage">
          <video controls preload="none" poster="${VIDEO.poster}" src="${VIDEO.src}" width="1920" height="1080"></video>
          <p class="gv-note" role="status"></p>
          <p class="gv-hint">${TEXT.hint}<span>${TEXT.phone}</span></p>
        </div>
        <ol class="gv-chapters" aria-label="${TEXT.chapters}">${VIDEO.chapters.map(([t, name]) => `
          <li><button type="button" data-gv-t="${t}"><time>${clock(t)}</time><span>${name}</span></button></li>`).join('')}
        </ol>
      </div>
      <p class="gv-credit"><span>${TEXT.size}</span><span>${TEXT.credit} ${VIDEO.credit.join('　')}</span></p>`;
    document.body.append(dialog);
    video = dialog.querySelector('video');
    note = dialog.querySelector('.gv-note');
    marks = [...dialog.querySelectorAll('[data-gv-t]')];

    dialog.addEventListener('click', event => {
      const mark = event.target.closest('[data-gv-t]');
      if (mark) playFrom(Number(mark.dataset.gvT));
      else if (event.target === dialog || event.target.closest('.gv-close')) shut();
    });
    dialog.addEventListener('close', () => {
      video.pause();
      const back = opener?.getClientRects().length ? opener : document.querySelector('[data-action="help"]');
      back?.focus({ preventScroll: true });
    });
    video.addEventListener('play', () => { if (phone() && !leftFull) fillScreen(); });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) leftFull = true; });
    video.addEventListener('error', () => { note.textContent = TEXT.failed; });
    video.addEventListener('timeupdate', () => {
      const now = VIDEO.chapters.filter(([t]) => video.currentTime >= t - .05).length - 1;
      marks.forEach((mark, i) => i === now ? mark.setAttribute('aria-current', 'true') : mark.removeAttribute('aria-current'));
    });
    window.addEventListener('hashchange', () => { if (dialog.open) shut(); });
  }

  function open(button) {
    if (!dialog) build();
    opener = button;
    leftFull = false;
    quiet();
    button.closest('dialog')?.close();   // 从「使い方」说明里打开时，先关掉说明
    dialog.showModal();
  }

  if (typeof document !== 'undefined') document.addEventListener('click', event => {   // 检查脚本里没有 document
    const button = event.target.closest?.('[data-guide-video]');
    if (button) open(button);
  });

  return { entryHtml, VIDEO };
})();
