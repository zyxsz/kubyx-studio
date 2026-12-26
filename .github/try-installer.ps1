# Installs the app without any window, starts it, ends it and uninstalls it. Then an older one has to
# update itself. Only for GitHub's machines, because it opens the
# app and uses the data folder of the installed one.
param([Parameter(Mandatory)][string]$Folder, [Parameter(Mandatory)][string]$Older)
$ErrorActionPreference = "Stop"
if (-not $env:GITHUB_ACTIONS) { throw "This only runs on GitHub." }

$app = Join-Path $env:LOCALAPPDATA "Kubyx Studio"
$data = Join-Path $env:USERPROFILE ".kubyx-studios"
$entry = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Kubyx Studio"
$log = Join-Path $data "server.log"

function Wait-Until([string]$What, [int]$Seconds, [scriptblock]$Is) {
	$from = Get-Date
	while (-not (& $Is)) {
		if (((Get-Date) - $from).TotalSeconds -gt $Seconds) {
			if (Test-Path $log) { Write-Host "--- server.log"; Get-Content $log | Write-Host }
			throw "Not after $Seconds seconds: $What"
		}
		Start-Sleep -Milliseconds 300
	}
	Write-Host "OK after $([int]((Get-Date) - $from).TotalSeconds) s: $What"
}
function Get-Own([string]$Name) {
	Get-Process $Name -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$app\*" }
}

if (Get-Command bun -ErrorAction SilentlyContinue) { throw "This machine has Bun, so it can't show that the app brings its own." }

function Install-App([string]$From) {
	$setup = @(Get-ChildItem $From -Filter "*-setup.exe")
	if ($setup.Count -ne 1) { throw "Expected one installer in $From and found $($setup.Count)." }
	$installing = Start-Process $setup[0].FullName -ArgumentList "/S" -PassThru
	Wait-Until "the installer is done" 300 { $installing.HasExited }
	if ($installing.ExitCode -ne 0) { throw "The installer ended with $($installing.ExitCode)." }
	foreach ($path in "$app\kubyx-studio.exe", "$app\uninstall.exe", "$app\server\bun.exe", $entry) {
		if (-not (Test-Path $path)) { throw "Missing after installing: $path" }
	}
}
function Test-Server {
	$server = Get-Own bun | Select-Object -First 1
	if (-not $server) { return $false }
	$port = (Get-NetTCPConnection -OwningProcess $server.Id -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).LocalPort
	if (-not $port) { return $false }
	try {
		$about = Invoke-RestMethod "http://127.0.0.1:$port/trpc/settings.about" -Headers @{ Origin = "http://tauri.localhost" } -TimeoutSec 5
		$about.result.data.dataFolder -like "$data*"
	} catch { $false }
}
function Uninstall-App {
	Start-Process "$app\uninstall.exe" -ArgumentList "/S"
	Wait-Until "the app is uninstalled" 180 { -not (Test-Path $app) -and -not (Test-Path $entry) }
	if (-not (Test-Path "$data\data\studio.db")) { throw "Uninstalling deleted the user's data." }
	Write-Host "OK: the user's data is still there"
}

Install-App $Folder
$window = Start-Process "$app\kubyx-studio.exe" -PassThru
Wait-Until "the server answers" 90 {
	if ($window.HasExited) { throw "The app ended with $($window.ExitCode)." }
	Test-Server
}
# It stays hidden until the interface is there.
Wait-Until "the window shows" 60 { $window.Refresh(); $window.MainWindowHandle -ne 0 }

# As after a crash: nothing may stay behind.
Stop-Process -Id $window.Id -Force
Wait-Until "the server ended with the app" 20 { -not (Get-Own bun) }
Uninstall-App

Write-Host "--- An older version updates itself"
Install-App $Older
$exe = "$app\kubyx-studio.exe"
if ((Get-Item $exe).VersionInfo.ProductVersion -notlike "0.0.1*") { throw "The older version isn't 0.0.1." }
Set-Content "$data\data\kept.txt" "kept"
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9444"
# With its usual folder, the browser inside ignores that port.
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $env:RUNNER_TEMP "webview"
$old = Start-Process $exe -PassThru
Wait-Until "the server of the older version answers" 90 { Test-Server }
node .github/try-update.mjs (Resolve-Path $Folder).Path
if ($LASTEXITCODE -ne 0) { throw "The update didn't begin." }
$new = (Get-Content "$Folder\latest.json" -Raw | ConvertFrom-Json).version
Wait-Until "the older version ended" 60 { $old.HasExited }
Wait-Until "version $new is installed" 240 {
	(Test-Path $exe) -and (Get-Item $exe).VersionInfo.ProductVersion -like "$new*"
}
Wait-Until "version $new opened by itself" 180 { (Get-Own kubyx-studio) -and (Test-Server) }
if ((Get-Content "$data\data\kept.txt") -ne "kept") { throw "The update touched the user's data." }
Get-Own kubyx-studio | Stop-Process -Force
Wait-Until "the server ended with the app" 20 { -not (Get-Own bun) }
Uninstall-App
