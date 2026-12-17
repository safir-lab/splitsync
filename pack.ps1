$ErrorActionPreference = "Stop"

$root = $PSScriptRoot
$manifestPath = Join-Path $root "manifest.json"
$manifest = Get-Content -Path $manifestPath -Raw | ConvertFrom-Json
if ([string]::IsNullOrWhiteSpace($manifest.version)) {
  throw "Could not read 'version' from $manifestPath"
}
$version = $manifest.version

$distDir = Join-Path $root "dist"
$zipPath = Join-Path $root "splitsync-chrome-plugin-$version.zip"

$requiredItems = @(
  "manifest.json",
  "config.json",
  "background.js",
  "_locales",
  "content",
  "icons",
  "popup",
  "rules",
  "shared",
  "splitview"
)

if (Test-Path $distDir) {
  Remove-Item -Recurse -Force $distDir
}
if (Test-Path $zipPath) {
  Remove-Item -Force $zipPath
}

New-Item -ItemType Directory -Path $distDir | Out-Null

foreach ($item in $requiredItems) {
  $src = Join-Path $root $item
  $dest = Join-Path $distDir $item
  Copy-Item -Path $src -Destination $dest -Recurse
}

Compress-Archive -Path (Join-Path $distDir "*") -DestinationPath $zipPath

Write-Host "Clean extension directory created at: $distDir" -ForegroundColor Green
Write-Host "Chrome Web Store ZIP created at:      $zipPath" -ForegroundColor Green
