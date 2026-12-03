# Engine upgrade plan (branch `engine-upgrade`, demo 2026-12-04)

Status: **draft, waiting for product-lead approval** (see §8).

## 1. Findings: confirmed and corrected
Checked against `index.html` (1723 lines).

**Confirmed**
- **No localStorage** anywhere.
- **Size chips never rebuild the avatar.** The `sync3D` key (972) is `[state.profile,state.skin,state.brandSize,items…]` and has no `fitSize`. `'fit-size'` (1333) calls `queue3D()`, but the key does not change.
- **An imported jacket would render as a top.** `fitOutfit` (880–887) puts every non-bottom product in `o.top`. `fitSlots` already returns `['top','bottom','shoes']` for outerwear, so only `fitOutfit` needs changing.
- **`bodyModel` (985–995) ignores inseam.** Leg joints are fixed (hip y .865, knee .475, ankle .09).
- **The scan is faked and the body is one lathe profile:**
  - `runMeasuring` scales `TEST_SHOPPER` by height, so two people of the same height get the same body.
  - The body is one lathe profile scaled `EX`/`EZ`: front and back are the same shape, and there is no hair.

**Corrected or added**
- **`bodyModel` already uses shoulder** (`sx` from `p.shoulder`). We keep it and widen the garment shoulders to match.
- **3D is not offline on file://.** `initThree` (911–912) skips `./vendor/three` on file:// and uses the jsDelivr CDN, and three r160 has no classic (UMD) build. All new logic works offline; the 3D model offline needs http (see Decision 2).
- **Hooks can live in one block.** The main script is `'use strict'`, and `bodyModel`, `buildAvatar`, `stChart`, `fitRowHTML`, `fitOutfit`, `renderAll`, `renderOnboard`, `activeStageId` and `sync3D` are `function` declarations. Reassigning one of those names inside the IIFE rebinds it for every caller, so one block at the end of the IIFE can hook them all (§3).
- **A units toggle already exists.** `state.units` is `'us'|'metric'`, with seg buttons in `renderMe` (1248). D persists it and applies it to the fit rows (`fitRowHTML` 1296–1301 hard-codes " in") and to `stChart` (1258, "Size chart (inches)").
- **Imported products need no `getItem` change.** `getItem` (602) already falls through to `getProduct`, which reads `STORE.products`. Pushing into `STORE.products` before the first `renderAll` is enough.
- **`clearRoot` (978–984) is only used by `buildAvatar`**, so it moves to avatar.js too.
- **`</head>` is at line 8,** so `<style>` sits in `<body>`. A `<link>` after `</style>` (356) is still valid.

## 2. Architecture (classic scripts only)
**File pattern.** Every file is one IIFE:
```js
(function(G){'use strict';const Vy=G.Vybe=G.Vybe||{};Vy.fabric={…}})(typeof window!=='undefined'?window:globalThis);
```
- Nothing touches `document`, `THREE` or `localStorage` at load time.
- Tests load files with `vm.runInNewContext(src, ctx)` where `ctx.window=ctx`, then read `ctx.Vybe.*`.

**Load order** (before the main script):
1. `js/engine-boot.js` (namespace, `Vybe.store`, units, `Vybe.wrap.*`, `Vybe.boot`)
2. `data/body-coeffs.js`
3. `js/fabric.js`
4. `js/avatar.js`
5. `js/body-estimate.js`
6. `js/catalog-import.js`

**Bridge.** One marked block at the end of the main IIFE calls `Vybe.boot(api)` and reassigns the hookable functions to wrappers.
- `Vybe.wrap.X(orig)` returns `orig` unchanged when its module is missing, so the hooks are safe stubs from day 0.
- `api` contains:
  - `get state(){return state}` and `set state(s){state=s}`
  - `A`, `STORE`, `getProduct`, `getItem`
  - `recommendSize`, `fitRows`, `fitStatus`
  - `EASE_IN`, `MEAS`, `TEST_SHOPPER`, `NL`, `V`, `TEX`
  - `esc`, `us`, `len`, `toast`, `goStep`, `queue3D`, `reduceMotion`
  - `renderAll` and `renderFit` as arrows
- Modules register with `Vybe.onBoot(fn)` and `Vybe.onRender(fn)`.
- `onRender` runs after every `renderAll` and injects DOM idempotently:
  - the import card into `#dashBody`
  - the Quick-path button before `[data-action="ob-skip"]`
  - the Fit-map, camera and legend controls into `#stageFit`

  Every injector does nothing if its anchor is missing.
- Actions register with `Object.assign(api.A,{...})`.

**Avatar context.** `Vybe.avatar.sync(ctx)` reads everything from `ctx`:
```
{V, T:V.T, root:V.root, TEX, profile:state.profile, outfit:o, getItem, CATS, shade, lum, EX, EZ, NL,
 skin:state.skin, hair:state.hair||{style:'short',color:'#2B2118'}, brandSize:state.brandSize,
 reduceMotion, fitMap:!!state.fitMap,
 fit: onFitTab ? {product:p, size:sel, rows:fitRows(p,state.profile,sel)} : null}
```
`sel` uses the same expression as `renderFit` (1305).

