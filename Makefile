.PHONY: check test brand artifact fonts fonts-editorial fonts-serif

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

# Recuts web/{geist-sans,geist-mono}-en.woff2, web/{inter,source-serif-4,jetbrains-mono}-latin.woff2.
fonts-editorial:
	uv run fonts/editorial.py "$(DIR)"

# Recuts web/noto-serif-sc-{core,han}-*.woff2 from NotoSerifSC[wght].ttf (google/fonts,
# ofl/notoserifsc) and rewrites their lists: make fonts-serif SRC=path/to/NotoSerifSC[wght].ttf.
fonts-serif:
	uv run fonts/serif.py "$(SRC)"
