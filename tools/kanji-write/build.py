#!/usr/bin/env python3
"""写汉字练习（kanji-write/）的数据：从 table.tsv 和课文生成。

    git clone --depth 1 https://github.com/parsimonhi/animCJK
    python3 tools/kanji-write/build.py animCJK     # 重新生成 data.js 和 strokes/
    python3 tools/kanji-write/build.py --check     # 只检查 data.js 和课文、table.tsv 是否一致

每个字放在第一次出现的那一课的笔画文件里（strokes/01.js～14.js）。只用 Python 自带的功能。
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "kanji-write"
NOTICE = """/* Stroke outlines and medians for the handwriting practice.
 * Source: animCJK (https://github.com/parsimonhi/animCJK), derived from the fonts
 * Arphic PL KaitiM GB and Arphic PL KaitiM Big5 and from Make Me a Hanzi.
 * Arphic Public License: see licenses/ARPHICPL.txt and licenses/README.txt. No warranty.
 * CHANGED 2026-12-31 by tools/kanji-write/build.py: only the characters of this course,
 * Japanese and Chinese forms put together, field names shortened.
 * This changed version is free to copy and change under the same licence. */
"""


def js_value(name):
    text = (ROOT / name).read_text(encoding="utf-8")
    return json.loads(re.sub(r"^.*?window\.\w+\s*=\s*", "", text, count=1, flags=re.S).rstrip().rstrip(";"))


def dump(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def table():
    rows = {}
    for line in (ROOT / "tools/kanji-write/table.tsv").read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            ch, kind, forms, note, key, pinyin, japanese = (line.split("\t") + [""] * 7)[:7]
            assert len(ch) == 1 and kind in "fns" and forms and ch not in rows, line
            rows[ch] = {"kind": kind, "forms": forms, "note": note, "word": [key, pinyin, japanese] if key else None}
    return rows


def lists(rows):
    """每一课：text = 本文・単語里的字（新出现的在前），grammar = 只在文法例句里出现的字（只放第一次）。"""
    course, grammar = js_value("course-data.js"), js_value("voice-data.js")["grammar"]

    def found(items):
        return list(dict.fromkeys(ch for item in items for ch in item["ch"] if ch in rows))

    text = {l["id"]: found(l["words"] + l["reading"]) for l in course}
    everywhere = {ch for part in text.values() for ch in part}
    seen, extra, home, out = set(), set(), {}, {}
    for number, part in text.items():
        only = [ch for ch in found(grammar.get(str(number), [])) if ch not in everywhere and ch not in extra]
        out[number] = {"text": [c for c in part if c not in seen] + [c for c in part if c in seen], "grammar": only}
        for ch in part + only:
            home.setdefault(ch, number)
        seen.update(part)
        extra.update(only)
    unused = [ch for ch in rows if ch not in home]
    assert not unused, "课文里没有这些字：" + "".join(unused)
    for ch in extra:
        assert rows[ch]["word"], "只在文法例句里的字要写例词：" + ch
    return out, home


def data_js(rows, per_lesson, home):
    chars = {ch: [r["kind"], r["forms"], home[ch], r["note"]] + ([r["word"]] if r["word"] else []) for ch, r in rows.items()}
    return ("/* 写汉字练习：哪一课写哪些字。由 tools/kanji-write/build.py 从 table.tsv 和课文生成，不要直接改这里。\n"
            " * chars：字 -> [种类, 日本的写法, 笔画文件, 说明, [例词录音, 拼音, 日语]]\n"
            " * lessons：课 -> [本文・単語里的字, 只在文法例句里的字] */\n"
            "window.DRAMA_KANJI = {\n  chars: {\n"
            + ",\n".join("    " + dump(ch) + ": " + dump(value) for ch, value in chars.items())
            + "\n  },\n  lessons: {\n"
            + ",\n".join('    %d: %s' % (n, dump(["".join(v["text"]), "".join(v["grammar"])])) for n, v in per_lesson.items())
            + "\n  }\n};\n")


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    rows = table()
    per_lesson, home = lists(rows)
    text = data_js(rows, per_lesson, home)
    if sys.argv[1] == "--check":
        assert (OUT / "data.js").read_text(encoding="utf-8") == text, "data.js 不是最新的，请重新运行 build.py"
        for number in sorted(set(home.values())):
            body = (OUT / "strokes" / ("%02d.js" % number)).read_text(encoding="utf-8")
            part = json.loads(body[body.index("DRAMA_STROKES(") + 14:body.rindex(")")])
            assert set(part) == {ch for ch in home if home[ch] == number}, "strokes/%02d.js" % number
        print("PASS: %d 字" % len(rows))
        return

    def load(name):
        with open(Path(sys.argv[1]) / name, encoding="utf-8") as handle:
            return {d["character"]: d for d in map(json.loads, filter(str.strip, handle))}

    zh, ja = load("graphicsZhHans.txt"), load("graphicsJa.txt")
    (OUT / "strokes").mkdir(parents=True, exist_ok=True)
    for number in sorted(set(home.values())):
        body = []
        for ch in (c for c in home if home[c] == number):
            item = {"s": zh[ch]["strokes"], "m": zh[ch]["medians"], "j": [[f, ja[f]["strokes"]] for f in rows[ch]["forms"]]}
            assert len(item["s"]) == len(item["m"])
            assert (rows[ch]["kind"] == "f") == (rows[ch]["forms"] != ch), ch
            if rows[ch]["kind"] != "f":
                assert (len(item["s"]) != len(item["j"][0][1])) == (rows[ch]["kind"] == "n"), ch
            body.append(dump(ch) + ":" + dump(item))
        (OUT / "strokes" / ("%02d.js" % number)).write_text(NOTICE + "DRAMA_STROKES({\n" + ",\n".join(body) + "\n});\n", encoding="utf-8")
    (OUT / "data.js").write_text(text, encoding="utf-8")
    print(len(rows), "字")
    for number, value in per_lesson.items():
        print(number, "".join(value["text"]), "|", "".join(value["grammar"]))


main()
