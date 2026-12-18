$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$shell=New-Object -ComObject WScript.Shell
$target="$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$launch="-NoProfile -STA -WindowStyle Hidden -File ""$PSScriptRoot\windows.ps1"""

function Set-CadenceShortcut($name, $arguments, $icon, $description) {
 $link=$shell.CreateShortcut("$root\$name.lnk")
 # Avoid rewriting tracked binary files on every build.
 if($link.TargetPath -eq $target -and $link.Arguments -eq $arguments -and
    $link.WorkingDirectory -eq $root -and $link.IconLocation -eq $icon -and
    $link.Description -eq $description){return}
 $link.TargetPath=$target
 $link.Arguments=$arguments
 $link.WorkingDirectory=$root
 $link.IconLocation=$icon
 $link.Description=$description
 $link.Save()
 Write-Host "Updated $name.lnk"
}

Set-CadenceShortcut 'Cadence' $launch "$PSScriptRoot\icon.ico,0" 'Play your Music folders offline'
Set-CadenceShortcut 'Quit Cadence' "$launch -QuitIfRunning" "$env:SystemRoot\System32\shell32.dll,27" 'Stop music and exit Cadence, even when hidden'
