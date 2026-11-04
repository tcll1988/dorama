/* ゲーム専用の補正（単語IDごと）。教材のデータは変えずに、ゲームの中だけで使う。
   SYL：ピンインの音節の分け方（自動の分け方がまちがう語）。声調問題の選択肢を作るときだけ使う。
   EXCLUDE：初期設定で出さない形式（先生の確認待ち）。 */
window.DRAMA_GAME_OVERRIDES = {
  SYL: {
    'drama-12-w-3': [['nar', 3]],              // 哪儿 nǎr（儿化：1音節）
    'drama-12-w-4': [['nar', 4]],              // 那儿 nàr
    'drama-14-w-9': [['sheng', 1], ['ri', 4], ['kuai', 4], ['le', 4]] // 生日快乐 shēngrìkuàilè
  },
  EXCLUDE: {
    'drama-4-w-4': ['tone'],     // 要……了（文型。「……」があり声調問題は作れない）
    'drama-13-w-7': ['tone'],    // 太……了
    'drama-10-w-2': ['tone'],    // 这个 zhège/zhèige（読みが2つ）
    'drama-11-w-4': ['meaning'], // 日本人＝日本人（漢字と意味が同じ形）
    'drama-14-w-1': ['meaning']  // 中国＝中国
  }
};
