# 08 — Frontend review: canvas-theia-theme

Reviewer: Frontend Expert. Repo `continuum-workbench`, module `workflow-editor-extension` (paths relative to
`continuum-workbench/workflow-editor-extension/src/` unless they start with `continuum-workbench/`). Nothing was built or
installed. The only thing run was the already-compiled `.test-out` specs (see Verification).

## Round 1

### Verdict: APPROVED

No BLOCKER and no MAJOR finding. The [review] ACs hold, the Theia timing reasoning is right and checked against the Theia
source, and the new unit specs are strong. 9 MINOR and 4 NIT findings remain. Browser ACs (AC-6..15, AC-18) are untested
and still need the rebuilt bundle (see "Not verifiable by review").

### [review] acceptance criteria

| AC | Result | Evidence |
|---|---|---|
| AC-16 | **MET** | `ContinuumThemeService.updateMUITheme` is the only writer of `useMUIThemeStore.theme`: lookup → `mapTheiaPalette` → `createMuiTheme`. `grep -rnE "palette\.[a-zA-Z.]+ *= [^=]" browser` → no hit. The two `theme.palette.background.default = colorRegistry…` assignments, the `colorRegistry` props, constructor parameters and `@inject(ColorRegistry)` are gone from both widgets and both factories (diff verified). `WorkflowEditorWidgetHOC` and `WorkflowViewerWidgetHOC` read only `useMUIThemeStore`. `ColorRegistry` is now referenced only in `theme/ContinuumThemeService.ts`. `createMuiTheme` spreads only `baseOptions` + the mapped palette, never the previous theme. |
| AC-17 | **MET** | `grep -nE "theia\|#hex\|rgba?\|hsl"` over `BaseEdge.css`, `BaseNode.css`, `LoopNode.css`, `workflow-editor/WorkflowEditor.css`, `workflow-viewer/WorkflowViewer.css`: the only hits are 7× `--theia-ui-monospace-font-family` (a font, not a colour). No hex/rgb in `CelConditionEditor.tsx` (now `borderColor: 'error.main'`) or `MUIThemeStore.ts`. `grep 1e1e1e src` → only spec fixtures. `theme.ts` deleted; the dev confirmed no importer, and the `../theme` vs `theme/` shadowing risk is real. `BaseNodeIcon.tsx` keeps `#F9F9F9`/`rgb(17,17,17)` SVG fills; it is not in the AC list. |
| AC-20 | **MET** (tag not re-checked by me beyond `git tag | grep -c 0.0.16` → 0) | `release_notes/RELEASE_NOTES_v0.0.16.md` has the new Highlights entry and two stale colour descriptions corrected. Root `README.md` workspace row updated. `AGENTS.md` has a new "Theming" section and the loop-member sentence updated. `grep -rnE "\b(FE\|AC\|BE\|D)-[0-9]+\b"` over `src`, `AGENTS.md`, `README.md`, the release note → none. (`CONTNM-167` in the release note is a Jira key, not a factory ID.) |
| AC-19 | **PARTLY CONFIRMED** | The three spec files touched/added (`ThemeColor`, `TheiaPaletteMapping`, `LoopPresentation`) compile to `.test-out` after the last source edit (mtime 00:35:53 vs src 00:35:45) and pass: 108 tests, 0 fail (run by me with `node --test` on those 3 compiled files). Full suite (274 pass) and `tsc --noEmit` are the dev's report; I did not re-run them. The official `yarn … test` failure on a stale `.test-out/common/script-editor/` spec is environmental (`.test-out` is git-ignored; confirmed). |

### Unit-test quality (AC-1..AC-5, AC-19)

Strong. Points checked against `common/TheiaPaletteMapping.ts` / `ThemeColor.ts`:

- AC-1: a generated test per role and per chain position (token *n* wins when tokens 1..n-1 are `transparent`) plus "first beats later" and "queries only table tokens". The helper `fullDarkTheme()` is itself asserted to cover every chain token, so a new token cannot silently escape the chain tests. This fails if a chain is reordered.
- AC-2: 5 unusable-input kinds × 2 modes, every role equals `ROLE_FALLBACKS[mode][role]`, plus "never empty".
- AC-3: accepted and rejected format tables including 4/8-digit hex, space-syntax `rgb(… / 50%)`, `hsla`, full transparency in every format, `var()`, named colours, bad lengths; clamping; contrast maths (21:1, symmetric, translucent compositing, unparsable → 1).
- AC-4: text guard (next token, all tokens low → fallback, kept), border guard (next token, accent, static fallback, kept, no `contrastBorder`), status guard (collision, all-equal → pairwise distinct).
- AC-5: mode from theme type, deep-equal repeat, no mutation of lookup source or tables, mode decides fallbacks.
- Real-data regression anchor (Continuum Dark read off :3002) asserts no `#90caf9`/`#ce93d8`. Good.
- `loopTintColor` spec covers the repeat skip, equivalent spellings, wrap, NaN/negative levels and unparsable candidates.

Gaps are MINOR (FR-6).

### Theia / React patterns

