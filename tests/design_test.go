// Package tests checks web/ as its consumers read it: the variables the
// stylesheets use, the colours each theme and palette resolve to, minimum
// typography bounds, tokens.json parity, and the file list the cluster
// artifact carries.
package tests

import (
	"encoding/json"
	"maps"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

const web = "../web"

var (
	comment      = regexp.MustCompile(`(?s)/\*.*?\*/`)
	declaration  = regexp.MustCompile(`(?s)--([a-z0-9-]+)\s*:\s*(.*?);`)
	varUse       = regexp.MustCompile(`var\(--([a-z0-9-]+)\)`)
	colorLit     = regexp.MustCompile(`#[0-9a-fA-F]{3,8}\b|rgba?\(`)
	cssURL       = regexp.MustCompile(`url\("([^"]+)"\)`)
	hexColor     = regexp.MustCompile(`^#([0-9a-fA-F]{6})$`)
	varOnly      = regexp.MustCompile(`^var\(--([a-z0-9-]+)\)$`)
	fontSizeProp = regexp.MustCompile(`font-size\s*:\s*([^;{}]+);`)
	lengthToken  = regexp.MustCompile(`([0-9]*\.?[0-9]+)\s*(px|rem|em)\b`)
)

func read(t *testing.T, name string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(web, name))
	if err != nil {
		t.Fatal(err)
	}
	return comment.ReplaceAllString(string(b), "")
}

func parseDecls(block string) map[string]string {
	out := map[string]string{}
	for _, m := range declaration.FindAllStringSubmatch(block, -1) {
		out[m[1]] = strings.Join(strings.Fields(m[2]), " ")
	}
	return out
}

// themes returns the light declarations (the first :root block) and the
// dark overrides (the block inside the prefers-color-scheme query and its
// copy for data-theme="dark", which TestForcedDarkMatchesSystemDark holds equal).
func themes(t *testing.T) (light, dark map[string]string) {
	t.Helper()
	css := read(t, "tokens.css")
	split := strings.Index(css, "@media (prefers-color-scheme: dark)")
	if split < 0 {
		t.Fatal("tokens.css has no dark block")
	}
	return parseDecls(css[:split]), parseDecls(css[split:])
}

// A page that forces dark (data-theme="dark") gets the same values as one
// that follows a dark system (data-theme="auto"): two copies of one block.
func TestForcedDarkMatchesSystemDark(t *testing.T) {
	css := read(t, "tokens.css")
	media := strings.Index(css, "@media (prefers-color-scheme: dark)")
	forced := strings.Index(css, `:root[data-theme="dark"]`)
	if media < 0 || forced < media {
		t.Fatal(`tokens.css needs the dark @media block, then :root[data-theme="dark"]`)
	}
	system, always := parseDecls(css[media:forced]), parseDecls(css[forced:])
	if len(system) == 0 {
		t.Fatal("the dark @media block declares nothing")
	}
	for name, value := range system {
		if always[name] != value {
			t.Errorf(`--%s is %q under the system's dark mode but %q under data-theme="dark"`, name, value, always[name])
		}
	}
	for name := range always {
		if _, ok := system[name]; !ok {
			t.Errorf(`data-theme="dark" sets --%s, which the dark @media block does not`, name)
		}
	}
	if !strings.Contains(css[forced:], "color-scheme: dark") {
		t.Error(`data-theme="dark" must set color-scheme: dark, as the @media block does`)
	}
}

func stylesheets(t *testing.T) []string {
	t.Helper()
	names, err := filepath.Glob(filepath.Join(web, "*.css"))
	if err != nil || len(names) == 0 {
		t.Fatalf("no stylesheets in %s: %v", web, err)
	}
	for i, n := range names {
		names[i] = filepath.Base(n)
	}
	return names
}

func TestEveryVariableIsDeclared(t *testing.T) {
	light, _ := themes(t)
	for _, name := range stylesheets(t) {
		for _, m := range varUse.FindAllStringSubmatch(read(t, name), -1) {
			if _, ok := light[m[1]]; !ok {
				t.Errorf("%s uses --%s, which tokens.css does not declare", name, m[1])
			}
		}
	}
}

