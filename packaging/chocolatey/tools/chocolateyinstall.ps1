$ErrorActionPreference = 'Stop'

$packageName   = 'game-presence-emulator'
$version       = $env:chocolateyPackageVersion
$url64         = "https://github.com/Sudarshan7a/real-discord-presence/releases/download/v$version/Game.Presence.Launcher.Setup.$version.exe"
$checksum64    = 'REPLACE_WITH_SHA256_FROM_RELEASE_SHA256SUMS_TXT'

$packageArgs = @{
  packageName    = $packageName
  fileType       = 'exe'
  url64bit       = $url64
  checksum64     = $checksum64
  checksumType64 = 'sha256'
  silentArgs     = '/S'
  validExitCodes = @(0)
}

Install-ChocolateyPackage @packageArgs
