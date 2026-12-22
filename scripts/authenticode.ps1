param(
 [Parameter(Mandatory)][ValidateSet("inner","runtime","uninstaller","outer")][string] $Stage,
 [Parameter(Mandatory)][string] $Directory
)
$ErrorActionPreference = 'Stop'
if (!$env:CERTUM_SUBJECT -or $env:CERTUM_THUMBPRINT -notmatch '^[A-Fa-f0-9]{40}$') {throw 'Expected certificate subject and thumbprint are required'}
$runtime = @('Veylpack.exe','resources/Storage.exe','resources/Update.exe')
$files = switch ($Stage) {
 'inner' { $runtime + 'Uninstall.exe' }
 'runtime' { $runtime }
 'uninstaller' { 'Uninstall.exe' }
 'outer' { 'Veylpack.exe','Veylpack_Setup.exe' }
}
$version = (Get-Content -Raw -LiteralPath 'package.json' | ConvertFrom-Json).version
$sha256 = '2.16.840.1.101.3.4.2.1'
Add-Type -AssemblyName System.Security.Cryptography.Pkcs
Add-Type -AssemblyName System.Formats.Asn1
foreach ($file in $files) {
 $path = (Resolve-Path -LiteralPath (Join-Path $Directory $file)).Path
 $signature = Get-AuthenticodeSignature -LiteralPath $path
 if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -cne $env:CERTUM_SUBJECT -or $signature.SignerCertificate.Thumbprint -ne $env:CERTUM_THUMBPRINT -or !$signature.TimeStamperCertificate) {throw "Invalid publisher or timestamp for $file"}
 $info = (Get-Item -LiteralPath $path).VersionInfo
 if ($info.ProductName -cne 'Veylpack' -or $info.ProductVersion -notin @($version, "$version.0")) {throw "Invalid product metadata for $file"}
 # WIN_CERTIFICATE lives at the security directory's file offset (not RVA).
 $bytes = [IO.File]::ReadAllBytes($path)
 $optional = [BitConverter]::ToInt32($bytes,60) + 24
 $offset = if ([BitConverter]::ToUInt16($bytes,$optional) -eq 0x20b) {144} else {128}
 $address = [BitConverter]::ToInt32($bytes,$optional+$offset)
 $size = [BitConverter]::ToInt32($bytes,$address)
 if ($address -le 0 -or $size -le 8 -or ($address+$size) -gt $bytes.Length) {throw "Invalid security directory for $file"}
 $cms = [System.Security.Cryptography.Pkcs.SignedCms]::new()
 $cms.Decode([byte[]]$bytes[($address+8)..($address+$size-1)])
 if ($cms.SignerInfos.Count -ne 1) {throw "Unexpected signer count for $file"}
 $cms.CheckSignature($true)
 $signer = $cms.SignerInfos[0]
 if ($signer.DigestAlgorithm.Value -ne $sha256 -or $signer.Certificate.Thumbprint -ne $signature.SignerCertificate.Thumbprint) {throw "Expected SHA-256 for $file"}
 $tokens = @($signer.UnsignedAttributes | Where-Object { $_.Oid.Value -in @('1.3.6.1.4.1.311.3.3.1','1.2.840.113549.1.9.16.2.14') })
 if ($tokens.Count -ne 1 -or $tokens[0].Values.Count -ne 1) {throw "Expected RFC 3161 for $file"}
 $stamp = [System.Security.Cryptography.Pkcs.SignedCms]::new()
 $stamp.Decode($tokens[0].Values[0].RawData)
 $stamp.CheckSignature($true)
 if ($stamp.ContentInfo.ContentType.Value -ne '1.2.840.113549.1.9.16.1.4') {throw "Missing TSTInfo for $file"}
 $reader = [System.Formats.Asn1.AsnReader]::new([ReadOnlyMemory[byte]]::new($stamp.ContentInfo.Content),[System.Formats.Asn1.AsnEncodingRules]::DER).ReadSequence()
 $null = $reader.ReadInteger()
 $null = $reader.ReadObjectIdentifier()
 $imprint = $reader.ReadSequence()
 if ($imprint.ReadSequence().ReadObjectIdentifier() -ne $sha256) {throw "Expected a SHA-256 timestamp for $file"}
 $computed = [System.Security.Cryptography.SHA256]::HashData($signer.GetSignature())
 if ([Convert]::ToHexString($computed) -ne [Convert]::ToHexString($imprint.ReadOctetString())) {throw "Wrong timestamp binding for $file"}
 Write-Host "Verified $file with Authenticode and an RFC 3161 timestamp"
}
