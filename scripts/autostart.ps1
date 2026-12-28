# Starts the recorder at sign-in, without a window. Run it in your own terminal:
#   powershell -ExecutionPolicy Bypass -File scripts\autostart.ps1          adds the shortcut
#   powershell -ExecutionPolicy Bypass -File scripts\autostart.ps1 -Remove  removes it
param(
    [switch]$Remove,
    [string]$Folder = [Environment]::GetFolderPath('Startup')
)
$ErrorActionPreference = 'Stop'

$path = Join-Path $Folder 'lol-recorder.lnk'
if ($Remove) {
    if (Test-Path $path) { Remove-Item $path }
    Write-Output "Removed $path"
    exit
}

$project = Split-Path $PSScriptRoot
$node = (Get-Command node).Source
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\conhost.exe'
$shortcut.Arguments = "--headless `"$node`" `"$project\src\main.ts`""
$shortcut.WorkingDirectory = $project
$shortcut.Description = 'Records League of Legends games'
$shortcut.Save()
Write-Output "Added $path"