**Caching.** `root` holds two groups, `bodyG` and `garmentG`:
- `bodyKey = JSON([profile, skin, hair])`
- `garmentKey = JSON([items, brandSize, fit&&[fit.product.id, fit.size], fitMap, profile])`
- `V.key===''` (set by `reset` and `confirm-delete`) drops both caches.
- A size switch rebuilds only `garmentG`.

**Physics scope.** Physics applies only to the charted product on the Fit tab (`ctx.fit`). Closet items, NL and the stylist/locker views run the moved legacy code byte-for-byte.

**js/fabric.js** is pure math with no THREE:
- `FABRIC` table
- `parseContent()`: stretch = max(material, weighted fibre) + 0.075 × elastane%, clamped to 0–0.6
- `fabricFor(product)`, with `DEMO_FABRIC` overrides for the 3 Northline products
- `FIT_EASE_IN` {slim 1.5, regular 3, relaxed 5}, used for display and geometry only
- `ringEase()` returns `{bodyCm, garmentCm, easeCm, strain, mode}`
- `foldParams`, `pullParams`, `hemFlare`
- `ringRadius()`: always ≥ body + thickness
- `fitMapStatus(rows)`, `pendulumStep()`

**js/avatar.js** holds the moved `bodyModel`/`buildAvatar` (with `printDecal` nested), `printTexture` and `clearRoot`, now reading `ctx`. It adds the A3 rings, pulls and folds; A5 vertex colours; A6 asymmetry, legs and hair; and `V.onFrame` for the pendulum (a no-op under reduce-motion).

## 3. index.html hook edits (all of them)
Phase 0, applied by the orchestrator. Builders never edit index.html.

| # | Anchor | Edit |
|---|---|---|
| H1 | after `</style>` | `<link rel="stylesheet" href="css/engine.css">` |
| H2 | before the main `<script>` | 6 `<script src>` tags (§2 order) |
| H3 | render loop `controls.update();` | `controls.update();if(V.onFrame)V.onFrame();` |
| H4 | sync3D key + build lines | `Vybe.avatar.sync(avatarCtx(o));` |
| H5 | `clearRoot` … `printTexture` | delete; leave a pointer comment |
| H6 | before the final `renderAll();` | `/*@@ENGINE_BRIDGE_BEGIN@@*/ … /*@@ENGINE_BRIDGE_END@@*/` |

H6 contents (about 12 lines): `avatarCtx`, `Vybe.boot(api)`, and wraps of `fitOutfit` (outerwear slot), `fitRowHTML` and `stChart` (units), `renderAll` (onRender and persist), and `renderOnboard`/`activeStageId` (Quick path `q-*` steps).

These need no index.html edit:
- presenter keys (own listener)
- reset (boot wraps `A.reset` and `A['confirm-delete']`)
- the dashboard card, the onboarding button and the fit-map toggle (onRender)
- merging imported products (onBoot)

**Conflict outlook with ui-refresh:**
- H1, H2 and H6 only add lines; H3, H4 and H5 touch 3D code the refresh has no reason to edit.
- renderFit, renderDash, renderOnboard, renderMe and the keydown handler stay untouched.
- Remaining risk: renamed IDs or actions used by the injectors. They are listed in `Vybe.ANCHORS`; re-check after the merge.

## 4. File ownership
- **Orchestrator (Phase 0, integrator):**
  - index.html H1–H6
  - `js/engine-boot.js` stub
  - `css/engine.css`: tokens, shared components, `@import`s of the partials
  - `tests/hooks.test.mjs`
  - `docs/ASSETS.md`
- **A:** `js/fabric.js`, `js/avatar.js`, `css/engine-fit.css`, `tests/fabric.test.mjs`, `tests/avatar.test.mjs`
- **B:** `js/body-estimate.js`, `data/body-coeffs.js`, `scripts/fit-body.mjs`, `docs/body-model.md`, `css/engine-body.css`, `tests/body.test.mjs`
- **C:** `js/catalog-import.js`, `samples/*`, `vendor/sheetjs/` (only if Decision 4 says yes), `css/engine-catalog.css`, `tests/catalog.test.mjs`
- **D (after A):** takes over `js/engine-boot.js` and `css/engine.css`

The separate CSS partials are deliberate, so parallel builders never edit the same file.

## 5. Order, parallelism, commits
1. **Phase 0, A0** (orchestrator, alone):
   - Apply H1–H6 and the stubs, and move the avatar code with no behaviour change.
   - Check: tests green; the avatar is identical on http; file:// loads with no new console errors.
   - Commit.
2. **In parallel:** A (physics), B (runs `scripts/fit-body.mjs` first), C.
3. **Commit order:** A, then B, then C. If A slips, commit A's MUST subset first.
4. **Last:** D, then commit.
5. **Before every commit:**
   - tests green
   - smoke check on http and file://
   - "Use the test shopper" gives jeans 32, dress L, hoodie M

