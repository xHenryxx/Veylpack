# Veylpack

A free, multilingual Windows desktop app for exploring Yu-Gi-Oh! releases, opening simulated packs and building decks. Browse regional checklists, inspect layered foil effects in the Rarity Gallery, rotate a print, or import a saved deck.

**Independent fan project. Veylpack is unaffiliated with Konami.** All third-party names and media belong to their respective owners.

## Windows x64

Run **Veylpack_Setup.exe** for a per-user installation with a Desktop shortcut. **Veylpack.exe** is the portable launcher. It extracts the same application once to `%LOCALAPPDATA%\Veylpack\app`. Both versions share one profile on the current PC. Close Veylpack before upgrading.

[Download the Windows installer](https://github.com/xHenryxx/Veylpack/releases/latest/download/Veylpack_Setup.exe) or [browse releases](https://github.com/xHenryxx/Veylpack/releases). See our [Code signing policy](#code-signing-policy) for the status of SignPath Foundation enrollment. The standalone launcher shares its runtime and user profile with the installer.

The Windows installer and launcher include the same original Veylpack graphics, precompiled English catalog, TCG cover starter, and five language modules. No font installation or additional kit is required. Leave the app open during the first online session to cache regional packaging and card illustrations (about 2.6 GB). Completed packs are retained when a transfer is interrupted. Visible cards have priority. After the transfer the catalog and opening simulator work offline.

Select TCG, OCG or MD above the product list. Only products with available packaging images appear in PACKS. Checklists without covers remain searchable in the Rarity Gallery. [How simulated draws work](docs/PULL_RATES.md).

Right-click a card in the collection, the large preview, Main Deck or Extra Deck to inspect it. Drag the print to see the back. Release to reset the angle, then press Esc or click outside to close. The preview shows ? for unknown combat values and 0 for zero.

Each copy added to the main or extra deck becomes gray in the pool. Rarity display, sort, language and performance preferences survive restarts. Switch between English, Italian, French, German and Portuguese in Settings. Cards in view have priority. Veylpack prepares the rest of the selected language in the background using the same artwork. Completed prints stay on disk across restarts and language switches. You can check image preparation in Settings. Leave free space for the prepared images. Background preparation pauses if less than 1 GiB remains. A card without a matching translation uses its English text until verified text becomes available.

Updates are checked against the public stable release. A verified upgrade installs after normal exit and restarts the app. A failed launch restores the previous runtime. The first upgrade from 3.0 requires running the new installer. Windows may show an unknown publisher warning because there is no Authenticode certificate. See [release verification and backup instructions](RELEASE.md).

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

The two executables and source archive appear in `distribution`. For local development run `npm.cmd run build:react` then `npm.cmd run electron`. Set the environment variable `YGO_PROFILE` to an empty absolute directory to test independently of a real collection. The packaged runtime includes Electron, React and the native image library. Building uses electron-builder and NSIS. The source archive uses an explicit inclusion list and validates decompression. The first build fetches the signed content index, graphics and starter archives from the GitHub release URLs in `desktop/content.json` and checks their digests. Subsequent builds reuse matching bytes in `build-cache`. Windows PE metadata can vary between builds.

## Implementation and contributions

The Electron main process owns profiles, IPC, catalog updates and the image protocol. The React interface uses Vite. WebGL 2 runs in a shared offscreen worker with a CPU fallback. Derived maps are bounded in IndexedDB. Node workers and sharp generate localized faces. The Windows storage helper reports logical lengths and allocation while skipping reparse points and duplicate hard links.

Add regression tests for catalog aliases, slot probabilities and cache transitions. Keep original graphics and code separate from downloaded data. See [release notes](RELEASE.md), [changelog](CHANGELOG.md) and [acknowledgements](THIRD_PARTY.txt).

## Code signing policy

Windows releases currently use signed Ed25519 manifests. Authenticode integration depends on Foundation approval. The planned attribution once active is “Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/)”. The maintainer [xHenryxx](https://github.com/xHenryxx) is the author, reviewer of external changes and signing approver. Production requests require manual approval. See the [privacy policy](#privacy).

## Privacy

Your collection, session, settings and decks stay on this computer. Veylpack has no analytics or account registration. On startup it checks [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) for release and catalog updates. Downloads can request byte ranges for visible prints. Banlist checks use [Konami](https://www.konami.com/games/us/en/pages/privacy) and [YGOPRODeck](https://ygoprodeck.com/). Requests expose ordinary network metadata, including IP addresses and the requested resource, to the service receiving them. Catalog and artwork retrieval may also contact [Yugipedia](https://yugipedia.com/) and YGOPRODeck. The optional support link opens [Ko-fi](https://ko-fi.com/privacy) in your browser.

## License and support

Original Veylpack code is licensed under [GPL-3.0-only](LICENSE). Distributing a modified build carries the corresponding source obligations of GPLv3. Provide the matching complete source alongside binaries. Third-party components retain their own licenses. The source archive, application artwork and catalog archives are separate downloads. The installer includes the original prepared graphics and typography. Artwork, card data, product packaging, game marks and font designs remain subject to the rights of their respective owners. See [credits and sources](THIRD_PARTY.txt).

[Buy me a coffee](https://ko-fi.com/xhenryx) if you would like to support development. Every feature is free.
