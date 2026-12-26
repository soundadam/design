# soundadam design

The visual system every soundadam surface draws from: a shared immutable core
(warm paper-and-ink neutrals, typography floor, focus and IME contracts, light
and dark themes) paired with four composable axes of choice (palette, shell,
density/primitives, and font bundle) so editorial sites, dense institutional
workbenches, offline reports, and native desktop apps share one foundation
without dead CSS or selector overrides. Everything served lives flat in [`web/`](web/).

| File | Layer / Axis | What it is |
| --- | --- | --- |
| `web/tokens.css` | Core | All tokens. Light on `:root`; dark applies on pages that opt in; semantic `--color-accent*` defaults to viridis teal (`--color-teal`) |
| `web/tokens.json` | Core | Resolved hex dictionary (`light`, `dark`, `palettes`) for Python/Matplotlib/SVG figure scripts |
| `web/base.css` | Core | Zero-bare-tag reset, bilingual CJK spacing, `>= 13px` floor, `.num`, `.mono`, `:focus-visible`, `.sr-only`, `forced-colors`, `prefers-reduced-motion` |
| `web/ime.js`, `web/theme-init.js` | Core | CJK IME composition guards (`isComposing`, `onSafeKeydown`, `onComposedInput`) and synchronous flash-free `light`/`dark`/`auto` theme initializer |
| `web/palette-{blue,clay,ink}.css` | Axis 1 · Palette | Optional accent/status rebindings (`blue` zero-green institutional cobalt, `clay` warm terracotta, `ink` monochrome print); omit for default viridis `teal` |
| `web/header.css`, `web/console.css` | Axis 2 · Shell | Shared dark mega top bar ([Top bar](#top-bar)) and member-console components ([Console](#console)) |
| `web/shell-rail.css`, `web/resizer.js` | Axis 2 · Shell | `100dvh` typographic left navigation rail, 48px sticky topbar, KPI `.ribbon`, and accessible resizable `.split-pane` |
| `web/shell-report.css` | Axis 2 · Shell | Standalone offline HTML report shell with first-class `@media print` pagination and unclamping |
| `web/app.css` | Axis 2 · Shell | Locked-viewport desktop-app shell (Tauri/Electron), never loaded with Web component sheets ([Desktop app](#desktop-app)) |
| `web/controls.css`, `web/select.js` | Axis 3 · Primitives | Explicit-class `.btn`, `.input`, `.search-box`, `.segmented`, `.filter-pill`, `[data-density="compact"]`, and Top-Layer Popover `<select>` enhancer |
| `web/ledger.css`, `web/overlays.css`, `web/prose.css` | Axis 3 · Primitives | Sticky borderless `.ledger-table` + `.heat-cell`; native `<dialog class="modal\|drawer">` + `--color-floating` `.tooltip`/`.toast`; `1320px` 3-column `.prose-layout` reader |
| `web/fonts.css`, `web/fonts-sans.css` | Axis 4 · Fonts | `fonts.css` (editorial serif + sans + `:lang(en)` Geist); `fonts-sans.css` (pure sans + mono workbench manifest, zero serif slices) |
| `web/*.woff2`, `web/OFL-*.txt` | Assets | Fonts and their licences; cut by `make fonts-editorial` ([fonts/editorial.py](fonts/editorial.py)), `make fonts-serif` ([fonts/serif.py](fonts/serif.py)) and `make fonts` ([fonts/subset.py](fonts/subset.py)) |
| `web/waveform*.svg`, `web/mark*.svg`, `web/favicon.*`, `web/*.png`, `web/nav-*.svg` | Assets | Brand lockups, marks, favicons, and CSS-mask navigation icons ([brand/README.md](brand/README.md)) |
| `web/version.txt` | Core | The release's own version; consumers check the mount against it |

## Composing a surface

Pick `tokens.css` + `base.css`, then load only the files along each axis your surface uses:

```html
<!-- Institutional workbench: sans-only fonts + cobalt zero-green palette + left rail + compact ledger -->
<html lang="zh-CN" data-theme="dark" data-density="compact">
<script src="/_design/8.1.0/theme-init.js"></script>
<link rel="stylesheet" href="/_design/8.1.0/fonts-sans.css">
<link rel="stylesheet" href="/_design/8.1.0/tokens.css">
<link rel="stylesheet" href="/_design/8.1.0/palette-blue.css">
<link rel="stylesheet" href="/_design/8.1.0/base.css">
<link rel="stylesheet" href="/_design/8.1.0/shell-rail.css">
<link rel="stylesheet" href="/_design/8.1.0/controls.css">
<link rel="stylesheet" href="/_design/8.1.0/ledger.css">
<link rel="stylesheet" href="/_design/8.1.0/overlays.css">
<link rel="stylesheet" href="/_design/8.1.0/prose.css">
```

## Consumers

Each consumer takes a released version at build or deploy time and serves
the files from its own origin. Nothing loads them from another host at
runtime.

| Consumer | How it takes a release |
| --- | --- |
| soundadam.com (`soundadam/www-src`) | Hugo module `github.com/soundadam/design`, version in its `go.mod`; mounts are in [hugo.toml](hugo.toml) |
| my.soundadam.com (`soundadam/platform-gitops`) | Flux `OCIRepository` on `oci://ghcr.io/soundadam/design` pinned to one tag, the same `DESIGN_VERSION` its pages carry; `web/` becomes ConfigMaps `design`, `design-han-1`, `design-han-2`, `design-plex-400` and `design-plex-600` ([web/kustomization.yaml](web/kustomization.yaml)), mounted together as one directory and served at `/_design/<version>/` only while `version.txt` matches |
| Dayscope (`soundadam/ai-soundcard`, `dayscope/`) | Not on a release yet: `app.css` was taken from its own stylesheets, which it still carries; when it moves over it copies one release's `fonts.css`, `tokens.css` and `app.css` into its source tree |

## Dark mode

A page opts in with `<html data-theme="auto">` and then follows the system
setting. `<html data-theme="dark">` is dark whatever the system says, with
the same values (a second copy of the dark block, held equal by the tests),
for a page that lets the reader pick. A page without the attribute, or with
`data-theme="light"`, stays light.

## Top bar

soundadam.com and my.soundadam.com carry the same dark, full-width bar, so a
reader moves between them from the top of any page. It is dark in both
themes, so the logo is always `waveform-dark.svg`.

```html
<header class="site-bar">
 <div class="site-header"><div class="site-header-inner">
  <div class="site-header-brand"><a class="site-logo" href="https://soundadam.com/">
    <img src="…/waveform-dark.svg" alt="soundadam" width="183" height="40"></a></div>
  <nav class="site-header-menu" aria-label="…">
   <div class="site-header-items">
    <div class="mega-item">
     <p class="mega-item__label"><a href="…/projects/">Projects</a>
      <button class="mega-item__toggle" aria-expanded="false" aria-controls="mega-projects"><span></span></button></p>
     <div class="mega-panel" id="mega-projects"><div class="mega-panel__columns">
      <div class="mega-panel__column"><p class="mega-panel__title">…</p><hr>
       <ul class="mega-panel__links"><li><a href="…">
        <span class="mega-panel__label">…</span><span class="mega-panel__desc">…</span></a></li></ul>
      </div></div></div>
    </div>
   </div>
   <div class="site-header-cta"><a href="https://my.soundadam.com/">Console</a></div>
  </nav>
  <div class="site-header-language">…</div>   <!-- or the account menu below -->
  <button class="hamburger" aria-expanded="false" aria-controls="…">
   <span class="hamburger-box"><span class="hamburger-inner"></span></span></button>
 </div></div>
</header>
```

A console puts the signed-in account where the language switch would be:
`<details class="site-header-account"><summary><span>name</span></summary>`
then `.account-card` holding `p.account-who > b(name)`, with an optional `span` (an id) after it, an
optional `dl > dt + dd` of account facts (mono values), `p.account-label` +
`nav.segmented.theme-pick` for the theme, and `p.account-links > a…`
(account settings, sign out). The card opens under the name on the page's own
colours, so it needs no script.

The toggle buttons, panels and hamburger need a script, which the page
supplies: it adds `.is-enhanced` to `.site-header`, `.is-open` to an open
`.mega-item`, and `.is-active` to the open drawer and its hamburger. A page
without one (the consoles) leaves them out and keeps plain links; on narrow
screens those wrap onto a second row. A current section's link carries
`aria-current`.

## Console

Load the stylesheets in order, then build the page from the [top bar](#top-bar)
and these blocks:

```html
<html lang="zh-CN" data-theme="auto">
<link rel="stylesheet" href="/_design/6.0.0/fonts.css">
<link rel="stylesheet" href="/_design/6.0.0/tokens.css">
<link rel="stylesheet" href="/_design/6.0.0/header.css">
<link rel="stylesheet" href="/_design/6.0.0/console.css">

<header class="site-bar">…</header>
<main class="console">
  <section><h2>…</h2> … </section>
</main>
<footer class="console-footer"><p>…</p></footer>
```

| Block | Classes |
| --- | --- |
| Section (flat: a heading and a hairline, no card) | `section`, `h2`, `.hint` (`.hint.lead` above content), `.notice` (`.notice.ok` for a success receipt) |
| Status | `.pill.ok` / `.warn` / `.bad` / `.muted`; `.dot`, `.dot.on` |
| Figures | `.tiles` > `.tile[.ok\|.warn\|.bad\|.muted]` > `.label`, `.figure`, `.meter > span`, `.caption`; `.status-line` |
| Product links | `ul.products > li > a > b + small` |
| Segmented control | `.segmented > a[aria-current]`, `> button[aria-pressed]`, or `> label > input[type=radio]` in a form: two to five short exclusive options, equal width, applied on click |
| Tabs | `.tabset > .segmented > label > input[type=radio]`, then `.panel` × n (up to five; order pairs them) |
| Glance panel | `section.glance > .glance-bar > .segmented.glance-view + .segmented.glance-range` (radios), then `.glance-pane` × ranges, each holding `.glance-page` × views (up to five of each; order pairs them). A framed panel embedded from another service; no script switches it |
| Heatmap | `.heat > i[data-level=0–4]`, one column a week with Monday on top; `.out` greys a day outside the chosen range, `.none` marks a day with no record |
| Breakdown | `ul.breakdown > li.series-N > .swatch + span(name) + small(detail) + b(share)` |
| Placeholder | `.pending[aria-busy=true] > span × 3–4` where slow content will go; it shows after 0.2 s and hides once a sibling follows it, so the server can stream the page and write the content after it |
| Code and fields | `pre`, `.row > input + .button` |
| Buttons | `.button`, `.button.secondary`, `.button.danger`; `.button.compact` sizes one to its content for table rows; `.actions` wraps a lone one |
| Form fields | `.fields > label.field > span + input\|select` (`.field.wide` spans the row) |
| Toggles | `.toggles > label.toggle > input[type=checkbox] + span`: pick several short options inline; `.inline` lines up toggles and buttons |
| Lists | `ul.list > li` (last child is the muted value), `ul.chips > li` |
| Options | `.options > label.option > input[type=radio] + span > b + small`: exclusive options that need a line of explanation; the checked one carries a checkmark, and the page applies it on change |
| Chart | `svg.chart` of `rect`s, then `.axis > span × 2`; `.qr` holds an SVG code |
| Stacked chart | `svg.chart.stacked` of `rect.series-N` (N = 1–6, 6 is「其他」), `ul.legend > li.series-N > .swatch` |
| Table | `.table-wrap > table.data`, `.num` on number cells, `.share > span` as a share bar (takes `.series-N`) |
| Ledger | `table.data.ledger`: one value per cell, the unit in the header, `.zero` for a muted —; a `tbody` per group led by `tr.group > th[scope=rowgroup]` with its subtotal, member rows `th[scope=row]` indented under it, `tfoot > tr.total` between a rule and a double rule; `.warn`/`.bad` colour a cell that means something; a link in the row header drills down and makes the whole row its link (cell links, buttons and `td.pick` stay clickable on their own; keyboard focus rings the row); `td.pick > input[type=checkbox]` ticks a row |
| Selection bar | `form.picking` around a ledger with ticks, holding `.selection-bar > span.picked > b.count` then `label > span + input` and `.button.compact`s: shown, stuck to the bottom of the viewport, only while a row in `tbody` is ticked; the count needs no script, and a select-all box in `thead` is not counted |
| Fields | `dl.kv > dt + dd` × n: one thing's fields, name left and value right, ruled like a ledger; `dd.secret > input.mono + .button.compact…` for a key, `dd > span.mono + .meter > span` for a used amount (`dd.warn`/`.bad` colour the bar); then `p.actions-row` of `.button.compact`s (or forms holding one) |
| Monospace | `.mono` on a value that is an amount, id, or address outside a `<code>`; `.ledger .num` cells are already mono |
| Crumbs | `nav.crumbs > a… + span[aria-current]` above the title: the levels above this page |
| Sidebar | `.console-shell > nav.console-sidebar + main.console`. The nav holds `input#side-toggle.side-toggle`, then `label.side-bar[for=side-toggle]` (`i.nav-icon.nav-menu`, a `span` naming the current page, `i.nav-icon.nav-chevron`), then `.side-list` with `a` (概览, led by `i.nav-icon.nav-grid`) and `.side-group > span.side-title(i.nav-icon.nav-<icon> + name) + a…`; a link to another site ends with `i.nav-icon.nav-external`; current link `aria-current="page"`, icons `aria-hidden="true"`. Wide screens show the list as a column and hide the bar; narrow screens show the bar and open the list when the box is checked. On wide screens the sidebar sits against the window's left edge at full height, the top bar's contents span the window, and every page's content container has the same width, so neither the sidebar nor the title moves between pages. A `.console-footer` goes inside `main`. A plain page's content uses `--console-width` at the container's left; `.console-shell.wide` lets a dashboard use the whole container |

Motion: the blocks in `main` fade up one after another on load, and a
same-origin navigation keeps the top bar and sidebar in place while only
the content cross-fades (`@view-transition`, Chrome and Safari 18). Both
are off under `prefers-reduced-motion`.

## Desktop app

A full-window app (Tauri, Electron) such as Dayscope loads `app.css` in place
of `header.css` and `console.css`. It styles bare `<button>`, so it never
shares a page with `console.css`. The accent is the same teal as everywhere
else, and a viridis colour on purpose, so it sits with the spectrograms and heat
maps an app draws: the open row, the thing in progress, the focus ring and link
rules. The window itself does not scroll; each view scrolls
its own part, and interface text is not selectable unless it carries
`.selectable`.

```html
<html lang="zh-CN" data-theme="auto">
<link rel="stylesheet" href="fonts.css">
<link rel="stylesheet" href="tokens.css">
<link rel="stylesheet" href="app.css">
```

| Block | Classes |
| --- | --- |
| Buttons | Bare `button` is the secondary one (hairline border); `.primary` (ink fill), `.ghost` (no border), `.danger`; `.small` makes it 28px tall, `.square` makes it as wide as it is tall, for a lone glyph |
| Segmented control | `.segmented > button[aria-pressed]` × 2–5: equal width, a thumb slides under the pressed one, applied on click. Set `--segment-count` and `--segment-index` inline where `:has` is not available |
| Menu | `.menu > button.more[aria-haspopup=menu][aria-expanded] + .list[role=menu] > button[role=menuitem] > span…` (`span.note` for a shortcut, `hr` between groups, `.danger` last). The list is `position: fixed` and the page's script places it: under the button, right-aligned, upward when there is no room below, 8px from the window edge; it closes on an outside click, Esc, scroll and resize. `.more.small` in a 30px row; `.trigger` in place of `.more` when the trigger is a piece of content, with `.menu.wide` to fill the row |
| Sidebar | `aside.side > .top > nav.ways > button.way[.on]` (a `kbd` for its shortcut), then `nav.list` of `h2` time headings and rows, then `.ask`, then `.bottom` |
| Rows | `.row > button.hit > span.time + span.ttl`, then `span.slot` holding the row's menu, shown on hover, on the open row and while its menu is open. `.on` is the open row (raised, its time in teal), `.picked` a ticked row in a multi-selection (teal wash), `.faint` a row with little in it, `.board` a row from another device (a folded corner at the top left). `input.edit` replaces `.hit` while renaming |
| Fold | `button.fold[aria-expanded] > span.time + span.ttl + svg.chev`, then `.folded > .row…`: several small rows under one line |
| Confirm bar | `.side > .ask[role=alertdialog] > p > strong(what) + text(what follows)`, then `.btns > button.ghost.small + button.danger.small`. It appears under the list before anything irreversible, in place of a dialog; with nothing to add after the bold line, the `p` holds only the `strong` |

Dayscope's own `--ds-*` names map onto tokens: `bg` → `--color-canvas`,
`raised` → `--color-surface`, `ink` → `--color-contrast`, `muted` →
`--color-muted`, `faint` → `--color-border`, `wash` →
`--color-surface-muted`, `accent` → `--color-teal`, `accent-soft` →
`--color-teal-surface`, `on-accent` → `--color-on-teal`.

## Releases

A tag `vX.Y.Z` on `main` publishes `web/`
([.github/workflows/release.yml](.github/workflows/release.yml)); set
`web/version.txt` to `X.Y.Z` in the same change, or the release stops.
Consumers pin one version, so a release reaches production only when
platform-gitops moves its pin together with the pages that use it.

- **Major** when a consumer's page could break: a token, class, or file is
  removed or renamed, or the console markup changes shape.
- **Minor** for new tokens, classes, or files.
- **Patch** for value changes.

## Checks

```sh
make check   # tests (declared variables, contrast in both themes, artifact file list), gofmt, kustomize render
make brand   # regenerate the SVG marks from brand/src/
```
