function Get-AvdHomePath {
    if (-not [string]::IsNullOrWhiteSpace($env:ANDROID_AVD_HOME)) {
        return $env:ANDROID_AVD_HOME
    }
    return (Join-Path $env:USERPROFILE '.android\avd')
}

function Resolve-TargetAvdName {
    param(
        [string]$PreferredAvd = 'ResQTrack_Pixel8_API37'
    )

    $preferred = if (-not [string]::IsNullOrWhiteSpace($PreferredAvd)) { $PreferredAvd.Trim() } else { 'ResQTrack_Pixel8_API37' }
    $avdHome = Get-AvdHomePath

    if (Test-Path -LiteralPath (Join-Path $avdHome "$preferred.ini")) {
        return $preferred
    }

    if ((Get-Variable -Name emulatorExe -ErrorAction SilentlyContinue) -and -not [string]::IsNullOrWhiteSpace($emulatorExe) -and (Test-Path -LiteralPath $emulatorExe)) {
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
        if ($builtAvds -contains $preferred) {
            return $preferred
        }
        if ($builtAvds.Count -gt 0) {
            return $builtAvds[0]
        }
    }

    if (Test-Path -LiteralPath $avdHome -PathType Container) {
        $iniFiles = @(Get-ChildItem -LiteralPath $avdHome -Filter '*.ini' -File -ErrorAction SilentlyContinue | Sort-Object Name)
        if ($iniFiles.Count -gt 0) {
            return $iniFiles[0].BaseName
        }
    }

    return $preferred
}

function Get-HostWebcamList {
    param(
        [string]$TargetAvd = $avdName
    )

    if (-not (Test-Path $emulatorExe)) {
        throw "emulator.exe not found at $emulatorExe. Verify Android SDK installation."
    }

    $effectiveAvd = if ($TargetAvd) { $TargetAvd } else { Resolve-TargetAvdName -PreferredAvd $avdName }
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $raw = & $emulatorExe -avd $effectiveAvd -webcam-list 2>&1 | Out-String
    } finally {
        $ErrorActionPreference = $prevPref
    }

    $webcams = @()
    foreach ($line in ($raw -split "`r?`n")) {
        if ($line -match "Camera\s+'([^']+)'\s+.*?specified by label as\s+'(webcam\d+)'.*?pixel format\s+'([^']+)'") {
            $webcams += [PSCustomObject]@{
                Label  = $Matches[2]
                Name   = $Matches[1]
                Format = $Matches[3]
            }
        }
    }
    return $webcams
}

function Sync-EmulatorCameraConfig {
    param(
        [string]$TargetAvd = $avdName,
        [ValidateSet('auto', 'webcam0', 'emulated')]
        [string]$FrontMode = 'auto',
        [ValidateSet('auto', 'webcam0', 'virtualscene', 'emulated')]
        [string]$BackMode = 'auto'
    )

    $effectiveAvd = if ($TargetAvd) { $TargetAvd } else { $avdName }
    $avdHome = if (-not [string]::IsNullOrWhiteSpace($env:ANDROID_AVD_HOME)) { $env:ANDROID_AVD_HOME } else { Join-Path $env:USERPROFILE '.android\avd' }
    $configPath = Join-Path $avdHome "$effectiveAvd.avd\config.ini"
    if (-not (Test-Path -LiteralPath $configPath)) {
        $fallbackAvd = Resolve-TargetAvdName -PreferredAvd $effectiveAvd
        $fallbackConfigPath = Join-Path $avdHome "$fallbackAvd.avd\config.ini"
        if ($fallbackAvd -ne $effectiveAvd -and (Test-Path -LiteralPath $fallbackConfigPath)) {
            $effectiveAvd = $fallbackAvd
            $configPath = $fallbackConfigPath
        }
    }
    if (-not (Test-Path -LiteralPath $configPath)) {
        throw "AVD config.ini not found at $configPath"
    }

    $webcams = @(Get-HostWebcamList -TargetAvd $effectiveAvd)
    $primaryWebcam = if ($webcams.Count -gt 0) { $webcams[0] } else { $null }

    if ($FrontMode -eq 'auto') {
        $front = if ($null -ne $primaryWebcam) { $primaryWebcam.Label } else { 'emulated' }
    } elseif ($FrontMode -eq 'webcam0' -and $null -eq $primaryWebcam) {
        Write-Host "[!] No host webcam found for FrontMode 'webcam0'. Falling back to 'emulated'." -ForegroundColor Yellow
        $front = 'emulated'
    } else {
        $front = $FrontMode
    }

    if ($BackMode -eq 'auto') {
        $back = 'virtualscene'
    } elseif ($BackMode -eq 'webcam0' -and $null -eq $primaryWebcam) {
        Write-Host "[!] No host webcam found for BackMode 'webcam0'. Falling back to 'virtualscene'." -ForegroundColor Yellow
        $back = 'virtualscene'
    } else {
        $back = $BackMode
    }

    $originalLines = @([System.IO.File]::ReadAllLines($configPath))
    $newLines = New-Object System.Collections.Generic.List[string]
    $foundFront = $false
    $foundBack = $false
    $changed = $false

    foreach ($line in $originalLines) {
        if ($line -match '^\s*hw\.camera\.front\s*=\s*(.*)$') {
            $oldVal = $Matches[1].Trim()
            if (-not $foundFront) {
                $newLines.Add("hw.camera.front=$front")
                $foundFront = $true
                if ($oldVal -ne $front) { $changed = $true }
            } else {
                $changed = $true
            }
            continue
        }
        if ($line -match '^\s*hw\.camera\.back\s*=\s*(.*)$') {
            $oldVal = $Matches[1].Trim()
            if (-not $foundBack) {
                $newLines.Add("hw.camera.back=$back")
                $foundBack = $true
                if ($oldVal -ne $back) { $changed = $true }
            } else {
                $changed = $true
            }
            continue
        }
        $newLines.Add($line)
    }

    if (-not $foundFront) {
        $newLines.Add("hw.camera.front=$front")
        $changed = $true
    }
    if (-not $foundBack) {
        $newLines.Add("hw.camera.back=$back")
        $changed = $true
    }

    if ($changed) {
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllLines($configPath, $newLines.ToArray(), $utf8NoBom)
    }

    return [PSCustomObject]@{
        AvdName     = $effectiveAvd
        ConfigPath  = $configPath
        Front       = $front
        Back        = $back
        WebcamLabel = $(if ($null -ne $primaryWebcam) { $primaryWebcam.Label } else { '' })
        WebcamName  = $(if ($null -ne $primaryWebcam) { $primaryWebcam.Name } else { '' })
        Changed     = $changed
    }
}

