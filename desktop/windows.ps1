param([switch]$Smoke)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$profileDir=Join-Path $env:LOCALAPPDATA 'Cadence'
if($Smoke){$profileDir=Join-Path $PWD '.smoke'}
$env:PATH="$PWD\runtime;$env:PATH"
Add-Type -Path "$PWD\runtime\Microsoft.Web.WebView2.Core.dll"
Add-Type -Path "$PWD\runtime\Microsoft.Web.WebView2.WinForms.dll"
$server=New-Object System.Diagnostics.Process
$server.StartInfo.FileName=(Get-Command node.exe).Source
$server.StartInfo.WorkingDirectory=$PWD.Path
$server.StartInfo.Arguments='desktop/server.cjs --hosted'
if($Smoke){$server.StartInfo.Arguments+=' --smoke'}
$server.StartInfo.UseShellExecute=$false
$server.StartInfo.CreateNoWindow=$true
$server.StartInfo.RedirectStandardOutput=$true
$server.StartInfo.RedirectStandardInput=$true
try{
 [void]$server.Start()
 $url=$server.StandardOutput.ReadLine()
 if(!$url){throw 'Cadence could not start. Check the system tray for an existing instance.'}
 $form=New-Object System.Windows.Forms.Form
 $form.Text='Cadence'
 $form.Icon=[Drawing.Icon]::new("$PWD\desktop\icon.ico")
 $form.StartPosition='CenterScreen'
 $form.Size=New-Object Drawing.Size(1210,810)
 $form.MinimumSize=New-Object Drawing.Size(900,630)
 $view=New-Object Microsoft.Web.WebView2.WinForms.WebView2
 $props=New-Object Microsoft.Web.WebView2.WinForms.CoreWebView2CreationProperties
 $props.UserDataFolder=Join-Path $profileDir 'WebView'
 $props.AdditionalBrowserArguments='--autoplay-policy=no-user-gesture-required'
 $view.CreationProperties=$props
 $view.Dock='Fill'
 $view.DefaultBackgroundColor=[Drawing.Color]::FromArgb(17,17,21)
 $form.Controls.Add($view)
 $tray=New-Object System.Windows.Forms.NotifyIcon
 $tray.Icon=$form.Icon
 $tray.Text='Cadence'
 $tray.Visible=$true
 function Show-CadenceWindow {$form.Show();if($form.WindowState -eq 'Minimized'){$form.WindowState='Normal'};$form.Activate()}
 function Stop-CadencePlayer {$script:quitting=$true;$form.Close()}
 $tray.add_Click({if($_.Button -eq 'Left'){Show-CadenceWindow}})
 $menu=New-Object System.Windows.Forms.ContextMenuStrip
 [void]$menu.Items.Add('Open Cadence',$null,{Show-CadenceWindow})
 [void]$menu.Items.Add('Previous',$null,{$view.CoreWebView2.PostWebMessageAsString('previous')})
 [void]$menu.Items.Add('Play / Pause',$null,{$view.CoreWebView2.PostWebMessageAsString('toggle')})
 [void]$menu.Items.Add('Next',$null,{$view.CoreWebView2.PostWebMessageAsString('next')})
 [void]$menu.Items.Add('Quit Cadence',$null,{Stop-CadencePlayer})
 $tray.ContextMenuStrip=$menu
 $form.add_Resize({if($form.WindowState -eq 'Minimized'){$form.Hide()}})
 $form.add_FormClosing({if(!$script:quitting -and $_.CloseReason -eq 'UserClosing'){$_.Cancel=$true;$form.Hide()}})
 $view.add_CoreWebView2InitializationCompleted({
 if(!$_.IsSuccess){Write-Host $_.InitializationException;Stop-CadencePlayer;return}
 $core=$view.CoreWebView2
 $core.Settings.AreDefaultContextMenusEnabled=$false
 $core.Settings.AreDevToolsEnabled=$false
 $core.add_NavigationStarting({if($_.Uri -ne $url){$_.Cancel=$true}})
 $core.add_NewWindowRequested({$_.Handled=$true})
 $core.add_WebMessageReceived({if($_.Source -eq $url -and $_.TryGetWebMessageAsString() -eq 'quit'){Stop-CadencePlayer}})
 if($Smoke){
 $core.IsMuted=$true
 $core.add_WebMessageReceived({
 switch($_.TryGetWebMessageAsString()){
 'test-hide' {$form.Close()}
 'test-show' {Write-Host "Hidden on close:" (!$form.Visible);Show-CadenceWindow;$menu.Items[3].PerformClick()}
 }
 })
 }
 })
 $view.Source=[uri]$url
 if($Smoke){
 $timer=New-Object Windows.Forms.Timer
 $timer.Interval=3000
 $timer.add_Tick({
 $timer.Stop()
 $core=$view.CoreWebView2
 $script:done=$false
 $core.add_DocumentTitleChanged({if($view.CoreWebView2.DocumentTitle.StartsWith('{')){$script:done=$true}})
 [void]$core.ExecuteScriptAsync([IO.File]::ReadAllText("$PWD\tests\native.js"))
 $deadline=(Get-Date).AddSeconds(55)
 while(!$script:done -and (Get-Date) -lt $deadline){[Windows.Forms.Application]::DoEvents();Start-Sleep -Milliseconds 30}
 Write-Host $core.DocumentTitle
 $image=[IO.File]::Create("$PWD\.smoke\screen.png")
 $task=$core.CapturePreviewAsync([Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat]::Png,$image)
 while(!$task.IsCompleted){[Windows.Forms.Application]::DoEvents()}
 $image.Close()
 Stop-CadencePlayer
 })
 $timer.Start()
 }
 [Windows.Forms.Application]::Run($form)
} catch {
 if($Smoke){throw}
 [void][Windows.Forms.MessageBox]::Show($_.Exception.Message,'Cadence')
} finally {
 if($tray){$tray.Dispose()}
 if($view){$view.Dispose()}
 if($server.StartInfo.RedirectStandardInput -and !$server.HasExited){$server.StandardInput.Close()}
 $server.Dispose()
}