// A dark override with a misspelt name silently does nothing.
func TestDarkOverridesDeclaredTokens(t *testing.T) {
	light, dark := themes(t)
	for name := range dark {
		if _, ok := light[name]; !ok && name != "" {
			t.Errorf("dark block sets --%s, which the light block does not declare", name)
		}
	}
}

func TestColoursOnlyInTokens(t *testing.T) {
	for _, name := range stylesheets(t) {
		if name == "tokens.css" {
			continue
		}
		if lit := colorLit.FindString(read(t, name)); lit != "" {
			t.Errorf("%s writes colour %q; declare a token in tokens.css", name, lit)
		}
	}
}

func resolveHex(theme map[string]string, name string) (string, bool) {
	value := theme[name]
	for range 8 {
		m := varOnly.FindStringSubmatch(value)
		if m == nil {
			break
		}
		value = theme[m[1]]
	}
	m := hexColor.FindStringSubmatch(value)
	if m == nil {
		return value, false
	}
	return "#" + strings.ToLower(m[1]), true
}

func resolve(t *testing.T, theme map[string]string, name string) (r, g, b float64) {
	t.Helper()
	hx, ok := resolveHex(theme, name)
	if !ok {
		t.Fatalf("--%s resolves to %q, not a #rrggbb colour", name, hx)
	}
	n, _ := strconv.ParseUint(hx[1:], 16, 32)
	return float64(n>>16) / 255, float64(n>>8&0xff) / 255, float64(n&0xff) / 255
}

func luminance(r, g, b float64) float64 {
	lin := func(c float64) float64 {
		if c <= 0.04045 {
			return c / 12.92
		}
		return math.Pow((c+0.055)/1.055, 2.4)
	}
	return 0.2126*lin(r) + 0.7152*lin(g) + 0.0722*lin(b)
}

func contrast(t *testing.T, theme map[string]string, fg, bg string) float64 {
	a := luminance(resolve(t, theme, fg))
	b := luminance(resolve(t, theme, bg))
	return (math.Max(a, b) + 0.05) / (math.Min(a, b) + 0.05)
}

// Text/background pairs the components put together, held to WCAG AA
// (4.5:1) in both themes.
func TestTextContrast(t *testing.T) {
	pairs := [][2]string{
		{"color-contrast", "color-base"},
		{"color-contrast", "color-canvas"},
		{"color-contrast", "color-surface"},
		{"color-contrast", "color-surface-muted"},
		{"color-muted", "color-surface"},
		{"color-muted", "color-surface-muted"},
		{"color-muted", "color-canvas"},
		// Tertiary weak text (--color-subtle) separated from chart gray-600.
		{"color-subtle", "color-base"},
		{"color-subtle", "color-canvas"},
		{"color-subtle", "color-surface"},
		{"color-subtle", "color-surface-muted"},
		{"color-subtle", "color-sidebar"},
		// Floating tooltip / toast surface in both themes.
		{"color-floating-text", "color-floating"},
		// The console sidebar and a link hovered in it.
		{"color-contrast", "color-sidebar"},
		{"color-muted", "color-sidebar"},
		{"color-contrast", "color-sidebar-hover"},
		{"color-muted", "color-sidebar-hover"},
		{"color-link", "color-surface"},
		{"color-link", "color-accent-surface"},
		{"color-contrast", "color-accent-surface"},
		{"color-contrast", "color-accent-subtle"},
		{"color-contrast", "color-segment-track"},
		{"color-contrast", "color-segment-thumb"},
		{"color-on-cta", "color-cta"},
		{"color-on-cta", "color-cta-hover"},
		{"color-on-accent", "color-accent"},
		{"color-ok", "color-ok-surface"},
		{"color-warn", "color-warn-surface"},
		{"color-severe", "color-severe-surface"},
		{"color-bad", "color-bad-surface"},
		{"color-ok", "color-surface-muted"},
		{"color-warn", "color-surface-muted"},
		{"color-severe", "color-surface-muted"},
		{"color-bad", "color-surface-muted"},
		// A ledger row under the pointer; its header link turns link-coloured.
		{"color-link", "color-surface-muted"},
		// A hovered link: on the page, in a raised layer, in a notice or a
		// hovered ledger row.
		{"color-link-hover", "color-canvas"},
		{"color-link-hover", "color-surface"},
		{"color-link-hover", "color-surface-muted"},
		{"color-link-hover", "color-accent-surface"},
		{"color-severe", "color-surface"},
		{"color-bad", "color-surface"},
		// Sections sit on the page background, so their text does too.
		{"color-link", "color-canvas"},
		{"color-severe", "color-canvas"},
		{"color-bad", "color-canvas"},
		{"color-warn", "color-canvas"},
		// The desktop-app layer (app.css): the open row's time, a ticked row,
		// and a teal-filled control.
		{"color-teal", "color-surface"},
		{"color-contrast", "color-teal-surface"},
		{"color-muted", "color-teal-surface"},
		{"color-on-teal", "color-teal"},
		// The shared top bar and its open panels (header.css).
		{"color-panel-text", "color-panel"},
		{"color-panel-muted", "color-panel"},
		{"color-panel-accent", "color-panel"},
		{"color-panel-text", "color-panel-raised"},
		{"color-panel-muted", "color-panel-raised"},
		{"color-panel-accent", "color-panel-raised"},
		// The Console button, at rest and under the pointer.
		{"color-on-panel-cta", "color-panel-cta"},
		{"color-on-panel-cta", "color-panel-cta-hover"},
	}
	checkPairs(t, pairs, 4.5)

	// In dark mode, floating tooltips/toasts must sit on an elevated layer
	// lighter than base and card surface, never sinking darker than cards.
	light, dark := themes(t)
	mergedDark := overlay(light, dark)
	floatLum := luminance(resolve(t, mergedDark, "color-floating"))
	surfLum := luminance(resolve(t, mergedDark, "color-surface"))
	if floatLum <= surfLum {
		t.Errorf("dark --color-floating luminance (%.4f) must exceed --color-surface (%.4f)", floatLum, surfLum)
	}
}