function Get-DeviceCameraHardwareReport {
    param(
        [Parameter(Mandatory)]
        [string]$Serial
    )

    if (-not (Test-Path $adbExe)) {
        throw "adb.exe not found at $adbExe. Verify Android SDK installation."
    }

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $modelRaw = & $adbExe -s $Serial shell getprop ro.product.model 2>&1 | Out-String
        $camRaw = & $adbExe -s $Serial shell dumpsys media.camera 2>&1 | Out-String
        $pkgRaw = & $adbExe -s $Serial shell dumpsys package $appPackageId 2>&1 | Out-String
        $appOpsRaw = ((& $adbExe -s $Serial shell appops get $appPackageId CAMERA 2>&1) | ForEach-Object { "$_" }) -join "`n"
        $sensorRaw = & $adbExe -s $Serial shell dumpsys sensor_privacy 2>&1 | Out-String
    } finally {
        $ErrorActionPreference = $prevPref
    }

    $model = $modelRaw.Trim()
    if (-not $model) { $model = 'Unknown' }

    $frontCount = 0
    $backCount = 0
    $reportedTotal = 0
    $deviceMapCount = 0

    foreach ($line in ($camRaw -split "`r?`n")) {
        if ($line -match '^\s*Number of camera devices:\s*(\d+)') {
            $reportedTotal = [int]$Matches[1]
            continue
        }
        if ($line -match '^\s*Device\s+\d+\s+maps\s+to\s+') {
            $deviceMapCount++
            continue
        }
        if ($line -match '^\s*Facing:\s*(Front|Back)\b') {
            if ($Matches[1] -ieq 'Front') {
                $frontCount++
            } elseif ($Matches[1] -ieq 'Back') {
                $backCount++
            }
            continue
        }
        if ($line -match 'Camera ID:\s*\S+.*?\bFacing:\s*(Front|Back)\b') {
            if ($Matches[1] -ieq 'Front') {
                $frontCount++
            } elseif ($Matches[1] -ieq 'Back') {
                $backCount++
            }
        }
    }

    $total = if ($reportedTotal -gt 0) {
        $reportedTotal
    } elseif (($frontCount + $backCount) -gt 0) {
        $frontCount + $backCount
    } else {
        $deviceMapCount
    }

    $permGranted = $false
    foreach ($line in ($pkgRaw -split "`r?`n")) {
        if ($line -match 'android\.permission\.CAMERA:\s*granted=true') {
            $permGranted = $true
            break
        }
    }

    $appOpsMode = 'unknown'
    if ($appOpsRaw -match 'CAMERA:\s*([a-zA-Z_]+)') {
        $appOpsMode = $Matches[1].ToLower()
    } elseif ($appOpsRaw -match 'No operations') {
        $appOpsMode = 'default'
    } elseif ($appOpsRaw -match 'No UID for') {
        $appOpsMode = 'not-installed'
    } elseif ($appOpsRaw.Trim()) {
        $appOpsMode = $appOpsRaw.Trim()
    }

    $sensorBlocked = $false
    $inCameraSensorBlock = $false
    $sawSensorTag = $false
    foreach ($line in ($sensorRaw -split "`r?`n")) {
        if ($line -match 'sensor\s*=\s*(\d+|[A-Za-z_]+)') {
            $sawSensorTag = $true
            $tag = $Matches[1]
            $inCameraSensorBlock = ($tag -eq '2' -or $tag -ieq 'CAMERA')
        }
        if ($line -match '(sensor\s*=\s*2\b|sensor\s*=\s*CAMERA\b|\bCAMERA\b)' -and $line -match '(is_?[Ee]nabled\s*=\s*true|enabled\s*=\s*true|:\s*true\b)') {
            $sensorBlocked = $true
            break
        }
        if ($inCameraSensorBlock -and $line -match '(is_?[Ee]nabled\s*=\s*true|enabled\s*=\s*true)') {
            $sensorBlocked = $true
            break
        }
        if (-not $sawSensorTag -and $line -match '^\s*(is_?[Ee]nabled|enabled)\s*=\s*true\b') {
            $sensorBlocked = $true
            break
        }
    }

    return [PSCustomObject]@{
        Serial                  = $Serial
        Model                   = $model
        FrontCount              = $frontCount
        BackCount               = $backCount
        TotalCameraSlots        = $total
        CameraPermissionGranted = $permGranted
        AppOpsMode              = $appOpsMode
        SensorPrivacyBlocked    = $sensorBlocked
    }
}

