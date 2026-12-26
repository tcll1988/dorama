window.DoramaVideoMarkup = function (slot, cfg) {
  // data-v の名前は lesson-video.js が使うので変えないでください。並べ方だけをここで決めます。
  const id = Number(slot.dataset.lesson);
  const scene = id === 11 ? 'media/trial11/taxi.webp' : `media/roleplay/${String(id).padStart(2, '0')}/scene.webp`;
  slot.innerHTML = `<section class="dv" aria-label="アニメ">
    <p class="dv-note" data-v="role" hidden></p>
    <div class="dv-screen">
      <video controls playsinline webkit-playsinline preload="none" width="1280" height="720" aria-label="この課の会話アニメ" disablepictureinpicture></video>
      <button type="button" class="dv-poster" data-v="poster">
        <img src="${scene}" alt=""><span class="dv-poster-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m8 5 11 7-11 7V5Z"/></svg></span><span class="dv-poster-label" data-v="poster-label">アニメを見る</span>
      </button>
      <div class="dv-cover" data-v="cover" hidden><span>画面の案内に沿って声に出しましょう。</span></div>
    </div>
    <p class="dv-status" data-v="status" role="status"></p>
    <div class="dv-resume" data-v="resume-box" hidden>
      <p data-v="resume-label"></p>
      <div class="dv-actions">
        <button type="button" data-v="resume">続きから</button>
        <button type="button" data-v="resume-start">はじめから練習</button>
      </div>
    </div>
    <div data-v="panel" hidden>
      <p>アニメを聞いたら、返事を声に出しましょう。録音・採点はありません。</p>
      <p class="dv-note" data-v="step" hidden></p>
      <div class="dv-actions">
        <button type="button" data-v="listen">アニメのセリフを聞く</button>
        <button type="button" data-v="again" hidden>もう一度聞く</button>
        <button type="button" data-v="hint" hidden>日本語訳</button>
        <button type="button" data-v="answer" hidden>お手本を見る</button>
        <button type="button" data-v="next" hidden>次へ</button>
        <button type="button" data-v="reset" hidden>はじめから練習</button>
      </div>
      <div data-v="example" class="dv-example" aria-live="polite" hidden></div>
    </div>
  </section>
  <details class="dv-more">
    <summary>字幕動画・くり返し再生・会話練習（録音なし）</summary>
    <div class="dv-switch" data-v="kind-switch" role="group" aria-label="動画の種類">
      <button type="button" data-v="kind-anim" aria-pressed="true">アニメ</button>
      <button type="button" data-v="kind-text" aria-pressed="false">字幕動画</button>
    </div>
    <p class="dv-size-note" data-v="text-size" hidden></p>
    <div class="dv-switch" data-v="mode-switch" role="group" aria-label="学習モード">
      <button type="button" data-v="watch" aria-pressed="true">アニメを見る</button>
      <button type="button" data-v="practice" aria-pressed="false">会話練習（録音なし）</button>
    </div>
    <div class="dv-actions" data-v="watch-actions">
      <button type="button" data-v="replay">最初から再生</button>
      <label><input type="checkbox" data-v="loop"> くり返し再生</label>
    </div>
  </details>`;
  const get = name => slot.querySelector(`[data-v=${name}]`);
  const video = slot.querySelector('video');
  const poster = get('poster');
  video.src = cfg.src;
  // 表紙の絵：押すと最初から再生。再生か会話練習が始まったら消す。
  poster.addEventListener('click', () => { get('replay').click(); video.focus({ preventScroll: true }); });
  video.addEventListener('play', () => { poster.hidden = true; });
  for (const name of ['practice', 'resume', 'resume-start']) get(name).addEventListener('click', () => {
    poster.hidden = true;
    slot.querySelector('.dv-more').open = true;   // 「アニメを見る」に戻るボタンが見えるように
  });
};
