function Get-AdbDeviceStatuses {
    if (-not (Test-Path $adbExe)) {
        throw "adb.exe not found at $adbExe. Verify Android SDK installation."
    }
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $raw = & $adbExe devices -l 2>&1 | Out-String
    } finally {
        $ErrorActionPreference = $prevPref
    }

    $items = @()
    foreach ($line in ($raw -split "`r?`n")) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed -match '^List of devices attached' -or $trimmed -match '^\*') {
            continue
        }
        if ($trimmed -match '^(\(no serial number\)|[^\s]+)\s+(device|unauthorized|offline|authorizing|connecting)(?:\s+(.*))?$') {
            $serial = $Matches[1]
            $state = $Matches[2]
            $details = if ($Matches[3]) { $Matches[3].Trim() } else { '' }
            $isEmu = ($serial -match '^emulator-\d+$')
            $isWifi = (-not $isEmu) -and ($serial -match '^\d+\.\d+\.\d+\.\d+:\d+$' -or $serial -match '^adb-.*_adb-tls-connect')
            $items += [PSCustomObject]@{
                Serial     = $serial
                State      = $state
                IsEmulator = $isEmu
                IsWireless = $isWifi
                IsUsb      = (-not $isEmu -and -not $isWifi)
                Details    = $details
            }
        }
    }
    return $items
}

function Show-DeveloperModeEnableGuide {
    param(
        [ValidateSet('Wireless', 'Usb')]
        [string]$ConnectionMode,
        [string]$AlertReason = 'Developer Mode or Android Debugging appears DISABLED or awaiting authorization.'
    )

    Write-Host ""
    Write-Host "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!" -ForegroundColor Red
    Write-Host "  NOTICE: $AlertReason" -ForegroundColor Yellow
    Write-Host "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!" -ForegroundColor Red
    Write-Host ""
    Write-Host "=== WHERE TO OPEN & WHAT TO CLICK NEXT ON YOUR ANDROID PHONE / TABLET ===" -ForegroundColor Cyan
    Write-Host "  Step 1. Unlock phone/tablet -> Open [Settings] app." -ForegroundColor White
    Write-Host "  Step 2. Open [About phone] / [About tablet] / [About device] and find Build/OS version:" -ForegroundColor White
    Write-Host "          - Samsung (Phone/Tab)    : [Software information] -> tap [Build number] 7x" -ForegroundColor DarkGray
    Write-Host "          - Xiaomi / Redmi / POCO  : Tap [OS version / MIUI version] 7x" -ForegroundColor DarkGray
    Write-Host "          - OPPO / Realme / OnePlus: [Version] -> tap [Build number] 7x" -ForegroundColor DarkGray
    Write-Host "          - Vivo / iQOO            : [Software information] -> tap [Build number] 7x" -ForegroundColor DarkGray
    Write-Host "          - Huawei / Honor         : Tap [Build number] 7x directly under [About phone/tablet]" -ForegroundColor DarkGray
    Write-Host "          - Lenovo / Moto / Pixel  : Tap [Build number] 7x (or [System -> About tablet])" -ForegroundColor DarkGray
    Write-Host "  Step 3. Enter your lock screen PIN if asked -> Wait for: 'You are now a developer!'" -ForegroundColor Green
    Write-Host "  Step 4. Open [Developer options]:" -ForegroundColor White
    Write-Host "          - Samsung / Pixel / Lenovo / Moto: [Settings] -> [System] (or bottom) -> [Developer options]" -ForegroundColor DarkGray
    Write-Host "          - Xiaomi / OPPO / Realme / OnePlus: [Additional settings] -> [Developer options]" -ForegroundColor DarkGray
    Write-Host "          - Vivo / Huawei / Honor           : [System management] / [System & updates] -> [Developer options]" -ForegroundColor DarkGray
    Write-Host "  Step 5. Turn ON the top switch: [Developer options = ON]." -ForegroundColor White

    if ($ConnectionMode -eq 'Wireless') {
        Write-Host ""
        Write-Host "=== NEXT STEPS FOR WIRELESS DEBUGGING (ANDROID 11+ / SAME WI-FI) ===" -ForegroundColor Cyan
        Write-Host "  1. Ensure BOTH this PC and your Android phone/tablet are on the SAME Wi-Fi router." -ForegroundColor White
        Write-Host "  2. In [Developer options], scroll to Debugging -> turn ON [Wireless debugging]." -ForegroundColor Yellow
        Write-Host "     -> If popup asks 'Allow wireless debugging on this network?', tap [Allow]." -ForegroundColor DarkGray
        Write-Host "  3. Tap the TEXT [Wireless debugging] itself (not only the toggle) to open its page." -ForegroundColor White
        Write-Host "  4. First time pairing this PC:" -ForegroundColor Yellow
        Write-Host "     - Tap [Pair device with pairing code]." -ForegroundColor White
        Write-Host "     - Keep that popup open -> Use Option [1] below to enter IP:PAIR_PORT + 6-digit code." -ForegroundColor White
        Write-Host "  5. Connecting after pairing:" -ForegroundColor Yellow
        Write-Host "     - Look at the main Wireless debugging page under [IP address & Port]." -ForegroundColor White
        Write-Host "     - Use Option [2] (or [1] step 2) with that CONNECT IP:PORT (different from pairing port!)." -ForegroundColor DarkGray
        Write-Host "  6. Older Android 7-10 phones/tablets (no Wireless debugging menu):" -ForegroundColor Yellow
        Write-Host "     - Plug USB cable briefly and use Option [8] Legacy Android 7-10 Wi-Fi ADB Bridge below." -ForegroundColor DarkGray
    } else {
        Write-Host ""
        Write-Host "=== NEXT STEPS FOR USB CONNECTOR DEBUGGING ===" -ForegroundColor Cyan
        Write-Host "  1. In [Developer options], scroll to Debugging -> turn ON [USB debugging]." -ForegroundColor Yellow
        Write-Host "     - Xiaomi / Redmi / POCO  : Also enable [Install via USB] & [USB debugging (Security settings)]." -ForegroundColor DarkGray
        Write-Host "     - OPPO / Realme / OnePlus: Turn ON [Disable permission monitoring] at bottom of Developer options." -ForegroundColor DarkGray
        Write-Host "     - Huawei / Honor         : Enable [Allow ADB debugging in charge only mode]." -ForegroundColor DarkGray
        Write-Host "     - Samsung (One UI 6+)    : Turn OFF [Security and privacy -> Auto Blocker] if install fails." -ForegroundColor DarkGray
        Write-Host "  2. Connect your phone/tablet to PC using a DATA-capable USB cable (not a charge-only cable)." -ForegroundColor White
        Write-Host "  3. Swipe down phone notification bar -> tap [Charging this device via USB]" -ForegroundColor Yellow
        Write-Host "     -> Select [File Transfer / Android Auto (MTP)]." -ForegroundColor White
        Write-Host "  4. Watch phone screen for popup: 'Allow USB debugging?'" -ForegroundColor Yellow
        Write-Host "     -> Check [Always allow from this computer] -> Tap [Allow]." -ForegroundColor Green
        Write-Host "  5. Return here and press [1] to re-scan USB connection live." -ForegroundColor White
    }
    Write-Host ""
}

