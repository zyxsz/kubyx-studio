# Installs the app without any window, starts it, ends it and uninstalls it. Only for GitHub's machines, because it opens the
# app and uses the data folder of the installed one.
param([Parameter(Mandatory)][string]$Folder)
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

$setup = @(Get-ChildItem $Folder -Filter "*-setup.exe")
if ($setup.Count -ne 1) { throw "Expected one installer and found $($setup.Count)." }
$installing = Start-Process $setup[0].FullName -ArgumentList "/S" -PassThru
Wait-Until "the installer is done" 300 { $installing.HasExited }
if ($installing.ExitCode -ne 0) { throw "The installer ended with $($installing.ExitCode)." }
foreach ($path in "$app\kubyx-studio.exe", "$app\uninstall.exe", "$app\server\bun.exe", $entry) {
	if (-not (Test-Path $path)) { throw "Missing after installing: $path" }
}

$window = Start-Process "$app\kubyx-studio.exe" -PassThru
Wait-Until "the server answers" 90 {
	if ($window.HasExited) { throw "The app ended with $($window.ExitCode)." }
	$server = Get-Own bun | Select-Object -First 1
	if (-not $server) { return $false }
	$port = (Get-NetTCPConnection -OwningProcess $server.Id -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).LocalPort
	if (-not $port) { return $false }
	try {
		$about = Invoke-RestMethod "http://127.0.0.1:$port/trpc/settings.about" -Headers @{ Origin = "http://tauri.localhost" } -TimeoutSec 5
		$about.result.data.dataFolder -like "$data*"
	} catch { $false }
}
# It stays hidden until the interface is there.
Wait-Until "the window shows" 60 { $window.Refresh(); $window.MainWindowHandle -ne 0 }

# As after a crash: nothing may stay behind.
Stop-Process -Id $window.Id -Force
Wait-Until "the server ended with the app" 20 { -not (Get-Own bun) }

Start-Process "$app\uninstall.exe" -ArgumentList "/S"
Wait-Until "the app is uninstalled" 180 { -not (Test-Path $app) -and -not (Test-Path $entry) }
if (-not (Test-Path "$data\data\studio.db")) { throw "Uninstalling deleted the user's data." }
Write-Host "OK: the user's data is still there"
