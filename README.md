<p align="center">
  <img src="docs/banner.svg" width="100%" alt="Veylpack — Packs, rarities and decks">
</p>

<p align="center"><strong>Open simulated Yu-Gi-Oh! packs, explore animated foils and build a deck from your pulls.</strong></p>

<p align="center">
  <a href="https://github.com/xHenryxx/Veylpack/releases/latest/download/Veylpack_Setup.exe"><img src="docs/download.svg" width="455" alt="DOWNLOAD VEYLPACK FOR WINDOWS"></a><br>
  <sub>Windows 10 and 11 · 64-bit · Free · No account required</sub>
</p>

<p align="center"><a href="#get-started">Get started</a> · <a href="https://github.com/xHenryxx/Veylpack/releases/latest">What's new</a> · <a href="https://ko-fi.com/xhenryx">Support Veylpack ♡</a></p>

![The Rarity Gallery with foil effects, rarity filters and pull chances](docs/gallery.jpg)

## 4.1.1 preview

The download above still points to the stable release. The development build handles updates on the loading screen before opening a collection. In PACKS, moving over a print tilts its large preview. DECK keeps hover badges visible over the toolbar while stationary and uses italics for Normal Monster flavour text. [See the changelog](CHANGELOG.md).

## Get started

1. **Download** with the button above. Open **Veylpack_Setup.exe** and launch Veylpack from the desktop shortcut. Windows may show an [unknown publisher](#code-signing-policy).
2. **Stay online the first time.** The English library and shared artwork need about 5.76 GB. You can start browsing while the rest downloads. Interrupted transfers resume.
3. **Choose a language** in Settings. English, Italian, French, German and Portuguese are available. Each additional language downloads only when you choose it.

Once the downloads finish, you can open packs, inspect cards and build decks offline.

## From packs to a deck

| Pick a release | Build your deck |
|:---:|:---:|
| [![Product browser](docs/packs.jpg)](docs/packs.jpg) | [![Card collection and deck editor](docs/deck.jpg)](docs/deck.jpg) |
| Browse TCG, OCG and Master Duel. Click **ⓘ** to see the checklist and [pull chances](docs/PULL_RATES.md). | Click or drag cards into Main or Extra Deck. Import an existing deck or save your own. |

**Inspect a card.** Right-click a card in DECK, or click a card in the Gallery. Drag to turn it over. Release to reset the angle.

**Find a print.** Start typing to search the current screen. Ctrl+F selects the search box in the top window. Esc takes you back.

## Support the project

Veylpack is an independent fan project by [xHenryx](https://github.com/xHenryxx). Every feature is free. If you enjoy the app, [buy me a coffee on Ko-fi](https://ko-fi.com/xhenryx).

[User and build guide](docs/GUIDE.md) · [Performance tests](docs/PERFORMANCE.md) · [Release process](RELEASE.md) · [Changelog](CHANGELOG.md)

## Code signing policy

Certum SimplySign integration is staged and disabled pending approval and certificate issuance. The 4.1.1 candidate is unsigned and has not been published. The app checks Ed25519 signatures on releases and catalog updates. [xHenryx](https://github.com/xHenryxx) maintains the project, reviews contributions and approves production builds. See the [signing procedure](docs/CODE_SIGNING.md) and [privacy policy](#privacy).

## Privacy

Your collection, session, settings and decks stay on this computer. Veylpack has no analytics or account registration. On startup it checks [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) for release and catalog updates. Downloads can request byte ranges for visible prints. Banlist checks use [Konami](https://www.konami.com/games/us/en/pages/privacy) and [YGOPRODeck](https://ygoprodeck.com/). Requests expose ordinary network metadata, including IP addresses and the requested resource, to the service receiving them. The optional support link opens [Ko-fi](https://ko-fi.com/privacy) in your browser. The opt-in benchmark writes a local JSON report to Downloads with hardware and timing information. It is never uploaded by the app.

## Credits and license

The original code is [GPL-3.0-only](LICENSE). Distributing a modified build carries the corresponding source obligations of GPLv3. Veylpack is unaffiliated with KONAMI. Yu-Gi-Oh! artwork, trademarks, packaging, card data and third-party components remain subject to their respective rights and licenses. See [credits and sources](THIRD_PARTY.txt) and the [YGOJSON license](YGOJSON-LICENSE.txt).
