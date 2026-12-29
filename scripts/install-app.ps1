# Adds "LoL recorder" to the Start menu. It starts the recorder and opens its window. Run it in your own terminal:
#   powershell -ExecutionPolicy Bypass -File scripts\install-app.ps1          adds it
#   powershell -ExecutionPolicy Bypass -File scripts\install-app.ps1 -Remove  removes it
param(
    [switch]$Remove,
    [string]$Folder = [Environment]::GetFolderPath('Programs')
)
$ErrorActionPreference = 'Stop'

$path = Join-Path $Folder 'LoL recorder.lnk'
if ($Remove) {
    if (Test-Path $path) { Remove-Item $path }
    Write-Output "Removed $path"
    exit
}

$project = Split-Path $PSScriptRoot
$node = (Get-Command node).Source
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\conhost.exe'
$shortcut.Arguments = "--headless `"$node`" `"$project\src\main.ts`" --window"
$shortcut.WorkingDirectory = $project
$shortcut.IconLocation = "$project\web\icon.ico"
$shortcut.Description = 'Records League of Legends games'
$shortcut.Save()
Write-Output "Added $path"
