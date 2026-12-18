param([switch]$Smoke,[switch]$QuitIfRunning)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
# Bind to this user's Windows session before starting a second server or WebView.
$instanceName='Local\Cadence.'+[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
if($Smoke){$instanceName+='.Smoke'}
if($QuitIfRunning){
 try {
  $signal=[Threading.EventWaitHandle]::OpenExisting("$instanceName.Quit")
  [void]$signal.Set()
  $signal.Dispose()
 } catch [Threading.WaitHandleCannotBeOpenedException] { }
 return
}
$created=$false
$restore=[Threading.EventWaitHandle]::new($false,[Threading.EventResetMode]::AutoReset,"$instanceName.Restore",[ref]$created)
if(!$created){
 [void]$restore.Set()
 $restore.Dispose()
 return
}
$quitSignal=[Threading.EventWaitHandle]::new($false,[Threading.EventResetMode]::AutoReset,"$instanceName.Quit")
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
 if(!$url){throw 'Cadence could not start its local music service. Check Node.js and port 47961.'}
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
 function Show-CadenceWindow {
  if($form.WindowState -eq 'Minimized'){$form.WindowState='Normal'}
  $form.Show()
  $form.BringToFront()
  $form.Activate()
 }
 function Hide-CadenceWindow {
  $form.Hide()
  if(!$Smoke -and !$script:explainedTray){
   $script:explainedTray=$true
   $tray.ShowBalloonTip(5000,'Cadence is still running','Open Cadence again to bring it back. Use Quit Cadence to stop playback and exit.',[Windows.Forms.ToolTipIcon]::Info)
  }
 }
 function Stop-CadencePlayer {$script:quitting=$true;$form.Close()}
 $commands=New-Object Windows.Forms.Timer
 $commands.Interval=300
 $commands.add_Tick({
  if($quitSignal.WaitOne(0)){Stop-CadencePlayer;return}
  if($restore.WaitOne(0)){Show-CadenceWindow}
 })
 $commands.Start()
 $tray.add_BalloonTipClicked({Show-CadenceWindow})
 $tray.add_Click({if($_.Button -eq 'Left'){Show-CadenceWindow}})
 $menu=New-Object System.Windows.Forms.ContextMenuStrip
 [void]$menu.Items.Add('Open Cadence',$null,{Show-CadenceWindow})
 [void]$menu.Items.Add('Previous',$null,{$view.CoreWebView2.PostWebMessageAsString('previous')})
 [void]$menu.Items.Add('Play / Pause',$null,{$view.CoreWebView2.PostWebMessageAsString('toggle')})
 [void]$menu.Items.Add('Next',$null,{$view.CoreWebView2.PostWebMessageAsString('next')})
 [void]$menu.Items.Add('Quit Cadence',$null,{Stop-CadencePlayer})
 $tray.ContextMenuStrip=$menu
 $form.add_Resize({if($form.WindowState -eq 'Minimized'){Hide-CadenceWindow}})
 $form.add_FormClosing({if(!$script:quitting -and $_.CloseReason -eq 'UserClosing'){$_.Cancel=$true;Hide-CadenceWindow}})
 $view.add_CoreWebView2InitializationCompleted({
 if(!$_.IsSuccess){
  if($Smoke){Write-Host $_.InitializationException}
  else{[void][Windows.Forms.MessageBox]::Show($_.InitializationException.Message,'Cadence')}
  Stop-CadencePlayer
  return
 }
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
 'test-show' {
  $script:hiddenOnClose=!$form.Visible
  Write-Host "Hidden on close:" $script:hiddenOnClose
  $script:second=Start-Process -FilePath "$PSHOME\powershell.exe" -WindowStyle Hidden -ArgumentList ('-NoProfile -STA -File "'+$PSScriptRoot+'\windows.ps1" -Smoke') -PassThru
  $menu.Items[3].PerformClick()
 }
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
 $restored=$form.Visible -and $script:second.HasExited -and $script:second.ExitCode -eq 0
 Write-Host "Restored by second launch:" $restored
 if($script:done){
  $result=$core.DocumentTitle | ConvertFrom-Json
  $script:smokePassed=$script:hiddenOnClose -and $restored -and !$result.failure
 }
 $image=[IO.File]::Create("$PWD\.smoke\screen.png")
 $task=$core.CapturePreviewAsync([Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat]::Png,$image)
 while(!$task.IsCompleted){[Windows.Forms.Application]::DoEvents()}
 $image.Close()
 Stop-CadencePlayer
 })
 $timer.Start()
 }
 [Windows.Forms.Application]::Run($form)
 if($Smoke -and !$script:smokePassed){throw 'Cadence desktop smoke test failed. See results above.'}
} catch {
 if($Smoke){throw}
 [void][Windows.Forms.MessageBox]::Show($_.Exception.Message,'Cadence')
} finally {
 if($commands){$commands.Dispose()}
 if($tray){$tray.Dispose()}
 if($view){$view.Dispose()}
 if($server.StartInfo.RedirectStandardInput -and !$server.HasExited){
  $server.StandardInput.Close()
  [void]$server.WaitForExit(2000)
 }
 $server.Dispose()
 $quitSignal.Dispose()
 $restore.Dispose()
}
