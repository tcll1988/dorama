/*
 * ================================================================
 *  config.js — 页面设置（维护时最常改的就是这个文件）
 * ================================================================
 *  这里集中放着：页面上显示的所有文字、语速档位、配色。
 *  改完保存，刷新浏览器即可生效，不需要执行任何命令。
 *
 *  注意：
 *  - 只改引号 ' ' 里面的文字，不要删掉引号、逗号和括号。
 *  - {n} {title} 这类花括号是占位符，页面会自动换成课号、标题等，请保留。
 *  - 课文、单词、日语译文不在这里，在 source/lesson-XX.json（见 maintainer.txt）。
 * ================================================================
 */
window.DRAMA_CONFIG = {

  /* ---------- 1. 语速档位 ----------
   * value: 播放倍速（1 = 原速，小于 1 变慢，大于 1 变快）   label: 按钮上的文字
   * 按钮按这里的顺序从左到右排列（建议从慢到快）。
   * 想加一档，复制一行改数字即可，例如 { value: 0.5, label: '0.5×' }。建议不超过 5 档，手机上才放得下。
   * defaultSpeed: 第一次打开时使用的语速。
   */
  speeds: [
    { value: 0.65, label: '0.65×' },
    { value: 0.8,  label: '0.8×' },
    { value: 1,    label: '1.0×' },
    { value: 1.2,  label: '1.2×' },
    { value: 1.5,  label: '1.5×' }
  ],
  defaultSpeed: 1,

  /* ---------- 1b. 连续跟读（くり返し）与跟读留白（まねして読む間） ---------- */
  repeats: [
    { value: 1, label: '1回' },
    { value: 3, label: '3回' },
    { value: 5, label: '5回' },
    { value: 0, label: '∞' }
  ],
  defaultRepeat: 1,
  pauses: [
    { value: false, label: 'なし' },
    { value: true,  label: 'あり' }
  ],
  defaultPause: false,

  /* ---------- 2. 配色 ----------
   * 颜色用 # 加 6 位十六进制。改这里就会改全站颜色。
   */
  colors: {
    main:      '#21519e',  // 主色：标签、按钮、拼音
    mainDark:  '#153973',  // 主色（按下时）
    mainPale:  '#eef3fc',  // 主色的浅底色：正在播放的句子
    text:      '#16253b',  // 正文文字、深色面板
    muted:     '#4f5b6e',  // 说明文字（灰色，对比度 >= 4.5:1）
    line:      '#dfe3ea',  // 边框线
    page:      '#f6f5f0',  // 页面背景（暖纸底）
    highlight: '#ffe8a3'   // 正在朗读的词的黄色底
  },

  /* ---------- 3. 说话人颜色 ----------
   * 名字里含有这些字的说话人用蓝色标签，其余用绿色。
   */
  studentSpeakers: ['山本'],

  /* ---------- 4. 页面文字 ---------- */
  text: {
    siteTitle:   'ドラマで中国語を学ぼう',
    brandName:   'DRAMA',
    brandMark:   '文',
    lessonList:  'レッスン一覧',
    lessonCount: '全{total}課',
    lessonName:  '第{n}課',
    backHome:      '一覧',
    backHomeLabel: 'レッスン一覧へ戻る',
    levelTag:    '初級中国語',
    caption:     '聞く、読む、理解する。ひとつずつ進めよう。',
    sidebarNote: '自分のペースで、少しずつ。',
    footerNote:  '自分のペースで、少しずつ。',
    skipLink:    '本文へスキップ',
    help:        '使い方',
    prevLesson:  '← 第{n}課',
    nextLesson:  '第{n}課 →',
    allLessons:  '全{total}課 · 自分のペースで',

    // 标签页（本文 / 単語）
    tabs: {
      reading: '本文',
      words:   '単語',
      grammar: '文法',
      game:    'もじバトル',
      gacha:   '単語ガチャ'
    },

    // 本文页
    reading: {
      heading:  '本文を読もう',
      count:    '{n}文',
      playAll:  '全文を聞く',
      nextText: '読み終えたら、ことばを確認しよう。',
      nextLink: '単語を確認する',
      tipTitle: '一文ずつで、大丈夫。',
      tipBody:  '中国語をタップすると音声が流れます。単語をタップするとその単語、行のほかの場所なら文全体です。'
    },

    // 单词页
    words: {
      heading:  '単語を聞いて、覚えよう',
      count:    '{n}語',
      playAll:  '単語を続けて聞く',
      nextText: 'ことばを覚えたら、文法と例文を確認しましょう。',
      nextLink: '文法を確認する',
      tipTitle: '漢字が同じでも、音は新しい。',
      tipBody:  '日本語の読み方との違いを、音声で確かめてみましょう。'
    },

    grammar: {
      heading:  'わかる、聞く、使ってみる',
      intro:    'ポイントを読む → 例文を聞く → 自分のことに置き換えて言う。中国語をタップすると、その音声が流れます。',
      count:    '{n}項目',
      playAll:  'この課を全部聞く',
      nextText: '学んだ表現を、本文でもう一度確認しましょう。',
      nextLink: '本文に戻る',
      tipTitle: '聞いて、声に出してみよう。',
      tipBody:  '男性・女性の声を選んで、同じ表現を聞き比べられます。'
    },

    // 显示设置：前两项是一按就切换的按钮，其余收在「設定」里
    settings:   '設定',
    pinyin:     'ピンイン',
    japanese:   '日本語',
    speed:      'スピード',
    repeatCount: 'くり返し',
    shadowGap:   '読む間',
    voice:      '音声',
    femaleVoice: '女性',
    maleVoice:   '男性',
    grammarExplanation: '教科書の説明・表も確認する',
    pointLinkLabel: '文法「{point}」の説明を見る',
    backToText: '本文の続きへ戻る',
    tapHint: '中国語をタップすると音声が流れます',
    grammarTopics: 'この課のポイント',
    grammarPattern: 'ことばの順番',
    grammarKey: 'ここを覚えよう',
    grammarListen: 'このポイントを聞く',
    grammarListenLabel: '「{title}」の例文を続けて聞く',
    playModeSection: 'ポイントの例文',

    // 学習進捗・発音サポート
    resumeLabel:    '前回の続き',
    doneBadge:      '完了',
    listenedCount:  '聞いた数 {done}/{total}',
    timesListened:  '{n}回',
    pronGuideBtn:   '発音・声調のコツ',
    pronGuideTitle: 'はじめての発音・声調ガイド',
    pronTipBtn:     '発音のコツ',
    shadowPrompt:   '🗣️ まねして声に出してみよう…',
    repeatStep:     '（{current}/{total}回目）',
    repeatLoopStep: '（{current}回目・∞）',
    changeRepeat:   'くり返し回数を変える（いま {repeat}）',
    msgRepeat:      'くり返し再生：{repeat}',
    resetProgress:  '学習記録をリセット',
    msgResetDone:   '学習記録をリセットしました。',

    // 单词页最后的游戏
    gamesTitle:  'この課の単語で遊ぶ',

    // 右栏
    hintTitle:   '学習のヒント',
    hints: [
      '音声を聞いて、まねして読む',
      'ピンイン・日本語で確認',
      '慣れたら中国語だけで読む'
    ],

    // 本文页下方的电视剧介绍
    cultureTitle: 'ドラマで知る、中国の暮らし',
    cultureNote:  '教材に掲載された作品紹介です。',

    // 播放条
    playLine:    '{n}番を聞く：{title}',
    noAudio:     '教材音声なし',
    nowSpeaking: 'いま：{word}',
    playModeAll: '連続再生',
    playModeOne: '一文ずつ',
    play:        '再生',
    pause:       '一時停止',
    repeat:      'この音声をもう一度聞く',
    next:        '次の音声',
    close:       '再生を終了',
    changeSpeed: 'スピードを変える（いま {speed}）',

    // 提示信息
    msgNoAudio:     'この音声は教材に含まれていません。',
    msgPlayFailed:  '音声を再生できませんでした。再生ボタンでもう一度お試しください。',
    msgLoadFailed:  '音声を読み込めませんでした。接続を確認して、もう一度お試しください。',
    msgCannotSave:  'この環境では表示設定を保存できません。学習はそのまま続けられます。',
    msgSpeed:       '再生スピード：{speed}',

    // 「使い方」对话框
    helpTitle: 'はじめての使い方',
    helpSteps: [
      { title: 'まず、音声を聞く・くり返し声に出す',
        body:  '中国語をタップすると音声が流れます。単語をタップするとその単語、行のほかの場所なら文全体です。「全文を聞く」で順番に再生できます。「設定」で「くり返し（1回／3回／5回／∞）」と「読む間（あり）」を選ぶと、ボタンを押し直さなくても連続で声に出して反復できます。' },
      { title: '発音・声調のコツを確認する',
        body:  '上部の「発音・声調のコツ」または各文の電球マーク（発音のコツ）を開くと、4つの声調の高低折れ線グラフや、zh / ch / sh / r / q / x / ü など日本人初学者が迷いやすい音の出し方をすぐ確認できます。' },
      { title: '声に出して、録音して聞き比べる',
        body:  '本文の「役で会話する」では、役を選んで話したり、「まねして言う」で1文ずつ練習したりできます。「録音して話す」を押すと、自分の声をお手本と聞き比べられます。録音はこの端末の中だけで使い、保存も送信もしません。' },
      { title: '表示とスピードを選ぶ',
        body:  '「ピンイン」「日本語」は押すたびに表示と非表示が切り替わります。「設定」の「スピード」は 0.65×（ゆっくり）〜 1.5×（速い）から選べます。初めは両方表示、慣れたら非表示にして中国語だけで読んでみましょう。' },
      { title: '単語・文法を確認し、ゲームで定着させる',
        body:  '「単語」「文法」タブで発音と語順を確かめたら、「単語」のいちばん下にある「もじバトル」「単語ガチャ」で、その課の単語をくり返しチェックできます。聞いた数と前回の続きは、レッスン一覧に自動で記録されます。' }
    ],
    helpNote:  '表示設定と学習記録は、このブラウザに保存されます。',
    helpClose: '学習に戻る',
    closeDialog: '閉じる',

    // 番号でログイン・提出（要登录的网站才显示。登录页的文字在 account/login.html 和 login.js）
    account: {
      name:         '番号 {n}',
      count:        '提出 {done}/{total}課',
      logout:       'ログアウト',
      logoutFailed: 'つながりません。もう一度',
      badge:        '提出済み',
      title:        'この課を提出する',
      reading:      '本文 {done}/{total}文',
      words:        '単語 {done}/{total}語',
      letters:      '漢字 {done}/{total}字',
      button:       '提出する',
      sending:      '送っています…',
      done:         '{when}に提出しました',
      again:        'もう一度提出する',
      failed:       '送れませんでした。電波を確認して、もう一度押してください。',
      helpStep: { title: '課を終えたら、提出する',
        body:  '各ページのいちばん下の「提出する」を押すと、先生に届きます。あとから学習を進めて、もう一度提出することもできます。' },
      helpNote:     '学習記録は番号 {n} に保存され、先生も見ることができます。'
    }
  }
};
