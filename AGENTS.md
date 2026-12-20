# Veylpack maintenance

The canonical project is this repository. Work only in this tree. Use a codex/ branch for changes. Preserve user profiles, collections, language packs, external decks and the last working installer. Never commit personal files, Windows profile caches, private kit parts, credentials or signing keys.

For each requested change, reproduce the issue, update tests, implement the change and run the Windows checks. Update semantic versions in both packages and lockfiles, changelog, notices and documentation. Run the steps in RELEASE.md. Deliver verified builds through xHenryxx/Veylpack. The owner authorizes normal source, CI and release operations as part of each request. Require a successful CI run, local validation and clean Windows validation before promoting a signed production release. Report what actually shipped and any remaining blockers. Keep distribution rights and the signing key under owner control.