- **ColorRegistry timing** (checked in `node_modules/@theia`): `MonacoColorRegistry.getCurrentColor` reads `IStandaloneThemeService.getColorTheme()`. `MonacoTextmateService.updateTheme` switches the Monaco theme *synchronously* inside its own `onDidColorThemeChange` listener, and `ThemeService.setCurrentTheme` fires listeners synchronously. So a listener can run before the Monaco switch, and a `queueMicrotask` rebuild after the whole dispatch reads the new colours. The dev's reasoning is correct and the deferral is the right primitive. The `updateScheduled` flag is reset *before* the rebuild, so a trigger fired during the rebuild is not lost. Theia's own `ColorApplicationContribution` subscribes to `colors.onDidChange` the same way.
- Note for the record: `ColorRegistry.onDidChange` fires only from `register()` (colour definitions added), **not** on a theme switch. The theme switch is covered solely by `onDidColorThemeChange` + the microtask. The dev's wording ("also triggered by `ColorRegistry.onDidChange`") is right; it must not be mistaken for a theme-change signal.
- **Listener disposal**: both subscriptions are dropped (no `Disposable`). `ContinuumThemeService` is an app-lifetime singleton (`bind(...).toSelf().inSingletonScope()`), so there is no leak today (FR-3).
- **React**: `useLoopTint` selects `state.theme.palette` (stable between theme changes) and has no effects; `BaseNode`/`LoopNode` call it unconditionally (hook rules OK). `style={loopMembership ? {['--loop-member-tint' as string]: memberTint} : undefined}` is a valid custom-property style. The removed `useEffect` bodies no longer mutate anything; the remaining `useEffect([reactFlow])` is unchanged.
- **MUI CssVars**: `toCssVarsThemeOptions` puts the finished palette into both `colorSchemes`. I confirmed in `@mui/material/styles/experimental_extendTheme.js` that the old call kept `options.palette` in the *light* scheme only and rebuilt *dark* from `{mode:'dark'}` defaults, and in `@mui/system/cssVars/createCssVarsProvider.js` that the active scheme's palette (with our `mode`) is merged into the theme. So `--mui-palette-*` and `theme.palette.mode` now follow the Theia theme whichever scheme the provider selects. The fix is correct. Residual NIT in FR-12.

### Findings

**FR-1 [MINOR]** `browser/theme/ContinuumThemeService.ts:36,58-68` — every `ColorRegistry.onDidChange` (each `register()` of colour definitions, including plugin-contributed colours at runtime) rebuilds a new MUI `Theme` and writes it to the store even when the mapped palette is unchanged. Every `BaseNode` subscribes to the whole `theme`, so all nodes, all five `extendTheme` call sites and every dialog re-render. Scenario: a VS Code extension registers colours after the workbench is up with a workflow open; the canvas re-renders per registration batch for no visible change. (Magnitude UNCONFIRMED; no browser.) Fix: keep the last `MappedPalette` and skip `setState` when a structural compare (`JSON.stringify` or a small `paletteEquals` in `common/`) says it is unchanged; keep the monaco theme name update.

**FR-2 [MINOR, UNCONFIRMED]** `ContinuumThemeService.ts:35` — `registerAllThemes()` runs from `ContinuumFrontendApplicationContribution.initialize()`, the earliest hook, which can run before Monaco has switched to the stored theme; the synchronous first rebuild may read stale colours. It is corrected only by the incidental `ColorRegistry.register()` calls from `ColorApplicationContribution.onStart`. That works today but is accidental. Scenario: Theia reorders/changes startup so no colour registration follows; the canvas starts with default-theme colours until the first manual theme switch. Fix: also call `this.themeService.initialized.then(() => this.scheduleMUIThemeUpdate())`. Verify in the browser at cold start (dev already lists "startup churn" as unverified).

**FR-3 [MINOR]** `ContinuumThemeService.ts:27-37` — the microtask-deferral/coalescing logic and the two subscriptions have no spec and no disposal. The logic is the riskiest part of the change (timing bug = stale colours) and is only reachable in a browser. Fix: extract a ~10-line `coalesceMicrotask(fn)` helper (testable under node:test; `queueMicrotask` exists in Node) and hold the subscriptions in a `DisposableCollection` released from `@preDestroy`/a `dispose()`.

**FR-4 [MINOR]** five widgets (`WorkflowEditorWidget.tsx:671`, `WorkflowViewerWidget.tsx:186`, `NodeExplorerWidget.tsx:78`, `WorkflowRunsWidget.tsx:89`, `NodeDragOverlay.tsx:15`) — the same two lines `useMUIThemeStore(...)` + `experimental_extendTheme(toCssVarsThemeOptions(theme))` are duplicated, and the extended theme is recomputed on every render (pre-existing). House rule 12: a missed reuse unit. Fix: one hook `useCssVarsTheme()` in `browser/theme/` with `useMemo(() => experimental_extendTheme(toCssVarsThemeOptions(theme)), [theme])`; then the five call sites cannot forget `toCssVarsThemeOptions` again (the exact bug this change fixes).