$script:OemGuideRegistry = [ordered]@{
    'Xiaomi/Redmi/POCO' = [PSCustomObject]@{
        OemFamily     = 'Xiaomi/Redmi/POCO'
        MatchPattern  = '(?i)\b(xiaomi|redmi|poco|miui|hyperos)\b'
        DevModePath   = 'Settings -> About phone/tablet -> tap [OS version / MIUI version] 7x -> Additional settings -> Developer options'
        UsbInstallTip = 'Enable [USB debugging], [Install via USB], and [USB debugging (Security settings)] (Xiaomi account/SIM may be required).'
        CameraPermTip = 'MIUI / HyperOS hint: Enable [Developer options -> USB debugging (Security settings)] or grant Camera manually via [Settings -> Apps -> Permissions -> Camera -> Allow].'
    }
    'Samsung' = [PSCustomObject]@{
        OemFamily     = 'Samsung'
        MatchPattern  = '(?i)\b(samsung)\b'
        DevModePath   = 'Settings -> About phone/tablet -> Software information -> tap [Build number] 7x -> Developer options'
        UsbInstallTip = 'Enable [USB debugging]; on One UI 6+, turn OFF [Security and privacy -> Auto Blocker] if ADB APK install is blocked.'
        CameraPermTip = 'Samsung hint: Check Quick Settings [Camera access] tile and [Settings -> Apps -> ResQTrack -> Permissions -> Camera -> Allow].'
    }
    'OPPO/Realme/OnePlus' = [PSCustomObject]@{
        OemFamily     = 'OPPO/Realme/OnePlus'
        MatchPattern  = '(?i)\b(oppo|realme|oneplus)\b'
        DevModePath   = 'Settings -> About device -> Version -> tap [Build number] 7x -> Additional settings (or System) -> Developer options'
        UsbInstallTip = 'Enable [USB debugging] and turn ON [Disable permission monitoring] at the bottom of Developer options.'
        CameraPermTip = 'OPPO/Realme/OnePlus hint: Turn ON [Developer options -> Disable permission monitoring] so ADB can grant permissions, or allow Camera in App management.'
    }
    'Vivo/iQOO' = [PSCustomObject]@{
        OemFamily     = 'Vivo/iQOO'
        MatchPattern  = '(?i)\b(vivo|iqoo)\b'
        DevModePath   = 'Settings -> About phone -> Software information -> tap [Build number] 7x -> System management -> Developer options'
        UsbInstallTip = 'Enable [USB debugging] and [USB debugging (Security settings)] / [Allow ADB installation] if prompted in Developer options.'
        CameraPermTip = 'Vivo/iQOO hint: Allow Camera in [Settings -> Apps -> Permissions -> Camera] and check iManager app permissions.'
    }
    'Huawei/Honor' = [PSCustomObject]@{
        OemFamily     = 'Huawei/Honor'
        MatchPattern  = '(?i)\b(huawei|honor)\b'
        DevModePath   = 'Settings -> About phone/tablet -> tap [Build number] 7x -> System & updates -> Developer options'
        UsbInstallTip = 'Enable [USB debugging] AND [Allow ADB debugging in charge only mode] in Developer options.'
        CameraPermTip = 'Huawei/Honor hint: Enable [Allow ADB debugging in charge only mode] and grant Camera in [Settings -> Apps -> Permissions -> Camera].'
    }
    'Google/Motorola/Lenovo/AOSP' = [PSCustomObject]@{
        OemFamily     = 'Google/Motorola/Lenovo/AOSP'
        MatchPattern  = '.*'
        DevModePath   = 'Settings -> About phone/tablet -> tap [Build number] 7x -> System -> Developer options'
        UsbInstallTip = 'Enable [USB debugging] and switch USB notification mode to [File Transfer / MTP].'
        CameraPermTip = 'Grant Camera manually via [Settings -> Apps -> ResQTrack -> Permissions -> Camera -> Allow while using the app].'
    }
}

function Get-AndroidDeviceProfile {
    param(
        [Parameter(Mandatory)]
        [string]$Serial
    )

    if (-not (Test-Path $adbExe)) {
        throw "adb.exe not found at $adbExe. Verify Android SDK installation."
    }

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $manufacturer = (& $adbExe -s $Serial shell getprop ro.product.manufacturer 2>$null | Out-String).Trim()
        $brand = (& $adbExe -s $Serial shell getprop ro.product.brand 2>$null | Out-String).Trim()
        $model = (& $adbExe -s $Serial shell getprop ro.product.model 2>$null | Out-String).Trim()
        $androidVer = (& $adbExe -s $Serial shell getprop ro.build.version.release 2>$null | Out-String).Trim()
        $sdkRaw = (& $adbExe -s $Serial shell getprop ro.build.version.sdk 2>$null | Out-String).Trim()
        $abiList = (& $adbExe -s $Serial shell getprop ro.product.cpu.abilist 2>$null | Out-String).Trim()
        $characteristics = (& $adbExe -s $Serial shell getprop ro.build.characteristics 2>$null | Out-String).Trim()
        $wmSizeRaw = (& $adbExe -s $Serial shell wm size 2>$null | Out-String).Trim()
        $wmDensityRaw = (& $adbExe -s $Serial shell wm density 2>$null | Out-String).Trim()
    } finally {
        $ErrorActionPreference = $prevPref
    }

    if (-not $manufacturer) { $manufacturer = 'Unknown' }
    if (-not $brand) { $brand = $manufacturer }
    if (-not $model) { $model = 'Unknown' }
    if (-not $androidVer) { $androidVer = 'Unknown' }
    if (-not $abiList) { $abiList = 'unknown' }

    $apiLevel = 0
    [void][int]::TryParse($sdkRaw, [ref]$apiLevel)

    $widthPx = 0
    $heightPx = 0
    if ($wmSizeRaw -match 'Physical size:\s*(\d+)x(\d+)') {
        $widthPx = [int]$Matches[1]
        $heightPx = [int]$Matches[2]
    } elseif ($wmSizeRaw -match '(\d+)x(\d+)') {
        $widthPx = [int]$Matches[1]
        $heightPx = [int]$Matches[2]
    }

    $densityDpi = 0
    if ($wmDensityRaw -match 'Physical density:\s*(\d+)') {
        $densityDpi = [int]$Matches[1]
    } elseif ($wmDensityRaw -match '(\d+)') {
        $densityDpi = [int]$Matches[1]
    }

    $shortestPx = if ($widthPx -gt 0 -and $heightPx -gt 0) { [Math]::Min($widthPx, $heightPx) } else { 0 }
    $shortestDp = if ($shortestPx -gt 0 -and $densityDpi -gt 0) {
        [Math]::Round(($shortestPx / ($densityDpi / 160.0)), 1)
    } else {
        0
    }

    $formFactor = if (($characteristics -match 'tablet') -or ($shortestDp -ge 600)) {
        'Tablet'
    } elseif (($characteristics -match 'fold|hinge') -or ($shortestDp -ge 500)) {
        'Foldable/Large'
    } else {
        'Phone'
    }

    $probeText = "$manufacturer $brand $model"
    $resolvedOem = 'Google/Motorola/Lenovo/AOSP'
    foreach ($oemKey in $script:OemGuideRegistry.Keys) {
        if ($oemKey -eq 'Google/Motorola/Lenovo/AOSP') { continue }
        $entry = $script:OemGuideRegistry[$oemKey]
        if ($probeText -match $entry.MatchPattern) {
            $resolvedOem = $oemKey
            break
        }
    }

    $screenSizeText = if ($widthPx -gt 0 -and $heightPx -gt 0) { "${widthPx}x${heightPx}" } else { 'unknown' }

    return [PSCustomObject]@{
        Serial          = $Serial
        IsEmulator      = ($Serial -match '^emulator-\d+$')
        Manufacturer    = $manufacturer
        Brand           = $brand
        Model           = $model
        AndroidVersion  = $androidVer
        ApiLevel        = $apiLevel
        AbiList         = $abiList
        Characteristics = $characteristics
        ScreenSize      = $screenSizeText
        DensityDpi      = $densityDpi
        ShortestDp      = $shortestDp
        FormFactor      = $formFactor
        OemFamily       = $resolvedOem
        OemGuide        = $script:OemGuideRegistry[$resolvedOem]
    }
}