// Marks that carry meaning without text, held to WCAG 1.4.11 (3:1) in both
// themes: the focus ring and current-place marker on every surface it sits
// on, link underlines, and the top bar's accents.
func TestMarkContrast(t *testing.T) {
	pairs := [][2]string{
		{"color-accent-marker", "color-canvas"},
		{"color-accent-marker", "color-surface"},
		{"color-accent-marker", "color-surface-muted"},
		{"color-accent-marker", "color-sidebar"},
		{"color-accent-marker", "color-sidebar-hover"},
		{"color-accent-marker", "color-segment-track"},
		{"color-link-rule", "color-canvas"},
		{"color-link-rule", "color-surface"},
		{"color-teal", "color-surface"},
		// The current section's underline and the Console button on the bar,
		// and the bar's focus ring.
		{"color-panel-cta", "color-panel"},
		{"color-panel-cta-hover", "color-panel"},
		{"color-panel-accent", "color-panel"},
		{"color-panel-accent", "color-panel-raised"},
	}
	checkPairs(t, pairs, 3)
}

// Default teal is the built-in accent when no palette-*.css is loaded: the
// semantic accent and its followers resolve to --color-teal in both themes,
// and followers are not duplicated in the dark block.
func TestOneAccent(t *testing.T) {
	followers := []string{"color-accent", "color-accent-marker", "color-link-rule", "color-heat", "color-series-1"}
	light, dark := themes(t)
	for _, theme := range []map[string]string{light, overlay(light, dark)} {
		r, g, b := resolve(t, theme, "color-teal")
		for _, name := range followers {
			if r2, g2, b2 := resolve(t, theme, name); r2 != r || g2 != g || b2 != b {
				t.Errorf("--%s does not resolve to --color-teal", name)
			}
		}
	}
	for _, name := range followers {
		if _, ok := dark[name]; ok {
			t.Errorf("the dark block sets --%s; it follows --color-teal", name)
		}
	}
}

func rgbToHSL(r, g, b float64) (hDeg, s, l float64) {
	maxC := math.Max(r, math.Max(g, b))
	minC := math.Min(r, math.Min(g, b))
	l = (maxC + minC) / 2
	if maxC == minC {
		return 0, 0, l
	}
	d := maxC - minC
	if l > 0.5 {
		s = d / (2 - maxC - minC)
	} else {
		s = d / (maxC + minC)
	}
	var h float64
	switch maxC {
	case r:
		h = (g - b) / d
		if g < b {
			h += 6
		}
	case g:
		h = (b-r)/d + 2
	default:
		h = (r-g)/d + 4
	}
	return h * 60, s, l
}

