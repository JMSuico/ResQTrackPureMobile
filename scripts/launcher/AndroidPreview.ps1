function Test-DockerBackendHealth {
    Write-Host "=== 1. Checking Docker Backend (port 1999) ===" -ForegroundColor Cyan
    try {
        $health = Invoke-RestMethod -Uri 'http://127.0.0.1:1999/api/health/deep' -TimeoutSec 3
        $dbOk = if ($null -ne $health.databaseConnected) { [bool]$health.databaseConnected } else { $true }
        if ($dbOk) {
            Write-Host "[OK] Backend OK: $($health.status) | DB Connected" -ForegroundColor Green
            return $true
        }
        Write-Host "[!] Backend reachable on :1999, but Database is disconnected." -ForegroundColor Yellow
    } catch {
        Write-Host "[!] Backend on http://127.0.0.1:1999 did not respond." -ForegroundColor Yellow
    }

    if (Get-Command Show-ResQStackPreFlightReport -ErrorAction SilentlyContinue) {
        $snap = Show-ResQStackPreFlightReport -OfferStartIfDown
        return [bool]($snap -and $snap.ApiHealthy -and $snap.PostgresReady)
    }

    Write-Host "[!] Start Docker Desktop & run: docker compose up -d (in ResQ)" -ForegroundColor Yellow
    return $false
}

function Get-ConnectedAdbDevices {
    if (-not (Test-Path $adbExe)) {
        throw "adb.exe not found at $adbExe. Verify Android SDK installation."
    }
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $raw = & $adbExe devices 2>&1 | Out-String
    } finally {
        $ErrorActionPreference = $prevPref
    }
    $serials = @()
    foreach ($line in ($raw -split "`r?`n")) {
        if ($line -match '^\s*([^\s]+)\s+device\s*$') {
            $serials += $Matches[1]
        }
    }
    return $serials
}

function Wait-ForEmulatorBootComplete {
    param(
        [int]$TimeoutSeconds = 120
    )

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $emuSerial = ''
    while ((Get-Date) -lt $deadline) {
        $emus = @(Get-ConnectedAdbDevices | Where-Object { $_ -match '^emulator-\d+$' })
        if ($emus.Count -gt 0) {
            $emuSerial = $emus[0]
            break
        }
        Start-Sleep -Seconds 2
    }
    if (-not $emuSerial) {
        throw "Timed out after ${TimeoutSeconds}s waiting for Android emulator serial (emulator-*) to appear in adb devices."
    }

    while ((Get-Date) -lt $deadline) {
        $prevPref = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            $bootProp = (& $adbExe -s $emuSerial shell getprop sys.boot_completed 2>$null | Out-String).Trim()
        } finally {
            $ErrorActionPreference = $prevPref
        }
        if ($bootProp -eq '1') {
            return $emuSerial
        }
        Start-Sleep -Seconds 2
    }
    throw "Timed out after ${TimeoutSeconds}s waiting for emulator '$emuSerial' sys.boot_completed=1."
}

function New-EmulatorLaunchArgs {
    param(
        [string]$TargetAvd,
        [switch]$UseColdBoot
    )

    $launchArgs = @('-avd', $TargetAvd, '-no-skin', '-netdelay', 'none', '-netspeed', 'full', '-gpu', 'swiftshader_indirect', '-no-snapshot')
    if (Get-Command Sync-EmulatorCameraConfig -ErrorAction SilentlyContinue) {
        $camSync = Sync-EmulatorCameraConfig -TargetAvd $TargetAvd
        if ($camSync -and $camSync.Front) {
            $launchArgs += @('-camera-front', $camSync.Front)
        }
        if ($camSync -and $camSync.Back) {
            $launchArgs += @('-camera-back', $camSync.Back)
        }
    }
    if ($UseColdBoot) { $launchArgs += '-no-snapshot-load' }
    return $launchArgs
}

