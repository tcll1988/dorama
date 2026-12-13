# Dorama（ドラマで中国語を学ぼう）前端设计规范

> 本文件基于 2026-12-09 改前实测基线与 2026-12-12 全站三表面精细化改造（主课程、`lesson-video` 全课视频与无录音接话练习、配套词汇游戏 `game/` 与 `hanzi-gacha/`）后的真实源码与浏览器检查结果整理，依据 `.agents/skills/chinese-learning-web-design/SKILL.md` 及 Modern Web Guidance 编写。不修改、不覆盖同技能目录中的 `DESIGN.example.md`。

## 1. 目标学生与核心任务边界

- **目标学生**：零基础日本大学生（点播课，手机与桌面双端学习）。
- **核心学习路径（不可破坏）**：
  `选课（左栏 / 手机「≡」抽屉） → 全文を聞く → 每课一支完整视频（アニメを見る） → 会話練習（録音なし） → 返回继续`
- **学习与游戏边界**：
  - 主课程（`本文 / 単語 / 文法`）与「全文を聞く」为主学习动线；`もじバトル`（`game/`）与 `単語ガチャ`（`hanzi-gacha/`）作为轻量级词汇复习配套游戏，通过柔和胶囊入口分流，并通过清晰返回链接（`← 教材にもどる` / `← レッスンに戻る`）直达原课词汇页。
- **不可改动部分**：
  - 全 14 课课文、单词、语法原文及结构（`course-data.js`、`grammar-guide.js`、`source/`）
  - 586 条真人录音及逐字时间轴（`audio/`、`voice-data.js`、`reading-alignment.js`）
  - 14 支教学视频、角色接话脚本与 14 天断点续练逻辑（`media/lesson/*.mp4`、`lesson-video-data.js`、`lesson-video-ui.js`、`lesson-video.js`、`lesson-video-resume.js`、`player-core.js`）
  - 游戏逻辑、计分/扭蛋状态与深链接参数（`game/js/*`、`hanzi-gacha/gacha.js`、`hanzi-gacha/machine.css`、`?lesson={id}&voice={female|male}`）
  - 路由与学习记录存储键（`#lesson/{id}/{reading|words|grammar}`、`drama-preferences`、`drama-progress-v1`、`dorama-word-gacha-v1`）
  - 坚持不录音、不自动评分、不自动播放音频；不引入外部品牌或课文毛玻璃遮罩。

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

#### A. 主课程 & 视频接话练习共用核心 Token（`config.js?v=14`、`app.css?v=15`、`lesson-video.css?v=4`）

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

### 4.3 主课程组件规范（`app.css?v=15`）

- **导览与学习/游戏分流**：侧栏品牌章、左色条当前课卡片、顶栏 `♪`（発音ガイド）与 `?`（使い方）同级胶囊按钮（手机端为 44×44 圆形图标）；`本文 / 単語 / 文法` 采用底部蓝线激活标签，`もじバトル` 与 `単語ガチャ` 采用低干扰浅底胶囊（`.tab-game` / `.tab-gacha`）。
- **核心学习区**：深海蓝多层底 `.audio-card`（保留纯色 `--navy` 回退）配圆形 `.step-badge` 与暖纸 `.tip`；句子列表、双列 `.word-grid` 与语法卡片统一顶部基线对齐（`.sentence-num` / `.sentence-meta` / `.icon-button` / 桌面右对齐 `.pron-chip`）。
- **语法与声调组件**：`.grammar-topic > span` 升级为高对比实心编号徽章（`11.26:1`）；所有声调标签 `.tone-tag-*` 对比度 ≥ 6.0:1；`.pron-panel` 在 `.is-playing` 高亮句内切换白底保对比；`#pron-dialog` 声调卡在桌面呈 5 列对称网格，手机 `≤ 640px` 呈 2×2 + 轻声整行；`#help-dialog` 采用编号步骤卡；语法页 `.grammar-settings` 在手机默认折叠且跳转锚点保持 `#grammar-title-1` `y ≥ 60`。
- **手机端设置条与底部播放条（`≤ 600px`）**：`.display-tools` 两列紧凑网格保留全部开关（`ピンイン`/`日本語訳` 并行，`スピード`/`くり返し`/`読む間` 整行）且不折叠单词音色按钮；`.player` 采用两行 CSS Grid 保证 320px 零折行与零溢出；`.speed-cycle`/`.repeat-cycle` 使用 `min-height: var(--touch)` 而非固定高度。

### 4.4 全课视频与会話練習（録音なし）规范（`lesson-video.css?v=4`）