function Get-WindowsUsbAndroidHints {
    $hints = @()
    try {
        $pnp = Get-PnpDevice -PresentOnly -ErrorAction Stop | Where-Object {
            ($_.Class -in @('WPD', 'AndroidUsbDeviceClass', 'USBDevice')) -or
            ($_.FriendlyName -match 'Android|ADB|MTP|Pixel|Samsung|Xiaomi|Redmi|POCO|OPPO|Vivo|Realme|OnePlus|Huawei|Honor|Motorola|Phone')
        }
        foreach ($d in ($pnp | Select-Object -First 8)) {
            if ($d.FriendlyName -and $d.FriendlyName -notmatch 'Host Controller|Root Hub|Composite USB|Webcam|Camera') {
                $hints += "$($d.Class): $($d.FriendlyName) [$($d.Status)]"
            }
        }
    } catch {
        return @()
    }
    return @($hints | Select-Object -Unique)
}

function Get-ApkSupportedAbis {
    param([string]$ApkFile)

    if (-not (Test-Path $ApkFile)) {
        return @()
    }
    try {
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip = [System.IO.Compression.ZipFile]::OpenRead($ApkFile)
        try {
            $abis = @($zip.Entries | Where-Object { $_.FullName -like 'lib/*/*.so' } | ForEach-Object { ($_.FullName -split '/')[1] } | Select-Object -Unique)
            return $abis
        } finally {
            $zip.Dispose()
        }
    } catch {
        return @()
    }
}

function Select-ReadyPhysicalDevice {
    param(
        [ValidateSet('Wireless', 'Usb')]
        [string]$Mode
    )

    $all = @(Get-AdbDeviceStatuses)
    $ready = if ($Mode -eq 'Wireless') {
        @($all | Where-Object { $_.IsWireless -and $_.State -eq 'device' })
    } else {
        @($all | Where-Object { $_.IsUsb -and $_.State -eq 'device' })
    }
    if ($ready.Count -eq 0) {
        if ($Mode -eq 'Wireless') {
            Write-Host "[!] No authorized Wireless ADB phone connected yet. Pair/Connect using [1] or [2] first." -ForegroundColor Yellow
        } else {
            Write-Host "[!] Phone is not connected properly in ADB yet. Enable Developer Mode + USB Debugging first." -ForegroundColor Yellow
        }
        return $null
    }
    $target = $ready[0].Serial
    if ($ready.Count -gt 1) {
        for ($i = 0; $i -lt $ready.Count; $i++) {
            Write-Host "  [$i] $($ready[$i].Serial) $($ready[$i].Details)"
        }
        $label = if ($Mode -eq 'Wireless') { 'wireless' } else { 'USB' }
        $pickRaw = Read-Host "Select $label device index [0]"
        $pick = if ($null -ne $pickRaw) { $pickRaw.Trim() } else { '' }
        if ($pick -match '^\d+$' -and [int]$pick -lt $ready.Count) {
            $target = $ready[[int]$pick].Serial
        }
    }
    return $target
}

function Invoke-DeviceCameraAndBundleRepair {
    param([string]$Serial)

    if (Get-Command Enable-DeviceCameras -ErrorAction SilentlyContinue) {
        Enable-DeviceCameras -Serial $Serial
    } else {
        Write-Host "[!] CameraAndBundle.ps1 not loaded (Enable-DeviceCameras unavailable)." -ForegroundColor Yellow
    }
    if (Get-Command Clear-PhoneCorruptedDevBundle -ErrorAction SilentlyContinue) {
        Clear-PhoneCorruptedDevBundle -Serial $Serial
    } else {
        Write-Host "[!] CameraAndBundle.ps1 not loaded (Clear-PhoneCorruptedDevBundle unavailable)." -ForegroundColor Yellow
    }
}