// TestPalettes verifies palette-blue.css, palette-clay.css, and palette-ink.css
// overlaid on tokens.css in both light and dark themes: accent coherence,
// WCAG AA contrast, and strict zero-green hue across semantic tokens in palette-blue.
func TestPalettes(t *testing.T) {
	lightBase, darkOverrides := themes(t)
	darkBase := overlay(lightBase, darkOverrides)

	followers := []string{"color-accent-marker", "color-link-rule", "color-heat", "color-series-1"}
	textPairs := [][2]string{
		{"color-accent", "color-base"},
		{"color-accent", "color-canvas"},
		{"color-accent", "color-surface"},
		{"color-accent", "color-surface-muted"},
		{"color-accent", "color-sidebar"},
		{"color-accent", "color-sidebar-hover"},
		{"color-accent", "color-accent-subtle"},
		{"color-contrast", "color-accent-subtle"},
		{"color-on-accent", "color-accent"},
		{"color-accent-hover", "color-canvas"},
		{"color-accent-hover", "color-surface"},
		{"color-accent-hover", "color-surface-muted"},
		{"color-link", "color-canvas"},
		{"color-link", "color-surface"},
		{"color-link", "color-surface-muted"},
		{"color-link-hover", "color-canvas"},
		{"color-link-hover", "color-surface"},
		{"color-link-hover", "color-surface-muted"},
		{"color-ok", "color-ok-surface"},
		{"color-ok", "color-surface"},
		{"color-ok", "color-surface-muted"},
		{"color-warn", "color-warn-surface"},
		{"color-severe", "color-severe-surface"},
		{"color-bad", "color-bad-surface"},
		{"color-floating-text", "color-floating"},
		{"color-panel-accent", "color-panel"},
		{"color-panel-accent", "color-panel-raised"},
	}
	markPairs := [][2]string{
		{"color-accent-marker", "color-canvas"},
		{"color-accent-marker", "color-surface"},
		{"color-accent-marker", "color-surface-muted"},
		{"color-accent-marker", "color-sidebar"},
		{"color-accent-marker", "color-sidebar-hover"},
		{"color-accent-marker", "color-segment-track"},
		{"color-link-rule", "color-canvas"},
		{"color-link-rule", "color-surface"},
		{"color-on-panel-cta", "color-panel-cta"},
		{"color-on-panel-cta", "color-panel-cta-hover"},
	}

	for _, palFile := range []string{"palette-blue.css", "palette-clay.css", "palette-ink.css"} {
		palDecls := parseDecls(read(t, palFile))
		if len(palDecls) == 0 {
			t.Fatalf("%s declares no custom properties", palFile)
		}
		for _, mode := range []struct {
			name  string
			theme map[string]string
		}{
			{"light", overlay(lightBase, palDecls)},
			{"dark", overlay(darkBase, palDecls)},
		} {
			ar, ag, ab := resolve(t, mode.theme, "color-accent")
			for _, f := range followers {
				if r, g, b := resolve(t, mode.theme, f); r != ar || g != ag || b != ab {
					t.Errorf("%s (%s): --%s does not resolve to --color-accent", palFile, mode.name, f)
				}
			}
			for _, p := range textPairs {
				if c := contrast(t, mode.theme, p[0], p[1]); c < 4.5 {
					t.Errorf("%s (%s): --%s on --%s is %.2f:1, below 4.5:1", palFile, mode.name, p[0], p[1], c)
				}
			}
			for _, p := range markPairs {
				if c := contrast(t, mode.theme, p[0], p[1]); c < 3.0 {
					t.Errorf("%s (%s): --%s on --%s is %.2f:1, below 3.0:1", palFile, mode.name, p[0], p[1], c)
				}
			}
			if palFile == "palette-blue.css" {
				for name := range mode.theme {
					if !strings.HasPrefix(name, "color-") ||
						strings.HasPrefix(name, "color-teal") ||
						strings.HasPrefix(name, "color-clay") ||
						strings.HasPrefix(name, "color-slot-") {
						continue
					}
					hx, ok := resolveHex(mode.theme, name)
					if !ok {
						continue
					}
					r, g, b := resolve(t, mode.theme, name)
					hue, sat, _ := rgbToHSL(r, g, b)
					if sat > 0.12 && hue >= 75 && hue <= 185 {
						t.Errorf("palette-blue.css (%s): semantic token --%s resolves to green/teal %s (hue %.1f°)", mode.name, name, hx, hue)
					}
				}
			}
		}
	}
}

