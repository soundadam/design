# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools[woff]==4.60.1"]
# ///
"""Cut web/{inter,source-serif-4,jetbrains-mono}-latin.woff2 and web/noto-serif-sc-han-{1..4}.woff2.

Sources (SIL OFL 1.1, web/OFL-*.txt), from github.com/google/fonts:
- ofl/inter/Inter[opsz,wght].ttf
- ofl/sourceserif4/SourceSerif4[opsz,wght].ttf
- ofl/jetbrainsmono/JetBrainsMono[wght].ttf
- ofl/notoserifsc/NotoSerifSC[wght].ttf

Noto Serif SC covers all 6,763 GB 2312 Level-1 + Level-2 characters (plus Chinese
punctuation), weights 400 to 600, split across four unicode-range slices (~600 KB
each, < 850 KB base64-encoded inside a Kubernetes ConfigMap).
"""

import io
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

from subset import CJK_PUNCT, PUNCT, WEB, ranges

SYMBOLS = [0x2190, 0x2192, 0x2197, 0x2198, 0x2223, 0x00D7, 0x2248, 0x2264, 0x2265]
LATIN_EXT = sorted(
    set(
        c
        for c in [*range(0x20, 0x7F), *range(0xA0, 0x100), *range(0x2000, 0x2070), 0x20AC, 0x2122, 0x2212, *SYMBOLS]
        if c not in CJK_PUNCT
    )
)
# Full English Latin set INCLUDING proportional curly quotes, apostrophe, em-dash, ellipsis, middot
LATIN_EN_FULL = sorted(set([*LATIN_EXT, *CJK_PUNCT]))

SPLIT_1 = 0x5E00
SPLIT_2 = 0x7100
SPLIT_3 = 0x8600


def gb2312_all() -> list[int]:
    chars = []
    for high in range(0xB0, 0xF8):
        for low in range(0xA1, 0xFF):
            try:
                chars.append(ord(bytes([high, low]).decode("gb2312")))
            except UnicodeDecodeError:
                pass
    return sorted(set(chars))


def limit_bytes(path: Path, axes: dict) -> bytes:
    buf = io.BytesIO()
    instancer.instantiateVariableFont(TTFont(path), axes).save(buf)
    return buf.getvalue()


def cut(raw_ttf: bytes, codepoints: list[int], out_name: str) -> None:
    font = TTFont(io.BytesIO(raw_ttf))
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=codepoints)
    subsetter.subset(font)
    out = WEB / out_name
    font.flavor = "woff2"
    font.save(out)
    size = out.stat().st_size
    assert size < 760_000, f"{out_name} exceeds safe base64 ConfigMap ceiling: {size}"
    print(f"{out.name}: {size:,} bytes")


def main(src_dir: str) -> None:
    d = Path(src_dir)
    cut(limit_bytes(d / "GeistVariable.ttf", {"wght": (400, 600)}), LATIN_EN_FULL, "geist-sans-en.woff2")
    cut(limit_bytes(d / "GeistMonoVariable.ttf", {"wght": (400, 600)}), LATIN_EN_FULL, "geist-mono-en.woff2")
    cut(limit_bytes(d / "InterVariable.ttf", {"wght": (400, 600)}), LATIN_EXT, "inter-latin.woff2")
    cut(limit_bytes(d / "SourceSerif4Variable.ttf", {"wght": (400, 600)}), LATIN_EXT, "source-serif-4-latin.woff2")
    cut(limit_bytes(d / "JetBrainsMonoVariable.ttf", {"wght": (400, 600)}), LATIN_EXT, "jetbrains-mono-latin.woff2")

    serif_bytes = limit_bytes(d / "NotoSerifSCVariable.ttf", {"wght": (400, 600)})
    han = gb2312_all()
    cut(serif_bytes, PUNCT + [c for c in han if c < SPLIT_1], "noto-serif-sc-han-1.woff2")
    cut(serif_bytes, [c for c in han if SPLIT_1 <= c < SPLIT_2], "noto-serif-sc-han-2.woff2")
    cut(serif_bytes, [c for c in han if SPLIT_2 <= c < SPLIT_3], "noto-serif-sc-han-3.woff2")
    cut(serif_bytes, [c for c in han if c >= SPLIT_3], "noto-serif-sc-han-4.woff2")

    print("latin-en-full:", ranges(LATIN_EN_FULL))
    print("latin-cjk-safe:", ranges(LATIN_EXT))
    print("serif-han-1:", ranges(PUNCT) + f", U+4E00-{SPLIT_1 - 1:04X}")
    print("serif-han-2:", f"U+{SPLIT_1:04X}-{SPLIT_2 - 1:04X}")
    print("serif-han-3:", f"U+{SPLIT_2:04X}-{SPLIT_3 - 1:04X}")
    print("serif-han-4:", f"U+{SPLIT_3:04X}-9FFF")


if __name__ == "__main__":
    main(sys.argv[1])