function Connect-AndroidPreviewDevice {
    param([switch]$UseColdBoot)

    $targetAvd = if (Get-Command Resolve-TargetAvdName -ErrorAction SilentlyContinue) {
        Resolve-TargetAvdName -PreferredAvd $avdName
    } else {
        $avdName
    }

    Write-Host "=== 2. Checking / Launching Android Device ($targetAvd) ===" -ForegroundColor Cyan
    $devices = @(Get-ConnectedAdbDevices)
    if ($devices.Count -gt 0) {
        $label = $devices -join ', '
        Write-Host "[OK] Active ADB device(s) detected: $label" -ForegroundColor Green
        return $devices
    }

    if (-not (Test-Path $emulatorExe)) {
        throw "No physical ADB device attached and emulator.exe not found at $emulatorExe."
    }

    Write-Host "Launching Compact Phone Emulator ($targetAvd) without Android Studio..." -ForegroundColor Cyan
    $emuArgs = @(New-EmulatorLaunchArgs -TargetAvd $targetAvd -UseColdBoot:$UseColdBoot)
    Start-Process -FilePath $emulatorExe -ArgumentList $emuArgs -WindowStyle Normal
    Write-Host "Waiting for Android emulator to boot..."
    Start-Sleep -Seconds 3
    $bootedEmu = Wait-ForEmulatorBootComplete
    Write-Host "[OK] Emulator booted ($bootedEmu)." -ForegroundColor Green
    return @(Get-ConnectedAdbDevices)
}

function Configure-AdbPortsAndGps {
    param([string[]]$DeviceSerials)

    Write-Host "=== 3. Configuring Port Forwarding & Katipunan GPS ===" -ForegroundColor Cyan
    $hasEnableCameras = [bool](Get-Command Enable-DeviceCameras -ErrorAction SilentlyContinue)
    $hasClearBundle = [bool](Get-Command Clear-PhoneCorruptedDevBundle -ErrorAction SilentlyContinue)
    foreach ($serial in $DeviceSerials) {
        & $adbExe -s $serial reverse tcp:8081 tcp:8081 | Out-Null
        & $adbExe -s $serial reverse tcp:1999 tcp:1999 | Out-Null
        if ($serial -match '^emulator-\d+$') {
            & $adbExe -s $serial shell wm density reset 2>$null | Out-Null
            & $adbExe -s $serial shell settings put system font_scale 1.15 2>$null | Out-Null
            & $adbExe -s $serial emu geo fix 123.2842 8.5147 | Out-Null
            Write-Host "[OK] [$serial] GPS locked to Katipunan (8.5147, 123.2842), Medium-Large display/font (default dpi, font_scale=1.15), and ports 8081/1999 bridged." -ForegroundColor Green
        } elseif ($serial -match '^\d+\.\d+\.\d+\.\d+:\d+$' -or $serial -match '^adb-.*_adb-tls-connect') {
            Write-Host "[OK] [$serial] Wireless physical device ports 8081/1999 bridged via Wi-Fi ADB." -ForegroundColor Green
        } else {
            Write-Host "[OK] [$serial] Physical device ports 8081/1999 bridged via USB ADB." -ForegroundColor Green
        }
        if ($hasEnableCameras) {
            Enable-DeviceCameras -Serial $serial -QuietOnSuccess
        }
        if ($hasClearBundle -and ($serial -notmatch '^emulator-\d+$')) {
            Clear-PhoneCorruptedDevBundle -Serial $serial -Quiet
        }
    }
}