// TestMinFontSize enforces the >= 13px (0.8125rem) typography floor across
// every stylesheet and --text-* token in web/.
func TestMinFontSize(t *testing.T) {
	light, _ := themes(t)
	for name, val := range light {
		if !strings.HasPrefix(name, "text-") {
			continue
		}
		checkFontSizeExpr(t, "tokens.css --"+name, val)
	}
	for _, name := range stylesheets(t) {
		css := read(t, name)
		for _, m := range fontSizeProp.FindAllStringSubmatch(css, -1) {
			checkFontSizeExpr(t, name, strings.TrimSpace(m[1]))
		}
	}
}

func checkFontSizeExpr(t *testing.T, where, expr string) {
	t.Helper()
	// clamp(min, preferred, max): check the min and max bounds, not the "+ 0.9vw" slope term.
	if strings.HasPrefix(expr, "clamp(") && strings.HasSuffix(expr, ")") {
		parts := strings.Split(expr[6:len(expr)-1], ",")
		if len(parts) == 3 {
			checkFontSizeExpr(t, where, strings.TrimSpace(parts[0]))
			checkFontSizeExpr(t, where, strings.TrimSpace(parts[2]))
			return
		}
	}
	// max(var(--text-2xs), 0.94em) guarantees a >= 13px floor by construction.
	if strings.HasPrefix(expr, "max(") && strings.Contains(expr, "var(--text-2xs)") {
		return
	}
	for _, lm := range lengthToken.FindAllStringSubmatch(expr, -1) {
		v, err := strconv.ParseFloat(lm[1], 64)
		if err != nil {
			continue
		}
		switch lm[2] {
		case "px":
			if v < 13 {
				t.Errorf("%s sets font-size %q (%.2fpx < 13px floor)", where, expr, v)
			}
		case "rem":
			if v < 0.8125 {
				t.Errorf("%s sets font-size %q (%.4frem < 0.8125rem floor)", where, expr, v)
			}
		case "em":
			if v < 1 {
				t.Errorf("%s sets relative font-size %q (< 1em without max(var(--text-2xs), …) floor)", where, expr)
			}
		}
	}
}

// TestTokensJSON keeps web/tokens.json in lockstep with web/tokens.css,
// web/palette-*.css, and web/version.txt.
func TestTokensJSON(t *testing.T) {
	b, err := os.ReadFile(filepath.Join(web, "tokens.json"))
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Version  string                                  `json:"version"`
		Light    map[string]string                       `json:"light"`
		Dark     map[string]string                       `json:"dark"`
		Palettes map[string]map[string]map[string]string `json:"palettes"`
	}
	if err := json.Unmarshal(b, &doc); err != nil {
		t.Fatalf("invalid tokens.json: %v", err)
	}

	verBytes, err := os.ReadFile(filepath.Join(web, "version.txt"))
	if err != nil {
		t.Fatal(err)
	}
	if wantVer := strings.TrimSpace(string(verBytes)); doc.Version != wantVer {
		t.Errorf("tokens.json version is %q, want %q", doc.Version, wantVer)
	}

	light, dark := themes(t)
	mergedDark := overlay(light, dark)

	for _, mode := range []struct {
		name string
		css  map[string]string
		got  map[string]string
	}{
		{"light", light, doc.Light},
		{"dark", mergedDark, doc.Dark},
	} {
		for k := range mode.css {
			if want, ok := resolveHex(mode.css, k); ok {
				if mode.got[k] != want {
					t.Errorf("tokens.json %s[%q] = %q, want %q", mode.name, k, mode.got[k], want)
				}
			}
		}
		for k, got := range mode.got {
			if want, ok := resolveHex(mode.css, k); !ok || got != want {
				t.Errorf("tokens.json %s has extra or mismatched %q = %q (css %q)", mode.name, k, got, want)
			}
		}
	}

	paletteOverlays := map[string]map[string]string{
		"teal": {},
		"blue": parseDecls(read(t, "palette-blue.css")),
		"clay": parseDecls(read(t, "palette-clay.css")),
		"ink":  parseDecls(read(t, "palette-ink.css")),
	}
	for palName, over := range paletteOverlays {
		palModes, ok := doc.Palettes[palName]
		if !ok {
			t.Errorf("tokens.json missing palette %q", palName)
			continue
		}
		for _, mode := range []struct {
			name string
			base map[string]string
		}{
			{"light", overlay(light, over)},
			{"dark", overlay(mergedDark, over)},
		} {
			gotMap := palModes[mode.name]
			if len(gotMap) == 0 {
				t.Errorf("tokens.json palettes.%s.%s is empty", palName, mode.name)
				continue
			}
			for k, got := range gotMap {
				if want, ok := resolveHex(mode.base, k); !ok || got != want {
					t.Errorf("tokens.json palettes.%s.%s[%q] = %q, want %q", palName, mode.name, k, got, want)
				}
			}
		}
	}
}

