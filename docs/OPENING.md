# Opening products in Veylpack Preview 4.2

## Installation

The candidate installer and standalone launcher use `%LOCALAPPDATA%\Veylpack Preview`. They share the preview profile. The installer creates a separate **Veylpack Preview** shortcut. The stable collection, updater and shortcuts stay in place. Close the other app before testing. Allow space for a second local catalog. English and the shared media currently require about 5.76 GB on the first download. Additional languages are optional. Let transfers finish before testing offline.

## Try it

1. Enable TCG. Add **Legend of Blue Eyes White Dragon**, or type 3 into its quantity field. Watch the red badge while covers move into **Open**. Bulk changes use up to ten recycled canvases drawn from loaded thumbnails. The badge counts the entire eligible selection.
2. Open one pack to see its seal tear, or choose 24 to see the counter display followed by groups of packs. Compare **Structure Deck: Yugi Muto**, **Starter Deck: Yugi**, **25th Anniversary Tin: Dueling Mirrors**, **25th Anniversary Ultimate Kaiba Set** and **Legendary Decks II**. Try **Millennium Box Gold Edition** in OCG and **Alba Abyss** in MD.
3. Cycle between 1×, 2× and 4×. The speed also controls the final flip. Skip or Esc shows the faces immediately. Browsing pages keeps them face up. System reduced motion skips staged playback. Changing speed, skipping and revisiting a page never draw cards. Repeat Opening starts a fresh draw with the previous quantities.
4. Results are grouped by product unit with up to ten cards per page. Use the arrow buttons or Left and Right keys. A long range has a number field for direct access. Left- or right-click a print, drag to turn it and release to return. Close the inspector before leaving results for PACKS or DECK.

## How it works

The existing product profiles and collation code determine prints. The opening handler records every unit's exclusive end offset into a single array of pulls and adds the batch to the collection once before playback. Fixed products still use the fixed list. The presentation reads the same cards and IDs. Pictured inserts, hinges and accessories are illustrative. A retail box label never adds pulls or guarantees rarities.

* `frontend/src/opening/plan.mjs` uses market, profile, packaging fields, image filename and available aspect ratio, plus edition overrides and a compact carton table. An explicit `packaging.kind` selects a registered model. Optional `perBox`, `inserts`, `gilded` and `face` fields control the display interval, visible contents, metal finish and four normalized cover corners. Unknown physical formats get a presentation sleeve. Missing artwork uses Veylpack branding.
* `models.mjs` builds transforms for an articulated model in fixed typed arrays. The foil worker draws instanced solids and deformable sheets using `render.js` and the surface shaders. Package faces use existing local art, with perspective correction on selected photos. These are models of packaging families. Back panels, interiors, depth and the motions of individual retail editions are approximations.
* `Studio.jsx` schedules the shots. Up to four products open together. Twenty packs show five waves. Larger selections beyond 32 units combine ranges into representative lanes with multipliers. Each lane shows its first product and a sample from its own draw. Every individual unit remains in results, even in a mixed range. A known full carton can introduce a display at a matching wave boundary.
* The worker shares WebGL2 and the frame clock with foil effects. Selection warms the shader program. A small cache stages upcoming art. The renderer limits outstanding frames to one, caps render area by device budget, reduces resolution after repeated slow frames, and releases scene textures and targets on exit. If the stage cannot render or return bitmaps, compositor animation retains the controls and results. The card inspector, selected language, graphics preferences and animated finishes use the regular card components.
* `Opening.jsx` owns the dialog, speed, navigation and result reveal. Keep any future rarity emphasis here, after the draw. See [pull rates](PULL_RATES.md).

## Catalog maintenance

Run `node scripts/packaging.cjs` with the local provider cache to write the per-product report to `test-artifacts/packaging.json`. Use `--compile` to refresh `cartons.json` from the cached [YGOJSON aggregate](https://github.com/iconmaster5326/YGOJSON) under its [license](../YGOJSON-LICENSE.txt). Positive values are packs per box. A value of -1 indicates a preconstructed list. This maintenance command leaves the signed catalog alone.

The 4.1.0 catalog audit classified 3,338 playable entries across TCG (1,294), OCG (1,695) and MD (349). The model counts were 1,047 pouches, 313 deck cartons, 55 tins, 2 cases, 139 trays, 33 rigid boxes, 726 publication or binder presentations, 674 sleeves and 349 digital packs. Displays were derived from 234 known carton sizes by product. The audit found 253 entries without a local cover and 13 with no more specific classification than the default sleeve. These counts describe the classifier and available files. They do not establish photographic accuracy for every edition.

Reference examples include Konami's [Ultimate Kaiba Set](https://www.yugioh-card.com/en/products/ultimate-kaiba-set/), [Dueling Mirrors](https://www.yugioh-card.com/eu/product/25th-anniversary-tin-dueling-mirrors/), [Gold Sarcophagus Tin](https://www.yugioh-card.com/en/products/2019tin/) and [Legendary Decks II](https://www.yugioh-card.com/en/products/past_products/legendary_decks_2/).

## Reproducible checks

Run `npm test` and follow the candidate build procedure in [RELEASE.md](../RELEASE.md). The offline packaged smoke test also exercises a fixed set of 16 finishes. For a local benchmark, finish the download, enable TCG, expand 2002, clear filters and close the app. In PowerShell run

```powershell
& "$env:LOCALAPPDATA\Veylpack Preview\app\Veylpack.exe" --benchmark --opening
```

The benchmark uses a synthetic collection and writes a timestamped JSON file to Downloads. It measures one pack, twenty packs and a skipped single pack. Compare three runs per machine at the same display refresh, window size, language, mode and quality. Confirm the adapter using the renderer field, especially on hybrid laptops. Frame intervals come from requestAnimationFrame between click and result mount. The worker's returned bitmap count is separate. A short skip can have too few frames to estimate sustained FPS. Working set uses the larger of two samples. Process GPU counters and whole-device readings have different scopes. See [measurement notes](PERFORMANCE.md).