function Assert-ReadyForGradleBuild {
    param([string]$SdkRoot)
    $ndkDir = Join-Path $SdkRoot 'ndk'
    if (Test-Path $ndkDir) {
        $incompleteNdks = Get-ChildItem $ndkDir -Directory -ErrorAction SilentlyContinue | Where-Object {
            -not (Test-Path (Join-Path $_.FullName 'source.properties'))
        }
        foreach ($badNdk in $incompleteNdks) {
            $tempDir = Join-Path $SdkRoot '.temp'
            $activeZips = if (Test-Path $tempDir) {
                Get-ChildItem $tempDir -Recurse -File -Filter '*.zip' -ErrorAction SilentlyContinue
            } else { @() }
            if ($activeZips.Count -gt 0) {
                $mb = [math]::Round(($activeZips | Measure-Object -Property Length -Sum).Sum / 1MB, 1)
                throw "Android NDK ($($badNdk.Name)) is currently downloading in an active background Gradle build ($mb MB downloaded in $tempDir). Wait for it to finish instead of starting a second Gradle daemon."
            }
            Write-Host "[!] Cleaning orphaned incomplete NDK folder: $($badNdk.FullName)" -ForegroundColor Yellow
            Remove-Item $badNdk.FullName -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

function Invoke-GradleWrapper {
    param([string[]]$GradleArgs)
    $nmTarget = Join-Path $mobileRoot 'node_modules'
    if (-not (Test-Path 'C:\_r')) {
        New-Item -ItemType Directory -Path 'C:\_r' -Force | Out-Null
    }
    if (-not (Test-Path 'C:\_r\m') -and (Test-Path $nmTarget)) {
        & cmd /c mklink /J "C:\_r\m" "$nmTarget" | Out-Null
    }
    $localInit = Join-Path $env:USERPROFILE '.gradle\resq-local-maven\resq-local.init.gradle'
    $finalArgs = @($GradleArgs)
    if (-not ($finalArgs | Where-Object { $_ -like '--max-workers*' })) {
        $finalArgs += '--max-workers=8'
    }
    if ((Test-Path $localInit) -and -not ($finalArgs -contains '--init-script')) {
        $finalArgs += @('--init-script', $localInit)
    }
    Push-Location (Join-Path $mobileRoot 'android')
    try {
        & .\gradlew.bat @finalArgs | Out-Host
        if ($LASTEXITCODE -ne 0) {
            throw "Gradle $($finalArgs -join ' ') failed with exit code $LASTEXITCODE"
        }
    } finally {
        # Release Gradle & Kotlin compiler daemon memory/CPU immediately once build exits.
        & .\gradlew.bat --stop 2>$null | Out-Null
        Pop-Location
    }
}

function Invoke-GradleBuild {
    param(
        [ValidateSet('Debug', 'HardRebuild', 'Release')]
        [string]$BuildMode,
        [switch]$UseEmulatorOnly
    )

    Assert-ReadyForGradleBuild -SdkRoot $sdk

    if ($BuildMode -eq 'HardRebuild') {
        Write-Host "=== 4A. Hard Rebuild: Stopping Gradle Daemons & Cleaning Android Native Project ===" -ForegroundColor Cyan
        $activeGradles = @(Get-CimInstance Win32_Process -Filter "Name='java.exe'" -ErrorAction SilentlyContinue | Where-Object {
            $_.CommandLine -match '(ResQTrackPureMobile|ResQTrackMobileV2)\\android' -or $_.CommandLine -match 'GradleDaemon'
        })
        $gradlewBat = Join-Path $mobileRoot 'android\gradlew.bat'
        if (Test-Path $gradlewBat) {
            Push-Location (Join-Path $mobileRoot 'android')
            try {
                & .\gradlew.bat --stop 2>$null | Out-Null
                Start-Sleep -Seconds 2
            } finally {
                Pop-Location
            }
        }
        $stillBusy = @(Get-CimInstance Win32_Process -Filter "Name='java.exe'" -ErrorAction SilentlyContinue | Where-Object {
            $_.CommandLine -match '(ResQTrackPureMobile|ResQTrackMobileV2)\\android'
        })
        if ($stillBusy.Count -gt 0) {
            $pids = ($stillBusy | Select-Object -ExpandProperty ProcessId) -join ', '
            throw "Cannot clean android folder while another Gradle build is still active (PID: $pids). Wait for that build to finish or run Option [1]/[2], instead of deleting android/ mid-build."
        }
        Push-Location $mobileRoot
        try {
            & npx.cmd expo prebuild --platform android --clean | Out-Host
            if ($LASTEXITCODE -ne 0) {
                throw "Expo prebuild --clean failed with exit code $LASTEXITCODE. If Windows reports EBUSY, pause OneDrive sync on ResQTrackPureMobile\android or close any terminal inside android\ and retry."
            }
        } finally {
            Pop-Location
        }
        $gradleArgs = @('clean', 'assembleDebug')
        if ($UseEmulatorOnly) { $gradleArgs += '-PreactNativeArchitectures=x86_64' }
        Invoke-GradleWrapper -GradleArgs $gradleArgs
        return $debugApkPath
    }

    if ($BuildMode -eq 'Release') {
        Write-Host "=== 4B. Building Standalone Release APK ===" -ForegroundColor Cyan
        Invoke-GradleWrapper -GradleArgs @('assembleRelease')
        return $releaseApkPath
    }

    Write-Host "=== 4. Building Android Debug APK ===" -ForegroundColor Cyan
    $gradleArgs = @('assembleDebug')
    if ($UseEmulatorOnly) { $gradleArgs += '-PreactNativeArchitectures=x86_64' }
    Invoke-GradleWrapper -GradleArgs $gradleArgs
    return $debugApkPath
}

function Install-ApkOnly {
    param(
        [string]$ApkFile,
        [string[]]$DeviceSerials
    )

    if (-not (Test-Path $ApkFile)) {
        Write-Host "[!] APK not found at $ApkFile; skipping install." -ForegroundColor Yellow
        return
    }

    Write-Host "=== 5. Installing ResQTrack APK on Device(s) ===" -ForegroundColor Cyan
    foreach ($serial in $DeviceSerials) {
        Write-Host "Installing on $serial..."
        $isPhysical = ($serial -notmatch '^emulator-\d+$')
        if ($isPhysical) {
            & $adbExe -s $serial shell input keyevent KEYCODE_WAKEUP 2>$null | Out-Null
            Write-Host ">>> UNLOCK YOUR PHONE & WATCH ITS SCREEN: Tap [Install / Allow] on the USB install popup (within 10s)!" -ForegroundColor Yellow
            # Physical Xiaomi/Redmi/Android devices often drop USB transport on abb_exec streamed install; push + pm install is reliable.
            & $adbExe -s $serial install --no-streaming -r $ApkFile
            if ($LASTEXITCODE -ne 0) {
                Write-Host "[!] Push install returned exit $LASTEXITCODE (if USER_RESTRICTED, unlock phone, tap [Install] on popup, or enable Developer options -> [USB debugging (Security settings)]). Retrying once..." -ForegroundColor Yellow
                $remoteApk = '/data/local/tmp/resqtrack-app.apk'
                & $adbExe -s $serial push $ApkFile $remoteApk
                if ($LASTEXITCODE -ne 0) {
                    throw "ADB push to $serial failed with exit code $LASTEXITCODE"
                }
                & $adbExe -s $serial shell pm install -r $remoteApk
                $pmCode = $LASTEXITCODE
                & $adbExe -s $serial shell rm -f $remoteApk | Out-Null
                if ($pmCode -ne 0) {
                    throw "ADB pm install failed on $serial (exit $pmCode). On Xiaomi/Redmi: unlock phone, enable [Install via USB] + [USB debugging (Security settings)], and tap [Install] on the popup."
                }
            }
        } else {
            & $adbExe -s $serial install -r $ApkFile
            if ($LASTEXITCODE -ne 0) {
                throw "ADB install failed on $serial with exit code $LASTEXITCODE"
            }
        }
        Write-Host "[OK] Installed latest APK on $serial." -ForegroundColor Green
    }
}

function Schedule-LaunchAfterMetroReady {
    param([string[]]$DeviceSerials)

    $serialList = $DeviceSerials -join ','
    $cmd = @"
`$adb = '$adbExe'
`$pkg = '$appPackageId'
`$serials = '$serialList' -split ','
for (`$i = 0; `$i -lt 45; `$i++) {
  Start-Sleep -Milliseconds 700
  try {
    `$client = New-Object System.Net.Sockets.TcpClient
    `$iar = `$client.BeginConnect('127.0.0.1', 8081, `$null, `$null)
    if (`$iar.AsyncWaitHandle.WaitOne(350)) {
      `$client.EndConnect(`$iar)
      `$client.Close()
      break
    }
    `$client.Close()
  } catch {}
}
Start-Sleep -Seconds 1
foreach (`$s in `$serials) {
  if (-not `$s) { continue }
  & `$adb -s `$s reverse tcp:8081 tcp:8081 | Out-Null
  & `$adb -s `$s reverse tcp:1999 tcp:1999 | Out-Null
  & `$adb -s `$s shell input keyevent 82 | Out-Null
  & `$adb -s `$s shell am start -n "`$pkg/.MainActivity" | Out-Null
}
"@
    $encoded = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($cmd))
    Start-Process -FilePath "powershell.exe" -ArgumentList @('-NoProfile', '-WindowStyle', 'Hidden', '-EncodedCommand', $encoded) | Out-Null
    Write-Host "[i] App launch queued automatically once Metro (:8081) is ready." -ForegroundColor Cyan
}

function Install-AndLaunchApk {
    param(
        [string]$ApkFile,
        [string[]]$DeviceSerials
    )

    Install-ApkOnly -ApkFile $ApkFile -DeviceSerials $DeviceSerials
    foreach ($serial in $DeviceSerials) {
        & $adbExe -s $serial shell input keyevent 82 | Out-Null
        & $adbExe -s $serial shell am start -n "$appPackageId/.MainActivity" | Out-Null
        Write-Host "[OK] Launched $appPackageId on $serial." -ForegroundColor Green
    }
}

function Start-ExpoMetro {
    param(
        [switch]$ClearCache,
        [ValidateSet('localhost', 'lan')]
        [string]$HostMode = 'localhost'
    )

    Write-Host "=== 6. Starting Expo Metro Dev Server (hot reload, port 8081, host=$HostMode) ===" -ForegroundColor Cyan
    Push-Location $mobileRoot
    try {
        $expoArgs = @('expo', 'start', '--dev-client', '--port', '8081')
        if ($HostMode -eq 'lan') {
            $expoArgs += @('--host', 'lan')
        }
        if ($ClearCache) {
            $expoArgs += '--clear'
        }
        & npx.cmd @expoArgs
    } finally {
        Pop-Location
    }
}

function Test-NativeApkNeedsRebuild {
    if (-not (Test-Path $debugApkPath)) {
        return $true
    }
    $apkTime = (Get-Item $debugApkPath).LastWriteTimeUtc
    $watchPaths = @(
        (Join-Path $mobileRoot 'package.json'),
        (Join-Path $mobileRoot 'app.json'),
        (Join-Path $mobileRoot 'android\app\build.gradle'),
        (Join-Path $mobileRoot 'android\app\src\main\AndroidManifest.xml')
    )
    foreach ($wp in $watchPaths) {
        if ((Test-Path $wp) -and ((Get-Item $wp).LastWriteTimeUtc -gt $apkTime)) {
            return $true
        }
    }
    return $false
}

function Invoke-PreviewDevFlow {
    param(
        [switch]$UseColdBoot,
        [switch]$DoRebuildApk,
        [switch]$DoHardRebuild,
        [switch]$DoClearMetro,
        [switch]$DoReleaseApk,
        [switch]$DoEmulatorOnly,
        [switch]$ExitAfterRelease
    )

    $null = Test-DockerBackendHealth
    $devices = @(Connect-AndroidPreviewDevice -UseColdBoot:$UseColdBoot)
    Configure-AdbPortsAndGps -DeviceSerials $devices

    $autoEmuOnly = [bool]$DoEmulatorOnly

    $targetApk = $debugApkPath
    if ($DoHardRebuild) {
        $targetApk = Invoke-GradleBuild -BuildMode 'HardRebuild' -UseEmulatorOnly:$autoEmuOnly
    } elseif ($DoReleaseApk) {
        $targetApk = Invoke-GradleBuild -BuildMode 'Release'
    } elseif ($DoRebuildApk -or -not (Test-Path $debugApkPath)) {
        $targetApk = Invoke-GradleBuild -BuildMode 'Debug' -UseEmulatorOnly:$autoEmuOnly
    }

    if ($DoReleaseApk) {
        Install-AndLaunchApk -ApkFile $targetApk -DeviceSerials $devices
        Write-Host "[OK] Standalone Release APK installed and running (no Metro terminal required): $targetApk" -ForegroundColor Green
        if ($ExitAfterRelease) { exit 0 }
        return
    }

    Stop-StaleMetroPort8081
    Install-ApkOnly -ApkFile $targetApk -DeviceSerials $devices
    Schedule-LaunchAfterMetroReady -DeviceSerials $devices
    Start-ExpoMetro -ClearCache:($DoClearMetro -or $DoHardRebuild)
}

function Invoke-HardRefreshFlow {
    $null = Test-DockerBackendHealth
    $devices = @(Connect-AndroidPreviewDevice)
    $hasClearBundle = [bool](Get-Command Clear-PhoneCorruptedDevBundle -ErrorAction SilentlyContinue)

    Write-Host "=== Force-stopping $appPackageId on active ADB device(s) ===" -ForegroundColor Cyan
    foreach ($serial in $devices) {
        & $adbExe -s $serial shell am force-stop $appPackageId | Out-Null
        Write-Host "[OK] Stopped $appPackageId on $serial." -ForegroundColor Green
        if ($hasClearBundle -and ($serial -notmatch '^emulator-\d+$')) {
            Clear-PhoneCorruptedDevBundle -Serial $serial
        }
    }

    Configure-AdbPortsAndGps -DeviceSerials $devices
    Stop-StaleMetroPort8081
    Schedule-LaunchAfterMetroReady -DeviceSerials $devices
    Start-ExpoMetro -ClearCache
}

function Stop-StaleMetroPort8081 {
    $listeners = @(Get-NetTCPConnection -LocalPort 8081 -State Listen -ErrorAction SilentlyContinue)
    foreach ($conn in $listeners) {
        $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
        if ($proc -and $proc.ProcessName -match '^(node|expo|cmd|powershell)$') {
            Write-Host "[i] Stopping previous Metro listener PID $($proc.Id) on port 8081 for fresh bundle..." -ForegroundColor Yellow
            Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
        }
    }
    $expoCache = Join-Path $mobileRoot '.expo'
    if (Test-Path $expoCache) {
        Remove-Item -Path $expoCache -Recurse -Force -ErrorAction SilentlyContinue
    }
    Start-Sleep -Milliseconds 500
}

function Connect-ExistingBuiltEmulatorOnly {
    $preferredAvd = if (Get-Command Resolve-TargetAvdName -ErrorAction SilentlyContinue) {
        Resolve-TargetAvdName -PreferredAvd $avdName
    } else {
        $avdName
    }
    Write-Host "=== 2. Attaching or Launching Existing Built Emulator ($preferredAvd) ===" -ForegroundColor Cyan
    $runningEmus = @(Get-ConnectedAdbDevices | Where-Object { $_ -match '^emulator-\d+$' })
    if ($runningEmus.Count -gt 0) {
        $label = $runningEmus -join ', '
        Write-Host "[OK] Existing running emulator detected: $label" -ForegroundColor Green
        return $runningEmus
    }

    if (-not (Test-Path $emulatorExe)) {
        throw "emulator.exe not found at $emulatorExe. Verify Android SDK installation."
    }

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $avdListRaw = & $emulatorExe -list-avds 2>&1 | Out-String
    } finally {
        $ErrorActionPreference = $prevPref
    }
    $builtAvds = @()
    foreach ($line in ($avdListRaw -split "`r?`n")) {
        $trimmed = $line.Trim()
        if ($trimmed -and $trimmed -notmatch '^(INFO|WARNING|ERROR)\b') {
            $builtAvds += $trimmed
        }
    }
    if ($builtAvds.Count -eq 0) {
        $avdHome = if (Get-Command Get-AvdHomePath -ErrorAction SilentlyContinue) {
            Get-AvdHomePath
        } elseif (-not [string]::IsNullOrWhiteSpace($env:ANDROID_AVD_HOME)) {
            $env:ANDROID_AVD_HOME
        } else {
            Join-Path $env:USERPROFILE '.android\avd'
        }
        if (Test-Path -LiteralPath $avdHome -PathType Container) {
            $iniFiles = @(Get-ChildItem -LiteralPath $avdHome -Filter '*.ini' -File -ErrorAction SilentlyContinue | Sort-Object Name)
            foreach ($ini in $iniFiles) {
                $builtAvds += $ini.BaseName
            }
        }
    }
    if ($builtAvds.Count -eq 0) {
        throw "No existing Android AVD found. Run preview-mobile.bat and create an emulator AVD first."
    }

    $targetAvd = if ($builtAvds -contains $preferredAvd) { $preferredAvd } else { $builtAvds[0] }
    Write-Host "Launching Existing Built Emulator ($targetAvd)..." -ForegroundColor Cyan
    $emuArgs = @(New-EmulatorLaunchArgs -TargetAvd $targetAvd)
    Start-Process -FilePath $emulatorExe -ArgumentList $emuArgs -WindowStyle Normal
    Write-Host "Waiting for Android emulator ($targetAvd) to boot..."
    Start-Sleep -Seconds 3
    $bootedEmu = Wait-ForEmulatorBootComplete
    Write-Host "[OK] Existing emulator $targetAvd ($bootedEmu) booted." -ForegroundColor Green
    return @(Get-ConnectedAdbDevices | Where-Object { $_ -match '^emulator-\d+$' })
}

