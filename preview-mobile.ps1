param(
    [switch]$ColdBoot,
    [switch]$RebuildApk,
    [switch]$HardRebuild,
    [switch]$ClearMetro,
    [switch]$ReleaseApk,
    [switch]$EmulatorOnly,
    [switch]$DevRun,
    [switch]$Menu,
    [switch]$WirelessDebug,
    [switch]$UsbDebug,
    [switch]$FreshEmulator,
    [switch]$CameraSync,
    [switch]$LiveMonitor
)

$ErrorActionPreference = 'Stop'

$sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$emulatorExe = Join-Path $sdk 'emulator\emulator.exe'
$adbExe = Join-Path $sdk 'platform-tools\adb.exe'
$avdName = 'ResQTrack_Pixel8_API37'
$appPackageId = 'ph.gov.katipunan.resqtrack'

$mobileRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectSystemRoot = Split-Path -Parent $mobileRoot

$debugApkPath = Join-Path $mobileRoot 'android\app\build\outputs\apk\debug\app-debug.apk'
$releaseApkPath = Join-Path $mobileRoot 'android\app\build\outputs\apk\release\app-release.apk'

$jdkDir = Get-ChildItem 'C:\Program Files\Microsoft\jdk-17*' -Directory -ErrorAction SilentlyContinue | Select-Object -First 1
if ($jdkDir) {
    $env:JAVA_HOME = $jdkDir.FullName
    $env:PATH = "$($jdkDir.FullName)\bin;$sdk\platform-tools;$sdk\emulator;$env:PATH"
} else {
    $env:PATH = "$sdk\platform-tools;$sdk\emulator;$env:PATH"
}
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:GRADLE_OPTS = '-Djava.net.preferIPv4Stack=true'

function Write-Section {
    param([string]$Title)
    Write-Host ""
    Write-Host "================================================================================" -ForegroundColor Cyan
    Write-Host "  $Title" -ForegroundColor Yellow
    Write-Host "================================================================================" -ForegroundColor Cyan
}

function Pause-Launcher {
    param([string]$Message = "Press Enter to continue...")
    if ([Console]::IsInputRedirected) { return }
    Write-Host ""
    $null = Read-Host $Message
}

Get-ChildItem -Path (Join-Path $PSScriptRoot 'scripts\launcher\*.ps1') | Sort-Object Name | ForEach-Object {
    . $_.FullName
}

$avdName = Resolve-TargetAvdName -PreferredAvd $avdName
$resqRoot = Resolve-ResQRootPath -ParentRoot $projectSystemRoot
$commandStartDir = Join-Path $resqRoot 'CommandStart'
$managePs1 = Join-Path $commandStartDir 'manage.ps1'
$manageBat = Join-Path $commandStartDir 'manage.bat'
$installReqPs1 = Join-Path $commandStartDir 'install_requirements.ps1'
$freshStartDoc = Join-Path $resqRoot 'FRESHSTARTDOCKER.md'
$backendTestProj = Join-Path $resqRoot 'Testing\Backend\Backend.Tests.csproj'