**FR-5 [MINOR]** `ContinuumThemeService.ts:56` — `updateMUITheme(themeService: ThemeService)` takes the service as a parameter although the class holds `this.themeService`, and mixes `themeService` with `this.colorRegistry`. Public surface that invites a caller passing a different service. Fix: no parameter; make `updateMUITheme`/`scheduleMUIThemeUpdate` `protected`/`private`.

**FR-6 [MINOR]** `common/TheiaPaletteMapping.spec.ts`, `ThemeColor.spec.ts` — missing cases that a mutation would survive: (a) exact thresholds (text contrast exactly 4.5, border exactly 1.5) — a `>=` → `>` change passes; (b) status priority beyond error-vs-info (warning vs success: the order of `STATUS_ROLES`); (c) text/border/status guards in `'light'` mode (all guard tests use `'dark'`); (d) HSL forms `hsl(120deg …)`, negative or >360 hue, percent-less saturation; (e) a translucent `background.default` in `contrastRatio`. Add a few table rows.

**FR-7 [MINOR]** `components/node/BaseNode.tsx:75` — `loop-member-depth-N` is still emitted but nothing (CSS, tests, code) references it any more (`grep` → only this line). AGENTS.md now documents it as a "markup hook". A hook with no consumer is dead markup; the tester's selectors in `04-frontend-dev.md` do not use it either. Fix: drop it, or keep it and say who uses it.

**FR-8 [MINOR]** `common/TheiaPaletteMapping.ts` — the module has one job, but the guards mutate a local `Record` passed by reference (`guardTextContrast(colors, …)` etc.). The module is pure (no external side effects, spec confirms), but the in-place mutation of a parameter contradicts the "pure" claim in the header and makes the call order in `resolveRoleColors` load-bearing (border guard reads `background.default`, which must not be changed later). Fix: have each guard return its role's colour (`const text = guardText(...)`) and build the result immutably. Not a bug today.