function Invoke-ExistingEmulatorFreshBuildFlow {
    Write-Section "OPTION [0 / O]: LAUNCH EMULATOR + LATEST BUILD (EXISTING APK OR REBUILD + CLEAR METRO)"
    $null = Test-DockerBackendHealth
    $emuSerials = @(Connect-ExistingBuiltEmulatorOnly)
    if ($emuSerials.Count -eq 0) {
        throw "Failed to attach to an active Android emulator."
    }

    foreach ($serial in $emuSerials) {
        & $adbExe -s $serial shell am force-stop $appPackageId | Out-Null
    }
    Configure-AdbPortsAndGps -DeviceSerials $emuSerials

    Write-Host "=== 3A. Verifying Latest TypeScript Before Launching ===" -ForegroundColor Cyan
    Push-Location $mobileRoot
    try {
        & npm run typecheck
        if ($LASTEXITCODE -ne 0) {
            throw "TypeScript check failed (exit $LASTEXITCODE). Fix errors before launching."
        }
    } finally {
        Pop-Location
    }

    $targetApk = $debugApkPath
    if (Test-NativeApkNeedsRebuild) {
        Write-Host "[i] Native config changed or APK missing — building fresh Debug APK..." -ForegroundColor Yellow
        $targetApk = Invoke-GradleBuild -BuildMode 'Debug' -UseEmulatorOnly:$true
    } else {
        Write-Host "[OK] Existing APK is up to date ($debugApkPath). Skipping slow Gradle; installing APK + serving latest JS bundle via Metro --clear." -ForegroundColor Green
    }

    Stop-StaleMetroPort8081
    Install-ApkOnly -ApkFile $targetApk -DeviceSerials $emuSerials
    Schedule-LaunchAfterMetroReady -DeviceSerials $emuSerials
    Start-ExpoMetro -ClearCache
}

