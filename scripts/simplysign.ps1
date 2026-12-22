#requires -Version 7.4
[CmdletBinding()]
param([string] $SignTool)
$ErrorActionPreference = 'Stop'
if ($env:CERTUM_ENABLED -cne 'true' -or $env:CERTUM_COMPONENTS_APPROVED -cne 'true') {
 throw 'Signing is disabled until issuance and approval of all six components'
}
if ($env:VEYLPACK_CANDIDATE -eq '1') {throw 'Never sign an isolated test candidate'}
if (!$env:CERTUM_SUBJECT -or $env:CERTUM_THUMBPRINT -notmatch '^[A-Fa-f0-9]{40}$') {throw 'Missing signer identity'}
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$cert = Get-Item -LiteralPath "Cert:\CurrentUser\My\$env:CERTUM_THUMBPRINT"
$now = Get-Date
if ($cert.Subject -cne $env:CERTUM_SUBJECT -or !$cert.HasPrivateKey -or
    $now -lt $cert.NotBefore -or $now -gt $cert.NotAfter -or
    '1.3.6.1.5.5.7.3.3' -notin $cert.EnhancedKeyUsageList.ObjectId) {
 throw 'The selected code signing certificate is unavailable or invalid'
}
if (!$SignTool) {
 $kits = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Windows Kits\10\bin'
 $SignTool = Get-ChildItem -Path "$kits\*\x64\signtool.exe" -File |
    Sort-Object { [version]$_.Directory.Parent.Name } -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (!$SignTool) {throw 'Install Windows SDK Signing Tools'}
$toolSignature = Get-AuthenticodeSignature -LiteralPath $SignTool
if ($toolSignature.Status -ne 'Valid' -or $toolSignature.SignerCertificate.Subject -notmatch '(^|, )O=Microsoft Corporation(,|$)') {
 throw 'Expected Microsoft Windows SDK SignTool'
}
function Set-VeylpackSignature([string] $File) {
 $target = (Resolve-Path -LiteralPath $File).Path
 if ((Get-AuthenticodeSignature -LiteralPath $target).Status -ne 'NotSigned') {throw "Rebuild unsigned input for $File"}
 # /sha1 identifies the certificate in MY. Both digests are SHA-256.
 & $SignTool sign /s My /sha1 $cert.Thumbprint /fd SHA256 /tr http://time.certum.pl/ /td SHA256 $target
 if ($LASTEXITCODE) {throw "Signing failed for $File"}
 & $SignTool verify /pa /all /tw $target
 if ($LASTEXITCODE) {throw "Verification failed for $File"}
}
# The operator authenticates interactively in SimplySign Desktop.
New-Item -ItemType Directory -Force -Path out/signed-inner/resources | Out-Null
foreach ($file in 'Veylpack.exe','resources/Storage.exe','resources/Update.exe','Uninstall.exe') {
 $source = if ($file -eq 'Uninstall.exe') {'out'} else {'out/win-unpacked'}
 Copy-Item -LiteralPath "$source/$file" -Destination "out/signed-inner/$file" -Force
 Set-VeylpackSignature "out/signed-inner/$file"
}
./scripts/authenticode.ps1 inner out/signed-inner
node scripts/build-desktop.cjs --repack
if ($LASTEXITCODE) {throw 'NSIS repack failed'}
Set-VeylpackSignature 'distribution/Veylpack.exe'
Set-VeylpackSignature 'distribution/Veylpack_Setup.exe'
./scripts/verify-signed-build.ps1 distribution
