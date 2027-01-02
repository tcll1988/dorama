# Dorama（ドラマで中国語を学ぼう）前端设计规范

> 本文件基于 2026-12-09 改前实测基线与 2026-12-12 全站三表面精细化改造（主课程、`lesson-video` 全课视频与无录音接话练习、配套词汇游戏 `game/` 与 `hanzi-gacha/`）后的真实源码与浏览器检查结果整理，并在 2026-12-22 按老师选定的四项（A 打开网站、B 本文第一屏、C 単語表、D 标签）更新，依据 `.agents/skills/chinese-learning-web-design/SKILL.md` 及 Modern Web Guidance 编写。不修改、不覆盖同技能目录中的 `DESIGN.example.md`。

## 1. 目标学生与核心任务边界

- **目标学生**：零基础日本大学生（点播课，手机与桌面双端学习）。
- **核心学习路径（不可破坏）**：
  `レッスン一覧（前回の続き・14課） → 每课一支完整视频（アニメを見る） → 全文を聞く → 役で会話する → 读课文 → 単語 → 文法 → 復習`
  （2026-12-22 老师同意：视频排到「全文を聞く」前面；「会話練習（録音なし）」收进视频下面的折叠栏，功能和断点续练不变）
- **学习与游戏边界**：
  - 主课程（`本文 / 単語 / 文法`）与「全文を聞く」为主学习动线；`もじバトル`（`game/`）与 `単語ガチャ`（`hanzi-gacha/`）作为轻量级词汇复习配套游戏，入口在単語页的最后（2026-12-22 起不再放在每页最上面），并通过清晰返回链接（`← 教材にもどる` / `← レッスンに戻る`）直达原课词汇页。
- **不可改动部分**：
  - 全 14 课课文、单词、语法原文及结构（`course-data.js`、`grammar-guide.js`、`source/`）
  - 586 条真人录音及逐字时间轴（`audio/`、`voice-data.js`、`reading-alignment.js`）
  - 14 支教学视频、角色接话脚本与 14 天断点续练逻辑（`media/lesson/*.mp4`、`lesson-video-data.js`、`lesson-video-ui.js`、`lesson-video.js`、`lesson-video-resume.js`、`player-core.js`）。`lesson-video-ui.js` 只决定这些按钮怎么排；`data-v` 名称是控制程序的接口，不能改
  - 游戏逻辑、计分/扭蛋状态与深链接参数（`game/js/*`、`hanzi-gacha/gacha.js`、`hanzi-gacha/machine.css`、`?lesson={id}&voice={female|male}`）
  - 路由与学习记录存储键（空网址或 `#home` 是レッスン一覧；`#lesson/{id}/{reading|words|grammar|review}` 一律直接打开那一课、`drama-preferences`、`drama-progress-v1`、`dorama-word-gacha-v1`、`drama-writing-v1`、`dorama-review-v1`）
  - 坚持不自动评分（「復習」里的选词、改错、排语序会说对错，2027-01-01 老师决定加入；不算成绩、不上传）、不自动播放音频；录音只用于「役で会話する」里的练习（2026-12-24 老师决定加入），由学生自己按按钮开始，只留在这一页的内存里，不保存、不上传，关闭练习就消失；不引入外部品牌或课文毛玻璃遮罩。

## 2. 改前线上设计实测基线

> 以下仅记录改造前源码与浏览器实测发现，与第 4 节「改后统一设计系统规范」严格分开。

### 2.1 主课程（2026-12-09 Chrome DevTools MCP 实测）

在 `1440×900` 与 `375×812` 下对改前主站进行 DOM 遍历与 Lighthouse 审计：

- **改前色值（`config.js` / `app.css`）**：
  `main: #2456a6`、`mainDark: #163d7a`、`mainPale: #eef4ff`、`text: #152944`、`muted: #647087`、`line: #e3e8f0`、`page: #f3f6fa`、`highlight: #ffecb5`。
