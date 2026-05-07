$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent (Split-Path -Parent $PSCommandPath)
$releaseDir = Join-Path $root 'release'
$appDir = Join-Path $releaseDir 'win-unpacked'
$installerWorkDir = Join-Path $releaseDir 'installer-work'
$payloadZip = Join-Path $installerWorkDir 'trpg-desk-payload.zip'
$installerExe = Join-Path $releaseDir 'TRPG-Desk-OneClick-Installer.exe'
$sedFile = Join-Path $installerWorkDir 'trpg-desk-installer.sed'
$appExe = Get-ChildItem -LiteralPath $appDir -Filter '*.exe' -File |
  Where-Object { $_.Name -notmatch '^(Uninstall|Update)\\.exe$' } |
  Select-Object -First 1 -ExpandProperty FullName

if (-not $appExe) {
  throw "Packaged app not found. Run electron-builder first: $appDir"
}

if (Test-Path -LiteralPath $installerWorkDir) {
  Remove-Item -LiteralPath $installerWorkDir -Recurse -Force
}

New-Item -ItemType Directory -Path $installerWorkDir -Force | Out-Null

Compress-Archive -Path (Join-Path $appDir '*') -DestinationPath $payloadZip -Force
Copy-Item -LiteralPath (Join-Path $root 'installer\install.cmd') -Destination $installerWorkDir -Force
Copy-Item -LiteralPath (Join-Path $root 'installer\install.ps1') -Destination $installerWorkDir -Force

$sourceDir = $installerWorkDir.TrimEnd('\')
$targetName = $installerExe

$sed = @"
[Version]
Class=IEXPRESS
SEDVersion=3

[Options]
PackagePurpose=InstallApp
ShowInstallProgramWindow=0
HideExtractAnimation=1
UseLongFileName=1
InsideCompressed=0
CAB_FixedSize=0
CAB_ResvCodeSigning=0
RebootMode=N
InstallPrompt=
DisplayLicense=
FinishMessage=
TargetName=$targetName
FriendlyName=TRPG Desk Installer
AppLaunched=install.cmd
PostInstallCmd=<None>
AdminQuietInstCmd=install.cmd
UserQuietInstCmd=install.cmd
SourceFiles=SourceFiles

[Strings]
FILE0="trpg-desk-payload.zip"
FILE1="install.cmd"
FILE2="install.ps1"

[SourceFiles]
SourceFiles0=$sourceDir

[SourceFiles0]
%FILE0%=
%FILE1%=
%FILE2%=
"@

Set-Content -LiteralPath $sedFile -Value $sed -Encoding ASCII

iexpress.exe /N /Q $sedFile

if (-not (Test-Path -LiteralPath $installerExe)) {
  throw "Installer was not created: $installerExe"
}

Write-Host "Installer created: $installerExe"
