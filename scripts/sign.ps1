param([ValidateSet("Init","Sign")] [string] $Mode="Sign",[string] $File)
$ErrorActionPreference="Stop"
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$base=Join-Path $env:LOCALAPPDATA "VeylpackRelease"
$path=Join-Path $base "release.dpapi"
$pub="desktop/release.pub"
Add-Type -AssemblyName System.Security
if ($Mode -eq "Init") {
 if ((Test-Path -LiteralPath $path) -or (Test-Path -LiteralPath $pub)) {throw 'Key already exists. Refusing rotation.'}
 New-Item -ItemType Directory -Force -Path $base | Out-Null
 $raw=node -e "const k=require('node:crypto').generateKeyPairSync('ed25519');require('node:fs').writeFileSync('desktop/release.pub',k.publicKey.export({type:'spki',format:'pem'}),{flag:'wx'});process.stdout.write(k.privateKey.export({type:'pkcs8',format:'der'}).toString('base64'));"
 if($LASTEXITCODE -ne 0){throw 'Key generation failed'}
 $encrypted=[System.Security.Cryptography.ProtectedData]::Protect([Convert]::FromBase64String($raw),$null,'CurrentUser')
 [IO.File]::WriteAllBytes($path,$encrypted)
} else {
 $raw=[System.Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path),$null,'CurrentUser')
 [Convert]::ToBase64String($raw) | node scripts/sign.cjs $File
 if ($LASTEXITCODE -ne 0) {throw 'Signature failed'}
}