function Invoke-LaunchOnSpecificPhysicalDevice {
    param([string]$Serial)

    if (-not $Serial) {
        throw "No connected physical device serial selected."
    }
    if (Get-Command Show-ResQStackPreFlightReport -ErrorAction SilentlyContinue) {
        $null = Show-ResQStackPreFlightReport -Serial $Serial -OfferStartIfDown
    } else {
        $null = Test-DockerBackendHealth
    }
    Write-Host "=== Configuring Port Bridge (8081 Metro + 1999 Backend) on $Serial ===" -ForegroundColor Cyan
    & $adbExe -s $Serial reverse tcp:8081 tcp:8081
    if ($LASTEXITCODE -ne 0) { throw "adb reverse tcp:8081 failed on $Serial" }
    & $adbExe -s $Serial reverse tcp:1999 tcp:1999
    if ($LASTEXITCODE -ne 0) { throw "adb reverse tcp:1999 failed on $Serial" }
    Write-Host "[OK] Bridged tcp:8081 and tcp:1999 to $Serial." -ForegroundColor Green

    $phoneAbiRaw = (& $adbExe -s $Serial shell getprop ro.product.cpu.abilist 2>$null | Out-String).Trim()
    $phoneAbis = @($phoneAbiRaw -split ',' | Where-Object { $_ })
    $apkAbis = @(Get-ApkSupportedAbis -ApkFile $debugApkPath)
    $hasMatchingAbi = $false
    foreach ($pAbi in $phoneAbis) {
        if ($apkAbis -contains $pAbi) {
            $hasMatchingAbi = $true
            break
        }
    }

    if (-not (Test-Path $debugApkPath) -or ($phoneAbis.Count -gt 0 -and -not $hasMatchingAbi)) {
        if (-not (Test-Path $debugApkPath)) {
            Write-Host "[!] Debug APK not built yet at $debugApkPath." -ForegroundColor Yellow
        } else {
            Write-Host "[!] Existing APK only supports [$($apkAbis -join ',')], while this phone needs [$($phoneAbis -join ',')]." -ForegroundColor Yellow
        }
        $primaryArm = if ($phoneAbis -contains 'arm64-v8a') { 'arm64-v8a' } else { 'arm64-v8a,armeabi-v7a,x86_64' }
        $buildAnsRaw = if ([Console]::IsInputRedirected) { 'N' } else { Read-Host "Build APK for physical phone [$primaryArm] (fast) now? [Y/N]" }
        $buildAns = if ($null -ne $buildAnsRaw) { $buildAnsRaw.Trim() } else { '' }
        if ($buildAns -match '^(y|yes)$') {
            Assert-ReadyForGradleBuild -SdkRoot $sdk
            Write-Host "=== Building Fast Physical Phone APK (-PreactNativeArchitectures=$primaryArm,x86_64) ===" -ForegroundColor Cyan
            Invoke-GradleWrapper -GradleArgs @('assembleDebug', "-PreactNativeArchitectures=$primaryArm,x86_64")
        } else {
            Write-Host "[i] Skipping APK build. Ports 8081/1999 are bridged." -ForegroundColor Cyan
            return
        }
    }

    $manufacturer = (& $adbExe -s $Serial shell getprop ro.product.manufacturer 2>$null | Out-String).Trim()
    if ($manufacturer -match 'Xiaomi|Redmi|POCO') {
        Write-Host "[i] Xiaomi/Redmi/POCO tip: If ADB install stops with USER_RESTRICTED, turn ON [Install via USB] & [USB debugging (Security settings)] in Developer options." -ForegroundColor Yellow
    }

    $phoneWifiRaw = (& $adbExe -s $Serial shell "ip -4 addr show wlan0 2>/dev/null" 2>$null | Out-String)
    $phoneWifiIp = if ($phoneWifiRaw -match 'inet\s+(\d+\.\d+\.\d+\.\d+)') { $Matches[1] } else { '' }
    $lanIp = if (Get-Command Get-PcLanIpv4Address -ErrorAction SilentlyContinue) { (Get-PcLanIpv4Address -TargetDeviceIp $phoneWifiIp).Trim() } else { '' }

    if ($phoneWifiIp) {
        Write-Host "[OK] Phone Wi-Fi active ($phoneWifiIp). Wireless LAN Metro (--host lan) recommended for hot reload." -ForegroundColor Green
    } else {
        Write-Host "[!] Phone Wi-Fi is OFF (Mobile Data only). Standalone Pre-Bundled APK [S] avoids Xiaomi/MediaTek USB :8081 bundle corruption (234065/326333)." -ForegroundColor Yellow
    }

    $defaultDelivery = if ($phoneWifiIp -and $lanIp) { 'W' } else { 'S' }
    $deliveryPrompt = "App Delivery Mode: [S] Standalone Bundled APK (Zero USB bundle error), [W] Wi-Fi LAN Metro (Hot reload), or [U] USB Cable Metro? [S/W/U, default $defaultDelivery]"
    $deliveryRaw = if ([Console]::IsInputRedirected) { $defaultDelivery } else { Read-Host $deliveryPrompt }
    $deliveryChoice = if ($null -ne $deliveryRaw -and $deliveryRaw.Trim()) { $deliveryRaw.Trim().ToUpperInvariant() } else { $defaultDelivery }

    if ($deliveryChoice -eq 'S') {
        $primaryArm = if ($phoneAbis -contains 'arm64-v8a') { 'arm64-v8a,x86_64' } else { 'arm64-v8a,armeabi-v7a,x86_64' }
        Assert-ReadyForGradleBuild -SdkRoot $sdk
        Write-Host "=== Building Standalone Embedded-Bundle Debug APK (-Presq.embedBundleInDebug=true -PreactNativeArchitectures=$primaryArm) ===" -ForegroundColor Cyan
        Invoke-GradleWrapper -GradleArgs @('assembleDebug', '-Presq.embedBundleInDebug=true', "-PreactNativeArchitectures=$primaryArm")
        Stop-StaleMetroPort8081
        Install-ApkOnly -ApkFile $debugApkPath -DeviceSerials @($Serial)
        Invoke-DeviceCameraAndBundleRepair -Serial $Serial
        if (Get-Command Set-PhoneMetroDebugHost -ErrorAction SilentlyContinue) {
            Set-PhoneMetroDebugHost -Serial $Serial -DebugHost ''
        }
        if ((Get-Command Start-LiveBackendMonitorWindow -ErrorAction SilentlyContinue) -and -not [Console]::IsInputRedirected) {
            $openMonRaw = Read-Host "Open separate Live Backend / API / DB Monitor window alongside app? [Y/N, default Y]"
            $openMon = if ($null -ne $openMonRaw) { $openMonRaw.Trim() } else { '' }
            if (-not $openMon -or $openMon -match '^(y|yes)$') {
                Start-LiveBackendMonitorWindow -Serial $Serial
            }
        }
        & $adbExe -s $Serial shell input keyevent KEYCODE_WAKEUP 2>$null | Out-Null
        & $adbExe -s $Serial shell am start -n "$appPackageId/.MainActivity" | Out-Null
        Write-Host "[OK] Standalone ResQTrack launched cleanly on $Serial (Hermes bundle embedded in APK; API bridged via tcp:1999 -> http://127.0.0.1:1999)." -ForegroundColor Green
        return
    }

    Stop-StaleMetroPort8081
    Install-ApkOnly -ApkFile $debugApkPath -DeviceSerials @($Serial)
    Invoke-DeviceCameraAndBundleRepair -Serial $Serial

    $startMetroRaw = if ([Console]::IsInputRedirected) { 'Y' } else { Read-Host "Start Expo Metro Dev Server (port 8081) & launch ResQTrack on phone now? [Y/N]" }
    $startMetro = if ($null -ne $startMetroRaw) { $startMetroRaw.Trim() } else { '' }
    if ($startMetro -match '^(y|yes)$') {
        $useLan = ($deliveryChoice -eq 'W') -and [bool]$lanIp
        if ($deliveryChoice -eq 'W' -and -not $lanIp) {
            Write-Host "[!] Could not detect PC LAN IPv4 address. Falling back to USB Cable Tunnel (localhost:8081)." -ForegroundColor Yellow
        }

        if ($useLan) {
            $debugHost = "${lanIp}:8081"
            Write-Host "[i] Using Wi-Fi LAN Metro Bundle Mode ($debugHost)." -ForegroundColor Cyan
            Write-Host "[i] Ensure Phone Wi-Fi is ON and Windows Firewall allows TCP ports 1999 & 8081." -ForegroundColor Yellow
            if (Get-Command Set-PhoneMetroDebugHost -ErrorAction SilentlyContinue) {
                Set-PhoneMetroDebugHost -Serial $Serial -DebugHost $debugHost
            }
            $metroHostMode = 'lan'
        } else {
            Write-Host "[i] Using USB Cable Tunnel Metro Bundle Mode (localhost:8081)." -ForegroundColor Cyan
            if (Get-Command Set-PhoneMetroDebugHost -ErrorAction SilentlyContinue) {
                Set-PhoneMetroDebugHost -Serial $Serial -DebugHost ''
            }
            $metroHostMode = 'localhost'
        }

        if ((Get-Command Start-LiveBackendMonitorWindow -ErrorAction SilentlyContinue) -and -not [Console]::IsInputRedirected) {
            $openMonRaw = Read-Host "Open separate Live Backend / API / DB Monitor window alongside app? [Y/N, default Y]"
            $openMon = if ($null -ne $openMonRaw) { $openMonRaw.Trim() } else { '' }
            if (-not $openMon -or $openMon -match '^(y|yes)$') {
                Start-LiveBackendMonitorWindow -Serial $Serial
            }
        }

        Schedule-LaunchAfterMetroReady -DeviceSerials @($Serial)
        Start-ExpoMetro -ClearCache -HostMode $metroHostMode
    } else {
        & $adbExe -s $Serial shell monkey -p $appPackageId -c android.intent.category.LAUNCHER 1 | Out-Null
        Write-Host "[OK] Launched $appPackageId on $Serial." -ForegroundColor Green
    }
}

