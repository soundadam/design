# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools[woff]==4.60.1"]
# ///
"""Cut web/{geist-sans,geist-mono}-en.woff2 and web/{inter,source-serif-4,jetbrains-mono}-latin.woff2.

Sources (SIL OFL 1.1, web/OFL-*.txt), from github.com/google/fonts:
- ofl/inter/Inter[opsz,wght].ttf
- ofl/sourceserif4/SourceSerif4[opsz,wght].ttf
- ofl/jetbrainsmono/JetBrainsMono[wght].ttf

Noto Serif SC is cut by serif.py.
"""

import io
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

from subset import CJK_PUNCT, WEB, ranges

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

    print("latin-en-full:", ranges(LATIN_EN_FULL))
    print("latin-cjk-safe:", ranges(LATIN_EXT))


if __name__ == "__main__":
    main(sys.argv[1])