- **改前实测得分与缺陷**：
  1. **Lighthouse Accessibility**：手机 `94`（Failed: 2）、桌面 `95`（Failed: 2）。
  2. **对比度不足（< 4.5:1）**：`.lesson-index` 装饰序号 `#dfe5f1 / #8895aa` 仅 `1.16:1` / `2.79:1`；`.seg-option` 未选中 `#647087` 在 `#e9edf4` 上仅 `4.24:1`；页脚 `#738097` 仅 `3.68:1`；`.sentence-num` `#7d899e` 仅 `3.53:1`；`.grammar-topic > span` 因 `opacity: .7` 处于边界（`4.51:1`）。
  3. **手机端离屏侧栏焦点隐患**：`≤ 900px` 下 `.sidebar` 仅 `transform: translateX(-105%)`，未设 `visibility: hidden` 与 `inert`，导致关闭状态下键盘与读屏仍可进入 15 个链接。
  4. **核心触达面积 < 44×44 CSS px**：`.seg-option`（36–40px）、`.pron-chip`（28px）、`.sentence .icon-button`（桌面 40×40px）、`.repeat-cycle` / `.speed-cycle`（36px）、`.pron-guide-button`（桌面 38px）、`.culture-card summary`（28px）、`.text-reset-btn`（26px）。
  5. **小屏播放器与排版**：底部 `#player` 在 320px 下未分层导致计数折行；部分日语短句在 320px 出现单字孤行。

### 2.2 视频与接话练习卡（`lesson-video.css` 改前基线）

- 最初版本为原型线框风格（按钮无主次层级、`#9bafc4` 边框、`#f3f7ff` 统一浅底）；第一轮迭代引入暖纸底与分组切换，但仍存在：
  - `.dv` 使用 `overflow-wrap: anywhere`，在窄屏下可能使弹性按钮内日语词组异常断字；
  - 辅助展开按钮（`日本語訳` / `お手本を見る`）仅靠浅底色区分展开态，缺少几何状态指示与 `forced-colors` 回退；
  - 恢复条、角色条与状态条均使用左边框竖线，叠加出现时视觉重复；完成态下 `はじめから練習` 仍为弱次级按钮；
  - `くり返し再生` 为无边框裸复选框，点击边界不够明确。

### 2.3 配套词汇游戏（`game/` 与 `hanzi-gacha/` 改前基线）

- **`game/css/style.css`（もじバトル）改前缺陷**：
  - 配色与字体未与 Dorama 暖纸深海蓝体系对齐；
  - 多处文本对比度低于 4.5:1：`.logo-zh`（`1.36:1`）、`.btn.primary`（`4.17:1`）、`.q-feedback.ok`（`3.16:1`）、`.q-feedback.ng`（`3.94:1`）、`.res-rank`（`3.94:1`）、`.word-list .none`（`4.39:1`），且战斗 HUD 在明亮像素天空上缺少深色衬底；
  - 触达面积不足与 320px 布局缺陷：`#bridge-back`（31px）、`#set-speed`（19px）、长标签挤压复选框、`単語ゲーム` 在 320px 下逐字竖排、`.word-list` 在窄屏挤压日文释义。
- **`hanzi-gacha/gacha.css`（単語ガチャ）改前状况**：
  - 手机 Lighthouse 已达 100/100/100/100，但小屏（320px / 375px）下 `#lesson-select` 与 `#voice-select` 存在横向重叠风险，`.site-foot a` 仅 16px 高，且中文/拼音字体栈未与主站统一。

## 3. 视觉方向与跨表面统一原则

| 维度 | 方向 A（采用）：暖纸深海蓝讲义体系 | 方向 B（备选）：暖橙 × 靛蓝全站重构 |
| :--- | :--- | :--- |
| 视觉主调 | 保留 Dorama 原有深海蓝教案辨识度，全站底色统一暖纸白 `#f6f5f0`，卡片纯白 `#ffffff` | 更换为暖橙与靛蓝双主色（贴近 `DESIGN.example.md` 示例配色） |
| 跨表面协同 | 主课程、视频接话卡、`もじバトル` 共享同一套暖纸/深海蓝 Token；`単語ガチャ` 保留暖纸莓果扭蛋辨识度，仅同步字体栈、触达面积与焦点/高对比规则 | 全部子站强制换色，削弱扭蛋机特色且增加对比度重校风险 |
| 学生认知连续性 | 老生无缝衔接，课堂截图与旧手册一致，同时彻底解决可访问性与 320px/375px 手机体验 | 色彩跨度大，学生易误判为外部站点 |

**最终选择方向 A**：以「暖纸讲义 × 深海蓝教案」贯穿主学习流程与 `もじバトル`，同时尊重 `単語ガチャ` 的暖纸莓果扭蛋个性与既有 100 分架构。

