# 登录、提出、老师后台（Cloudflare）

2026-12-31 老师要求加上。只在 Cloudflare 的网站上起作用；电脑版（直接打开 `index.html`）和以前一样，不用登录。

| 谁 | 网址 | 登录 |
| :--- | :--- | :--- |
| 学生 | https://tcll1988-dorama.pages.dev/ | 番号 1～10000，密码和番号一样。登录一次，同一个浏览器记住 180 天 |
| 老师 | https://tcll1988-dorama.pages.dev/admin/ | 老师自己设的密码。记住 30 天 |

旧网址 `tcll1988.github.io/dorama` 会自动转到新网址，并把那台设备上的学习记录带过去（只带一次）。

## 老师的决定（2026-12-31）

- 密码和番号相同，所以**知道规则的人都能用别人的番号登录、替别人提交。提交情况不算成绩**。以后要算成绩，得先改成每人各自的密码：改 `worker.js` 的 `login`，cookie 也要换成带签名的。
- 没登录的人只看到登录页。
- 学生每课按「提出する」；听过几句、几个单词、写过几个字自动记录。没学完也能提交，后台会显示学了多少。
- 只存番号，不存姓名。后台的名单只存在老师自己的浏览器里。登录页写明「学習の記録と提出は、先生に届きます」。

## 文件

| 文件 | 作用 |
| :--- | :--- |
| `account/account.js`、`account.css` | 学生页面：同步记录、「提出する」、番号和ログアウト、旧网址转新网址 |
| `account/login.html`、`login.js`、`login.css` | 登录页 |
| `admin/` | 老师后台（中文） |
| `cloudflare/worker.js` | 服务器：登录、存记录、后台接口、录音视频 |
| `cloudflare/build.mjs` | Cloudflare 每次发布时执行。`open` 里列的文件不用登录也能读，**没列的都要登录** |
| `cloudflare/schema.sql` | 数据库（D1，名字 `dorama`，绑定名 `DB`）的表 |
| `cloudflare/dev.mjs` | 在自己的电脑上试：`node cloudflare/dev.mjs` |

页面上的日语在 `config.js` 的 `text.account`；登录页的日语在 `account/login.html` 和 `login.js`。

网页里的 `<!--account-->` 是服务器放番号和记录的位置，要在其他 js 前面，不要删。

## 常做的事

- **新学期把同样的番号给别的学生**：后台 →「改这个班」→「清除这个班的全部记录」。学生手机里的旧记录也会失效。
- **忘了老师密码**：在 D1 的 `settings` 表放一个新的设置代码，再用 `…/admin/#setup=代码` 打开后台重设。学生的记录不受影响。
  `INSERT OR REPLACE INTO settings (k, v) VALUES ('setup', '<代码的 SHA-256，小写十六进制>');`
- **增加一课、改句数或单词数**：不用改这里，`build.mjs` 每次从 `course-data.js` 数。条目的 id 要保持 `drama-课-r/w-第几个`。
- **全部关掉登录**：在 GitHub 上还原（revert）加登录的那次提交就行。仓库里没有 `cloudflare/build.mjs` 时，Cloudflare 会用原来的建站方法（在项目设置的环境变量 `BUILD_SCRIPT`、`WORKER` 里），旧网址也不再转走。数据库里的记录会留着。

## 免费额度（每天日本时间 9 点重新计算，这个 Cloudflare 账号的所有网站合在一起）

- 服务器请求 10 万次。打开一次约 10 次，每放一段录音 1 次以上。用完后，网站照常打开，但不检查登录、也不能提交，到第二天恢复。
- 数据库写入 10 万行。学习中最多约 8 秒存一次，每次 2 行左右。用完后照样能学，记录留在学生的浏览器里，恢复后再送。

## 检查

```
node tests/study-check.js
node tests/account-check.cjs        # 登录、提交、后台、旧网址，用 dev.mjs 模仿 Cloudflare
```

真手机、Safari、LINE 和 Teams 里的浏览器尚未实测。
