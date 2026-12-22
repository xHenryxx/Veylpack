# Changelog

## 4.2.0 (opening preview, unreleased)

* PACKS now collects product artwork into the Open button. A red badge shows the exact selection, including bulk changes.
* The opening table uses the foil renderer's WebGL2 worker. Pouches, counter displays, cartons, tins, cases, trays, presentation boxes, books, promo sleeves and digital packs have separate construction and movement. A branded surface covers missing artwork.
* Results keep their original print order and collection IDs. Skip or change speed during playback, browse by product or page, inspect a print on either mouse button, then return to PACKS or DECK.
* Selection and review use bounded visual groups. An opt-in opening benchmark measures click-to-result latency and frame pacing. Candidate builds install separately as Veylpack Preview.

## 4.1.1 (unreleased)

* Updates now run on the startup screen before the main window opens. Progress includes reused bytes. Interrupted preparation offers retry, offline use or exit. The helper restores the previous runtime and installer baseline if startup fails.
* PACKS and DECK keep their scroll positions while page scrollbars stay hidden during transitions. DECK badges clear the toolbar while hovering at rest and yield to it during scrolling. Normal Monster flavour text is italic, including the monster half of Normal Pendulum cards.
* Product detail previews follow pointer movement over small prints. Settings aligns the FPS switch with storage usage, fixes the Ko-fi gradient edge and adds a localized handwritten note.
* Cache cleanup tolerates temporary files finalized during catalog downloads. The 4.1.0 catalog, installed languages and shared artwork remain compatible.
* Certum SimplySign support is prepared for interactive signing. Signing and stable publication are disabled pending approval and issuance. Ed25519 update verification is unchanged.

## 4.1.0

* Smoother scrolling in the Rarity Gallery and smaller, virtualized checklists. The renderer preloads nearby foils, reuses GPU textures and releases decoded copies. The [benchmark](https://github.com/xHenryxx/Veylpack/blob/main/docs/PERFORMANCE.md) now reports the rendering adapter and Windows process GPU counters where available.
* The catalog reconciles regional card numbers, preserves distinct prints and honors listed quantities in fixed products. The Gallery shows one chance per opening. Product details distinguish rarity and card chances.
* Start typing to search. Ctrl+F follows the active checklist. Updated Settings show the language being downloaded, a compact FPS switch and a new animated coffee button. Used cards keep their gray badges.
* This catalog reuses the 4.0 artwork and language layers. No repeat download of the full library is required for 4.0 users.
* The installer and standalone launcher use xHenryx in their file metadata. This release has signed Ed25519 manifests and no Windows Authenticode signature. Windows may show an unknown publisher warning. See the [code signing policy](https://github.com/xHenryxx/Veylpack#code-signing-policy).

## 4.0.0

* Windows now reads prepared card faces, foil maps and title masks directly from signed archives. Keep the application online for the one-time format migration. English and product resources total about 5.76 GB. Your selected language is restored and other languages download on request. An English print is used when no local translation exists.
* Settings shows the active mode and language, transfer size and progress, the rendering adapter and an optional FPS counter. Startup checks for app and content updates automatically.
* Shared animation scheduling and texture caching keep the Gallery ready between tabs. Product info inside a rarity returns to your filters and scroll position. Full-card foil extends around names and frames. Millennium coatings also cover text regions.
* New decks default to DraftDeck and the system Downloads folder. Both values are editable.
* [Local performance test](https://github.com/xHenryxx/Veylpack/blob/v4.0.0/docs/PERFORMANCE.md) and [Code signing policy](https://github.com/xHenryxx/Veylpack#code-signing-policy). The Ed25519 manifests and SHA-256 checks protect updates. This release has no Windows Authenticode signature. Windows may show an unknown publisher warning.

## 3.3.0

* Right-click a card in the collection, the large preview or either deck to inspect the print in 3D. Drag to turn it over and release to return to the front.
* Visible cards render first. One background queue prepares the selected language from shared artwork and local dictionaries. Switching languages keeps completed prints and redirects pending work.
* Isolated the Quarter Century and 10000 Secret Rare watermarks. The title foil follows the ink on the card, including small punctuation and accents.
* Smoothed the Ko-fi button hover and corrected unknown ATK and DEF values in the deck preview. Zero remains zero.

[Windows installer](https://github.com/xHenryxx/Veylpack/releases/download/v3.3.0/Veylpack_Setup.exe) · [Standalone launcher](https://github.com/xHenryxx/Veylpack/releases/download/v3.3.0/Veylpack.exe) · [Source archive](https://github.com/xHenryxx/Veylpack/releases/download/v3.3.0/Veylpack_Source.zip)

Independent fan project. All respective rights and source credits are listed in [THIRD_PARTY.txt](https://github.com/xHenryxx/Veylpack/blob/v3.3.0/THIRD_PARTY.txt). The Windows binaries use signed manifests and have no Authenticode certificate.

## 3.2.0

* Restored the original card lettering, attribute emblems, deck icons, banlist badges, back, watermark atlas and animated rarity materials. The installer and standalone launcher share these resources on every PC.
* Start with a precompiled 14,735-card database, 569 TCG cover images and five language packs. Regional covers and 14,907 card images including alternative artwork download in the background. Keep Veylpack open for the initial transfer of about 2.6 GB.
* Added more than 8,500 localized records across Italian, French, German and Portuguese. Corrected English Pendulum text in 283 entries per language. Cards with no available translation retain the English text.
* Signed, versioned data packs reuse unchanged files. The updater can rebuild the next Windows installer or launcher from unchanged local blocks and verified byte ranges. Existing collections remain in place.

[Windows installer](https://github.com/xHenryxx/Veylpack/releases/download/v3.2.0/Veylpack_Setup.exe) · [Standalone launcher](https://github.com/xHenryxx/Veylpack/releases/download/v3.2.0/Veylpack.exe) · [Source archive](https://github.com/xHenryxx/Veylpack/releases/download/v3.2.0/Veylpack_Source.zip)

Independent fan project. All respective rights and source credits are listed in [THIRD_PARTY.txt](https://github.com/xHenryxx/Veylpack/blob/v3.2.0/THIRD_PARTY.txt). The Windows binaries use signed manifests and have no Authenticode certificate.

## 3.1.0

* Restored animated foils on migrated Windows profiles. Added bundled open fonts, card emblems, interface icons and original watermark patterns.
* Deck copies turn gray individually. Show rarity and Sort by rarity remember their settings.
* Open eligible TCG, OCG and Master Duel products using their own print pools. Products awaiting a cover stay in the database. Secret Packs include four featured draws.
* Added localized startup messages, revised settings, immediate card translation on demand and a signed incremental delivery channel.
* Run the installer once to move from 3.0. Future verified upgrades install on exit. Card images and translations remain available from the original providers.

## 3.0.0

* Unified the standard and Fast builds into one desktop runtime with persistent Speed and Performance profiles.
* Added staged Windows upgrades, a per-user installer and an optional keep-data uninstall.
* Added detection of previous profiles, guarded runtime retirement, translated-image pruning and disk allocation reporting.
* Moved catalog and media acquisition outside the binary. Improved ID reconciliation, alternative print handling, partial checklist coverage, cover caching and rate labeling.
* Added surface films for parallel, terminal, mosaic, star, shattered, platinum and special finishes. Introduced bounded preview textures, cached gallery indexes and isolated INFO rendering.
* Added a voluntary Ko-fi link and original defaults for a clean install.
* Licensed original source under GPL-3.0-only.
