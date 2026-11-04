/* ================================================================
 *  game-config.js — ゲームの設定（先生が決める5項目）
 *  教材のデータ（course-data.js / voice-data.js）はここでは変えません。
 * ================================================================ */
window.DRAMA_GAME_CONFIG = {
  // 1. 選択肢（まちがい）に使う単語の範囲
  //    'upToCurrent' = その課＋それより前の課（初期値）   'current' = その課だけ
  distractorScope: 'upToCurrent',

  // 2. 声調問題の「正解」の基準
  //    'textbook'         = 教科書のピンイン表記どおり（初期値）。三声の連続の実際の音（例 ní hǎo）は、まちがいの選択肢に出さない
  //    'excludeSandhi'    = 変調する語（三声＋三声、一・不）は声調問題に出さない
  toneStandard: 'textbook',

  // 3. 録音の声   'follow' = 教材ページで選んだ声（なければ女性）  'female' / 'male' = 固定
  voice: 'follow',

  // 4. 出題しない単語（単語ID: 出さない形式の一覧。'all' はすべて）。形式：meaning / listen / tone
  //    初期値は game-overrides.js の EXCLUDE（先生に確認してほしい語）
  excludeWords: null,

  // 5. 課ごとに順番に解放する（true）／どの課からでも遊べる（false、初期値）
  unlockInOrder: false
};