function Show-RebuildSubMenu {
    while ($true) {
        Write-Section "REBUILD THEN PREVIEW TEST RUN DEV"
        Write-Host "  [1] Fast Emulator-Only Debug APK (-PreactNativeArchitectures=x86_64) + Preview Dev"
        Write-Host "  [2] Universal Physical Phone + Emulator Debug APK (all ABIs) + Preview Dev"
        Write-Host "  [3] Full Hard Rebuild (expo prebuild --clean + gradlew clean assembleDebug) + Cold Boot + Preview Dev"
        Write-Host "  [4] Standalone Release APK (gradlew assembleRelease, no Metro needed)"
        Write-Host "  [0] Back"
        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray

        $rawSub = Read-Host "Select rebuild option [0-4]"
        if ($null -eq $rawSub) { return }
        $subChoice = $rawSub.Trim()
        try {
            switch ($subChoice) {
                '1' {
                    Invoke-PreviewDevFlow -DoRebuildApk -DoEmulatorOnly -DoClearMetro
                    Pause-Launcher
                }
                '2' {
                    Invoke-PreviewDevFlow -DoRebuildApk -DoClearMetro
                    Pause-Launcher
                }
                '3' {
                    Invoke-PreviewDevFlow -DoHardRebuild -UseColdBoot -DoClearMetro
                    Pause-Launcher
                }
                '4' {
                    Invoke-PreviewDevFlow -DoReleaseApk
                    Pause-Launcher
                }
                '0' { return }
                default {
                    Write-Host "[!] Invalid selection. Choose 0-4." -ForegroundColor Yellow
                }
            }
        } catch {
            Write-Host "[X] $($_.Exception.Message)" -ForegroundColor Red
            Pause-Launcher
        }
    }
}