- **容器与模式切换**：`.dv` 启用 `container: dv / inline-size` 与 `overflow-wrap: break-word`（替换原 `anywhere`）；`.dv-switch` 轨道内置 `flex: 1 0 auto` 按钮，在 375px 与 320px 下均保持 `アニメを見る` / `会話練習（録音なし）` 单行清晰不破字，200% 缩放时自然整行换行不溢出。
- **视频舞台与待机罩（`.dv-screen` / `.dv-cover`）**：深海蓝实色 `#16253b` 回退叠加克制渐变（零 `backdrop-filter` 毛玻璃），居中平衡排布提示语并配暖金顶线（`#f7c35c`），完成态切换柔和薄荷绿顶线（`#6ee7b7`）。
- **信息与操作层级**：
  - **断点续练横幅（`.dv-resume`）**：暖羊皮纸底 `#fdf6e7` + 琥珀左书签条 `#b57a10`，配主按钮 `続きから` 与次按钮 `はじめから練習`。
  - **角色提示条（`[data-v="role"]`）**：浅蓝底 `--pale` + 蓝左边框，明确学生扮演角色。
  - **状态进度卡（`.dv-status`）**：白底圆角状态卡配光学对齐圆形状态点（待播深蓝点 / 等学生开口回答亮蓝点 + 浅冰蓝底 `#f6f9ff` / 完成绿点 + 浅薄荷底 `#f2faf6`）。
  - **按钮主次**：等待回答态中 `次へ` / `練習を終える` 置顶整行全宽（`48px` 高，`--blue` 实底）；`アニメのセリフを聞く` 为 `46px` 主按钮；辅助控制 `もう一度聞く` / `日本語訳` / `お手本を見る` 为白底清晰描边按钮，后两者带纯 CSS 箭头并在 `aria-expanded="true"` 时翻转箭头并切换浅蓝底 + 蓝内描边；`はじめから練習` 在练习中途为低干扰弱按钮，全部轮次完成后通过 `:has()` 自动升级为全宽主 CTA；观看模式 `くり返し再生` 为完整 44px 触达的卡片式复选芯片，选中态切换 `--pale`。
- **模型答例卡（`.dv-example`）**：白底蓝左栏讲义答例卡，默认隐藏；`お手本を見る` 展开后清晰分层呈现简体中文（`19.2–22px`）→ 带调拼音（`--blue`、`15px`）→ 细线分隔的日语译文（`--muted`、`14px`），多句答例间以虚线分隔（如第 14 课）；仅开 `日本語訳` 时通过 `:only-child` 以深蓝主字色（`15px`）单独展示。
- **手机首屏紧凑规则（`≤ 420px` / `≤ 360px`）**：保留 `.dv-reading` 紧凑边距规则，配合主站 `.dv-reading .audio-card` 紧凑布局，确保手机首屏即可触达视频与接话练习。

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

## 5. 实测验证记录与未验证范围

### 5.1 已实测验证

- **数据与路径不变量**：`node tests/study-check.js` → `PASS /home/antigravity/tcll1988/dorama`（586 条音频与全 14 课路由校验通过）。
- **Modern Web Guidance 规范核对**：2026-12-12 通过 `npx -y modern-web-guidance@latest` 检索并核对 `accessibility`、`form-factor-adaptation`、`css`、`typography`、`responsive-design`、`color`、`motion` 等现代 Web 指南，已落地容器查询、`forced-colors: active`、原生 `<dialog>` 滚动隔离、缩放友好字号与文本防孤行策略。
- **分表面浏览器实测（1440×900、375×812、360×800、320×640）**：
  - 主课程（`app.css?v=15`）：Chrome DevTools MCP 实测零横向溢出、零对比度 < 4.5:1、Desktop `color-contrast` `1.0`、Mobile Lighthouse Accessibility `100`、`#lesson/8/words`（360px）音色切换可直接点击、`#lesson/12/grammar`（375px）设置默认折叠且 `#grammar-title-1` 落点 `y = 80.1px`（≥ 60），并持续回归校验对话框小屏细节。
  - 视频与会話練習（`lesson-video.css?v=4`）：经本地 Playwright 与 Chrome DevTools MCP 双重实测通过（1440 / 375 / 360 / 320px），覆盖观看态、第 2 课完整路径（`media/lesson/02.mp4`、轮次 1 自动停住、`次へ` 显露、答例默认隐藏、`お手本を見る` 展示简体/带调拼音/日译、`次へ` 推进与刷新后保留 `前回の続き (2/2)`）、`日本語訳`、完成态与第 14 课多行答例；`.dv-switch` 在 375px 与 320px 均单行无破字，零横向溢出、零对比度 < 4.5:1、零触达 < 44×44px。
  - 配套游戏（`game/css/style.css?v=dorama3`、`hanzi-gacha/gacha.css?v=4`）：本地无头 Chrome 跨 38 个视图/状态快照（1440 / 375 / 320px）验证零横向溢出、零交互触达 < 44×44px、零对比度失败；全量 Lighthouse 与交互回归由只读 QA 统一复核。

### 5.2 未验证范围

- **Canvas 内置浏览器（WebView）**：尚未在 Canvas App 内置 WebView 环境中实测，后续上线前需在真实 Canvas 手机客户端抽检音视频播放、断点存储与返回跳转。
