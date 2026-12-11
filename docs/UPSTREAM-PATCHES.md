# Upstream patches (fork divergence from webrecorder/wabac.js)

This fork is based on **upstream v2.24.5** (`e458ce3` = version bump). Everything
listed here is Arqivo-specific and must be **re-applied / re-verified when syncing
with upstream**. Rewriter patches are marked `AQ-PATCH(<name>)` in code comments —
grep for `AQ-PATCH` and `aq_` before and after any upstream merge.

## Rewriter patches (`src/rewrite/jsrewriter.ts`) — the sync hotspot

### AQ-PATCH(location-class-fields) — 2026-08-26

**Problem:** the `location = ` rewrite rule emits
`((self.__WB_check_loc && self.__WB_check_loc(location, arguments)) || {}).href = `.
A bare `arguments` token is a **SyntaxError** inside class field initializers,
static blocks, and arrow functions nested in them. Modern minified bundles
(esbuild/Angular ≥16: Angular Router) contain class fields literally named
`location` (`class X{...;location=w(jn);...}`), so the rewritten module failed to
parse and the whole SPA replayed as a blank page. First seen on
mijnstembureau-oisterwijk.nl (site 597) and mijnstembureau-almere.nl (site 148).

**Fix:** the rule callback (`addCheckLocSuffix`) lazily acorn-parses the file
(only when a `location=` match fires and the text contains `class`; falls back to
old behavior if both module- and script-parse fail) and collects ranges where
`arguments` is illegal. Then:
- class field **named `location`** → not rewritten at all (it is a field
  definition, not a navigation assignment);
- real `location =` assignment inside a static block / arrow-in-field →
  rewritten with the `arguments`-free variant `__WB_check_loc(location)`
  (loses only param-shadow detection there);
- everywhere else → unchanged output, byte-identical to before.

The lazy zone cache is stored on `opts["_wbArgZones"]` and reset at the top of
`JSRewriter.rewrite()` (opts objects are reused across inline scripts of one page).

**Upstream status (checked 2026-08-26):** upstream `main` has the identical bug —
same `arguments`-based `checkLoc`, they only renamed `.href` to `.maybeHref`.
When syncing: keep this patch; consider adopting `.maybeHref` (needs matching
wombat version); consider upstreaming this patch.

**Tests:** `test/rewriteJS.ts`, block marked `AQ-PATCH(location-class-fields)`
(5 regression cases: field named location module+script, static block, arrow in
field, function in field).

### AQ-PATCH candidates already in the fork (pre-dating this doc, unmarked)

- **`aq_no_wombat_rewrite` escape hatch** — `JSRewriter.rewrite()` returns text
  unrewritten when it contains the marker `aq_no_wombat_rewrite`. Used by our
  injected scripts. Not upstream.
- **`getModuleOverrides()`** — for ES modules, parse top-level declarations that
  conflict with `GLOBAL_OVERRIDES` and exclude them from the injected
  `__wb_module_decl.js` import to avoid "Identifier has already been declared".
  Not upstream (checked 2026-08-26).
- **`checkLoc` uses `.href`** while upstream `main` uses `.maybeHref` — upstream
  change we have not adopted yet (requires wombat with `maybeHref` support).

## wombat source patches (`build/aq-wombat-patches.cjs`)

webpack loader on `@webrecorder/wombat/src/wombat.js` (rule in `webpack.config.cjs`, wombat
build). Exact string replacements that must match exactly once, else the build fails. The same
bugs are patched in wa-replay (`src/rewrite/wombatPatches.ts`, against the npm dist bundle).

### AQ-PATCH(proxy-get-symbol) — 2026-11-10

**Problem:** `Wombat.defaultProxyGet` (window/document proxy `get` trap) runs `parseInt(prop)`
whenever the value is a non-empty string (its `frames[N]` check). A Symbol key throws
`TypeError: Cannot convert a Symbol value to a string`. `window[Symbol.toStringTag]` is
`"Window"`, and lodash `getRawTag` reads exactly that → the calling bundle dies. Seen on
expertisecentrumoverijssel.nl/podcast/ (Divi etCore init aborted, filterable-portfolio tiles
stayed hidden).

**Fix:** `var asNum = typeof prop === 'symbol' ? NaN : parseInt(prop);` — the string is returned
as-is. **Tests:** `test/wombatPatches.ts`. **Upstream status:** same code in wombat 3.10.8
(2026-11-10); propose upstream.

## Response patches (`src/response.ts`)

### AQ-PATCH(self-archive-redirect) — 2026-12-07