## 4. 改后统一设计系统规范

### 4.1 颜色 Token 映射

#### A. 主课程 & 视频接话练习共用核心 Token（`config.js?v=15`、`app.css?v=16`、`lesson-video.css?v=5`）

| Token | 色值 | 用途 | 对应文件 |
| :--- | :--- | :--- | :--- |
| `--bg` / `page` | `#f6f5f0` | 全站暖纸页面底色 | `config.js` / `app.css` |
| `--paper` | `#ffffff` | 课文卡片、顶栏、侧栏、模型答例卡表面 | `app.css` / `lesson-video.css` |
| `--surface-soft` | `#faf9f6` | 显示设置条、语法提示、视频练习区（`.dv`）底 | `app.css` / `lesson-video.css` |
| `--seg-bg` | `#ebeef3` | 分段控制器轨道与标签计数底 | `app.css` / `lesson-video.css` |
| `--navy` / `text` | `#16253b` | 正文、标题、深色音频卡、底部播放器、视频舞台 | `config.js` / `app.css` / `lesson-video.css` |
| `--blue` / `main` | `#21519e` | 激活标签、带调拼音、主要 CTA（白字对比 `7.68:1`） | `config.js` / `app.css` / `lesson-video.css` |
| `--blue-dark` / `mainDark` | `#153973` | 按钮悬停/激活态、浅蓝底高对比蓝字（`10.11:1`） | `config.js` / `app.css` / `lesson-video.css` |
| `--pale` / `mainPale` | `#eef3fc` | 当前播放句底、角色提示条、展开态辅助按钮底 | `config.js` / `app.css` / `lesson-video.css` |
| `--blue-border` | `#cbd9f0` | 主色浅边框（新增语义 Token） | `app.css` |
| `--muted` / `muted` | `#4f5b6e` | 说明文字、日语译文、未选中分段（浅灰底 `5.91:1`、白底 `6.88:1`） | `config.js` / `app.css` / `lesson-video.css` |
| `--line` / `line` | `#dfe3ea` | 卡片及主要分隔边框 | `config.js` / `app.css` / `lesson-video.css` |
| `--line-soft` | `#eceef3` | 次级分隔线（新增语义 Token） | `app.css` |
| `--green` / `--green-soft` / `--green-border` | `#166643` / `#f1f8f4` / `#cde4d7` | 完成徽章、语法要点边框、练习完成态反馈 | `app.css` / `lesson-video.css` |
| `--highlight` / `highlight` | `#ffe8a3` | 逐字朗读同步高亮底色 | `config.js` / `app.css` |
| `--focus` / `--focus-on-dark` | `#1457ad` / `#f7c35c` | 明底 3px 焦框 / 深底高对比 3px 焦框（及视频待机金线） | `app.css` / `lesson-video.css` |

#### B. 配套游戏 Token（`game/css/style.css?v=dorama3`、`hanzi-gacha/gacha.css?v=4`）

| 表面 | 关键 Token 与色值 | 用途与对比说明 |
| :--- | :--- | :--- |
| **もじバトル（`game/`）** | 复用 `--bg: #f6f5f0`、`--paper: #ffffff`、`--surface-soft: #faf9f6`、`--navy/--ink: #16253b`、`--blue: #21519e`、`--blue-dark: #153973`、`--pale: #eef3fc`、`--muted: #4f5b6e`、`--green: #166643`；新增 `--desk: #ece9e0`、`--red: #b4232d`（`--red-bg: #fdf1f2`）、`--green-bg: #e7f5ee`、`--gold-deep: #7a4f00`（`--gold-bg: #fff8e1`）、`--purple-ink: #4f2d70`（`--purple-bg: #f5effa`）、`--focus: #1457ad` / `--focus-on-dark: #f7c35c` | 对齐主站暖纸深蓝体系并保留像素对战氛围；全状态文本与结果评级均 ≥ 4.5:1，画布 HUD 叠加深色胶囊衬底确保在像素天空上清晰可读 |
| **単語ガチャ（`hanzi-gacha/`）** | 保留暖纸莓果主题：`--page: #faf6f0`、`--paper: #fffdf9`、`--ink: #342436`、`--muted: #6e5b6c`、`--accent: #862d49`、`--accent-dark: #682038`、`--line: #eadfd9`、`--lavender: #f4edf8`、`--peach: #fff1e9`、`--gold: #ffd77e` | 保留扭蛋机趣味视觉与既有对比度，焦点环统一 `3px solid var(--accent-dark)` |

