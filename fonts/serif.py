# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools[woff]==4.60.1"]
# ///
"""Cut web/noto-serif-sc-{core,han}-NN.woff2 and write their lists.

Source: ofl/notoserifsc/NotoSerifSC[wght].ttf from github.com/google/fonts
(OFL, web/OFL-NotoSerifSC.txt), weights 400 to 600. Run through `make fonts-serif`.

The files cover GB 2312 (6,763 characters) and Chinese punctuation. A browser
downloads a file when the page holds one character of it, so which characters
share a file decides what a page costs:

- core-NN: the characters in serif-core.txt, CORE to a file, most used first.
  They are the ones soundadam.com's Chinese pages use, headings first. A page
  loads only these.
- han-NN: every other character, in code point order. A page loads one when a
  heading uses a character serif-core.txt does not list.
- punct: the full-width forms and CJK symbols headings rarely use.

Each han and punct range spans core characters too. fonts.css declares the core files
last, and the last @font-face to cover a character wins.

This rewrites the marked blocks in web/fonts.css and web/kustomization.yaml.
"""

import io
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

from subset import CJK_PUNCT, PUNCT, WEB, ranges, weights

# The punctuation Chinese headings use, cut with the most used characters.
COMMON_PUNCT = [*CJK_PUNCT, *map(ord, "\u3000、。《》「」『』【】！（），：；？～")]
CORE = 64
HAN = 32  # files
CONFIGMAPS = 4
# Base64 inside a ConfigMap adds a third; this keeps each one under 1 MiB.
CONFIGMAP_BYTES = 760_000


def gb2312() -> set[int]:
    chars = set()
    for high in range(0xB0, 0xF8):
        for low in range(0xA1, 0xFF):
            try:
                chars.add(ord(bytes([high, low]).decode("gb2312")))
            except UnicodeDecodeError:
                pass
    return chars


def cut(job: tuple[bytes, list[int], str]) -> int:
    raw, codepoints, name = job
    font = TTFont(io.BytesIO(raw))
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=codepoints)
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(WEB / name)
    return (WEB / name).stat().st_size


def replace_block(path: Path, body: str) -> None:
    text = path.read_text()
    new, n = re.subn(r"(noto-serif-sc:begin[^\n]*\n).*?(\n[^\n]*noto-serif-sc:end)", lambda m: m[1] + body + m[2], text, flags=re.S)
    assert n == 1, f"{path}: no noto-serif-sc block"
    path.write_text(new)


def main(source: str) -> None:
    core = [ord(c) for c in (Path(__file__).parent / "serif-core.txt").read_text() if not c.isspace()]
    assert len(core) == len(set(core)) and set(core) <= gb2312()
    rest = sorted(gb2312() - set(core))

    files = []  # (name, code points, unicode-range)
    step = -(-len(rest) // HAN)
    parts = [rest[i : i + step] for i in range(0, len(rest), step)]
    for i, part in enumerate(parts):
        low = 0x4E00 if i == 0 else part[0]
        high = 0x9FFF if i == len(parts) - 1 else parts[i + 1][0] - 1
        files.append((f"noto-serif-sc-han-{i + 1:02}.woff2", part, f"U+{low:04X}-{high:04X}"))
    files.append(("noto-serif-sc-punct.woff2", sorted(set(PUNCT) - set(COMMON_PUNCT)), "U+3000-303F, U+FF00-FFEF"))
    for i in range(0, len(core), CORE):
        part = core[i : i + CORE] + (COMMON_PUNCT if i == 0 else [])
        files.append((f"noto-serif-sc-core-{i // CORE + 1:02}.woff2", part, ranges(part)))

    for old in WEB.glob("noto-serif-sc-*.woff2"):
        old.unlink()
    buffer = io.BytesIO()
    weights(source, 400, 600).save(buffer)
    with ProcessPoolExecutor(4) as pool:
        sizes = list(pool.map(cut, [(buffer.getvalue(), part, name) for name, part, _ in files]))

    replace_block(
        WEB / "fonts.css",
        "\n\n".join(
            '@font-face {\n\tfont-family: "Noto Serif SC Han";\n\tfont-style: normal;\n\tfont-weight: 400 600;\n'
            f'\tfont-display: swap;\n\tsrc: url("{name}") format("woff2");\n\tunicode-range: {span};\n}}'
            for name, _, span in files
        ),
    )
    maps, share = [[]], sum(sizes) / CONFIGMAPS
    held = 0
    for (name, _, _), size in zip(files, sizes):
        if held + size / 2 > share and len(maps) < CONFIGMAPS:
            maps.append([])
            held = 0
        maps[-1].append(name)
        held += size
        assert held < CONFIGMAP_BYTES, f"design-serif-{len(maps)} is too large"
    replace_block(
        WEB / "kustomization.yaml",
        "\n".join(f"  - name: design-serif-{i}\n    files:\n" + "\n".join(f"      - {n}" for n in names) for i, names in enumerate(maps, 1)),
    )
    for (name, part, _), size in zip(files, sizes):
        print(f"{name}: {len(part)} characters, {size:,} bytes")
    print(f"total {sum(sizes):,} bytes")


if __name__ == "__main__":
    main(sys.argv[1])