**Problem:** an archived site can redirect INTO our own webarchief viewer, e.g.
destaatvan.overijssel.nl `/perspectiefnota-2022-archief` → 303
`https://overijssel.webarchief.online/destaatvan-overijssel-nl/20260616000627/https%3A%2F%2Fdestaatvan.overijssel.nl%2Fperspectiefnota-2022`.
The viewer origin is the SW origin, so `fromResponse` stripped it from
`x-orig-location`; the remaining `/destaatvan-overijssel-nl/…` path was resolved
against the archived host → 404 "Dit gedeelte wordt niet gearchiveerd".

**Fix:** `aqViewerRedirect()` recognizes `[<origin>]/<slug>/<4-14 digit ts>/<http(s) url, encoded or not>`
where `<slug>` is this collection (`archivePrefix` = `<coll>/`, coll equals slug or ends with `-<slug>`).
The Location becomes the decoded original URL and `updateTS` the viewer ts, so the replay
lands on that capture. Other slugs/hosts keep the old behavior. Same fix in wa-replay
(`viewerRedirect()` in `src/http/pipeline.ts`, step 14).

**Upstream status:** Arqivo-specific (viewer URL shape), not for upstream.

**Tests:** `test/selfArchiveRedirect.ts`.

## Charset patches (`src/rewrite/index.ts`, `src/rewrite/html.ts`)

### AQ-PATCH(quoted-charset) — 2026-12-11

**Problem:** `Rewriter.getRewriteMode()` compared the raw first Content-Type
parameter with `"utf8"` after stripping only `charset=` and one `-`. A quoted
value (`text/html; charset="UTF-8"`, sent by PageFreezer WAMigrator records,
e.g. www.kampen.nl 2015–2022) became `"utf8"` with quotes → not UTF-8. Because
any parameter also set `isCharsetDetected`, the `<meta charset>` fallback in
`HTMLRewriter.rewrite()` was skipped too, so the page was decoded as latin1.

**Fix:** `getCharsetParam()` finds the `charset` parameter anywhere in the
list (case-insensitive name), strips whitespace and surrounding `"`/`'`.
`isCharsetDetected` is set only when a charset parameter exists, so a header
like `text/html; foo=bar` now falls back to `<meta charset>` detection.
Same bug in upstream npm wabac 2.27.3 → wa-replay normalizes the header in
`wabacRewriteAdapter.ts` `context()` instead.

### AQ-PATCH(stable-output-charset) — 2026-12-11

**Problem:** `HTMLRewriter.rewrite()` decoded the input once (UTF-8 or latin1)
but chose the output encoding per emitted chunk from `this.isCharsetUTF8`,
which the `<meta charset="utf-8">` attribute handler flips to `true` during
rewriting. Input decoded as latin1 was then re-encoded as UTF-8 after the meta
tag → double-encoded text (`FinanciÃ«n`, `VacaturesÂ en stage`). Hits every
page whose header charset is not (recognized as) UTF-8 but whose markup says
utf-8 — the visible cause of the Kampen mojibake.

**Fix:** the output encoding is fixed at stream start (`outputUTF8`), equal to
the input decoding. The meta handler still flips `isCharsetUTF8` (it is also
used by `rewriteUrl`), unchanged.

**Upstream status (checked 2026-12-11):** both bugs are in upstream npm wabac
2.27.3; candidates for upstreaming.

**Tests:** `test/rewriteHTML.ts`, blocks marked `AQ-PATCH(quoted-charset)` and
`AQ-PATCH(stable-output-charset)` (5 header variants, meta fallback, Kampen
shape, latin1 header + meta utf-8, quoted non-UTF-8).

## Other fork commits on top of v2.24.5 (outside the rewriter)

| Commit | What |
|---|---|
| `37d531c` | File status broadcast |
| `28cdd59` | IndexedDB configuration storage; LiveProxy uses stored API key |
| `1f13229` | Response handling refactor in `collection.ts`; rewriteJS test update |
| `bcb4efe` | URL-encoding fix in redirect logic in `collection.ts` |
| `42b6204` | `AGENTS.md` docs (no code change) |

## Sync checklist

1. `grep -rn "AQ-PATCH\|aq_" src/ test/ build/` — every hit must survive the merge (wombat
   upgrades: `yarn build` fails if a `build/aq-wombat-patches.cjs` patch stops matching).
2. Re-run `npx ava` (all suites) — the AQ regression tests must pass.
3. Re-check the "Upstream status" notes above — patches may have landed upstream.
4. Update this file: new patches, new upstream base version, re-check dates.