function Measure-PingStability {
    param(
        [string]$TargetHost,
        [int]$Count = 4
    )

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $pings = @(Test-Connection -ComputerName $TargetHost -Count $Count -ErrorAction SilentlyContinue)
    } finally {
        $ErrorActionPreference = $prevPref
    }
    $received = $pings.Count
    $lost = [Math]::Max(0, $Count - $received)
    $lossPct = [int][Math]::Round(($lost / [Math]::Max(1, $Count)) * 100)
    if ($received -eq 0) {
        return [PSCustomObject]@{
            Host = $TargetHost; Reachable = $false; LossPct = 100; MinMs = -1; AvgMs = -1; MaxMs = -1; JitterMs = -1; Verdict = 'UNREACHABLE / OFFLINE'
        }
    }
    $times = @($pings | ForEach-Object { [int]$_.ResponseTime })
    $min = ($times | Measure-Object -Minimum).Minimum
    $max = ($times | Measure-Object -Maximum).Maximum
    $avg = [int][Math]::Round(($times | Measure-Object -Average).Average)
    $jitter = $max - $min
    $verdict = if ($lossPct -eq 0 -and $avg -le 35 -and $jitter -le 20) {
        'GOOD (Stable & Low Latency)'
    } elseif ($lossPct -eq 0 -and $avg -le 90) {
        'FAIR (Stable, Moderate Latency)'
    } else {
        'POOR / UNSTABLE (Packet Loss or High Latency)'
    }
    return [PSCustomObject]@{
        Host = $TargetHost; Reachable = $true; LossPct = $lossPct; MinMs = $min; AvgMs = $avg; MaxMs = $max; JitterMs = $jitter; Verdict = $verdict
    }
}

function Test-WirelessNetworkAndLatency {
    param([string]$PhoneSerialOrIp = '')

    Write-Host "=== INTERNET & WI-FI LATENCY / STABILITY TEST ===" -ForegroundColor Cyan
    try {
        $wifiAdapters = @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' })
        foreach ($ad in $wifiAdapters) {
            Write-Host "  [NIC UP] $($ad.Name) ($($ad.InterfaceDescription)) | LinkSpeed: $($ad.LinkSpeed)" -ForegroundColor DarkGray
        }
    } catch { }

    $inet = Measure-PingStability -TargetHost '1.1.1.1' -Count 4
    $inetColor = if ($inet.Reachable -and $inet.LossPct -eq 0 -and $inet.AvgMs -le 90) { 'Green' } elseif ($inet.Reachable) { 'Yellow' } else { 'Red' }
    if ($inet.Reachable) {
        Write-Host ("  [INTERNET] {0} | Avg={1}ms (Min={2}ms, Max={3}ms, Jitter={4}ms, Loss={5}%)" -f $inet.Verdict, $inet.AvgMs, $inet.MinMs, $inet.MaxMs, $inet.JitterMs, $inet.LossPct) -ForegroundColor $inetColor
    } else {
        Write-Host "  [INTERNET] OFFLINE / UNREACHABLE (100% packet loss to 1.1.1.1) - Check PC Wi-Fi / Router!" -ForegroundColor Red
    }

    try {
        $gw = (Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1).NextHop
        if ($gw) {
            $gwRes = Measure-PingStability -TargetHost $gw -Count 4
            $gwColor = if ($gwRes.Reachable -and $gwRes.LossPct -eq 0 -and $gwRes.AvgMs -le 25) { 'Green' } elseif ($gwRes.Reachable) { 'Yellow' } else { 'Red' }
            if ($gwRes.Reachable) {
                Write-Host ("  [ROUTER  ] {0} ({1}) | Avg={2}ms, Jitter={3}ms, Loss={4}%" -f $gwRes.Verdict, $gw, $gwRes.AvgMs, $gwRes.JitterMs, $gwRes.LossPct) -ForegroundColor $gwColor
            } else {
                Write-Host "  [ROUTER  ] Gateway $gw unreachable - Wi-Fi disconnected!" -ForegroundColor Red
            }
        }
    } catch { }

    $phoneIp = ''
    if ($PhoneSerialOrIp -match '^(\d+\.\d+\.\d+\.\d+)(?::\d+)?$') {
        $phoneIp = $Matches[1]
    }
    if ($phoneIp) {
        $ph = Measure-PingStability -TargetHost $phoneIp -Count 4
        $phColor = if ($ph.Reachable -and $ph.LossPct -eq 0 -and $ph.AvgMs -le 45) { 'Green' } elseif ($ph.Reachable) { 'Yellow' } else { 'Red' }
        if ($ph.Reachable) {
            Write-Host ("  [PHONE   ] {0} ({1}) | Avg={2}ms, Jitter={3}ms, Loss={4}%" -f $ph.Verdict, $phoneIp, $ph.AvgMs, $ph.JitterMs, $ph.LossPct) -ForegroundColor $phColor
        } else {
            Write-Host "  [PHONE   ] $phoneIp unreachable on LAN - Verify phone & PC are on SAME Wi-Fi (no Guest AP isolation)!" -ForegroundColor Red
        }
    }
    Write-Host ""
}

