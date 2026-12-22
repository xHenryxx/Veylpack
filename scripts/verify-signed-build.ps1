#requires -Version 7.4
param([Parameter(Mandatory)][string] $Directory)
$ErrorActionPreference = 'Stop'
if ($env:CERTUM_ENABLED -cne 'true' -or $env:CERTUM_COMPONENTS_APPROVED -cne 'true') {
 throw 'Signing is disabled or not all components are approved'
}
$dir = (Resolve-Path -LiteralPath $Directory).Path
& "$PSScriptRoot/authenticode.ps1" outer $dir
$seven = (Get-Command 7z.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
# Only extract after verifying the two signed wrappers. Never execute them.
$temp = [IO.Directory]::CreateTempSubdirectory('VeylpackVerify-').FullName
try {
 $hashes = @{}
 foreach ($name in 'Veylpack_Setup.exe','Veylpack.exe') {
  $target = Join-Path $temp $name
  & $seven x -y -bd -bso0 "-o$target" (Join-Path $dir $name)
  if ($LASTEXITCODE) {throw "Cannot inspect $name"}
  if ($name -eq 'Veylpack_Setup.exe') {& "$PSScriptRoot/authenticode.ps1" uninstaller $target}
  $runtime = Join-Path $target '.staging'
  & "$PSScriptRoot/authenticode.ps1" runtime $runtime
  foreach ($file in 'Veylpack.exe','resources/Storage.exe','resources/Update.exe','resources/app.asar') {
   $hash = (Get-FileHash -LiteralPath (Join-Path $runtime $file) -Algorithm SHA256).Hash
   if ($hashes.ContainsKey($file) -and $hashes[$file] -cne $hash) {throw "Different runtime files in the two packages: $file"}
   $hashes[$file] = $hash
  }
 }
} finally {
 $resolved = (Resolve-Path -LiteralPath $temp).Path
 if ($resolved -eq $temp -and (Split-Path $resolved -Parent) -eq [IO.Path]::TrimEndingDirectorySeparator([IO.Path]::GetTempPath()) -and (Split-Path $resolved -Leaf) -like 'VeylpackVerify-*') {
  Remove-Item -LiteralPath $resolved -Recurse -Force
 }
}