function Enable-DeviceCameras {
    param(
        [Parameter(Mandatory)]
        [string]$Serial,
        [switch]$QuietOnSuccess
    )

    if (-not (Test-Path $adbExe)) {
        throw "adb.exe not found at $adbExe. Verify Android SDK installation."
    }

    $profile = Get-AndroidDeviceProfile -Serial $Serial
    $api = $profile.ApiLevel

    $permsToGrant = New-Object System.Collections.Generic.List[string]
    if ($api -eq 0 -or $api -ge 23) {
        $permsToGrant.Add('android.permission.CAMERA')
        $permsToGrant.Add('android.permission.ACCESS_FINE_LOCATION')
        $permsToGrant.Add('android.permission.ACCESS_COARSE_LOCATION')
        $permsToGrant.Add('android.permission.RECORD_AUDIO')
    }
    if ($api -ge 29) {
        $permsToGrant.Add('android.permission.ACCESS_BACKGROUND_LOCATION')
    }
    if ($api -ge 33) {
        $permsToGrant.Add('android.permission.POST_NOTIFICATIONS')
        $permsToGrant.Add('android.permission.READ_MEDIA_IMAGES')
    } elseif ($api -ge 23 -and $api -le 32) {
        $permsToGrant.Add('android.permission.READ_EXTERNAL_STORAGE')
    }

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        foreach ($perm in $permsToGrant) {
            & $adbExe -s $Serial shell pm grant $appPackageId $perm 2>$null | Out-Null
        }
        if ($api -eq 0 -or $api -ge 23) {
            & $adbExe -s $Serial shell appops set $appPackageId CAMERA allow 2>$null | Out-Null
        }
    } finally {
        $ErrorActionPreference = $prevPref
    }

    $report = Get-DeviceCameraHardwareReport -Serial $Serial
    $appOpsAllowed = ($report.AppOpsMode -in @('allow', 'default', 'foreground'))
    $isTablet = ($profile.FormFactor -eq 'Tablet')
    $hasCameras = if ($isTablet) {
        ($report.FrontCount + $report.BackCount) -ge 1
    } else {
        ($report.FrontCount -gt 0 -and $report.BackCount -gt 0)
    }

    $allOk = (
        $hasCameras -and
        $report.CameraPermissionGranted -and
        $appOpsAllowed -and
        -not $report.SensorPrivacyBlocked
    )

    if ($QuietOnSuccess -and $allOk) {
        Write-Host "[OK] [$Serial] ($($profile.Brand) $($profile.Model) | $($profile.FormFactor) | Android $($profile.AndroidVersion)/API $api) Cameras ready: Front=$($report.FrontCount), Back=$($report.BackCount), CAMERA=granted, AppOps=$($report.AppOpsMode)" -ForegroundColor Green
        return $report
    }

    $statusColor = if ($allOk) { 'Green' } else { 'Yellow' }
    $frontColor = if ($report.FrontCount -gt 0) { 'Green' } elseif ($isTablet -and $report.BackCount -gt 0) { 'Yellow' } else { 'Red' }
    $backColor = if ($report.BackCount -gt 0) { 'Green' } elseif ($isTablet -and $report.FrontCount -gt 0) { 'Yellow' } else { 'Red' }

    Write-Host "  Device Serial   : $Serial" -ForegroundColor Cyan
    Write-Host "  Brand / Model   : $($profile.Brand) / $($profile.Model) ($($profile.Manufacturer)) [$($profile.OemFamily)]" -ForegroundColor White
    Write-Host "  Form Factor     : $($profile.FormFactor) ($($profile.ScreenSize) @ $($profile.DensityDpi)dpi, $($profile.ShortestDp)dp)" -ForegroundColor White
    Write-Host "  Android OS      : Android $($profile.AndroidVersion) / API $api" -ForegroundColor White
    Write-Host "  ABIs            : $($profile.AbiList)" -ForegroundColor DarkGray
    Write-Host "  Front Cameras   : $($report.FrontCount)" -ForegroundColor $frontColor
    Write-Host "  Back Cameras    : $($report.BackCount)" -ForegroundColor $backColor
    Write-Host "  Total Slots     : $($report.TotalCameraSlots)" -ForegroundColor DarkGray
    Write-Host "  CAMERA Perm     : $(if ($report.CameraPermissionGranted) { 'granted' } else { 'DENIED' })" -ForegroundColor $(if ($report.CameraPermissionGranted) { 'Green' } else { 'Red' })
    Write-Host "  Runtime Grants  : $($permsToGrant.Count) API-$api permissions synced (CAMERA, GPS, Audio, Storage/Media)" -ForegroundColor DarkGray
    Write-Host "  AppOps CAMERA   : $($report.AppOpsMode)" -ForegroundColor $(if ($appOpsAllowed) { 'Green' } else { 'Red' })
    Write-Host "  Sensor Privacy  : $(if ($report.SensorPrivacyBlocked) { 'BLOCKED (Camera access disabled in Quick Settings / Privacy)' } else { 'OK (Unblocked)' })" -ForegroundColor $(if ($report.SensorPrivacyBlocked) { 'Red' } else { 'Green' })

    if ($report.SensorPrivacyBlocked) {
        Write-Host "[!] Camera Sensor Privacy is ON for $Serial. Swipe down Quick Settings and turn Camera Access back ON." -ForegroundColor Red
    }

    if (-not $report.CameraPermissionGranted -or -not $appOpsAllowed) {
        Write-Host "[!] $($profile.OemGuide.CameraPermTip)" -ForegroundColor Yellow
    }

    if ($isTablet -and $hasCameras -and ($report.FrontCount -eq 0 -or $report.BackCount -eq 0)) {
        Write-Host "[i] Single-camera Tablet hardware detected (Front=$($report.FrontCount), Back=$($report.BackCount)) - accepted." -ForegroundColor Cyan
    } elseif (-not $hasCameras -and $profile.IsEmulator) {
        Write-Host "[!] Emulator camera slot missing. Run [C] -> [1] to set Front=webcam0 & Back=virtualscene and restart emulator." -ForegroundColor Yellow
    }

    if ($allOk) {
        Write-Host "[OK] [$Serial] Cameras verified and runtime permissions active." -ForegroundColor $statusColor
    }

    return $report
}

