# Builds the zip of a release into the folder "release". Run "npm install" first:
#   powershell -ExecutionPolicy Bypass -File scripts\build-release.ps1
# Nothing is compiled. "LoL recorder.exe" is electron.exe under another name, byte for byte, because Smart App Control
# judges a program by its content: a changed icon or version text would make it an unknown program, which is blocked.
$ErrorActionPreference = 'Stop'

$project = Split-Path $PSScriptRoot
$version = (Get-Content "$project\package.json" -Raw | ConvertFrom-Json).version
$release = "$project\release"
$folder = "$release\LoL recorder"
$zip = "$release\LoL-recorder-$version-windows-x64.zip"

if (Test-Path $release) { Remove-Item $release -Recurse -Force }
New-Item -ItemType Directory $release | Out-Null
Copy-Item "$project\node_modules\electron\dist" $folder -Recurse
Rename-Item "$folder\electron.exe" 'LoL recorder.exe'
Remove-Item "$folder\resources\default_app.asar"

# Only what is named here gets in, so config.json with its key and password stays out.
$app = New-Item -ItemType Directory "$folder\resources\app"
foreach ($name in 'src', 'web', 'package.json', 'LICENSE') { Copy-Item "$project\$name" $app -Recurse }

& "$env:SystemRoot\System32\tar.exe" -a -c -f $zip -C $release 'LoL recorder'
if ($LASTEXITCODE -ne 0) { throw "tar ended with code $LASTEXITCODE" }
Write-Output "Built $zip"
