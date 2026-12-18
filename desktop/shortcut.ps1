$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$link=(New-Object -ComObject WScript.Shell).CreateShortcut("$root\Cadence.lnk")
$link.TargetPath="$PSHOME\powershell.exe"
$link.Arguments="-NoProfile -STA -WindowStyle Hidden -File ""$PSScriptRoot\windows.ps1"""
$link.WorkingDirectory=$root
$link.IconLocation="$PSScriptRoot\icon.ico,0"
$link.Description="Play your Music folders offline"
$link.Save()
$quit=(New-Object -ComObject WScript.Shell).CreateShortcut("$root\Quit Cadence.lnk")
$quit.TargetPath=$link.TargetPath
$quit.Arguments=$link.Arguments+' -QuitIfRunning'
$quit.WorkingDirectory=$root
$quit.IconLocation="$env:SystemRoot\System32\shell32.dll,27"
$quit.Description='Stop music and exit Cadence, even when hidden'
$quit.Save()