### 4.2 统一排版与字体栈

三个表面现已对齐同一套三语字体栈：

- **日语界面（`--jp`）**：`"Yu Gothic UI", "Yu Gothic", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", Meiryo, system-ui, sans-serif`（主站正文字号 `16px / 1.65`）
- **简体中文课文与词条（`--cn`）**：`"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Noto Sans CJK SC", sans-serif`（主标题 `34px` / 手机 `27px`；例句 `23px / 1.8`；视频答例 `clamp(1.2rem, 1.05rem + 0.6vw, 1.375rem)`）
- **带调拼音与数字（`--latin`）**：`"Segoe UI", system-ui, -apple-system, Roboto, sans-serif`（配合 `font-variant-numeric: tabular-nums` 保持进度与计数对齐）
- **防孤字与断行**：标题与居中提示使用 `text-wrap: balance`，说明段落使用 `text-wrap: pretty`，日语区块配合 `line-break: strict` / `word-break: auto-phrase` 避免 320px 手机端出现异常断词。

### 4.3 主课程组件规范（`app.css?v=17`）

- **レッスン一覧（首页）**：打开网站先到这里。最上面是「前回の続き」（`drama-progress-v1` 的 `lastLesson` / `lastView`，打开一课就会记住；第一次来的学生不显示），下面是 14 课，每课有场景小图（`media/home/NN.webp`）、中文题目、日语题目和进度。电脑两列、手机一列。从课里返回时停在原来的位置。
- **使い方動画（`guide-video/`，2027-01-02 老师决定加入）**：8分23秒的使用说明视频，入口是一行按钮，放在レッスン一覧标题下面（「前回の続き」「今日の復習」之后）和「使い方」说明的最上面。点了打开窗口，有 11 个章节可以跳着看；按播放才读取视频，不自动播放。宽度 ≤ 700px 时播放用全屏（iPhone 自己会全屏），不然字幕太小。下面写着声音的名字（`VOICEVOX:雀松朱司`、`VOICEVOX:春日部つむぎ`），这是免费使用的条件，不能删。视频文件要小于 25 MiB。全部关掉：`index.html` 里删掉两行。检查：`BROWSER_SUITES=guide node tests/browser-check.cjs`。真手机和 Safari 尚未实测。
- **顶栏与标签**：电脑保留左栏课程列表；`≤ 900px` 不显示左栏，顶栏左边是「‹ 一覧」，旁边是课号和日语题目，大标题只留给读屏软件。`本文 / 単語 / 文法 / 復習` 标签 `position: sticky`，往下滑一直留在上面（`--sticky-h` 是留在上面的总高度，跳转和朗读滚动都按它留边）。横屏手机只留标签。
- **本文第一屏（`.lesson-media`）**：视频（表紙は場面の絵）、「全文を聞く」、「役で会話する」。`> 600px` 视频在左、按钮在右；手机视频在上、两个按钮并排。390×844、375×667、820×1180、1366×768 下 14 课的第一句都在第一屏。
- **显示设置**：「ピンイン」「日本語」是一按就切换的按钮；「スピード」「くり返し」「読む間」「音声」收在「設定」里，三个标签页都一样。改过的设置显示在「設定」旁边（手机上只在改过时显示）。
- **句子和单词**：一行三部分：文字、発音のコツ（手机只有灯泡图标）、再生。听过的次数写在再生按钮下面，不改变行高。标点和前面的词放在一起，不会单独换行。单词页一行一个词，左边汉字和拼音，右边日语；超过 5 个字的词在手机上日语放在下面。单词页最后是「この課の単語で遊ぶ」（もじバトル / 単語ガチャ）。
- **点读（2026-12-23）**：点中文就出声，不用按「再生」。词（`.reading-word[role="button"]`、`.tap-word`）读这个词，行（`.sentence`、`.tap-line`）的其他地方读整句；単語页和只有一个词的行点哪里都读整行。正在读的词用 `--highlight`。提示里、句型里和「教科書の説明」里的中文用点线下划线，表示可以点；日语里的汉字不加。提示语「中国語をタップすると音声が流れます」放在显示设置那一栏，不能把第一句挤出第一屏。键盘：每行一个 Tab 停留点，← → 换词，Enter / 空格 读。
- **文法链接（`.point-link`）**：在说话人旁边，不增加行高，只标同一课的文法。点了到 `#lesson/{课}/grammar/{第几点}/{从第几句}`，那一点的开头和结尾有「本文の続きへ戻る」，回到原来的句子（`.is-back`）。
- **语法与声调组件**：`.grammar-topic > span` 为高对比实心编号徽章；所有声调标签 `.tone-tag-*` 对比度 ≥ 6.0:1；`.pron-panel` 在 `.is-playing` 高亮句内切换白底保对比；`#pron-dialog` 声调卡在桌面呈 5 列对称网格，手机 `≤ 640px` 呈 2×2 + 轻声整行；`#help-dialog` 采用编号步骤卡；语法跳转后标题停在标签下面。
- **思维导图「図でまとめる」（2027-01-01 老师决定加入，`grammar-map/`）**：25 个语法点各一张，在例句后面、「教科書の説明」前面；每点开头的「図で見る」直接跳到图。中间是语法词，一个句型一支，关键词用 `--highlight` 标黄；数字、星期、时刻、家人、菜名、钱、新年贺词按类别分支。图里的句子就是 147 条语法录音，一条正好出现一次，点了和「教科書の説明」一样由播放条播放，跟着「設定」的声音和语速。「中国語をかくす」遮住中文和拼音、留下日语，点一句打开一句。图在浏览器里量字宽后画成 SVG，没有新的图片和录音。内容改 `grammar-map/data.js`；全部关掉是删 `index.html` 里 `grammar-map` 的三行；检查用 `node tests/study-check.js` 和 `BROWSER_SUITES=maps node tests/browser-check.cjs`。「咖喱」「朋友」的拼音全站写 gālí、péngyou（2027-01-01 老师同意，教材原来是 gāli、péngyǒu）。
- **底部播放条（`≤ 600px`）**：两行 CSS Grid 保证 320px 零折行与零溢出；`.speed-cycle`/`.repeat-cycle` 使用 `min-height: var(--touch)` 而非固定高度。

