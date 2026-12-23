"""点读数据 tap-data.js 的生成工具（一般不需要执行）。

    py -3 tools/build-tap.py            重新生成 tap-data.js
    py -3 tools/build-tap.py --check    只检查 tap-data.js 是不是最新

读取：voice-data.js（录音和逐字拼音）、course-data.js（文法说明原文）、
      grammar-guide.js、tools/tap-source.json（分词、文法标记、说明里的中文位置、剪出的单词录音）
生成：tap-data.js
      words   文法例句按词分开的写法
      sounds  「词|拼音」→ 录音（已有单词 / 文法录音的编号，或 audio/tap/ 里的文件）
      points  本文每一句用到的文法（只标同一课的）
      explain 「教科書の説明」里可以点的中文（文字和 course-data.js 完全一样，只加了标记）
      say     提示和句型里可以点的中文

不改动 course-data.js、voice-data.js 和原有录音。
"""
import html as H
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def js(name, var):
    text = (ROOT / name).read_text(encoding="utf-8")
    return json.loads(re.sub(r"^.*?window\." + var + r"\s*=\s*", "", text, count=1, flags=re.S).rstrip().rstrip(";"))


def plain(words):
    return "".join(c["ch"] for w in words if not w.get("punctuation") for c in w["chars"])


def build():
    course, voices = js("course-data.js", "DRAMA_COURSE"), js("voice-data.js", "DRAMA_VOICE_DATA")
    src = json.loads((ROOT / "tools" / "tap-source.json").read_text(encoding="utf-8"))
    entries = voices["entries"]
    first = {i: next(iter(v.values()))["words"] for i, v in entries.items()}
    segment = {"".join(s.split()): s.split() for s in src["segments"]}
    reading = [l["id"] for les in course for l in les["reading"]]
    vocab = [w["id"] for les in course for w in les["words"]]
    grammar = [i for i in entries if "-g-" in i]

    words = {}
    for i in grammar:
        text = plain(first[i])
        words[i] = segment.get(text, [text])
        assert "".join(words[i]) == text

    def tokens(i):
        chars = [c for w in first[i] if not w.get("punctuation") for c in w["chars"]]
        cut = words.get(i) or ([plain(first[i])] if i in vocab else [w["text"] for w in first[i] if not w.get("punctuation")])
        out, n = [], 0
        for t in cut:
            out.append((t, " ".join(c["py"].lower() for c in chars[n:n + len(t)])))
            n += len(t)
        return out

    # 一个词有自己的录音（単語优先，其次文法）就用它，没有就用从句子里剪出的
    own = {}
    for i in vocab + grammar:
        t = tokens(i)
        if len(t) == 1:
            own.setdefault("|".join(t[0]), i)
    clips = {}
    for t, py, voice, c in src["clips"]:
        clips.setdefault(t + "|" + py, {})[voice] = {"audio": c["audio"], "audioVersion": c["audioVersion"]}
    sounds, missing = {}, []

    def sound(key):
        if key not in sounds:
            if key in own:
                sounds[key] = own[key]
            elif key in clips:
                sounds[key] = clips[key]
            else:
                missing.append(key)
        return key

    for i in reading + grammar:
        for t in tokens(i):
            sound("|".join(t))
    lookup = {}
    for k in list(own) + list(clips):
        lookup.setdefault(k.split("|")[0], k)
    lookup.update(src["readings"])

    def tag(surface, attrs):
        return f'<span class="tap-word" {attrs}>{surface}</span>'

    explain = {}
    for les in course:
        for n, sec in enumerate(les["grammar"], 1):
            key = f'{les["id"]}-{n}'
            text = re.sub(r' data-audio="[^"]*"', "", sec["html"])
            original, marks = text, []

            def put(fragment, repl):
                nonlocal text
                assert text.count(fragment) == 1, (key, fragment, text.count(fragment))
                marks.append(repl)
                text = text.replace(fragment, f"\0{len(marks) - 1}\0")

            items = [i for i in grammar if i.startswith(f'drama-{les["id"]}-g-{n}-')]
            special = src["explainLines"].get(key, {})
            for surface, (item, pieces) in special.items():
                body, w = "", {t: k for k, (t, _) in reversed(list(enumerate(tokens(item))))}
                order = 0
                for p in pieces:
                    if isinstance(p, str):
                        body += p
                    elif isinstance(p[1], str):
                        body += tag(p[0], f'data-say="{sound(p[1])}"')
                    else:
                        body += tag(p[0], f'data-word="{p[1]}"')
                        order += 1
                assert re.sub(r"<[^>]+>", "", body) == surface, (surface, body)
                put(surface, f'<span class="tap-line" data-line="{item}" lang="zh-Hans">{body}</span>')
            done = {v[0] for v in special.values()}
            skip = set(src["explainSkip"])
            for i in sorted(items, key=lambda i: -len(plain(first[i]))):
                if i in done or i in skip:
                    continue
                toks, body, k = tokens(i), "", 0
                chars = [(c, False) for c in "".join(w["text"] for w in first[i])]
                surface = "".join(w["text"] for w in first[i])
                pos = 0
                for w in toks:
                    while surface[pos] != w[0][0]:
                        body += surface[pos]; pos += 1
                    body += tag(surface[pos:pos + len(w[0])], f'data-word="{k}"')
                    pos += len(w[0]); k += 1
                body += surface[pos:]
                # 短的词（一、六、钱…）只在表格的格子里找
                target = "<td>" + surface if "<td>" + surface in text else surface
                repl = f'<span class="tap-line" data-line="{i}" lang="zh-Hans">{body}</span>'
                put_text = target
                assert text.count(put_text) >= 1, (key, surface)
                if text.count(put_text) > 1:
                    # 「一yī」和「一月」这类：后面必须不是汉字
                    m = [x for x in re.finditer(re.escape(put_text), text) if not re.match("[\u4e00-\u9fff]", text[x.end():x.end() + 1])]
                    # 日语译文和中文写法相同时（麻婆豆腐），只取每行第一格的中文
                    m = [x for x in m if len(m) == 1 or text[:x.start()].endswith("<tr>")]
                    assert len(m) == 1, (key, surface, len(m))
                    marks.append(("<td>" if target != surface else "") + repl)
                    text = text[:m[0].start()] + f"\0{len(marks) - 1}\0" + text[m[0].end():]
                else:
                    put(put_text, ("<td>" if target != surface else "") + repl)
            for context in src["explainWords"].get(key, []):
                fragment = context.replace("[", "").replace("]", "")
                put(fragment, re.sub(r"\[([^\]]+)\]", lambda m: f'<span class="tap-word" data-say="{sound(lookup[m[1]])}" lang="zh-Hans">{m[1]}</span>', context))
            while "\0" in text:
                text = re.sub("\0(\\d+)\0", lambda m: marks[int(m[1])], text)
            assert re.sub(r'</?span[^>]*>', "", text) == original, key
            explain[key] = text

    say = {}
    for s, k in src["say"].items():
        say[s] = k if k.startswith("drama-") else sound(k)
        assert not k.startswith("drama-") or k in entries, k
    assert not missing, missing
    for i in src["points"]:
        assert i in reading, i
    unused = set(clips) - set(sounds)
    assert not unused, unused
    data = {"version": 1, "words": {i: w for i, w in words.items()}, "sounds": sounds,
            "points": src["points"], "pointNames": src["pointNames"], "explain": explain, "say": say}
    return ("// 点读用的数据，由 tools/build-tap.py 生成，不要手改。\n"
            "window.DRAMA_TAP = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")


if __name__ == "__main__":
    out = build()
    dest = ROOT / "tap-data.js"
    if "--check" in sys.argv:
        ok = dest.exists() and dest.read_text(encoding="utf-8") == out
        print("PASS tap-data.js" if ok else "FAIL tap-data.js is out of date")
        sys.exit(0 if ok else 1)
    dest.write_text(out, encoding="utf-8")
    print("wrote", dest, len(out))