function Invoke-LegacyWifiAdbBridge {
    Write-Host "=== LEGACY ANDROID 7-10 WI-FI ADB BRIDGE (USB -> tcpip 5555 -> Wi-Fi) ===" -ForegroundColor Cyan
    $usbSerial = Select-ReadyPhysicalDevice -Mode 'Usb'
    if (-not $usbSerial) {
        Write-Host "[!] Connect your Android 7-10 phone/tablet via USB cable with USB Debugging ON first (or check Option [9] USB Connector)." -ForegroundColor Yellow
        return
    }

    $detectedIp = ''
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $routeOut = & $adbExe -s $usbSerial shell ip route 2>$null | Out-String
        if ($routeOut -match 'wlan0[^\r\n]*\bsrc\s+(\d+\.\d+\.\d+\.\d+)') {
            $detectedIp = $Matches[1]
        } else {
            $addrOut = & $adbExe -s $usbSerial shell ip -f inet addr show wlan0 2>$null | Out-String
            if ($addrOut -match '\binet\s+(\d+\.\d+\.\d+\.\d+)/') {
                $detectedIp = $Matches[1]
            }
        }
    } finally {
        $ErrorActionPreference = $prevPref
    }

    $wifiIp = if ($detectedIp) {
        $override = (Read-Host "Detected device Wi-Fi IP [$detectedIp]. Press Enter to use it or type IP").Trim()
        if ($override) { $override } else { $detectedIp }
    } else {
        (Read-Host "Enter device Wi-Fi IPv4 (Settings -> About/Wi-Fi details, e.g. 192.168.1.50)").Trim()
    }

    if (-not $wifiIp) {
        Write-Host "[!] No Wi-Fi IP entered; cancelled legacy bridge." -ForegroundColor Yellow
        return
    }

    Write-Host "[i] Switching $usbSerial ADB daemon to TCP port 5555..." -ForegroundColor Cyan
    & $adbExe -s $usbSerial tcpip 5555
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[X] adb -s $usbSerial tcpip 5555 failed (exit $LASTEXITCODE)." -ForegroundColor Red
        return
    }

    Start-Sleep -Seconds 2
    $endpoint = "${wifiIp}:5555"
    Test-WirelessNetworkAndLatency -PhoneSerialOrIp $endpoint
    & $adbExe connect $endpoint

    $ready = @(Get-AdbDeviceStatuses | Where-Object { $_.Serial -eq $endpoint -and $_.State -eq 'device' })
    if ($ready.Count -gt 0) {
        Write-Host "[OK] Legacy Wi-Fi ADB bridge active at $endpoint! You can unplug the USB cable and use [5] or [7]." -ForegroundColor Green
    } else {
        Write-Host "[!] Could not verify $endpoint in 'device' state. Ensure phone & PC are on the same Wi-Fi and retry." -ForegroundColor Yellow
    }
}

function Resolve-WirelessAdbEndpoint {
    param(
        [string]$InputEndpoint,
        [ValidateSet('Pairing', 'Connect')]
        [string]$ServiceType = 'Connect'
    )

    $trimmed = if ($null -ne $InputEndpoint) { $InputEndpoint.Trim() } else { '' }
    $svcToken = if ($ServiceType -eq 'Pairing') { '_adb-tls-pairing._tcp' } else { '_adb-tls-connect._tcp' }

    $mdnsOut = ''
    try { $mdnsOut = (& $adbExe mdns services 2>$null) -join "`n" } catch {}
    $mdnsMatch = $null
    if ($mdnsOut -match ([regex]::Escape($svcToken) + '\s+(\d+\.\d+\.\d+\.\d+:\d+)')) {
        $mdnsMatch = $Matches[1]
    }
    $mdnsAnyIp = ''
    if ($mdnsOut -match '(\d+\.\d+\.\d+\.\d+):\d+') {
        $mdnsAnyIp = $Matches[1]
    }

    if (-not $trimmed) {
        if ($mdnsMatch) {
            Write-Host "[OK] Auto-detected $ServiceType endpoint via mDNS: $mdnsMatch" -ForegroundColor Green
            return $mdnsMatch
        }
        return ''
    }

    if ($trimmed -match '^\d{1,5}$' -and $mdnsAnyIp) {
        $resolved = "${mdnsAnyIp}:$trimmed"
        Write-Host "[OK] Combined mDNS Wi-Fi IP with port: $resolved" -ForegroundColor Green
        return $resolved
    }

    if ($trimmed -match '^192\.0\.0\.\d+:(\d+)$') {
        $port = $Matches[1]
        if ($mdnsMatch) {
            Write-Host "[i] Cellular NAT IP ($trimmed) is unreachable over Wi-Fi; using mDNS Wi-Fi endpoint: $mdnsMatch" -ForegroundColor Yellow
            return $mdnsMatch
        }
        $hotspotPeer = ''
        try {
            $hotspotPeer = (Get-NetNeighbor -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
                $_.IPAddress -like '192.168.137.*' -and $_.IPAddress -ne '192.168.137.1' -and $_.IPAddress -ne '192.168.137.255' -and $_.State -in @('Reachable', 'Stale', 'Delay')
            } | Select-Object -First 1 -ExpandProperty IPAddress)
        } catch {}
        $wifiPeer = if ($mdnsAnyIp) { $mdnsAnyIp } elseif ($hotspotPeer) { $hotspotPeer } else { '' }
        if ($wifiPeer) {
            $resolved = "${wifiPeer}:$port"
            Write-Host "[i] Replaced cellular IP ($trimmed) with reachable Wi-Fi IP ($resolved)." -ForegroundColor Yellow
            return $resolved
        }
        Write-Host "[!] Notice: 192.0.0.x is your cellular 4G+ IP, not Wi-Fi LAN. Connect phone to your PC Wi-Fi/Hotspot first." -ForegroundColor Yellow
    }

    return $trimmed
}