### 4.3.1 每课的「復習」（2027-01-01 老师决定加入，`review/`）

- **位置**：每课第 4 个标签，`#lesson/{id}/review`；文法页最后的「復習する」接到这里。有到日子的题时，レッスン一覧上面出现「今日の復習」，写出是哪几课、几题；没有时不显示。
- **内容**：每课 10 题，单词和语法混着出，共 7 类：看日语说中文（思い出す）、选词组（かたまりで覚える）、选语法（えらぶ）、点出不对的词（まちがい直し）、排语序（ならべる）、说自己的事（自分のこと）、看着文字跟读 3 遍（まねして言う）。句子、拼音、日语、录音都从教材里取；错误选项只用这一课和以前学过的字，说明用日语。第 1 课的数字只写拼音，因为汉字和日语一样。
- **再出的日子**：答错 → 第二天；答对 → 3 天后 → 7 天后 → 「覚えた」。没到日子时再做一遍，答对不往后推，答错就第二天再出。中途离开，回来接着做。
- **对错**：选词、改错、排语序说对错，并用一两句日语说明；开口说的题由学生自己按「言えた」「もう一回」。不算成绩，只存在这台设备里（`dorama-review-v1`），「学習記録をリセット」时一起清空。
- **样子**：一屏一题，答案按钮在屏幕下面。答对是 `--green-soft`，答错是暖橙 `#fdf3ea` / `#a2420d`，不用红色。改错的词划斜线，不划横线（横线会把「二」变成「三」）。换画面后 0.28 秒内的点击不算，连点两下不会跳过去。
- **声音**：录音按了才响，跟着「設定」的声音和语速；答对时两个短音用 Web Audio 当场合成。
- **改题**：`review/data.js`，写法在文件开头。全部关掉：`index.html` 删掉 `review` 的三行，标签和文法页最后的链接一起恢复原样。
- **检查**：`node tests/study-check.js`、`BROWSER_SUITES=review node tests/browser-check.cjs`（140 题全部做一遍）。真手机和 Safari 尚未实测。

### 4.4 全课视频与会話練習（録音なし）规范（`lesson-video.css?v=5`）