## 6. Cut list (estimates)
- **A, 6–8 h:**
  - MUST (3 h):
    - the move
    - FABRIC and parseContent
    - ring ease; hug, stand-off and drape radii with the thickness offset
    - the size rebuilds only the garment
    - fit map with legend
  - SHOULD (2 h): pull lines and folds, jeans whiskers, leg length from inseam, dress flare, hair (short, medium, long, bun) and colour.
  - CUT-IF-LATE (2 h): hem pendulum, front/back asymmetry, curly hair, sheen.
- **B, about 4.5 h:**
  - MUST (3 h):
    - the ANSUR fit, coefficients and CV table
    - the Quick path (height, weight, sizing, optional age)
    - ± ranges; tap-to-edit with locks
  - SHOULD (1 h): the stomach and hips silhouettes.
  - CUT-IF-LATE (0.5 h): the "size that fits you well" pull; 3D on `q-result`.
- **C, about 5.5 h:**
  - MUST (3 h):
    - CSV/TSV file and paste; long and Shopify formats; synonyms, units and ranges
    - the mapping screen with preview and errors; "Import N"
    - persisted, shown in the Store, removable; samples
  - SHOULD (1.5 h): flat ×2; template and CSV export; Google Sheets link.
  - CUT-IF-LATE (1 h): xlsx.
- **D, about 2 h:**
  - MUST: persistence and reset; presenter keys; size chips live; no console errors.
  - SHOULD: in/cm in the rows and charts; camera buttons; aria-labels.
  - CUT-IF-LATE: camera tween; skeleton shimmer.

**Risks**
1. **3D regression live.** Guarded by the A0 byte-for-byte move, legacy paths for non-Fit items, a Node geometry test, and a `?engine=off` query flag.
2. **ANSUR columns.** Lowercase the headers; the female file is latin-1; `weightkg` is kg×10 and lengths are mm. Abort if a column is missing. Document two biases:
   - `waistcircumference` is taken at the omphalion (navel).
   - `crotchheight` is used as inseam with no offset.
3. **Google Sheets from file://** (origin null): CORS may fail. Show a clear message that suggests Download → CSV or paste.
4. **localStorage on file://:** use try/catch, a memory fallback and versioned keys `vybe.v1.*`.
5. **Merge conflicts:** only H1–H6 touch index.html. Merge ui-refresh first, then engine-upgrade; re-run tests and the smoke check.
6. **Offline fonts:** the Google Fonts `<link>` logs a network error when offline. This is out of scope.

## 7. Test strategy
- **How files load in Node:**
  - js files run in `vm.runInNewContext`.
  - FIT_CORE is extracted the way `tests/fit.test.mjs` does it.
  - The avatar test imports `vendor/three/three.module.js` in Node, with a stub `document`.
- **fabric:**
  - parseContent cases
  - ease sign and strain formula, with strain clamped to 0–1
  - folds grow as stiffness falls
  - `fitMapStatus` equals the `fitRows` status for every product × size × {TEST_SHOPPER, small, large}
- **avatar:**
  - every ring radius ≥ body + thickness, at the ring ys and at 20 sampled ys
  - no NaN in positions
  - a size switch keeps the `bodyG` uuid the same
- **body:**
  - 170 cm with 65 kg (women's) and 75 kg (men's) lands in the MEAS ranges, within ±2 SD of TEST_SHOPPER
  - the pickers move numbers the right way
  - locked keys never change
  - values clamp to MEAS (`RANGES` equals the extracted `const MEAS=` line)
- **catalog:**
  - the clean sample gives 8 products
  - the messy sample gives cm→in, ranges, flat×2 and exactly 1 row error
  - synonyms; units by suffix and by magnitude; the range forms
  - validation messages
  - an export→import round trip of the 3 STORE products gives the same charts and `recommendSize` answers
- **hooks:**
  - the markers exist
  - the script order is correct
  - no `function buildAvatar` is left in index.html
- **Unchanged answers:**
  - `tests/fit.test.mjs` and `tests/dash.test.mjs` stay untouched.
  - The fabric test asserts that FIT_CORE contains none of `FIT_EASE`, `fabric` or `Vybe`, and that TEST_SHOPPER still gets 32 / L / M after `fabricFor` decorates the products.

## 8. Decisions for the product lead
1. **Where strain starts.** With the literal formula, size 30 jeans on TEST_SHOPPER read "Hips run tight" in the rows but show +2.1 in of garment ease, so no pull lines appear.
   - *Recommendation:* physics ease = garment − body − (fitEase − EASE_IN). Strain then starts exactly where `fitStatus` says tight.
   - Size picks are unaffected.
2. **Offline 3D.** *Recommendation:* serve the demo over http on the laptop (`python -m http.server`); file:// stays supported but needs network for 3D.
3. **Physics scope.** *Recommendation:* physics only for the product on the Fit screen (Northline and imported). The closet, stylist and NL jacket keep today's look.
4. **xlsx.** SheetJS CE is Apache-2.0, but the npm 0.18.5 build has known advisories, so it would have to be 0.20.x from cdn.sheetjs.com (about 900 KB).
   - *Recommendation:* cut it for tomorrow. CSV, paste and Sheets cover the demo.
