# 打包「放到网站上用」的精简版（手机・平板通过网址访问时用）。
# 只包含页面实际需要的文件：不含 materials、source、tests、tools。
#   py -3 tools/pack-web.py DEST.zip
# 把 ZIP 解压后的 drama-web 文件夹整个上传到网站（大学服务器、GitHub Pages 等）即可。
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE_FILES = [
    "index.html", "app.css", "app.js", "config.js", "course-data.js",
    "reading-alignment.js", "manifest.webmanifest",
    "voice-data.js", "grammar-guide.js", "tap-data.js", "motion.js", "motion.css",
]
for directory in ("game", "hanzi-gacha", "kanji-write"):
    PAGE_FILES += sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / directory).rglob("*")
                         if p.is_file() and p.suffix in {".html", ".js", ".css", ".webp", ".txt"})
PAGE_FILES += ["grammar-map/data.js", "grammar-map/grammar-map.js", "grammar-map/grammar-map.css"]   # 文法页的思维导图
PAGE_FILES += ["review/data.js", "review/review.js", "review/review.css"]   # 每课的復習
PAGE_FILES += ["guide-video/" + name for name in ("guide-video.js", "guide-video.css", "guide.mp4", "poster.jpg")]   # 使い方動画


def page_audio():
    """All character, vocabulary and grammar recordings, including both voices."""
    text = (ROOT / "voice-data.js").read_text(encoding="utf-8")
    catalog = json.loads(re.sub(r"^\s*window\.DRAMA_VOICE_DATA\s*=\s*", "", text).rstrip().rstrip(";"))
    return sorted({entry["audio"] for choices in catalog["entries"].values() for entry in choices.values()})


def main():
    if len(sys.argv) != 2:
        raise SystemExit("usage: py -3 tools/pack-web.py DEST.zip")
    dest = Path(sys.argv[1])
    dest.parent.mkdir(parents=True, exist_ok=True)
    pictures = list((ROOT / "icons").glob("*.png")) + list((ROOT / "media" / "home").glob("*.webp"))
    pictures += (ROOT / "audio" / "tap").rglob("*.mp3")   # 点读用的单词录音
    files = PAGE_FILES + sorted(p.relative_to(ROOT).as_posix() for p in pictures) + page_audio()
    missing = [f for f in files if not (ROOT / f).is_file()]
    if missing:
        raise SystemExit("missing:\n" + "\n".join(missing))
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as zf:
        for rel in files:
            info = zipfile.ZipInfo("drama-web/" + rel)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.flag_bits |= 0x800
            info.date_time = (2026, 9, 23, 0, 0, 0)
            zf.writestr(info, (ROOT / rel).read_bytes())
    size = dest.stat().st_size / 1024 / 1024
    print(f"wrote {dest} ({len(files)} files, {size:.1f} MB)")


if __name__ == "__main__":
    main()
