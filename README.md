# Veylpack

A free, multilingual Windows desktop app for exploring Yu-Gi-Oh! releases, opening simulated packs and building decks. Browse regional checklists, inspect layered foil effects in the Rarity Gallery, rotate a print, or import a saved deck.

**Independent fan project. Veylpack is unaffiliated with Konami.** All third-party names and media belong to their respective owners.

## Windows x64

Run **Veylpack_Setup.exe** for a per-user installation with a Desktop shortcut. **Veylpack.exe** is the portable launcher. It extracts the same application once to `%LOCALAPPDATA%\Veylpack\app`. Both versions share one profile on the current PC. Close Veylpack before upgrading.

The first run needs internet access to obtain the catalog. Cards are stored locally at full resolution as they download. Leave the app open to complete the offline library. Downloaded cards and saved sessions remain usable offline. Product art is cached on demand. An unavailable image or a partial checklist may still need a later online refresh. Choose the desired language and operating mode in Settings. Speed reduces the thumbnail texture budget and rendering concurrency. Performance keeps more textures resident. Both retain full detail in the viewer.

* **PACKS** supports TCG, OCG and Master Duel filters. Products marked INFO have checklists only. A fraction shows how many source prints were matched. Unresolved dates, identities and rarities may leave gaps.
* **Rarity Gallery** groups equivalent names. SIM means simulated. EST indicates an estimate. KONAMI is reserved for identified official slot rules. MD figures cover one separately purchased pack and its relevant slots. They exclude bundles and guarantees across multiple packs. MD rarity grades do not identify a surface finish. On cards with multiple illustrations, the viewer can browse the artwork library. This does not change a saved print or establish a set association.
* **DECK** supports search, import, editing and saving. Back up your profile with the app closed. Externally saved decks stay in their chosen folder.

The profile is in `%LOCALAPPDATA%\Veylpack\profile`. A detected legacy YGOPRODeck Drafter profile is moved on the same drive when a new profile does not already exist. Two existing profiles are kept separate to avoid overwriting data. Migration may take longer on the first launch. The uninstaller offers to keep local data by default. A portable launcher kept elsewhere must be removed separately.

## Build from a clean checkout

Use Windows 10/11 x64 with Node 22.16 and npm 10, the Windows .NET Framework 4.x compiler and internet access. Extract to a writable folder with a short path. In PowerShell run

```powershell
npm.cmd ci
npm.cmd --prefix frontend ci
npm.cmd test
npm.cmd run dist
npm.cmd run source
```

The two executables and source archive appear in `distribution`. For local development run `npm.cmd run build:react` then `npm.cmd run electron`. Set the environment variable `YGO_PROFILE` to an empty absolute directory to test independently of a real collection. The packaged runtime includes Electron, React and the native image library. Building uses electron-builder and NSIS. The source archive uses an explicit inclusion list and validates decompression. Compiling it requires no private data, existing build or artwork cache. Windows PE metadata can vary between builds.

## Implementation and contributions

The Electron main process owns profiles, IPC, catalog updates and the image protocol. The React interface uses Vite. WebGL 2 runs in a shared offscreen worker with a CPU fallback. Derived maps are bounded in IndexedDB. Node workers and sharp generate localized faces. The Windows storage helper reports logical lengths and allocation while skipping reparse points and duplicate hard links.

Add regression tests for catalog aliases, slot probabilities and cache transitions. Keep original graphics and code separate from downloaded data. See [release notes](RELEASE.md), [changelog](CHANGELOG.md) and [acknowledgements](THIRD_PARTY.txt).

## License and support

Original Veylpack code is licensed under [GPL-3.0-only](LICENSE). Distributing a modified build carries the corresponding source obligations of GPLv3. Provide the matching complete source alongside binaries. Third-party components retain their own licenses. The public package excludes downloaded catalogs, card or product scans, third-party card backs, trademark watermarks and proprietary fonts. Migrated local artwork may differ from the original neutral artwork and system typography used on fresh installs.

[Buy me a coffee](https://ko-fi.com/xhenryx) if you would like to support development. Every feature is free.