function Clear-PhoneCorruptedDevBundle {
    param(
        [Parameter(Mandatory)]
        [string]$Serial,
        [switch]$Quiet
    )

    if (-not (Test-Path $adbExe)) {
        throw "adb.exe not found at $adbExe. Verify Android SDK installation."
    }

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $out = & $adbExe -s $Serial shell "run-as $appPackageId rm -rf files/BridgelessReactNativeDevBundle.js cache/http* 2>/dev/null" 2>&1 | Out-String
        $exitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevPref
    }

    if ($exitCode -eq 0) {
        if (-not $Quiet) {
            Write-Host "[OK] [$Serial] Purged cached dev JS bundle & HTTP cache (login/session preserved)." -ForegroundColor Green
        }
        return $true
    }

    if (-not $Quiet) {
        Write-Host "[!] [$Serial] Failed to purge dev bundle via run-as $appPackageId (exit $exitCode): $($out.Trim())" -ForegroundColor Yellow
    }
    return $false
}

function Get-PcLanIpv4Address {
    param([string]$TargetDeviceIp = '')

    $candidates = @()
    try {
        $addrs = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop)
        foreach ($addr in $addrs) {
            $alias = $addr.InterfaceAlias
            $ip = $addr.IPAddress
            if (-not $ip -or -not $alias) { continue }
            if ($ip -like '127.*' -or $ip -like '169.254.*') { continue }
            if ($alias -match 'Loopback|vEthernet|WSL|Hyper-V|Bluetooth') { continue }
            $isHotspotIp = ($ip -like '192.168.137.*')
            $preferHotspot = ($TargetDeviceIp -match '^192\.168\.137\.')
            if ($alias -like 'Local Area Connection*' -and -not ($preferHotspot -and $isHotspotIp)) { continue }
            if ($addr.AddressState -and $addr.AddressState -ne 'Preferred') { continue }

            $rank = if ($preferHotspot -and $isHotspotIp) {
                0
            } elseif ($alias -match 'Wi-Fi') {
                1
            } elseif ($alias -match 'Ethernet') {
                2
            } else {
                3
            }

            $candidates += [PSCustomObject]@{
                Rank      = $rank
                Alias     = $alias
                IPAddress = $ip
            }
        }
    } catch {
        return ''
    }

    if ($candidates.Count -eq 0) {
        return ''
    }

    $best = $candidates | Sort-Object Rank, Alias | Select-Object -First 1
    return $best.IPAddress
}