function Show-InteractiveMainMenu {
    while ($true) {
        Write-Section "RESQTRACK MOBILE & SHARED ENGINE DEV LAUNCHER"
        Write-Host "  Mobile Root : $mobileRoot" -ForegroundColor DarkGray
        Write-Host "  ResQ Root   : $resqRoot" -ForegroundColor DarkGray
        Write-Host "  ADB Target  : $avdName / Connected USB Android" -ForegroundColor DarkGray
        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray
        Write-Host "  [1] Preview Test Run Dev (Check :1999, ADB/Emulator, Port Bridge, APK + Metro)" -ForegroundColor Green
        Write-Host "  [2] Hard Refresh (Force-stop app, re-bridge 8081/1999, relaunch + Metro --clear)" -ForegroundColor Cyan
        Write-Host "  [3] Rebuild then Preview Test Run Dev (Fast x86_64 / Universal / Hard / Release)" -ForegroundColor Yellow
        Write-Host "  [4] ResQ CLI User Creation & CommandStart Terminal (Superadmin/Responders/Civilians)" -ForegroundColor White
        Write-Host "  [5] Run Verification Tests (Backend dotnet test / Mobile typecheck + expo-doctor)" -ForegroundColor White
        Write-Host "  [6] Exit (or Q)" -ForegroundColor DarkGray
        Write-Host "  [7] See Tables and Rows Interaction (Same Shared Database ResQTrackDb)" -ForegroundColor Magenta
        Write-Host "  [8] Wireless Debug Connectivity (Real Android Device via Wi-Fi + Dev Mode Guide)" -ForegroundColor Cyan
        Write-Host "  [9] USB Connector Connectivity (Real Android Device via USB + Dev Mode Detector)" -ForegroundColor Cyan
        Write-Host "  [0 / O] Launch Emulator + Run Latest Build (Install Latest APK + Clear Metro)" -ForegroundColor Green
        Write-Host "  [C] Sync Laptop Webcam (webcam0) to Emulator Front/Back & Verify Device Cameras" -ForegroundColor Yellow
        Write-Host "  [M] Live Backend, Docker, API Request/Response & DB Monitor Window" -ForegroundColor Magenta
        Write-Host "  [H] Check Docker, Web Apps, Backend Server & Database Health Now" -ForegroundColor Cyan
        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray

        $rawChoice = Read-Host "Choose an option [0/O=Latest Emulator Build, 1..9, C=Camera Sync, M=Live Monitor, H=Stack Health, 6/Q=Exit]"
        if ($null -eq $rawChoice) {
            Write-Host "Exiting ResQTrack Mobile Launcher." -ForegroundColor Cyan
            return
        }
        $choice = $rawChoice.Trim()
        try {
            switch -Regex ($choice) {
                '^1$'               { Invoke-PreviewDevFlow; Pause-Launcher }
                '^2$'               { Invoke-HardRefreshFlow; Pause-Launcher }
                '^3$'               { Show-RebuildSubMenu }
                '^4$'               { Show-CliAndCommandStartMenu }
                '^5$'               { Show-VerificationTestsMenu }
                '^(6|q|quit|exit)$' {
                    Write-Host "Exiting ResQTrack Mobile Launcher." -ForegroundColor Cyan
                    return
                }
                '^7$'               { Show-SharedDatabaseBrowser }
                '^8$'               { Show-WirelessDebugMenu }
                '^9$'               { Show-UsbConnectorDebugMenu }
                '^(0|o)$'           { Invoke-ExistingEmulatorFreshBuildFlow; Pause-Launcher }
                '^c$'               { Show-CameraAndWebcamManagerMenu }
                '^m$'               {
                    if (Get-Command Start-LiveBackendMonitorWindow -ErrorAction SilentlyContinue) {
                        Start-LiveBackendMonitorWindow
                    } else {
                        Write-Host "[!] StackAndApiMonitor.ps1 not loaded (Start-LiveBackendMonitorWindow unavailable)." -ForegroundColor Yellow
                    }
                    Pause-Launcher
                }
                '^h$'               {
                    if (Get-Command Show-ResQStackPreFlightReport -ErrorAction SilentlyContinue) {
                        $null = Show-ResQStackPreFlightReport -OfferStartIfDown
                    } else {
                        $null = Test-DockerBackendHealth
                    }
                    if ((Get-Command Find-ResQDatabaseAccount -ErrorAction SilentlyContinue) -and -not [Console]::IsInputRedirected) {
                        $emailFilter = Read-Host "Optional: Verify a Login Account in Shared DB ('Users') by email/role (or Enter to skip)"
                        if ($null -ne $emailFilter -and $emailFilter.Trim()) {
                            Find-ResQDatabaseAccount -EmailFilter $emailFilter.Trim()
                        }
                    }
                    Pause-Launcher
                }
                default             { Write-Host "[!] Invalid selection. Enter 0-9, O, C, M, H, or 6/Q to Exit." -ForegroundColor Yellow }
            }
        } catch {
            Write-Host "[X] $($_.Exception.Message)" -ForegroundColor Red
            Pause-Launcher
        }
    }
}

if ($WirelessDebug) {
    Show-WirelessDebugMenu
    exit 0
}
if ($UsbDebug) {
    Show-UsbConnectorDebugMenu
    exit 0
}
if ($FreshEmulator) {
    Invoke-ExistingEmulatorFreshBuildFlow
    exit 0
}
if ($CameraSync) {
    Show-CameraAndWebcamManagerMenu
    exit 0
}
if ($LiveMonitor) {
    if (Get-Command Start-LiveBackendMonitorWindow -ErrorAction SilentlyContinue) {
        Start-LiveBackendMonitorWindow
    } else {
        Write-Host "[!] StackAndApiMonitor.ps1 not loaded (Start-LiveBackendMonitorWindow unavailable)." -ForegroundColor Yellow
    }
    exit 0
}

$hasActionSwitch = ($DevRun -or $ColdBoot -or $RebuildApk -or $HardRebuild -or $ClearMetro -or $ReleaseApk -or $EmulatorOnly)

if ($Menu -or -not $hasActionSwitch) {
    Show-InteractiveMainMenu
    exit 0
}

Invoke-PreviewDevFlow `
    -UseColdBoot:$ColdBoot `
    -DoRebuildApk:$RebuildApk `
    -DoHardRebuild:$HardRebuild `
    -DoClearMetro:$ClearMetro `
    -DoReleaseApk:$ReleaseApk `
    -DoEmulatorOnly:$EmulatorOnly `
    -ExitAfterRelease:$ReleaseApk
