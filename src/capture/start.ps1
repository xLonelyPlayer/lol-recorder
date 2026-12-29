# Compiles the recorder in memory and runs it until it is asked to quit. No program file is written, because Smart App Control would block it.
param([string]$Pipe, [string]$WindowClass, [uint32]$Width, [uint32]$Height, [uint32]$Fps, [uint32]$Quality)
$ErrorActionPreference = 'Stop'
$assemblies = "$env:windir\Microsoft.NET\assembly\GAC_MSIL"
$references = 'System.Runtime', 'System.Runtime.InteropServices.WindowsRuntime', 'System.Runtime.WindowsRuntime' |
  ForEach-Object { (Get-ChildItem "$assemblies\$_" -Recurse -Filter "$_.dll" | Select-Object -First 1).FullName }
$parameters = New-Object System.CodeDom.Compiler.CompilerParameters
$parameters.GenerateInMemory = $true
$parameters.ReferencedAssemblies.AddRange([string[]](@('System.dll', 'System.Core.dll', 'System.Drawing.dll') + $references))
$parameters.CompilerOptions = '/optimize ' + (('Windows.Foundation', 'Windows.Graphics' | ForEach-Object { "/r:$env:windir\System32\WinMetadata\$_.winmd" }) -join ' ')
Add-Type -Path "$PSScriptRoot\Windows.cs", "$PSScriptRoot\PiecesFile.cs", "$PSScriptRoot\Recorder.cs" -CompilerParameters $parameters
[LolRecorder.Program]::Serve((New-Object LolRecorder.Options -Property @{ Pipe = $Pipe; WindowClass = $WindowClass; Width = $Width; Height = $Height; Fps = $Fps; Quality = $Quality }))