function Set-PhoneMetroDebugHost {
    param(
        [Parameter(Mandatory)]
        [string]$Serial,
        [string]$DebugHost = ''
    )

    if (-not (Test-Path $adbExe)) {
        throw "adb.exe not found at $adbExe. Verify Android SDK installation."
    }

    $prefsFile = "shared_prefs/${appPackageId}_preferences.xml"
    $trimmedHost = if ($null -ne $DebugHost) { $DebugHost.Trim() } else { '' }

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $existingRaw = & $adbExe -s $Serial shell "run-as $appPackageId cat $prefsFile 2>/dev/null" 2>&1 | Out-String
        $readCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevPref
    }

    $hasExistingXml = ($readCode -eq 0) -and ($existingRaw -match '<map[\s>]')
    if (-not $trimmedHost -and -not $hasExistingXml) {
        Write-Host "[OK] [$Serial] debug_http_host is already clear (defaults to localhost:8081 over ADB reverse)." -ForegroundColor Green
        return $true
    }

    $newXmlContent = ''
    $parsedExisting = $false
    if ($hasExistingXml) {
        try {
            $xmlDoc = New-Object System.Xml.XmlDocument
            $xmlDoc.PreserveWhitespace = $false
            $xmlDoc.LoadXml($existingRaw.Trim())
            $mapNode = $xmlDoc.SelectSingleNode('/map')
            if ($null -ne $mapNode) {
                $existingNode = $xmlDoc.SelectSingleNode("/map/string[@name='debug_http_host']")
                if (-not $trimmedHost) {
                    if ($null -ne $existingNode) {
                        $null = $mapNode.RemoveChild($existingNode)
                    }
                } else {
                    if ($null -eq $existingNode) {
                        $existingNode = $xmlDoc.CreateElement('string')
                        $nameAttr = $xmlDoc.CreateAttribute('name')
                        $nameAttr.Value = 'debug_http_host'
                        $null = $existingNode.Attributes.Append($nameAttr)
                        $null = $mapNode.AppendChild($existingNode)
                    }
                    $existingNode.InnerText = $trimmedHost
                }

                if (-not $trimmedHost -and $mapNode.ChildNodes.Count -eq 0) {
                    $null = & $adbExe -s $Serial shell "run-as $appPackageId rm -f $prefsFile 2>/dev/null" 2>&1
                    Write-Host "[OK] [$Serial] Removed empty $prefsFile (defaults to localhost:8081 via ADB reverse)." -ForegroundColor Green
                    return $true
                }

                $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
                $ms = New-Object System.IO.MemoryStream
                $xws = New-Object System.Xml.XmlWriterSettings
                $xws.Indent = $true
                $xws.IndentChars = '    '
                $xws.Encoding = $utf8NoBom
                $xw = [System.Xml.XmlWriter]::Create($ms, $xws)
                $xmlDoc.Save($xw)
                $xw.Flush()
                $xw.Close()
                $newXmlContent = $utf8NoBom.GetString($ms.ToArray()) + "`n"
                $ms.Dispose()
                $parsedExisting = $true
            }
        } catch {
            $parsedExisting = $false
        }
    }

    if (-not $parsedExisting) {
        if (-not $trimmedHost) {
            $newXmlContent = "<?xml version='1.0' encoding='utf-8' standalone='yes' ?>`n<map />`n"
        } else {
            $escapedHost = [System.Security.SecurityElement]::Escape($trimmedHost)
            $newXmlContent = "<?xml version='1.0' encoding='utf-8' standalone='yes' ?>`n<map>`n    <string name=`"debug_http_host`">$escapedHost</string>`n</map>`n"
        }
    }

    $b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($newXmlContent))
    $remoteCmd = "run-as $appPackageId sh -c 'mkdir -p shared_prefs; printf %s $b64 | base64 -d > $prefsFile'"

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $writeOut = & $adbExe -s $Serial shell $remoteCmd 2>&1 | Out-String
        $writeCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevPref
    }

    if ($writeCode -ne 0) {
        Write-Host "[!] [$Serial] Failed to update debug_http_host via run-as $appPackageId (exit $writeCode): $($writeOut.Trim())" -ForegroundColor Yellow
        return $false
    }

    if (-not $trimmedHost) {
        Write-Host "[OK] [$Serial] Cleared debug_http_host (React Native will use localhost:8081 via ADB reverse)." -ForegroundColor Green
    } else {
        Write-Host "[OK] [$Serial] Set debug_http_host='$trimmedHost' in $prefsFile." -ForegroundColor Green
    }
    return $true
}

function Restart-RunningEmulatorIfConfirmed {
    param(
        [string]$TargetAvd = $avdName,
        [bool]$ConfigChanged = $false,
        [string]$FrontCamera = '',
        [string]$BackCamera = ''
    )

    $effectiveAvd = Resolve-TargetAvdName -PreferredAvd $(if ($TargetAvd) { $TargetAvd } else { $avdName })

    $runningEmus = @(Get-ConnectedAdbDevices | Where-Object { $_ -match '^emulator-\d+$' })
    if ($runningEmus.Count -eq 0) {
        Write-Host "[i] No emulator currently running. Next launch of $effectiveAvd will use the updated camera config." -ForegroundColor Cyan
        return
    }

    $promptText = if ($ConfigChanged) {
        "Running emulator detected ($($runningEmus -join ', ')). Restart it now so camera config takes effect? [Y/N]"
    } else {
        "Running emulator detected ($($runningEmus -join ', ')). Config already matched; restart emulator anyway? [Y/N]"
    }
    $ans = (Read-Host $promptText).Trim()
    if ($ans -notmatch '^(y|yes)$') {
        Write-Host "[i] Skipped emulator restart. Changes apply on next emulator boot." -ForegroundColor Yellow
        return
    }

    foreach ($emu in $runningEmus) {
        Write-Host "[i] Stopping running emulator $emu..." -ForegroundColor Cyan
        $prevPref = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            & $adbExe -s $emu emu kill 2>$null | Out-Null
        } finally {
            $ErrorActionPreference = $prevPref
        }
    }

    for ($i = 0; $i -lt 15; $i++) {
        Start-Sleep -Seconds 1
        $remaining = @(Get-ConnectedAdbDevices | Where-Object { $_ -match '^emulator-\d+$' })
        if ($remaining.Count -eq 0) { break }
    }

    Write-Host "Booting emulator ($effectiveAvd) with updated camera settings..." -ForegroundColor Cyan
    $emuArgs = @('-avd', $effectiveAvd, '-netdelay', 'none', '-netspeed', 'full', '-gpu', 'swiftshader_indirect', '-no-snapshot')
    if ($FrontCamera) { $emuArgs += @('-camera-front', $FrontCamera) }
    if ($BackCamera) { $emuArgs += @('-camera-back', $BackCamera) }
    Start-Process -FilePath $emulatorExe -ArgumentList $emuArgs -WindowStyle Normal
    Start-Sleep -Seconds 3

    if (Get-Command Wait-ForEmulatorBootComplete -ErrorAction SilentlyContinue) {
        $null = Wait-ForEmulatorBootComplete
    } else {
        $bootEmu = ''
        for ($w = 0; $w -lt 60; $w++) {
            $emus = @(Get-ConnectedAdbDevices | Where-Object { $_ -match '^emulator-\d+$' })
            if ($emus.Count -gt 0) {
                $bootEmu = $emus[0]
                break
            }
            Start-Sleep -Seconds 2
        }
        if ($bootEmu) {
            for ($b = 0; $b -lt 60; $b++) {
                $bootProp = (& $adbExe -s $bootEmu shell getprop sys.boot_completed 2>$null | Out-String).Trim()
                if ($bootProp -eq '1') { break }
                Start-Sleep -Seconds 2
            }
        }
    }

    $newEmus = @(Get-ConnectedAdbDevices | Where-Object { $_ -match '^emulator-\d+$' })
    foreach ($newEmu in $newEmus) {
        & $adbExe -s $newEmu reverse tcp:8081 tcp:8081 | Out-Null
        & $adbExe -s $newEmu reverse tcp:1999 tcp:1999 | Out-Null
        & $adbExe -s $newEmu shell wm density reset 2>$null | Out-Null
        & $adbExe -s $newEmu shell settings put system font_scale 1.15 2>$null | Out-Null
        & $adbExe -s $newEmu emu geo fix 123.2842 8.5147 | Out-Null
        $null = Enable-DeviceCameras -Serial $newEmu -QuietOnSuccess
    }
    Write-Host "[OK] Emulator restarted and ready." -ForegroundColor Green
}

function Invoke-FixPhysicalPhoneBundleFlow {
    $allDevices = @(Get-ConnectedAdbDevices)
    if ($allDevices.Count -eq 0) {
        Write-Host "[!] No connected ADB devices found. Connect your phone via USB or Wireless ADB first." -ForegroundColor Yellow
        return
    }

    $physicalDevices = @($allDevices | Where-Object { $_ -notmatch '^emulator-\d+$' })
    $targetPool = if ($physicalDevices.Count -gt 0) { $physicalDevices } else { $allDevices }
    if ($physicalDevices.Count -eq 0) {
        Write-Host "[!] No physical phone detected; showing all connected ADB devices instead." -ForegroundColor Yellow
    }

    Write-Host ""
    Write-Host "Connected Target Device(s):" -ForegroundColor Cyan
    for ($i = 0; $i -lt $targetPool.Count; $i++) {
        $ser = $targetPool[$i]
        $mdl = (& $adbExe -s $ser shell getprop ro.product.model 2>$null | Out-String).Trim()
        Write-Host ("  [{0}] {1} ({2})" -f ($i + 1), $ser, $mdl) -ForegroundColor White
    }

    $selectedSerials = @()
    if ($targetPool.Count -eq 1) {
        $selectedSerials = @($targetPool[0])
    } else {
        $pick = (Read-Host "Select device number [1-$($targetPool.Count)] or A for all").Trim()
        if ($pick -match '^(a|all)$') {
            $selectedSerials = $targetPool
        } else {
            $idx = 0
            if ([int]::TryParse($pick, [ref]$idx) -and $idx -ge 1 -and $idx -le $targetPool.Count) {
                $selectedSerials = @($targetPool[$idx - 1])
            } else {
                Write-Host "[!] Invalid device selection." -ForegroundColor Yellow
                return
            }
        }
    }

    $lanIp = Get-PcLanIpv4Address
    $lanMetroHost = if ($lanIp) { "${lanIp}:8081" } else { '' }
    Write-Host ""
    Write-Host "  Detected PC LAN IPv4 : $(if ($lanIp) { $lanIp } else { '(none detected)' })" -ForegroundColor DarkGray
    Write-Host "  [1] Purge corrupted dev bundle + Set Metro host to PC Wi-Fi/LAN ($(if ($lanMetroHost) { $lanMetroHost } else { 'enter manually' }))" -ForegroundColor White
    Write-Host "  [2] Purge corrupted dev bundle + Clear Metro host (use localhost:8081 via ADB reverse)" -ForegroundColor White
    Write-Host "  [3] Purge corrupted dev bundle ONLY (keep current debug_http_host)" -ForegroundColor White
    Write-Host "  [0] Cancel" -ForegroundColor DarkGray

    $mode = (Read-Host "Choose action [0-3]").Trim()
    if ($mode -eq '0' -or -not $mode) { return }

    $targetDebugHost = ''
    $updateDebugHost = $false
    if ($mode -eq '1') {
        $updateDebugHost = $true
        if ($lanMetroHost) {
            $override = (Read-Host "Press Enter to use [$lanMetroHost] or type custom IP:8081").Trim()
            $targetDebugHost = if ($override) { $override } else { $lanMetroHost }
        } else {
            $targetDebugHost = (Read-Host "Enter PC LAN IP:8081 (e.g. 192.168.1.10:8081)").Trim()
            if (-not $targetDebugHost) {
                Write-Host "[!] No Metro host entered; cancelled." -ForegroundColor Yellow
                return
            }
        }
    } elseif ($mode -eq '2') {
        $updateDebugHost = $true
        $targetDebugHost = ''
    } elseif ($mode -ne '3') {
        Write-Host "[!] Invalid selection." -ForegroundColor Yellow
        return
    }

    foreach ($serial in $selectedSerials) {
        Write-Host ""
        Write-Host "--- Processing $serial ---" -ForegroundColor Cyan
        & $adbExe -s $serial shell am force-stop $appPackageId 2>$null | Out-Null
        $null = Clear-PhoneCorruptedDevBundle -Serial $serial
        if ($updateDebugHost) {
            $null = Set-PhoneMetroDebugHost -Serial $serial -DebugHost $targetDebugHost
        }
        & $adbExe -s $serial reverse tcp:8081 tcp:8081 2>$null | Out-Null
        & $adbExe -s $serial reverse tcp:1999 tcp:1999 2>$null | Out-Null
        & $adbExe -s $serial shell am start -n "$appPackageId/.MainActivity" 2>$null | Out-Null
        Write-Host "[OK] [$serial] Ports 8081/1999 bridged and $appPackageId relaunched." -ForegroundColor Green
    }
}

function Show-AllConnectedDeviceProfiles {
    $devices = @(Get-ConnectedAdbDevices)
    if ($devices.Count -eq 0) {
        Write-Host "[!] No connected ADB devices found. Start an emulator or connect a phone/tablet first." -ForegroundColor Yellow
        return
    }

    Write-Host "=== Multi-OEM / OS / Form-Factor Profile Inspection ($($devices.Count) Device(s)) ===" -ForegroundColor Cyan
    foreach ($serial in $devices) {
        $prof = Get-AndroidDeviceProfile -Serial $serial
        $cam = Get-DeviceCameraHardwareReport -Serial $serial
        $transport = if ($prof.IsEmulator) {
            'Emulator'
        } elseif ($serial -match '^\d+\.\d+\.\d+\.\d+:\d+$' -or $serial -match '^adb-.*_adb-tls-connect') {
            'Wireless ADB'
        } else {
            'USB ADB'
        }
        Write-Host ""
        Write-Host "  [$serial] ($transport)" -ForegroundColor Cyan
        Write-Host "    Brand / OEM    : $($prof.Brand) / $($prof.Manufacturer) [$($prof.OemFamily)]" -ForegroundColor White
        Write-Host "    Model          : $($prof.Model)" -ForegroundColor White
        Write-Host "    Form Factor    : $($prof.FormFactor) ($($prof.ScreenSize) @ $($prof.DensityDpi)dpi, $($prof.ShortestDp)dp shortest)" -ForegroundColor Yellow
        Write-Host "    Android OS     : Android $($prof.AndroidVersion) (API $($prof.ApiLevel))" -ForegroundColor White
        Write-Host "    CPU ABIs       : $($prof.AbiList)" -ForegroundColor DarkGray
        Write-Host "    Cameras        : Front=$($cam.FrontCount), Back=$($cam.BackCount), TotalSlots=$($cam.TotalCameraSlots), CAMERA=$(if ($cam.CameraPermissionGranted) { 'granted' } else { 'DENIED' }), AppOps=$($cam.AppOpsMode), SensorBlocked=$($cam.SensorPrivacyBlocked)" -ForegroundColor $(if (($cam.FrontCount + $cam.BackCount) -ge 1) { 'Green' } else { 'Yellow' })
        Write-Host "    DevMode Path   : $($prof.OemGuide.DevModePath)" -ForegroundColor DarkGray
        Write-Host "    USB/Install    : $($prof.OemGuide.UsbInstallTip)" -ForegroundColor DarkGray
        Write-Host "    Camera Tip     : $($prof.OemGuide.CameraPermTip)" -ForegroundColor DarkGray
    }
}

function Show-CameraAndWebcamManagerMenu {
    while ($true) {
        $activeAvd = Resolve-TargetAvdName -PreferredAvd $avdName
        Write-Section "CAMERA, WEBCAM & DEV BUNDLE MANAGER"
        Write-Host "  AVD Target : $activeAvd" -ForegroundColor DarkGray
        Write-Host "  App Pkg    : $appPackageId" -ForegroundColor DarkGray
        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray
        Write-Host "  [1] Configure Emulator Front=webcam0 + Back=virtualscene (BOTH Front & Back active - Recommended) + Restart" -ForegroundColor Green
        Write-Host "  [2] Link Laptop Webcam (webcam0) -> Emulator Back=webcam0 (Single-Webcam Back Mode)" -ForegroundColor Cyan
        Write-Host "  [3] Verify & Enable Front + Back Cameras on ALL Connected Devices (Emulator / USB / Wireless)" -ForegroundColor Yellow
        Write-Host "  [4] Fix Physical Phone RedBox / Purge Corrupted Dev Bundle & Configure Wi-Fi LAN Metro Host" -ForegroundColor White
        Write-Host "  [5] Show Host Laptop Webcam Hardware Status (-webcam-list)" -ForegroundColor White
        Write-Host "  [6] Inspect All Connected Phones/Tablets & Multi-OEM/OS Profiles" -ForegroundColor Cyan
        Write-Host "  [0] Back to Main Menu" -ForegroundColor DarkGray
        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray

        $rawChoice = Read-Host "Select camera/bundle option [0-6]"
        if ($null -eq $rawChoice) { return }
        $choice = $rawChoice.Trim()

        try {
            switch ($choice) {
                '1' {
                    $res = Sync-EmulatorCameraConfig -TargetAvd $activeAvd -FrontMode 'auto' -BackMode 'auto'
                    Write-Host "[OK] AVD '$($res.AvdName)' camera config: Front=$($res.Front), Back=$($res.Back) (Changed=$($res.Changed))" -ForegroundColor Green
                    if ($res.WebcamName) {
                        Write-Host "     Host Webcam: $($res.WebcamLabel) -> $($res.WebcamName)" -ForegroundColor DarkGray
                    }
                    Restart-RunningEmulatorIfConfirmed -TargetAvd $res.AvdName -ConfigChanged $res.Changed -FrontCamera $res.Front -BackCamera $res.Back
                    Pause-Launcher
                }
                '2' {
                    $res = Sync-EmulatorCameraConfig -TargetAvd $activeAvd -FrontMode 'webcam0' -BackMode 'webcam0'
                    Write-Host "[OK] AVD '$($res.AvdName)' camera config: Front=$($res.Front), Back=$($res.Back) (Changed=$($res.Changed))" -ForegroundColor Green
                    if ($res.WebcamName) {
                        Write-Host "     Host Webcam: $($res.WebcamLabel) -> $($res.WebcamName)" -ForegroundColor DarkGray
                    }
                    Write-Host "[i] Note: On Windows single-webcam hosts, QEMU may assign webcam0 to Back only (FrontCount=0, BackCount=1). Use [1] for both Front+Back." -ForegroundColor Yellow
                    Restart-RunningEmulatorIfConfirmed -TargetAvd $res.AvdName -ConfigChanged $res.Changed -FrontCamera $res.Front -BackCamera $res.Back
                    Pause-Launcher
                }
                '3' {
                    $devices = @(Get-ConnectedAdbDevices)
                    if ($devices.Count -eq 0) {
                        Write-Host "[!] No connected ADB devices found. Start an emulator or connect a phone first." -ForegroundColor Yellow
                    } else {
                        Write-Host "=== Verifying & Enabling Cameras on $($devices.Count) Device(s) ===" -ForegroundColor Cyan
                        foreach ($serial in $devices) {
                            Write-Host ""
                            $null = Enable-DeviceCameras -Serial $serial
                        }
                    }
                    Pause-Launcher
                }
                '4' {
                    Invoke-FixPhysicalPhoneBundleFlow
                    Pause-Launcher
                }
                '5' {
                    Write-Host "=== Host Laptop Webcam Hardware Status ===" -ForegroundColor Cyan
                    $webcams = @(Get-HostWebcamList -TargetAvd $activeAvd)
                    if ($webcams.Count -eq 0) {
                        Write-Host "[!] No host webcams detected via -webcam-list." -ForegroundColor Yellow
                    } else {
                        foreach ($wc in $webcams) {
                            Write-Host ("  [OK] {0} : {1} (Format: {2})" -f $wc.Label, $wc.Name, $wc.Format) -ForegroundColor Green
                        }
                    }
                    $cfgPath = Join-Path (Get-AvdHomePath) "$activeAvd.avd\config.ini"
                    if (Test-Path -LiteralPath $cfgPath) {
                        $camLines = Select-String -Path $cfgPath -Pattern '^\s*hw\.camera\.(front|back)\s*=' -ErrorAction SilentlyContinue
                        Write-Host "  Current AVD config ($activeAvd):" -ForegroundColor DarkGray
                        foreach ($cl in $camLines) {
                            Write-Host "    $($cl.Line.Trim())" -ForegroundColor White
                        }
                    }
                    Pause-Launcher
                }
                '6' {
                    Show-AllConnectedDeviceProfiles
                    Pause-Launcher
                }
                '0' {
                    return
                }
                default {
                    Write-Host "[!] Invalid selection. Choose 0-6." -ForegroundColor Yellow
                }
            }
        } catch {
            Write-Host "[X] $($_.Exception.Message)" -ForegroundColor Red
            Pause-Launcher
        }
    }
}
