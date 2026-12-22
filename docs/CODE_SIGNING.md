# Code signing policy

**4.1.1 development builds are unsigned. Production publishing is disabled.** The current stable release remains available. The project is awaiting confirmation of eligibility, component coverage, voluntary donations and the terms of integration for [Certum Open Source Code Signing in the Cloud](https://shop.certum.eu/open-source-code-signing-on-simplysign.html). No certificate or unattended signing capability is assumed.

[xHenryx](https://github.com/xHenryxx) reviews changes and authorizes releases. GitHub Actions builds and tests unsigned inputs. Only the operator's Windows machine performs signing. Veylpack continues to use its existing Ed25519 public key for release, package and catalog manifests. Clients verify the signed manifest and check the size and SHA-256 of each payload before applying it.

## Activation after issuance

1. Obtain confirmation that the application, storage helper, update helper, uninstaller, standalone launcher and setup executable are covered. If any component is excluded, keep the production gate closed. Check the issued publisher and Windows file metadata against the provider's instructions.
2. Install [SimplySign Desktop](https://support.certum.eu/en/installation-of-the-simplysign-application/), Windows SDK Signing Tools, PowerShell 7.4 or newer and a current 7-Zip with `7z.exe` on PATH. Authenticate in SimplySign Desktop. The Windows provider must expose the issued code signing certificate in the current user's Personal store. Use `Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert` to inspect its identity.
3. Set the non-secret environment variables `CERTUM_SUBJECT` (exact subject) and `CERTUM_THUMBPRINT` (40 hex characters). Only after confirmation and issuance set `CERTUM_COMPONENTS_APPROVED` and `CERTUM_ENABLED` to the literal value `true`. Set the same four non-secret repository variables for independent verification in the publish workflow. Leave them absent while pending. Recheck them at renewal.
4. Keep credentials, secrets, session tokens, PINs, OTPs, certificate exports and private keys out of the checkout, CI and logs. Respond to authorization prompts only through the provider's own software. The Ed25519 key remains protected separately on the release machine.

## Operator procedure

Use a clean checkout of the exact reviewed and CI-tested commit. Rebuild unsigned inputs locally with certificate autodiscovery disabled. The candidate flag must be unset. The operator checks the source, dependencies and output before invoking the interactive signing step.

```powershell
$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'
npm ci
npm --prefix frontend ci
npm test
npm run source
npm run dist
node scripts/packages.cjs
pwsh -NoProfile -File scripts/simplysign.ps1
pwsh -NoProfile -File scripts/verify-signed-build.ps1 distribution
```

Stop at any error. The script selects a Microsoft-signed SDK tool or accepts its explicit path with `-SignTool`. As described in the [Certum SignTool guide](https://www.files.certum.eu/documents/manual_pl/Podpisywanie_narzedziem_signtool_i_jarsign_Code_Signing_w_chmurze.pdf#page=12) and [Microsoft's reference](https://learn.microsoft.com/en-us/windows/win32/seccrypto/signtool), `/sha1` selects the certificate by thumbprint. `/fd SHA256` sets the file digest and `/tr http://time.certum.pl/ /td SHA256` requests an RFC 3161 timestamp. Confirm the timestamp endpoint with Certum when activating.

The script signs the application, both helpers and the uninstaller first. It verifies those four files, rebuilds both NSIS packages with a fresh runtime identity and signs both outer executables. The validator checks Windows trust, the exact subject and thumbprint, product name and version, the CMS signature, timestamp signature and the SHA-256 imprint of the Authenticode signature. It extracts the signed packages independently and compares the embedded application, helpers and app archive byte for byte. It also checks the installer's embedded uninstaller.

Run the complete [release checks](../RELEASE.md) on the final signed files. Only then prepare the Ed25519 manifests. The local preparation and draft commands and the GitHub publish workflow reject unsigned builds. A failed signing run requires fresh unsigned inputs. Do not upload a partially signed set. If compromise is suspected, disable publishing, contact the provider to revoke the certificate, investigate affected builds and renew the pinned identity before resuming.