function Show-WirelessDebugMenu {
    while ($true) {
        Write-Section "WIRELESS DEBUG CONNECTIVITY (REAL ANDROID DEVICE TESTING)"
        $all = @(Get-AdbDeviceStatuses)
        $wifiDevices = @($all | Where-Object { $_.IsWireless })
        $readyWifiDev = $wifiDevices | Where-Object { $_.State -eq 'device' } | Select-Object -First 1
        $firstWifiSerial = if ($readyWifiDev) { $readyWifiDev.Serial } else { '' }
        if (Get-Command Show-ResQStackPreFlightReport -ErrorAction SilentlyContinue) {
            $null = Show-ResQStackPreFlightReport -Serial $firstWifiSerial -OfferStartIfDown
        }
        $firstPhoneIp = if ($wifiDevices.Count -gt 0 -and $wifiDevices[0].Serial -match '^(\d+\.\d+\.\d+\.\d+):') { $Matches[1] } else { '' }
        Test-WirelessNetworkAndLatency -PhoneSerialOrIp $firstPhoneIp

        if ($wifiDevices.Count -eq 0) {
            Show-DeveloperModeEnableGuide -ConnectionMode 'Wireless' `
                -AlertReason "No Wireless ADB Android phone is connected. Developer Mode or Wireless Debugging may be DISABLED or UNPAIRED."
        } else {
            foreach ($dev in $wifiDevices) {
                $color = if ($dev.State -eq 'device') { 'Green' } else { 'Yellow' }
                Write-Host "  [WIFI $($dev.State.ToUpper())] $($dev.Serial)  $($dev.Details)" -ForegroundColor $color
                if ($dev.State -ne 'device') {
                    Show-DeveloperModeEnableGuide -ConnectionMode 'Wireless' `
                        -AlertReason "Wireless phone $($dev.Serial) state is '$($dev.State)'. Check Wi-Fi, re-enable Wireless debugging, or accept debugging popup on phone."
                }
            }
        }

        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray
        Write-Host "  [1] Pair New Phone with 6-Digit Pairing Code (adb pair + adb connect)" -ForegroundColor Yellow
        Write-Host "  [2] Connect Already-Paired Phone (adb connect IP:PORT)" -ForegroundColor Cyan
        Write-Host "  [3] Re-Test Internet + Phone Wi-Fi Latency & Scan mDNS Wireless Services" -ForegroundColor White
        Write-Host "  [4] Show Full Developer Mode & Wireless Debugging Guide (Where to Click)" -ForegroundColor White
        Write-Host "  [5] Bridge Ports (8081/1999), Install/Launch ResQTrack & Start Metro (Wi-Fi Phone)" -ForegroundColor Green
        Write-Host "  [6] Disconnect Wireless Device(s) (adb disconnect)" -ForegroundColor DarkGray
        Write-Host "  [7] Enable & Verify Front & Back Cameras + Purge Corrupted Dev Bundle (Wi-Fi Phone)" -ForegroundColor Cyan
        Write-Host "  [8] Legacy Android 7-10 Wi-Fi ADB Bridge (USB -> adb tcpip 5555 -> Wi-Fi Connect)" -ForegroundColor Yellow
        Write-Host "  [9] Open Live Backend / API / Login / DB Monitor Window (incl. DB Account Check)" -ForegroundColor Magenta
        Write-Host "  [0] Back to Main Menu" -ForegroundColor DarkGray
        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray

        $raw = Read-Host "Select wireless debug option [0-9]"
        if ($null -eq $raw) { return }
        switch ($raw.Trim()) {
            '1' {
                $rawPair = (Read-Host "Enter Pairing IP:PORT (or press Enter to auto-detect via mDNS)").Trim()
                $pairEndpoint = Resolve-WirelessAdbEndpoint -InputEndpoint $rawPair -ServiceType 'Pairing'
                $pairCode = (Read-Host "Enter 6-digit Wi-Fi pairing code").Trim()
                if (-not $pairEndpoint -or -not $pairCode) {
                    Write-Host "[!] Pairing IP:PORT (or active pairing dialog for mDNS) and 6-digit code are both required." -ForegroundColor Yellow
                    Pause-Launcher; break
                }
                & $adbExe pair $pairEndpoint $pairCode
                if ($LASTEXITCODE -ne 0) {
                    Write-Host "[X] adb pair failed (code $LASTEXITCODE). Re-check phone screen: pairing port/code changes every time popup closes." -ForegroundColor Red
                    Pause-Launcher; break
                }
                Write-Host "[OK] Pairing succeeded!" -ForegroundColor Green
                $rawConn = (Read-Host "Now enter main Wireless Debugging IP:PORT (or Enter for mDNS auto-detect)").Trim()
                $connectEndpoint = Resolve-WirelessAdbEndpoint -InputEndpoint $rawConn -ServiceType 'Connect'
                if ($connectEndpoint) {
                    Test-WirelessNetworkAndLatency -PhoneSerialOrIp $connectEndpoint
                    & $adbExe connect $connectEndpoint
                    $ready = @(Get-AdbDeviceStatuses | Where-Object { $_.Serial -eq $connectEndpoint -and $_.State -eq 'device' })
                    if ($ready.Count -gt 0) {
                        Write-Host "[OK] Connected to $connectEndpoint! Ready for port bridge & ResQTrack launch." -ForegroundColor Green
                    }
                }
                Pause-Launcher
            }
            '2' {
                $rawEp = (Read-Host "Enter Wireless Debugging IP:PORT (e.g. 192.168.137.124:41835 or Enter for mDNS)").Trim()
                $ep = Resolve-WirelessAdbEndpoint -InputEndpoint $rawEp -ServiceType 'Connect'
                if (-not $ep) {
                    Write-Host "[!] IP:PORT is required (no mDNS Wireless Debugging service found yet)." -ForegroundColor Yellow
                    Pause-Launcher; break
                }
                Test-WirelessNetworkAndLatency -PhoneSerialOrIp $ep
                & $adbExe connect $ep
                Pause-Launcher
            }
            '3' {
                $ipPrompt = if ($firstPhoneIp) { $firstPhoneIp } else { (Read-Host "Optional phone Wi-Fi IP to ping (press Enter to skip)").Trim() }
                Test-WirelessNetworkAndLatency -PhoneSerialOrIp $ipPrompt
                Write-Host "=== Scanning mDNS Wireless Debugging Advertisements ===" -ForegroundColor Cyan
                & $adbExe mdns check
                & $adbExe mdns services
                Pause-Launcher
            }
            '4' {
                Show-DeveloperModeEnableGuide -ConnectionMode 'Wireless' `
                    -AlertReason "Step-by-step checklist to enable Developer Mode & Wireless Debugging on your phone."
                Pause-Launcher
            }
            '5' {
                $target = Select-ReadyPhysicalDevice -Mode 'Wireless'
                if (-not $target) {
                    Pause-Launcher; break
                }
                Test-WirelessNetworkAndLatency -PhoneSerialOrIp $target
                Invoke-LaunchOnSpecificPhysicalDevice -Serial $target
                Pause-Launcher
            }
            '6' {
                & $adbExe disconnect
                Write-Host "[OK] Disconnected wireless ADB sessions." -ForegroundColor Green
                Pause-Launcher
            }
            '7' {
                $target = Select-ReadyPhysicalDevice -Mode 'Wireless'
                if (-not $target) {
                    Pause-Launcher; break
                }
                Invoke-DeviceCameraAndBundleRepair -Serial $target
                Pause-Launcher
            }
            '8' {
                Invoke-LegacyWifiAdbBridge
                Pause-Launcher
            }
            '9' {
                $readyWifiDev = @(Get-AdbDeviceStatuses | Where-Object { $_.IsWireless -and $_.State -eq 'device' }) | Select-Object -First 1
                $readyWifiOrEmpty = if ($readyWifiDev) { $readyWifiDev.Serial } else { '' }
                if (Get-Command Start-LiveBackendMonitorWindow -ErrorAction SilentlyContinue) {
                    Start-LiveBackendMonitorWindow -Serial $readyWifiOrEmpty
                } else {
                    Write-Host "[!] StackAndApiMonitor.ps1 not loaded (Start-LiveBackendMonitorWindow unavailable)." -ForegroundColor Yellow
                }
                if ((Get-Command Find-ResQDatabaseAccount -ErrorAction SilentlyContinue) -and -not [Console]::IsInputRedirected) {
                    $acctFilter = Read-Host "Optional: Verify a Login Account in Shared DB ('Users') by email/role (or Enter to skip)"
                    if ($null -ne $acctFilter -and $acctFilter.Trim()) {
                        Find-ResQDatabaseAccount -EmailFilter $acctFilter.Trim()
                    }
                }
                Pause-Launcher
            }
            '0' { return }
            default {
                Write-Host "[!] Invalid selection. Choose 0-9." -ForegroundColor Yellow
            }
        }
    }
}

function Get-UsbConnectionSnapshot {
    $all = @(Get-AdbDeviceStatuses)
    $usbDevices = @($all | Where-Object { $_.IsUsb })
    $usbHints = @(Get-WindowsUsbAndroidHints)
    $readyUsb = @($usbDevices | Where-Object { $_.State -eq 'device' })
    $unauthUsb = @($usbDevices | Where-Object { $_.State -eq 'unauthorized' })
    $offlineUsb = @($usbDevices | Where-Object { $_.State -eq 'offline' })

    $hasHealthyAdbIfc = @($usbHints | Where-Object { $_ -match 'ADB Interface.*\[OK\]' }).Count -gt 0

    $status = if ($readyUsb.Count -gt 0) {
        'CONNECTED_PROPERLY'
    } elseif ($unauthUsb.Count -gt 0) {
        'UNAUTHORIZED'
    } elseif ($offlineUsb.Count -gt 0 -or $hasHealthyAdbIfc) {
        'OFFLINE_IMPROPER'
    } elseif ($usbHints.Count -gt 0) {
        'CABLE_WITHOUT_ADB_DEV_MODE_OFF'
    } else {
        'DISCONNECTED'
    }

    return [PSCustomObject]@{
        Status     = $status
        UsbDevices = $usbDevices
        ReadyUsb   = $readyUsb
        UnauthUsb  = $unauthUsb
        OfflineUsb = $offlineUsb
        UsbHints   = $usbHints
    }
}

function Start-LiveUsbWatchLoop {
    Write-Host "=== LIVE USB WATCH ACTIVE (Polling every 2s - Ctrl+C or wait for CONNECTED_PROPERLY) ===" -ForegroundColor Cyan
    if ([Console]::IsInputRedirected) {
        $snap = Get-UsbConnectionSnapshot
        Write-Host "[LIVE SNAPSHOT] Status=$($snap.Status)" -ForegroundColor Yellow
        return
    }
    $lastStatus = ''
    for ($tick = 0; $tick -lt 45; $tick++) {
        $snap = Get-UsbConnectionSnapshot
        $ts = (Get-Date).ToString('HH:mm:ss')
        if ($snap.Status -eq 'CONNECTED_PROPERLY') {
            $dev = $snap.ReadyUsb[0]
            Write-Host "[$ts] [OK CONNECTED PROPERLY] $($dev.Serial) $($dev.Details)" -ForegroundColor Green
            return
        }
        if ($snap.Status -ne $lastStatus) {
            switch ($snap.Status) {
                'DISCONNECTED' {
                    Write-Host "[$ts] [NOT CONNECTED] No USB cable or Android phone detected yet. Plug data cable now..." -ForegroundColor Yellow
                }
                'CABLE_WITHOUT_ADB_DEV_MODE_OFF' {
                    Write-Host "[$ts] [NOT CONNECTED PROPERLY] Phone plugged into USB, but Developer Mode / USB Debugging is DISABLED (or Charge-Only)! Enable USB Debugging on phone..." -ForegroundColor Red
                }
                'UNAUTHORIZED' {
                    Write-Host "[$ts] [NOT CONNECTED PROPERLY] USB detected ($($snap.UnauthUsb[0].Serial)) -> Unlock phone & tap [Allow] on 'Allow USB debugging?' popup!" -ForegroundColor Yellow
                }
                'OFFLINE_IMPROPER' {
                    Write-Host "[$ts] [ADB OFFLINE / STALE HANDLE] ADB Interface detected ($($snap.OfflineUsb[0].Serial)) -> Recovering ADB connection..." -ForegroundColor Yellow
                    & $adbExe kill-server 2>$null | Out-Null
                    Start-Sleep -Milliseconds 600
                    & $adbExe start-server 2>$null | Out-Null
                }
            }
            $lastStatus = $snap.Status
        } else {
            Write-Host "." -NoNewline -ForegroundColor DarkGray
        }
        Start-Sleep -Seconds 2
        if ([Console]::KeyAvailable) {
            $k = [Console]::ReadKey($true)
            if ($k.Key -eq 'Q' -or $k.Key -eq 'Escape') {
                Write-Host "`n[i] Stopped live USB watch." -ForegroundColor Cyan
                return
            }
        }
    }
    Write-Host "`n[i] Live USB watch window elapsed (90s). Returning to USB menu." -ForegroundColor Cyan
}

