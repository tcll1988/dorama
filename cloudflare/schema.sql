-- dorama 的数据库（Cloudflare D1）。时间都是秒（UTC）。

-- 学生。id 就是番号。只存番号，不存姓名。
CREATE TABLE IF NOT EXISTS students (
  id       INTEGER PRIMARY KEY,
  first_at INTEGER NOT NULL,            -- 第一次登录（0 = 记录被清除后还没再登录）
  last_at  INTEGER NOT NULL,            -- 最后学习
  epoch    INTEGER NOT NULL DEFAULT 0,  -- 老师每清除一次就加 1，学生手机里的旧记录就不会再传回来
  summary  TEXT                         -- {"l":[[听过的句子,听过的单词,写过的字],…14 课],"k":写过的字的总数}
);

-- 学习记录的原样（和浏览器里存的一样），换手机时用
CREATE TABLE IF NOT EXISTS state (
  student INTEGER NOT NULL,
  k       TEXT    NOT NULL,
  v       TEXT,
  rev     INTEGER NOT NULL,             -- 每存一次加 1，用来发现两台设备同时在用
  device  TEXT    NOT NULL,             -- 最后是哪台设备存的（随机的代号）；空 = 两台设备的内容合并过
  seq     INTEGER NOT NULL,             -- 那台设备上的先后顺序。晚到的旧内容不会盖掉新的
  PRIMARY KEY (student, k)
) WITHOUT ROWID;

-- 每课的提交
CREATE TABLE IF NOT EXISTS submissions (
  student  INTEGER NOT NULL,
  lesson   INTEGER NOT NULL,
  first_at INTEGER NOT NULL,
  last_at  INTEGER NOT NULL,
  times    INTEGER NOT NULL,
  done     TEXT    NOT NULL,            -- 提交那一刻的 [句子,单词,字]
  PRIMARY KEY (student, lesson)
) WITHOUT ROWID;

-- 老师的密码（算过的结果）、班级、设置用的一次性代码
CREATE TABLE IF NOT EXISTS settings (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
) WITHOUT ROWID;

-- 老师的登录状态，和输错密码的次数
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  until INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS tries (
  who   TEXT PRIMARY KEY,
  n     INTEGER NOT NULL,
  until INTEGER NOT NULL
) WITHOUT ROWID;