- **容器**：`.dv` 启用 `container: dv / inline-size` 与 `overflow-wrap: break-word`。
- **封面（`.dv-poster`）**：用这一课的场景图，左下角白色圆形播放按钮和「アニメを見る」。按下后从头播放；开始播放或开始会話練習后消失。视频仍是 `preload="none"`，不自动播放。
- **折叠栏（`.dv-more`）**：「くり返し再生・会話練習（録音なし）」默认收起，里面是原来的模式切换（`アニメを見る` / `会話練習（録音なし）`）、`最初から再生` 和 `くり返し再生`。从「続きから」进入练习时自动展开，方便返回。
- **视频舞台与待机罩（`.dv-screen` / `.dv-cover`）**：深海蓝实色 `#16253b` 回退叠加克制渐变（零 `backdrop-filter` 毛玻璃），居中平衡排布提示语并配暖金顶线（`#f7c35c`），完成态切换柔和薄荷绿顶线（`#6ee7b7`）。
- **信息与操作层级**：
  - **断点续练横幅（`.dv-resume`）**（有 14 天内的记录时显示在视频下面）：暖羊皮纸底 `#fdf6e7` + 琥珀左书签条 `#b57a10`，配主按钮 `続きから` 与次按钮 `はじめから練習`。
  - **角色提示条（`[data-v="role"]`）**：浅蓝底 `--pale` + 蓝左边框，明确学生扮演角色。
  - **状态进度卡（`.dv-status`）**：白底圆角状态卡配光学对齐圆形状态点（待播深蓝点 / 等学生开口回答亮蓝点 + 浅冰蓝底 `#f6f9ff` / 完成绿点 + 浅薄荷底 `#f2faf6`）。
  - **按钮主次**：等待回答态中 `次へ` / `練習を終える` 置顶整行全宽（`48px` 高，`--blue` 实底）；`アニメのセリフを聞く` 为 `46px` 主按钮；辅助控制 `もう一度聞く` / `日本語訳` / `お手本を見る` 为白底清晰描边按钮，后两者带纯 CSS 箭头并在 `aria-expanded="true"` 时翻转箭头并切换浅蓝底 + 蓝内描边；`はじめから練習` 在练习中途为低干扰弱按钮，全部轮次完成后通过 `:has()` 自动升级为全宽主 CTA；观看模式 `くり返し再生` 为完整 44px 触达的卡片式复选芯片，选中态切换 `--pale`。
- **模型答例卡（`.dv-example`）**：白底蓝左栏讲义答例卡，默认隐藏；`お手本を見る` 展开后清晰分层呈现简体中文（`19.2–22px`）→ 带调拼音（`--blue`、`15px`）→ 细线分隔的日语译文（`--muted`、`14px`），多句答例间以虚线分隔（如第 14 课）；仅开 `日本語訳` 时通过 `:only-child` 以深蓝主字色（`15px`）单独展示。

### 4.4.1 録音和「まねして言う」（2026-12-24，`voice-recorder.js?v=1`、`lesson11-trial.js?v=4`、`lesson11-trial.css?v=4`）

- **入口只有一个**：都在原来的「役で会話する」里面，不另加按钮。选角色的画面下面多一项「まねして言う」。视频下面的「会話練習（録音なし）」不变。
- **角色练习**：轮到学生时，先是「録音して話す」（青绿色，录音中变红，按「話し終わった」结束），录完自动接到对方的下一句。「言えた！次へ」「もう一度聞く」「ヒント」照旧，不录音也能做完。
- **まねして言う**：一句一句听原声（正在读的词用 `#ffe8a3`），录音后先放原声、再放自己的声音。
- **结束后**：可以逐句对比、重录；角色练习还可以「自分の声で通して聞く」。没有录音时，这一部分不显示。
- **录音处理（`DoramaRecorder`）**：前后静音切掉，音量调到接近原声，再转成 WAV；最长 30 秒；声音太小时提示重录。每次录完就关掉麦克风（保存在电脑上用 `file:` 打开时，练习期间保持连接，避免每次都问权限）。切到别的画面、关闭练习时马上停止。
- **不能录音时**：没有麦克风、没有允许、浏览器不支持，都用日语说明，练习照常进行。
- **检查**：`BROWSER_SUITES=speaking node tests/browser-check.cjs`（Chromium 的模拟麦克风，14 课）。真麦克风、真手机、Safari 尚未实测。

### 4.5 配套词汇游戏规范（`game/css/style.css?v=dorama3`、`hanzi-gacha/gacha.css?v=4`）

