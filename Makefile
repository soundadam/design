.PHONY: check test brand artifact fonts fonts-editorial

# The local gate; CI runs the same target.
check: test artifact
	@out="$$(gofmt -l tests/)"; test -z "$$out" || { echo "gofmt needed: $$out"; exit 1; }
	@echo "check ok"

test:
	go test ./tests/

# Renders the ConfigMap a release ships, so a broken generator list fails here.
artifact:
	kubectl kustomize web >/dev/null

# Regenerates the SVG marks in web/ from brand/src/. Run after a geometry
# change, then make check.
brand:
	python3 brand/src/build_vector_logos.py

# Recuts web/noto-sans-sc-han-{1,2}.woff2 from NotoSansSC[wght].ttf (google/fonts,
# ofl/notosanssc): make fonts SRC=path/to/NotoSansSC[wght].ttf.
fonts:
	uv run fonts/subset.py "$(SRC)"

# Recuts web/{geist-sans,geist-mono}-en.woff2, web/{inter,source-serif-4,jetbrains-mono}-latin.woff2
# and web/noto-serif-sc-han-{1..4}.woff2.
fonts-editorial:
	uv run fonts/editorial.py "$(DIR)"