function Show-UsbConnectorDebugMenu {
    while ($true) {
        Write-Section "USB CONNECTOR CONNECTIVITY (REAL ANDROID DEVICE TESTING)"
        $snap = Get-UsbConnectionSnapshot
        $firstUsbSerial = if ($snap.ReadyUsb.Count -gt 0) { $snap.ReadyUsb[0].Serial } else { '' }
        if (Get-Command Show-ResQStackPreFlightReport -ErrorAction SilentlyContinue) {
            $null = Show-ResQStackPreFlightReport -Serial $firstUsbSerial -OfferStartIfDown
        }

        if ($snap.UsbHints.Count -gt 0) {
            Write-Host "  Windows USB / Phone Hardware Detected:" -ForegroundColor Cyan
            foreach ($h in $snap.UsbHints) {
                Write-Host "    - $h" -ForegroundColor DarkGray
            }
        } else {
            Write-Host "  Windows USB / Phone Hardware Detected: (none visible over MTP/ADB)" -ForegroundColor DarkGray
        }

        Write-Host ""
        switch ($snap.Status) {
            'CONNECTED_PROPERLY' {
                foreach ($dev in $snap.ReadyUsb) {
                    $model = (& $adbExe -s $dev.Serial shell getprop ro.product.model 2>$null).Trim()
                    $ver = (& $adbExe -s $dev.Serial shell getprop ro.build.version.release 2>$null).Trim()
                    $rev = ((& $adbExe -s $dev.Serial reverse --list 2>$null) -join '; ').Trim()
                    Write-Host "  [OK CONNECTED PROPERLY] $($dev.Serial) | Model: $model (Android $ver)" -ForegroundColor Green
                    Write-Host "    Port Tunnels: $(if ($rev) { $rev } else { 'none bridged yet (use [4] or [5])' })" -ForegroundColor DarkGray
                }
            }
            'UNAUTHORIZED' {
                foreach ($dev in $snap.UnauthUsb) {
                    Show-DeveloperModeEnableGuide -ConnectionMode 'Usb' `
                        -AlertReason "NOT CONNECTED PROPERLY: USB device $($dev.Serial) is UNAUTHORIZED. Developer Mode is ON, but tap [Allow] on 'Allow USB debugging?' on your phone."
                }
            }
            'OFFLINE_IMPROPER' {
                foreach ($dev in $snap.OfflineUsb) {
                    Show-DeveloperModeEnableGuide -ConnectionMode 'Usb' `
                        -AlertReason "NOT CONNECTED PROPERLY: USB device $($dev.Serial) is OFFLINE. Unplug/replug data cable, switch USB mode to [File Transfer (MTP)], or use Option [6]."
                }
            }
            'CABLE_WITHOUT_ADB_DEV_MODE_OFF' {
                Show-DeveloperModeEnableGuide -ConnectionMode 'Usb' `
                    -AlertReason "NOT CONNECTED PROPERLY: Phone IS plugged into USB, but Developer Mode / USB Debugging is DISABLED (or USB mode is Charge-only)."
            }
            default {
                Show-DeveloperModeEnableGuide -ConnectionMode 'Usb' `
                    -AlertReason "PHONE NOT CONNECTED: No physical Android USB device detected in ADB or Windows USB. Plug USB data cable and verify Developer Mode + USB Debugging."
            }
        }

        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray
        Write-Host "  [1] Live USB Watch Mode (Auto-Detect Plug / Unplug / Debugging Status Every 2s)" -ForegroundColor Magenta
        Write-Host "  [2] Refresh USB & Developer Mode Status Once" -ForegroundColor Cyan
        Write-Host "  [3] Show Developer Mode & USB Debugging Step-by-Step Guide (Where to Click)" -ForegroundColor White
        Write-Host "  [4] Bridge Ports (adb reverse tcp:8081 + tcp:1999) for Connected USB Phone" -ForegroundColor Yellow
        Write-Host "  [5] Install/Launch ResQTrack APK & Start Metro on Connected USB Phone" -ForegroundColor Green
        Write-Host "  [6] Restart ADB Server (adb kill-server + adb start-server)" -ForegroundColor DarkGray
        Write-Host "  [7] Enable & Verify Front & Back Cameras + Purge Corrupted Dev Bundle (USB Phone)" -ForegroundColor Cyan
        Write-Host "  [8] Inspect Brand/Model/Android-Version/Tablet Profile & Camera Hardware" -ForegroundColor White
        Write-Host "  [9] Open Live Backend / API / Login / DB Monitor Window (Real-Time Logs)" -ForegroundColor Magenta
        Write-Host "  [0] Back to Main Menu" -ForegroundColor DarkGray
        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray

        $raw = Read-Host "Select USB connector option [0-9]"
        if ($null -eq $raw) { return }
        switch ($raw.Trim()) {
            '1' {
                Start-LiveUsbWatchLoop
                Pause-Launcher
            }
            '2' {
                Write-Host "[i] Re-scanning ADB and Windows USB devices..." -ForegroundColor Cyan
            }
            '3' {
                Show-DeveloperModeEnableGuide -ConnectionMode 'Usb' `
                    -AlertReason "Step-by-step instructions to enable Developer Mode & USB Debugging on your phone."
                Pause-Launcher
            }
            '4' {
                $ready = @(Get-AdbDeviceStatuses | Where-Object { $_.IsUsb -and $_.State -eq 'device' })
                if ($ready.Count -eq 0) {
                    Write-Host "[!] Cannot bridge ports: phone not connected properly in ADB yet. Use [1] Live Watch or follow guide above." -ForegroundColor Yellow
                    Pause-Launcher; break
                }
                foreach ($d in $ready) {
                    & $adbExe -s $d.Serial reverse tcp:8081 tcp:8081
                    & $adbExe -s $d.Serial reverse tcp:1999 tcp:1999
                    Write-Host "[OK] Bridged tcp:8081 & tcp:1999 for USB device $($d.Serial)." -ForegroundColor Green
                }
                Pause-Launcher
            }
            '5' {
                $target = Select-ReadyPhysicalDevice -Mode 'Usb'
                if (-not $target) {
                    Pause-Launcher; break
                }
                Invoke-LaunchOnSpecificPhysicalDevice -Serial $target
                Pause-Launcher
            }
            '6' {
                Write-Host "[i] Restarting ADB server..." -ForegroundColor Cyan
                & $adbExe kill-server
                Start-Sleep -Seconds 1
                & $adbExe start-server
                Write-Host "[OK] ADB server restarted." -ForegroundColor Green
                Pause-Launcher
            }
            '7' {
                $target = Select-ReadyPhysicalDevice -Mode 'Usb'
                if (-not $target) {
                    Pause-Launcher; break
                }
                Invoke-DeviceCameraAndBundleRepair -Serial $target
                Pause-Launcher
            }
            '8' {
                $target = Select-ReadyPhysicalDevice -Mode 'Usb'
                if (-not $target) {
                    Pause-Launcher; break
                }
                if (Get-Command Get-AndroidDeviceProfile -ErrorAction SilentlyContinue) {
                    $prof = Get-AndroidDeviceProfile -Serial $target
                    Write-Host "=== Device Multi-OEM / OS / Form-Factor Profile ($target) ===" -ForegroundColor Cyan
                    Write-Host "  Brand / OEM     : $($prof.Brand) / $($prof.Manufacturer) [$($prof.OemFamily)]" -ForegroundColor White
                    Write-Host "  Model           : $($prof.Model)" -ForegroundColor White
                    Write-Host "  Form Factor     : $($prof.FormFactor) ($($prof.ScreenSize) @ $($prof.DensityDpi)dpi, $($prof.ShortestDp)dp shortest)" -ForegroundColor Yellow
                    Write-Host "  Android OS      : Android $($prof.AndroidVersion) (API $($prof.ApiLevel))" -ForegroundColor White
                    Write-Host "  ABIs            : $($prof.AbiList)" -ForegroundColor DarkGray
                    Write-Host "  OEM Dev Path    : $($prof.OemGuide.DevModePath)" -ForegroundColor DarkGray
                    Write-Host "  OEM USB Tip     : $($prof.OemGuide.UsbInstallTip)" -ForegroundColor DarkGray
                } else {
                    Write-Host "[!] CameraAndBundle.ps1 not loaded (Get-AndroidDeviceProfile unavailable)." -ForegroundColor Yellow
                }
                if (Get-Command Enable-DeviceCameras -ErrorAction SilentlyContinue) {
                    Write-Host ""
                    $null = Enable-DeviceCameras -Serial $target
                } else {
                    Write-Host "[!] CameraAndBundle.ps1 not loaded (Enable-DeviceCameras unavailable)." -ForegroundColor Yellow
                }
                Pause-Launcher
            }
            '9' {
                $readyUsbDev = @(Get-AdbDeviceStatuses | Where-Object { $_.IsUsb -and $_.State -eq 'device' }) | Select-Object -First 1
                $readyUsbOrEmpty = if ($readyUsbDev) { $readyUsbDev.Serial } else { '' }
                if (Get-Command Start-LiveBackendMonitorWindow -ErrorAction SilentlyContinue) {
                    Start-LiveBackendMonitorWindow -Serial $readyUsbOrEmpty
                } else {
                    Write-Host "[!] StackAndApiMonitor.ps1 not loaded (Start-LiveBackendMonitorWindow unavailable)." -ForegroundColor Yellow
                }
                Pause-Launcher
            }
            '0' { return }
            default {
                Write-Host "[!] Invalid selection. Choose 0-9." -ForegroundColor Yellow
            }
        }
    }
}