- **もじバトル（`game/`）**：
  - 顶栏 `.study-bridge` 复用主站品牌印章与 `← 教材にもどる`（≥ 44px 高），`≤ 400px` 采用双行紧凑网格防止 320px 下标题竖排折字；
  - 像素画布 `#title-art` 保留童趣舞台框与投影模式支持，战斗 HUD 顶部增加深色衬底与深色数值胶囊；
  - 题目反馈（`.q-feedback.ok/ng`）、结果评级（`.res-rank`）、速度滑块（`#set-speed`）与词汇复盘列表（`.word-list` 在 `≤ 460px` 双列防挤压）全部满足 ≥ 4.5:1 对比度与 ≥ 44×44px 触达面积。
- **単語ガチャ（`hanzi-gacha/`）**：
  - 最小安全精修（不动 `machine.css` 与扭蛋动效结构）：修复 320px/375px 下 `#lesson-select` 与 `#voice-select` 下拉框重叠（`minmax(0, 1fr)` + `width: 100%; min-width: 0`）；将顶栏/页脚链接提升至 ≥ 44px 触达；对齐简体中文与拼音字体栈；`h1` 使用缩放友好的 `clamp()`；悬停态限定 `@media (hover: hover)`。

### 4.6 跨表面无障碍与动效不变量

- **对比度**：全站常规正文、次级说明、标签、按钮与状态反馈 ≥ 4.5:1（WCAG AA）；任何渐变背景均提供纯色 `background-color` 回退；禁止在课文或视频提示文字上使用毛玻璃（`backdrop-filter`）。
- **触达与缩放**：全站核心交互按钮、分段项、开关标签、下拉框及导航链接均使用 `min-height / min-block-size: 44px`（不用固定高度），支持 200% 文本缩放与 320px 零横向溢出。
- **键盘与高对比模式**：全站明底使用 `3px solid var(--focus)`（扭蛋页使用 `var(--accent-dark)`），深底使用 `3px solid var(--focus-on-dark)`；原生 `<dialog:modal>` 使用 `overscroll-behavior: contain`；手机侧栏关闭时同步 `inert`、`aria-hidden="true"` 与 `visibility: hidden`；三个表面均新增 `@media (forced-colors: active)` 系统高对比边框/焦框回退。
- **减弱动态**：全站遵循 `@media (prefers-reduced-motion: reduce)` 关闭非必要动画与过渡，静态终态保持完整可读。

### 4.7 三个动效（2026-12-28 老师决定加入，`motion.js?v=2`、`motion.css?v=1`）

- **原位展开**：在レッスン一覧点一课（或「前回の続き」），小图从原来的位置放大成这一课的视频封面（420 毫秒）；回到一覧时缩回那张小图（340 毫秒）。小图就是封面图正中间的一块，所以两头正好对上。飞的那张图只盖在上面，不挡手指，结束就删掉；封面滚出屏幕、换到别的标签、一覧里看不到那张小图时不飞。
- **流体高亮**：`本文 / 単語 / 文法` 下面的蓝线、「設定」里选项的白色圆角底滑到选中的位置，到位时轻轻回弹，不会滑出两端；文字不动。
- **按钮回弹**：▶、「全文を聞く」、「役で会話する」、视频封面的 ▶ 等按下时缩小一点，松手弹回来。手指是在滑动页面时不弹。
- **边界**：只改样子，不改课文、录音、视频、学习记录、网址和页面内容。`app.js` 只有三处用到它：换页（`navigate`）、画好后对准位置（`settle`）、改设定后（`choose`）。
- **没有动效的时候**：`prefers-reduced-motion: reduce`、`forced-colors: active`、不支持 Web Animations 的浏览器，或在 `index.html` 里删掉 `motion.css`、`motion.js` 两行，页面和加动效以前一样。
- **以后加动效时**：一个画面一个主要动效；不用只有鼠标才有的效果；快慢和幅度都写在 `motion.js` 开头。
- **检查**：`BROWSER_SUITES=motion node tests/browser-check.cjs`。真手机和 Safari 尚未实测。

### 4.8 写汉字练习（2026-12-31，`kanji-write/`）