function Invoke-BackendVerificationTests {
    Write-Host "=== Running Backend Verification Tests ===" -ForegroundColor Cyan
    if (-not (Test-Path $backendTestProj)) {
        throw "Backend test project not found at $backendTestProj"
    }
    & dotnet test $backendTestProj --verbosity minimal
    if ($LASTEXITCODE -ne 0) {
        throw "dotnet test failed with exit code $LASTEXITCODE"
    }
    Write-Host "[OK] Backend tests passed." -ForegroundColor Green
}

function Invoke-MobileVerificationChecks {
    Write-Host "=== Running Mobile Verification Checks ===" -ForegroundColor Cyan
    Push-Location $mobileRoot
    try {
        Write-Host "[i] 1/3 Running npm run typecheck..." -ForegroundColor Cyan
        & npm run typecheck
        if ($LASTEXITCODE -ne 0) {
            throw "npm run typecheck failed with exit code $LASTEXITCODE"
        }
        Write-Host "[OK] TypeScript check passed." -ForegroundColor Green

        Write-Host "[i] 2/3 Running npx expo-doctor..." -ForegroundColor Cyan
        & npx.cmd --yes expo-doctor
        if ($LASTEXITCODE -ne 0) {
            throw "expo-doctor reported issues (exit code $LASTEXITCODE)"
        }
        Write-Host "[OK] expo-doctor passed." -ForegroundColor Green

        Write-Host "[i] 3/3 Running static clean check (conflict markers & JSON validity)..." -ForegroundColor Cyan
        $scanTargets = @()
        $srcDir = Join-Path $mobileRoot 'src'
        if (Test-Path $srcDir) {
            $scanTargets += Get-ChildItem -Path $srcDir -Recurse -File -Include *.ts,*.tsx,*.js,*.jsx,*.json
        }
        $appTsx = Join-Path $mobileRoot 'App.tsx'
        if (Test-Path $appTsx) { $scanTargets += Get-Item $appTsx }

        $conflicts = @()
        if ($scanTargets.Count -gt 0) {
            $conflicts = $scanTargets | Select-String -Pattern '^(<<<<<<<|=======$|>>>>>>>)'
        }
        if ($conflicts.Count -gt 0) {
            $conflicts | Select-Object -First 10 | ForEach-Object {
                Write-Host "  $($_.Path):$($_.LineNumber): $($_.Line.Trim())" -ForegroundColor Red
            }
            throw "Unresolved merge conflict markers found in mobile source."
        }

        foreach ($jsonName in @('package.json', 'app.json', 'tsconfig.json')) {
            $jsonPath = Join-Path $mobileRoot $jsonName
            if (Test-Path $jsonPath) {
                $null = (Get-Content -Path $jsonPath -Raw -Encoding UTF8) | ConvertFrom-Json
            }
        }
        Write-Host "[OK] Static clean check passed." -ForegroundColor Green
    } finally {
        Pop-Location
    }
}