// overlay is what a dark page resolves: the light declarations with the
// dark overrides on top.
func overlay(light, dark map[string]string) map[string]string {
	out := maps.Clone(light)
	maps.Copy(out, dark)
	return out
}

func checkPairs(t *testing.T, pairs [][2]string, least float64) {
	t.Helper()
	light, dark := themes(t)
	merged := overlay(light, dark)
	for _, theme := range []struct {
		name   string
		values map[string]string
	}{{"light", light}, {"dark", merged}} {
		for _, p := range pairs {
			if c := contrast(t, theme.values, p[0], p[1]); c < least {
				t.Errorf("%s: --%s on --%s is %.2f:1, below %.1f:1", theme.name, p[0], p[1], c, least)
			}
		}
	}
}

// The cluster gets exactly the files the ConfigMap generator lists; a file
// added to web/ without a line there would be missing from every console.
func TestArtifactCarriesEveryFile(t *testing.T) {
	b, err := os.ReadFile(filepath.Join(web, "kustomization.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	var listed []string
	for _, line := range strings.Split(string(b), "\n") {
		if item, ok := strings.CutPrefix(line, "      - "); ok {
			listed = append(listed, strings.TrimSpace(item))
		}
	}
	entries, err := os.ReadDir(web)
	if err != nil {
		t.Fatal(err)
	}
	var present []string
	for _, e := range entries {
		if !e.IsDir() && e.Name() != "kustomization.yaml" {
			present = append(present, e.Name())
		}
	}
	slices.Sort(listed)
	slices.Sort(present)
	if !slices.Equal(listed, present) {
		t.Errorf("web/kustomization.yaml lists %v\nweb/ holds %v", listed, present)
	}
}

// The API server refuses a ConfigMap over 1 MiB, and Flux then applies none
// of the release; a font that grows past it needs a ConfigMap of its own.
func TestEachConfigMapFits(t *testing.T) {
	b, err := os.ReadFile(filepath.Join(web, "kustomization.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	sizes := map[string]int64{}
	var name string
	for _, line := range strings.Split(string(b), "\n") {
		if n, ok := strings.CutPrefix(line, "  - name: "); ok {
			name = strings.TrimSpace(n)
		} else if item, ok := strings.CutPrefix(line, "      - "); ok {
			info, err := os.Stat(filepath.Join(web, strings.TrimSpace(item)))
			if err != nil {
				t.Fatal(err)
			}
			sizes[name] += info.Size()
		}
	}
	for name, size := range sizes {
		if size >= 1<<20 {
			t.Errorf("ConfigMap %s holds %d bytes, over 1 MiB", name, size)
		}
	}
}

func TestURLsResolve(t *testing.T) {
	for _, name := range stylesheets(t) {
		for _, m := range cssURL.FindAllStringSubmatch(read(t, name), -1) {
			if _, err := os.Stat(filepath.Join(web, m[1])); err != nil {
				t.Errorf("%s points at %s: %v", name, m[1], err)
			}
		}
	}
}

// version.txt names the release it ships in; consumers serve web/ under
// that version and refuse a mount that says otherwise. The release workflow
// checks it against the tag.
func TestVersionFile(t *testing.T) {
	b, err := os.ReadFile(filepath.Join(web, "version.txt"))
	if err != nil {
		t.Fatal(err)
	}
	if !regexp.MustCompile(`^[0-9]+\.[0-9]+\.[0-9]+\n$`).Match(b) {
		t.Errorf("version.txt is %q, want X.Y.Z and a newline", b)
	}
}
