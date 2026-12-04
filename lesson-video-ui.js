window.DoramaVideoMarkup = function (slot, cfg) {
  slot.innerHTML = `<section class="dv" aria-label="アニメと会話練習">
    <div class="dv-switch" role="group" aria-label="学習モード">
      <button type="button" data-v="watch" aria-pressed="true">アニメを見る</button>
      <button type="button" data-v="practice" aria-pressed="false">会話練習（録音なし）</button>
    </div>
    <div class="dv-resume" data-v="resume-box" hidden>
      <p data-v="resume-label"></p>
      <div class="dv-actions">
        <button type="button" data-v="resume">続きから</button>
        <button type="button" data-v="resume-start">はじめから練習</button>
      </div>
    </div>
    <p class="dv-note" data-v="role" hidden></p>
    <div class="dv-screen">
      <video controls playsinline webkit-playsinline preload="none" aria-label="この課の会話アニメ" disablepictureinpicture></video>
      <div class="dv-cover" data-v="cover" hidden><span>画面の案内に沿って声に出しましょう。</span></div>
    </div>
    <div class="dv-actions" data-v="watch-actions">
      <button type="button" data-v="replay">最初から再生</button>
      <label><input type="checkbox" data-v="loop"> くり返し再生</label>
    </div>
    <p class="dv-status" data-v="status" role="status"></p>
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
  </section>`;
  slot.querySelector('video').src = cfg.src;
};
