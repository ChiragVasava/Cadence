$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$link=(New-Object -ComObject WScript.Shell).CreateShortcut("$root\Cadence.lnk")
$link.TargetPath="$PSHOME\powershell.exe"
$link.Arguments="-NoProfile -STA -WindowStyle Hidden -File ""$PSScriptRoot\windows.ps1"""
$link.WorkingDirectory=$root
$link.IconLocation="$PSScriptRoot\icon.ico,0"
$link.Description="Play your Music folders offline"
$link.Save()
