# Veylpack user and developer guide

A free, multilingual Windows desktop app for exploring Yu-Gi-Oh! releases, opening simulated packs and building decks. Browse regional checklists, inspect layered foil effects in the Rarity Gallery, rotate a print, or import a saved deck.

**Independent fan project. Veylpack is unaffiliated with Konami.** All third-party names and media belong to their respective owners.

## Windows x64

For the 4.2 candidate, use the separate **Veylpack Preview** shortcut. The following download and installation paths apply to stable releases.

Run **Veylpack_Setup.exe** for a per-user installation with a Desktop shortcut. **Veylpack.exe** is the portable launcher. It extracts the same application once to `%LOCALAPPDATA%\Veylpack\app`. Both versions share one profile on the current PC. Close Veylpack before upgrading.

[Download the Windows installer](https://github.com/xHenryxx/Veylpack/releases/latest/download/Veylpack_Setup.exe) or [browse releases](https://github.com/xHenryxx/Veylpack/releases). See our [Code signing policy](CODE_SIGNING.md) for the status of Certum signing. The standalone launcher shares its runtime and user profile with the installer.

Both include the original graphics and typography, the interface in five languages and a signed catalog index. No extra fonts or personal kit are required. Leave the app online for the first transfer. In 4.1, precompiled English prints and product resources total about 5.76 GB, including the shared artwork. Allow extra space for the application, the update baseline and the catalog. A visible card can load before its archive finishes. Transfers resume after interruption. Once downloaded, cards, pack simulation, language packs and the deck editor work offline.

Select TCG, OCG or MD above the product list. The 4.2 preview also shows products with a playable checklist and missing cover art. Choose Open to start. Speed cycles through 1×, 2× and 4×. Skip takes you to the actual results. Use the arrows to browse or select a card to inspect it. [Opening controls and preview installation](OPENING.md). [How simulated draws work](PULL_RATES.md).

Right-click a card in the collection, the large preview, Main Deck or Extra Deck to inspect it. Drag the print to see the back. Release to reset the angle, then press Esc or click outside to close. The preview shows ? for unknown combat values and 0 for zero.

Each copy added to the main or extra deck becomes gray in the pool. Rarity display, sort, language and performance preferences survive restarts. In Settings, a check means a complete local language, the arrow offers a download and the highlight shows the active language. Confirm the size before installing Italian (2.44 GB), French (2.46 GB), German (2.51 GB) or Portuguese (2.36 GB). Each pack shares English artwork. Missing translations fall back to English. A 3.x upgrade needs a one-time transfer of the new print format, including the previously selected language. Only installed languages receive later content updates.

In the Rarity Gallery, use a rarity’s info button, then the info button beside any product to inspect its checklist. Closing it returns to the same search and scroll position. In Settings, FPS shows measured interface frames and ✧ shows the median number of frames presented per animated card each second. See [measurements and instructions for the local benchmark](PERFORMANCE.md).

Starting with 4.1.1, the loading screen checks for a signed update before opening the main window. The percentage counts verified local blocks and newly received bytes toward the complete executable. Veylpack checks the final digest before installation and starts the new version automatically. When the check is unavailable the installed library still opens offline. If preparation fails after an update has been identified, choose Retry, Open current version or Quit. A failed launch restores the previous runtime. Clients running 4.1.0 still use their original update-on-exit flow to reach 4.1.1. The first upgrade from 3.0 requires running the new installer. Windows may show an unknown publisher warning because there is no Authenticode certificate. See [release verification and backup instructions](../RELEASE.md).

The profile is in `%LOCALAPPDATA%\Veylpack\profile`. A detected legacy YGOPRODeck Drafter profile is moved on the same drive when a new profile does not already exist. Two existing profiles are kept separate to avoid overwriting data. Migration may take longer on the first launch. The uninstaller offers to keep local data by default. A portable launcher kept elsewhere must be removed separately.

## Keyboard and controls

Start typing in PACKS, DECK, Gallery or a checklist to search. Ctrl+F selects the current search. A nested window takes priority. Text in SAVE and IMPORT stays in its own field. Tab moves between text fields in the current form. Press Esc to step back. The two sliders adjust the size of controls and content independently.

Speed uses smaller thumbnail buffers, a shorter preload window and fewer in-flight frames. Performance retains more nearby textures. Expanded prints and the original source images are shared. If Windows has a graphics preference for the executable, restart Veylpack after changing it. The [local benchmark](PERFORMANCE.md) reports which renderer actually drew the cards.

## Build from a clean checkout

Use Windows 10/11 x64 with Node 22.16 and npm 10, the Windows .NET Framework 4.x compiler and internet access. Extract to a writable folder with a short path. In PowerShell run

```powershell
npm.cmd ci
npm.cmd --prefix frontend ci
npm.cmd test
npm.cmd run dist
npm.cmd run source
```

The two executables and source archive appear in `distribution`. For local development run `npm.cmd run build:react` then `npm.cmd run electron`. Set the environment variable `YGO_PROFILE` to an empty absolute directory to test independently of a real collection. The packaged runtime includes Electron, React and the native image library. Building uses electron-builder and NSIS. The source archive uses an explicit inclusion list and validates decompression. The first build fetches the signed content index, graphics and starter archives from the GitHub release URLs in `desktop/content.json` and checks their digests. Subsequent builds reuse matching bytes in `build-cache`. Windows PE metadata can vary between builds.

## Implementation and contributions

The Electron main process owns profiles, IPC, catalog updates and the image protocol. The React interface uses Vite. WebGL 2 runs in a shared offscreen worker with a CPU fallback. Bounded CPU and GPU caches retain recently used prints. Node workers and sharp generate card faces and material maps on the maintainer’s machine. Clients read verified records directly from the archives. The Windows storage helper reports logical lengths and allocation while skipping reparse points and duplicate hard links.

Add regression tests for catalog aliases, slot probabilities and cache transitions. Keep original graphics and code separate from downloaded data. See [release notes](../RELEASE.md), [changelog](../CHANGELOG.md) and [acknowledgements](../THIRD_PARTY.txt).