**FR-9 [MINOR] — user decision, see summary** `common/TheiaPaletteMapping.ts:41-42` / `BaseNode.css:12,19` — in Continuum Dark `primary` and `secondary` both resolve to `#705697`, so an unselected node border and the selected one (`.react-flow__node.selected`) have the same colour; selection is only visible through the glow (2 px ring at 40 % + 20 px glow at 30 %). The mapping is theme-faithful (and the dev's deviation from the planned chain is justified by the :3002 values), but selection state now relies on a soft shadow only. Same for the loop `:focus` outline. Options in the summary.

**FR-10 [NIT]** `components/node/BaseNode.tsx:62` — `useLoopTint(loopMembership?.nestingDepth ?? 0)` runs the `loopTintColor` dedupe (4× `normalizeThemeColor`) for every non-member node on every render (selects the palette, then recomputes). Negligible cost; `useMemo` on `[palette, level]` inside `useLoopTint` would make it free and keeps the string identity stable.

**FR-11 [NIT]** `common/TheiaPaletteMapping.ts:44` — `divider` chain starts with `editorWidget.border` (a Monaco *default* `#454545` in Continuum Dark) while the IDE panels use the purple `panel.border`. Dev flagged it; dialogs/cards (`MuiCard` border = `divider`) will show the grey while node borders are purple. Confirm visually; swapping the first two entries and the matching spec row is a one-line change.

**FR-12 [NIT, UNCONFIRMED]** `browser/theme/CssVarsThemeOptions.ts:17-20` — MUI derives its *component-level* variables (`--mui-palette-Alert-*`, `Chip`, `Switch`, `Tooltip`, `TableCell`, …) from the scheme **key** (`light`/`dark`), not from `palette.mode`. With the dark Theia palette placed in the `light` scheme (the provider default `defaultMode: 'light'`), Alert standard backgrounds/text may be the light-mode derivation on a dark theme. Pre-existing (the old call also put the dark palette in the light slot), and the plan's `MuiAlert` info override avoids the worst case. Check an error/warning `Alert` in a dark theme in the browser pass; if wrong, put the palette only in the scheme matching its `mode` and pass `defaultMode`/`defaultColorScheme` from the store.

**FR-13 [NIT]** `components/node/LoopNode.tsx` is 325 lines (past the ~300 size signal). It grew by only 4 lines in this change and was already over; no blame here, but do not let the next loop feature land in it.

### Checklist notes

- Platform contract, security, JSONForms, `@continuum/core`: not touched; no `fetch`, no `dangerouslySetInnerHTML`, no new URL/RSQL values. OK.
- Dialogs: the 19 `|| background.default || '#1e1e1e'` fallbacks reduced to `background.paper`; `palette.background.paper` is always a defined string from the mapper, so no behaviour loss. CEL editor border via `sx` `borderColor: 'error.main'` resolves through the theme.
- `MuiAlert` info override now `theme.palette.info.main` (was fixed `#60a5fa`); contrast of white alert text on a theme's info colour is not guarded (info colour is only guarded for being distinct). Eyeball in a light theme.
- `package.json`/`yarn.lock`: untouched. No new `data-testid` needed (no new interactive element).
- Process: three bulk edits were made with `sed`/script per the dev; the resulting diff is the intended one (verified).

### Not verifiable by review (needs the rebuilt bundle)

AC-6..AC-15, AC-18; in particular: registry holds the new colours after the microtask on a real switch (reasoning is sound per Theia source); cold-start palette (FR-2); `CssBaseline` in editor/viewer still writes global `body` background/colour (now `editor.background` and Theia `foreground` for every widget, previously `panel.background` until an editor mounted) — confirm the IDE chrome does not change in a theme whose `editor.background` ≠ `panel.background` (AC-8/AC-12); Continuum Light border visibility; HC themes; three-level loop tints.

### Summary for the user (plain language)

- **Selected nodes in Continuum Dark.** The theme uses the same purple for its focus colour and its panel border. The workflow editor now follows the theme, so a normal node's border and a selected node's border are the same purple. Only a soft glow tells them apart. This matches the theme but may be hard to see on a busy canvas. Options: (a) accept it; (b) make selection stronger (thicker border or a stronger ring) for all themes; (c) derive the selected border as a lighter or darker shade of the accent. (b) and (c) go beyond "colours only", so I need your decision.
- **Dividers and card borders.** In Continuum Dark these show Theia's default grey, while node borders and IDE panels are purple. This is cosmetic. Say so if you want the purple everywhere (a one-line chain change).
- **Everything visual is untested.** The bundle must be rebuilt and the :3002 container recreated before the tester can check anything in the browser.

## Knowledge updates

1. **`workbench.md` → Theming (Timing)**: `ColorRegistry.onDidChange` fires only from `ColorRegistry.register()` (new colour definitions), never on a theme switch; `MonacoColorRegistry.getCurrentColor` reads `IStandaloneThemeService.getColorTheme()`; `MonacoTextmateService.updateTheme()` switches the Monaco theme synchronously in its own `onDidColorThemeChange` listener, so the bridge's microtask deferral is correct. Evidence: `node_modules/@theia/core/lib/browser/color-registry.js`, `@theia/monaco/lib/browser/monaco-color-registry.js`, `@theia/monaco/lib/browser/textmate/monaco-textmate-service.js:65-81`, `@theia/core/lib/browser/theming.js:126`.
2. **`workbench.md` → Theming (Startup)**: `ContinuumThemeService.registerAllThemes()` runs from `ContinuumFrontendApplicationContribution.initialize()`; the first synchronous rebuild may precede the Monaco theme switch and is corrected by `ColorApplicationContribution.onStart` registering colours (→ `ColorRegistry.onDidChange`). Evidence: `contribution/ContinuumFrontendApplicationContribution.ts:28-31`, `@theia/core/lib/browser/color-application-contribution.js:36-44`.
3. **`workbench.md` → Theming (CssVars)**: the CssVars provider merges the *active* colour scheme's palette into the theme (so `palette.mode` stays the mapped mode), but MUI derives component-level vars (`--mui-palette-Alert-*` etc.) from the scheme key (`light`/`dark`); mapped palette sits in both slots. Evidence: `@mui/system/cssVars/createCssVarsProvider.js:161-180`, `@mui/material/styles/experimental_extendTheme.js:62-120`. (Alert effect UNCONFIRMED.)
4. **`workbench.md` → Pitfalls**: every theme change on a `ColorRegistry.register()` (plugin colours) writes a new MUI theme and re-renders all `BaseNode`s because they subscribe to the whole theme; an unchanged-palette skip is not implemented (review FR-1).
5. **`workbench.md` → Pitfalls**: the five widgets must each call `experimental_extendTheme(toCssVarsThemeOptions(theme))` by hand; no shared hook yet (review FR-4).
6. **`workbench.md` → Theming (Loop)**: `loop-member-depth-N` class is still emitted by `BaseNode.tsx:75` but no CSS/test uses it any more; the tint is `--loop-member-tint` (set inline) via `.node-body.loop-member`.
7. **`workbench.md` → Conventions**: new/changed theme specs run from the already-compiled `.test-out/common/{ThemeColor,TheiaPaletteMapping,LoopPresentation}.spec.js` with `node --test` (108 tests pass); no rebuild needed to re-run them after a compile.
8. **`graph.json`/`workflow-editor-extension` module**: no new nodes beyond the ones already added by the developer; no wrong edges found.

---

## Round 2

Scope: only the round-2 changes (`common/ReadableAccent.ts` + 2 new specs, `palette.*.readable`, `ContinuumComponentOverrides.ts`, `PaletteAugmentation.ts`, `ThemeColor.ts` additions, the pure guards, light-mode border bar, CSS/TSX `readable` uses). Paths relative to `continuum-workbench/workflow-editor-extension/src/`.

### Verdict: APPROVED

No BLOCKER, no MAJOR. 3 new MINOR, 3 new NIT. Round-1 findings FR-7 and FR-8 are resolved; the rest stay open as MINOR/NIT (none was in this round's scope).

### What I ran (nothing inside the workbench was built)

- Compiled the five relevant specs **outside the repo** (`tsc --outDir /tmp/rv/out`, strict) and ran them: 114 pass. The one failure is `LoopPresentation.spec` with `Cannot find module 'react-querybuilder/formatQuery'`. That is an artefact of running from `/tmp`, not of the change. `.test-out` in the workbench is stale (no `ReadableAccent*.js`), so I did not use it. The dev's 304-pass fresh run is not re-run by me.
- **MUI override correctness**: a server-render smoke script (`/tmp/rv/smoke.js`, `/tmp/rv/s2.js`, real `@mui/material` from the workbench `node_modules`) with a theme carrying `primary.readable` and the same override shapes as `ContinuumComponentOverrides.ts`, wrapped through the CssVars path (`experimental_extendTheme` with both schemes as in `toCssVarsThemeOptions`).
- **Mutation spot checks** on copies of the compiled JS in `/tmp/rv/m` (the repo was not touched).

### MUI override / palette correctness — verified

- `readable` survives `createTheme` (`augmentColor` keeps extra keys) and `experimental_extendTheme`; the CssVars theme generates `--mui-palette-primary-readable` (checked in the generated CSS and in `theme.vars.palette.primary` keys). The CSS `var(--mui-palette-secondary-readable, var(--mui-palette-secondary-main))` is therefore valid.
- **Cascade**: in the emitted CSS the override colour comes **after** MUI's own `color: var(--mui-palette-primary-main)` for Button text and outlined, IconButton `colorPrimary`, Link (`ownerState.color === 'primary'` is the default), FormLabel `.Mui-focused`, Tab `.Mui-selected`, Checkbox `.Mui-checked, .MuiCheckbox-indeterminate`, Radio `.Mui-checked` and CircularProgress `colorSecondary`. Equal specificity, later wins, so the override takes effect. `disabled` states keep their own higher-specificity rules. Contained buttons, tab indicator, outlined button border and input focus borders still use `main`, as intended.
- `BaseNode`'s busy spinner (`CircularProgress color="secondary"`) and `l-mirage`/`l-hourglass` use `readable`. Filled controls (contained button, filled primary chip, count badge in `NodeOutputViewer.tsx:263`) keep MUI's `contrastText`, which MUI computes from `main`; fine.
- `PaletteAugmentation.ts` types `readable?` on `PaletteColor` and `SimplePaletteColorOptions`; `MappedPalette` makes it required. Fine.

### Round-1 findings

| ID | Status |
|---|---|
| FR-7 (dead `loop-member-depth-N` class) | **RESOLVED** (`BaseNode.tsx` and AGENTS.md; `grep` finds no remaining use) |
| FR-8 (guards mutate input) | **RESOLVED** (`guardedTextPrimary`, `guardedTextSecondary`, `guardedBorder`, `distinctStatuses` return values; `resolveRoleColors` builds the result immutably) |
| FR-1 (rebuild on every `ColorRegistry.onDidChange`) | STILL OPEN (MINOR) |
| FR-2 (cold-start read, UNCONFIRMED) | STILL OPEN (MINOR) |
| FR-3 (no spec for coalescing, no disposal) | STILL OPEN (MINOR) |
| FR-4 (five duplicated `extendTheme` call sites, no `useMemo`) | STILL OPEN (MINOR) |
| FR-5 (redundant `themeService` parameter) | STILL OPEN (MINOR) |
| FR-6 (spec gaps: thresholds, light-mode guards, HSL forms) | STILL OPEN (MINOR); see FR-15 for the new, concrete mutation evidence |
| FR-9 (selected = unselected border in Continuum Dark) | CLOSED by user decision (accepted, noted in 04) |
| FR-10, FR-11, FR-12, FR-13 | STILL OPEN (NIT) |

### New findings

**FR-14 [MINOR, UNCONFIRMED against a live registry]** `common/ReadableAccentMapping.spec.ts:30-110` — the six theme fixtures only contain the tokens the author remembered. The real `ColorRegistry` answers **every** token with the theme value or a Monaco default (the dev's own round-1 probe: `button.secondaryBackground` = `#3a3d41`, `editorWidget.border` = `#454545` were defaults). The light fixtures omit `button.secondaryBackground`, `contrastBorder`, `testing.iconPassed`, `errorForeground`, `list.hoverBackground`, `editorWidget.background`. This changes an outcome: `guardedBorder` in light mode takes the first chain colour that reaches 3:1, so with the Monaco light default `button.secondaryBackground` (`#5f6a79`, if the registry returns it, as in dark) Continuum Light resolves the node border to `#5f6a79`, not to the darkened `#8b8b8b` that the notes and release text describe. I ran the mapper both ways (with the token: `secondary.main #5f6a79`, `readable #525b68`; without: `#8b8b8b`). Both pass the 3:1 bar, so nothing breaks, but the spec and the documented look do not match what the browser will show. Fix: read the six themes' `--theia-*` values from the rebuilt instance (or `getCurrentColor` for the full chain tokens) into the fixtures, or add `button.secondaryBackground` to the light/Theia fixtures; then state the expected border.

**FR-15 [MINOR]** `common/ReadableAccent.spec.ts`, `ReadableAccentMapping.spec.ts` — mutation survivors (applied to compiled JS): `MIN_TEXT_CONTRAST` 4.5 → 3 survives (87/87 pass); `MIN_LIGHT_BORDER_CONTRAST` 3 → 2 survives; removing the `.sort(...)` tie-break in `readableAccentOn` (choose the candidate with the higher contrast when both the lighter and the darker shade pass at one step) survives. The mapping specs import the constants, so they follow any change of the bar instead of pinning it. Killed correctly: checking only the first surface (7 fail), dropping the tint surfaces (5), `>=` → `>` at the exact-minimum test (1), light bar bypassed (3), `text.secondary` guard removed (2), tint share 0.2 → 0.05 (5). Fix: assert the literals once (`assert.equal(MIN_TEXT_CONTRAST, 4.5)`, `MIN_LIGHT_BORDER_CONTRAST === 3`) or use `4.5`/`3` in the test names and assertions; add a case where a lighter and a darker shade pass at the same step and the higher-contrast one wins.

**FR-16 [MINOR]** `components/node/LoopNode.css:~120-130` (warning badge, 9 px text in `warning-main`), error/info/success text elsewhere — the same defect class as the accents, outside the user's accent rule: status colours drawn as text are not guarded. With the Continuum Light values in the spec (`editorWarning.foreground #bf8803` on `#f5f5f5`) the warning text is 2.86:1, error 4.35:1, success 3.97:1 (my calculation with `contrastRatio`). The `readable` mechanism (`readableAccentOn` over canvas, paper and washes) would extend cleanly to the four status roles. Decide whether to include it; if not, record it as a known gap.

**FR-17 [NIT]** `common/ReadableAccent.spec.ts` "must hold on every surface" asserts `worstContrast(...) >= 3 || shade === '#ff00ff'`; the fallback branch makes the assertion unable to fail for a wrong-but-fallback result. `ReadableAccentMapping.spec.ts` "a pale grey border is darkened" ends with `startsWith('#')`, which says nothing; assert the value is darker than `#c8c8c8` (lower lightness) instead.

**FR-18 [NIT]** `components/node/BaseNode.tsx:181`, `workflow-viewer/WorkflowViewer.tsx:151` and `ContinuumComponentOverrides.accentText` each repeat `palette.primary.readable ?? palette.primary.main`. The mapper always sets `readable`, so the `??` exists only because MUI types it optional. A tiny `accentTextColor(theme, 'primary')` helper next to the overrides would be the one place the AGENTS rule ("never raw `main` for text") is applied in TS.

**FR-19 [NIT]** `common/ThemeColor.ts` is now 247 lines with four concerns (parse/format, contrast, HSL conversion/shades, blend). Not past the limit but growing; moving `toHsl`/`withLightness`/`lightnessOf`/`blendOver` to a `ColorShades.ts` would keep each module to one job before the next addition.

### Checklist notes (round 2 only)

- **SOLID/size**: `ReadableAccent.ts` 58 lines, all functions < 25 lines, one job, pure; `ContinuumComponentOverrides.ts` uses three small factories instead of 14 copies; `TheiaPaletteMapping.ts` 230 lines, `resolveRoleColors` ~20 lines. No component absorbed new logic. Good.
- **React/Theia**: no new hooks/effects/listeners. The only TSX changes are `readable` colour props.
- **House rules**: no factory IDs in code, specs, docs or release notes (grep over `src`, AGENTS.md, README, release note → none). Release note and AGENTS.md describe the readable-shade rule; AGENTS.md no longer mentions the removed class. No `package.json` change.
- **Unverified** (needs `:3005` restarted from the rebuilt lib): contrast of the actual computed colours in all six themes; light-theme border look (FR-14); whether translucent `text.secondary` replaced by an opaque shade changes hierarchy in Continuum Dark (it should pass unchanged at ~6:1 by my arithmetic, so no change expected).

### Knowledge updates (Round 2)

1. **`workbench.md` → Theming**: `palette.primary.readable` / `palette.secondary.readable` (typed in `browser/theme/PaletteAugmentation.ts`) feed `--mui-palette-*-readable`; `ContinuumComponentOverrides.ts` applies them to MuiButton (text/outlined), IconButton, Tab (selected), Checkbox/Radio (checked), CircularProgress, Link, FormLabel (focused). Verified by server-rendering real MUI: overrides come after MUI's own `color` in the cascade. Evidence: `/tmp/rv/smoke.js` method, `browser/theme/ContinuumComponentOverrides.ts`.
2. **`workbench.md` → Theming (pure modules)**: `common/ReadableAccent.ts` (`readableAccentOn`, `surfacesWithTints`, `worstContrast`) walks lightness in 0.02 steps both ways until the colour reaches 4.5:1 on the canvas, paper and 20 % washes of primary/secondary/info/success; light modes require the node border (secondary) ≥ 3:1 (`MIN_LIGHT_BORDER_CONTRAST`); `text.secondary` is guarded to 4.5:1. Evidence: `common/ReadableAccent.ts`, `common/TheiaPaletteMapping.ts:101-170`.
3. **`workbench.md` → Pitfalls**: the real `ColorRegistry` returns Monaco defaults for tokens a theme does not set, so unit fixtures that omit tokens give different results than the browser (e.g. the light-mode border chain finds `button.secondaryBackground`); build fixtures from `getCurrentColor` of the full chain. Evidence: round-1 probe notes, my run of `mapTheiaPalette` with and without that token.
4. **`workbench.md` → Pitfalls**: status colours (`warning`/`error`/`success`/`info`) used as text are not contrast-guarded; only accents have `readable` (warning `#bf8803` on `#f5f5f5` = 2.86:1).
5. **`workbench.md` → Conventions**: to run new `common/` specs without touching the workbench, compile them with `npx tsc --outDir <tmp> --module commonjs --types node --typeRoots ../node_modules/@types <spec files>` from `workflow-editor-extension`; specs that import `react-querybuilder` (e.g. `LoopPresentation.spec`) need the in-workspace out dir. The workspace `.test-out` is stale and does not contain `ReadableAccent*.js`.

---

## Round 3

Scope: `common/LoopTint.ts`, `common/LoopStackSurfaces.ts` (+ spec), the `readableAccent(…, onLoops)` change in `common/TheiaPaletteMapping.ts`, `useLoopTint.ts` / `LoopNode.tsx` wiring, and the spec edits (FR-15/FR-17 follow-ups). Paths relative to `continuum-workbench/workflow-editor-extension/src/`.

### Verdict: APPROVED

No BLOCKER, no MAJOR. 2 new MINOR, 2 new NIT.

### What I ran (nothing built in the workbench)

- Compiled `ReadableAccent`, `ReadableAccentMapping`, `TheiaPaletteMapping`, `ThemeColor` and `LoopStackSurfaces` specs to `/tmp/rv/out` (strict) and ran them: **131 tests, 131 pass**. The dev's 321-pass full run is not re-run by me.
- Mutations on the compiled copies. Killed: stacking each level over the base instead of the level before (2 fail), dropping the member-badge surface (2), member node using the wrong tint (1), `MAX_LOOP_NESTING_LEVEL` 3 → 2 (2), secondary `onLoops` off (6 fail; matches the dev's report). **Survived:** passing only the first base surface to `loopTextSurfaces` inside the mapper. Not a real gap: loops are drawn on the canvas only, and with the Light (Theia) pair `#ffffff` / `#f3f3f3` the result is `#3e3e3e` either way (see FR-23).

### Round-2 findings

| ID | Status |
|---|---|
| FR-15 (constants unpinned, tie-break untested) | **RESOLVED**: `MIN_TEXT_CONTRAST === 4.5`, `MIN_LIGHT_BORDER_CONTRAST === 3` and the loop constants are asserted as literals; the tie-break case (`#777777` → `#585858`, darker candidate has the higher contrast) is in `ReadableAccent.spec.ts:37-38`. Earlier survivors (4.5 → 3, tie-break removal) now die by design of the pinned constants and the new case (I did not re-run those two mutations). |
| FR-17 (vacuous assertions) | **RESOLVED** per dev note; the loose `startsWith('#')` check is gone from the specs I grepped. |
| FR-14 (fixtures lack Monaco default tokens) | STILL OPEN (MINOR), acknowledged by the dev as needing live values. |
| FR-16 (status colours as text) | STILL OPEN (MINOR), waiting for a user decision. |
| FR-18 (repeated `readable ?? main`), FR-19 (`ThemeColor.ts` size) | STILL OPEN (NIT). |
| FR-1..FR-6, FR-10..FR-13 | STILL OPEN as in Round 2 (not in scope). |

### Review of the change

**Design.** Choosing the secondary readable shade against the stacked loop boxes is sound and cheaply testable. `loopStackSurfaces` composites level *n* over level *n−1* per base (`blendOver(behind, tint, 0.16)`), exactly how nested `alpha(tint, 0.16)` boxes layer in React Flow. `loopTextSurfaces` adds the member node (tint at 10 % over its loop box) and the badge (secondary at 18 % over that), matching `.node-body.loop-member` (10 %) and `.loop-member-badge` (18 %) in `BaseNode.css`. The model ignores the member card's 50 % canvas-colour layer; that pulls the surface back toward the canvas, so the model errs on the conservative side. Cost: at most ~26 surfaces × ~100 steps per rebuild, negligible.

**SOLID.** Good: `loopTintColor` and the loop constants moved to a dependency-light `LoopTint.ts` so the palette mapper no longer reaches `LoopConditionQuery`/`react-querybuilder`; `loopTintCandidates` is now the single definition of the level → accent order, used by `useLoopTint` and by the contrast model; `LoopNode` uses `LOOP_FILL_ALPHA` instead of a literal 0.16, so box look and model cannot drift on that value. All new functions < 25 lines, pure. `LoopNode.tsx` is 326 lines (FR-13 stands; +1).

**Docs/house rules.** AGENTS.md and the release note mention the stacked-surface rule; no factory IDs anywhere in code, specs, docs or notes (grep).

### New findings

**FR-20 [MINOR]** `browser/components/node/BaseNode.tsx:62` (via `useLoopTint.ts`) — the member badge/node tint uses the raw `nestingDepth` (`useLoopMembership` returns it unclamped), while `LoopNode.tsx` clamps through `loopNestingPresentation` (max 3). `loopTintColor` wraps with `% distinct.length`, so for a member at depth ≥ 4 the tint is `distinct[depth % n]` (Continuum Dark: depth 4 → blue, 5 → green) whereas its loop box keeps the level-3 tint (purple). The contrast model assumes level 3 for everything deeper, so the model and the rendering disagree for depth ≥ 4, and the dev note "nesting deeper than level 3 repeats the level-3 tint" is true only for loop boxes. Scenario: five nested loops with a member in the innermost: badge and member wash take another accent than the box; contrast is not covered by the model. Fix: clamp inside `useLoopTint` (`Math.min(level, MAX_LOOP_NESTING_LEVEL)`) or have `BaseNode` pass `loopNestingPresentation(depth).level`; add a `LoopTint` spec for the clamp. Contrast beyond level 3 stays unbounded (accepted by the dev).

**FR-21 [MINOR]** `common/LoopStackSurfaces.ts:15,18` / `browser/components/node/BaseNode.css:74,97` — `LOOP_MEMBER_FILL_AMOUNT` (0.1) and `LOOP_MEMBER_BADGE_AMOUNT` (0.18) are documented as mirrors of the CSS (`color-mix(... 10%)`, `color-mix(... 18%)`), but only `LOOP_FILL_ALPHA` is actually consumed by the component. The other two are pinned only against themselves in `LoopStackSurfaces.spec.ts`; change the CSS to 25 % and every spec stays green while the 4.5:1 guarantee silently no longer holds. Likewise the mapping spec validates the shade against the production `loopTextSurfaces`, so it proves the shade fits the model, not that the model fits the screen. Fix (either): feed the amounts into CSS as custom properties set from the same constants (`style={{'--loop-member-fill': …}}`), or add a spec that reads `BaseNode.css` with `fs` and asserts the two percentages equal the constants. The browser `readableChecks` remain the real evidence.

**FR-22 [NIT]** `browser/components/node/useLoopTint.ts:1` imports `loopTintColor` from `LoopPresentation`, which now only re-exports it from `LoopTint` (and still pulls `LoopConditionQuery` into that import chain). Import from `common/LoopTint` directly; then the re-export in `LoopPresentation.ts` (and its spec indirection) can go.

**FR-23 [NIT]** `common/TheiaPaletteMapping.ts:~219` — the loop surfaces are built for both `background.default` and `background.paper`, but loops are painted only on the canvas. Harmless (I measured no difference for Light (Theia): `#3e3e3e` with or without the paper base) and conservative; the mutation that drops the second base survives for that reason. If a theme ever has a much lighter paper, secondary text would be paler than needed. Pass only the canvas to `loopTextSurfaces`.

### Side effect worth stating (no action needed)

`secondary.readable` is one palette value for the whole app. Making it hold 4.5:1 on four stacked loop tints also changes every other secondary-coloured text/icon (the node busy spinner, node settings gear, any `color="secondary"` control): in Continuum Dark and HC it is now an almost-white tint, in light themes a mid-dark grey (dev's numbers: `#ebe7f1`, `#f5fbfd`, `#393939` with the spec fixtures). The dev flagged the trade-off to the user; it is a design choice, not a defect.

### Not verifiable by review

Real computed contrast on the six themes with 3–4 nested loops, the look of the near-white shade, and whether the member-card 50 % layer and loop selection/status styles introduce a darker/lighter surface than modelled. All need `:3005` restarted from the rebuilt `lib` and the browser `readableChecks`.

### Knowledge updates (Round 3)

1. **`workbench.md` → Theming (loops)**: `common/LoopTint.ts` holds `MAX_LOOP_NESTING_LEVEL` (3), `LOOP_FILL_ALPHA` (0.16) and `loopTintColor` (re-exported by `LoopPresentation.ts`); `common/LoopStackSurfaces.ts` holds `loopTintCandidates` (level → accent order secondary, primary, info, success: the one definition used by `useLoopTint` and the contrast model), `loopStackSurfaces`, `loopTextSurfaces`, `LOOP_MEMBER_FILL_AMOUNT` (0.1), `LOOP_MEMBER_BADGE_AMOUNT` (0.18). `secondary.readable` is computed against the nested loop boxes (per base surface) and the member badge over the member tint; `primary.readable` is not. Evidence: `common/LoopStackSurfaces.ts`, `common/TheiaPaletteMapping.ts:210-221`.
2. **`workbench.md` → Pitfalls**: `LOOP_MEMBER_FILL_AMOUNT`/`LOOP_MEMBER_BADGE_AMOUNT` mirror `BaseNode.css` (`.node-body.loop-member` 10 %, `.loop-member-badge` 18 %) but nothing enforces it; change both together. Evidence: `BaseNode.css:74,97`, `LoopStackSurfaces.ts:15,18`.
3. **`workbench.md` → Pitfalls**: `BaseNode` passes the unclamped member `nestingDepth` to `useLoopTint` (wraps by `% distinct.length`) while `LoopNode` clamps to level 3; at depth ≥ 4 member tint and box tint differ and contrast is unmodelled. Evidence: `BaseNode.tsx:62`, `LoopNode.tsx:91`, `common/LoopTint.ts`.
4. **`workbench.md` → Conventions**: the stricter specs now pin the contrast bars as literals (`4.5`, `3`) and the loop constants; mapping specs validate shades against the production surface model.