function Show-VerificationTestsMenu {
    while ($true) {
        Write-Section "RUN VERIFICATION TESTS"
        Write-Host "  [1] Backend Tests (dotnet test ...\Testing\Backend\Backend.Tests.csproj --verbosity minimal)"
        Write-Host "  [2] Mobile Checks (npm run typecheck, npx expo-doctor, static clean check)"
        Write-Host "  [3] Both Backend & Mobile Checks"
        Write-Host "  [0] Back"
        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray

        $rawChoice = Read-Host "Select verification option [0-3]"
        if ($null -eq $rawChoice) { return }
        $choice = $rawChoice.Trim()
        try {
            switch ($choice) {
                '1' {
                    Invoke-BackendVerificationTests
                    Pause-Launcher
                }
                '2' {
                    Invoke-MobileVerificationChecks
                    Pause-Launcher
                }
                '3' {
                    Invoke-BackendVerificationTests
                    Invoke-MobileVerificationChecks
                    Pause-Launcher
                }
                '0' { return }
                default {
                    Write-Host "[!] Invalid selection. Choose 0-3." -ForegroundColor Yellow
                }
            }
        } catch {
            Write-Host "[X] $($_.Exception.Message)" -ForegroundColor Red
            Pause-Launcher
        }
    }
}