- **位置**：単語页最后，在两个游戏的上面，标题「日本の漢字とちがう字を書く」。每个格子里大字是中国的写法，小字是日本的写法；点一个格子只写这一个字。
- **收哪些字**：只收中国和日本写出来的样子不一样的字，共 75 个（本文・単語 50 个，只在文法例句里的 25 个）。看起来一样、只有笔顺或算法不同的字（国、生、有、那、健 等）不收；日本平时不用、没有写法可以比较的字（你、吗、们、这、吃 等）也不收。名单在 `tools/kanji-write/table.tsv`。
- **练法**：先「なぞる」（照着描，日本和中国的字并排），再「見ないで書く」（例词里的字换成□）。写完读例词，用网站原有的录音和「設定」里的声音、语速。写错两三次时提示下一画；写错的字在卡片上的「まちがえた字」里重练。
- **样子**：手机全屏、电脑是中间的大卡片，颜色和字体都用 `app.css` 的变量。
- **学习记录**：单独存在 `drama-writing-v1`，不改原来的记录；「学習記録をリセット」时一起清空。
- **许可**：笔画数据 animCJK（Arphic Public License）、Hanzi Writer（MIT）。`kanji-write/licenses/` 必须一起公开。
- **全部关掉**：`index.html` 里删掉 `kanji-write` 的三行。
- **检查**：`node tests/study-check.js`、`python3 tools/kanji-write/build.py --check`、`BROWSER_SUITES=writing node tests/browser-check.cjs`。真手机和 Safari 尚未实测。

## 5. 实测验证记录与未验证范围

### 5.1 已实测验证

- **数据与路径不变量**：`node tests/study-check.js` → `PASS /home/antigravity/tcll1988/dorama`（586 条音频与全 14 课路由校验通过）。
- **Modern Web Guidance 规范核对**：2026-12-12 通过 `npx -y modern-web-guidance@latest` 检索并核对 `accessibility`、`form-factor-adaptation`、`css`、`typography`、`responsive-design`、`color`、`motion` 等现代 Web 指南，已落地容器查询、`forced-colors: active`、原生 `<dialog>` 滚动隔离、缩放友好字号与文本防孤行策略。
- **分表面浏览器实测（1440×900、375×812、360×800、320×640）**：
  - 主课程（`app.css?v=15`）：Chrome DevTools MCP 实测零横向溢出、零对比度 < 4.5:1、Desktop `color-contrast` `1.0`、Mobile Lighthouse Accessibility `100`、`#lesson/8/words`（360px）音色切换可直接点击、`#lesson/12/grammar`（375px）设置默认折叠且 `#grammar-title-1` 落点 `y = 80.1px`（≥ 60），并持续回归校验对话框小屏细节。
  - 视频与会話練習（`lesson-video.css?v=4`）：经本地 Playwright 与 Chrome DevTools MCP 双重实测通过（1440 / 375 / 360 / 320px），覆盖观看态、第 2 课完整路径（`media/lesson/02.mp4`、轮次 1 自动停住、`次へ` 显露、答例默认隐藏、`お手本を見る` 展示简体/带调拼音/日译、`次へ` 推进与刷新后保留 `前回の続き (2/2)`）、`日本語訳`、完成态与第 14 课多行答例；`.dv-switch` 在 375px 与 320px 均单行无破字，零横向溢出、零对比度 < 4.5:1、零触达 < 44×44px。
  - 配套游戏（`game/css/style.css?v=dorama3`、`hanzi-gacha/gacha.css?v=4`）：本地无头 Chrome 跨 38 个视图/状态快照（1440 / 375 / 320px）验证零横向溢出、零交互触达 < 44×44px、零对比度失败；全量 Lighthouse 与交互回归由只读 QA 统一复核。

- **2026-12-22 改版（A 到 D）**：`node tests/study-check.js` 通过；`tests/browser-check.cjs` 全部项目在本地 Chromium 通过（新增 `home`：第一次来的学生、前回の続き、旧学习记录、旧链接直接到课、返回键、14 课 × 4 种尺寸的第一屏、标签固定、视频封面和折叠的会話練習）。检查脚本同时改为适应 12-04 改版后的単語ガチャ（先出胶囊再打开）。

### 5.2 未验证范围

- **真机与其他浏览器**：真手机、真平板以及 Safari、Edge、Firefox 尚未实测。

- **Canvas 内置浏览器（WebView）**：尚未在 Canvas App 内置 WebView 环境中实测，后续上线前需在真实 Canvas 手机客户端抽检音视频播放、断点存储与返回跳转。
