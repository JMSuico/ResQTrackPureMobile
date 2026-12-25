# Dot-sourced by preview-mobile.ps1. Never execute top-level loops or tests here.

function Invoke-ResQNativeCapture {
    param(
        [string]$FilePath,
        [string[]]$ArgumentList
    )

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & $FilePath @ArgumentList 2>&1
        $exitCode = $LASTEXITCODE
    } catch {
        return [PSCustomObject]@{
            ExitCode = 1
            Output   = $_.Exception.Message
        }
    } finally {
        $ErrorActionPreference = $prevPref
    }

    return [PSCustomObject]@{
        ExitCode = $exitCode
        Output   = ($output | Out-String).Trim()
    }
}

function Resolve-ResQAdbExe {
    if ((Get-Variable -Name adbExe -ErrorAction SilentlyContinue) -and -not [string]::IsNullOrWhiteSpace($adbExe)) {
        return $adbExe
    }
    return (Join-Path (Join-Path $env:LOCALAPPDATA 'Android\Sdk') 'platform-tools\adb.exe')
}

function Resolve-ResQRootPath {
    param(
        [string]$ParentRoot = ''
    )

    if ([string]::IsNullOrWhiteSpace($ParentRoot) -and (Get-Variable -Name resqRoot -ErrorAction SilentlyContinue) -and -not [string]::IsNullOrWhiteSpace($resqRoot)) {
        return $resqRoot
    }

    $effectiveParent = if (-not [string]::IsNullOrWhiteSpace($ParentRoot)) {
        $ParentRoot
    } else {
        Split-Path -Parent (Resolve-ResQMobileRootPath)
    }

    $preferred = Join-Path $effectiveParent 'ResQ'
    if (Test-Path -LiteralPath $preferred -PathType Container) {
        return $preferred
    }

    $alternate = Join-Path $effectiveParent 'INCIDENT AI SYSTEM DETECTION'
    if (Test-Path -LiteralPath $alternate -PathType Container) {
        return $alternate
    }

    return $preferred
}

function Resolve-ResQMobileRootPath {
    if ((Get-Variable -Name mobileRoot -ErrorAction SilentlyContinue) -and -not [string]::IsNullOrWhiteSpace($mobileRoot)) {
        return $mobileRoot
    }
    $scriptsDir = Split-Path -Parent $PSScriptRoot
    return (Split-Path -Parent $scriptsDir)
}

function Get-ResQJsonPropertyValue {
    param(
        [object]$Object,
        [string[]]$CandidateNames
    )

    if ($null -eq $Object) { return $null }
    $props = $Object.PSObject.Properties
    foreach ($name in $CandidateNames) {
        $match = $props | Where-Object { $_.Name -ieq $name } | Select-Object -First 1
        if ($match) {
            return $match.Value
        }
    }
    return $null
}

function Test-ResQApiHealthEndpoint {
    $endpoints = @(
        'http://127.0.0.1:1999/api/health/deep',
        'http://127.0.0.1:1999/api/health'
    )

    $lastError = 'DOWN'
    foreach ($uri in $endpoints) {
        try {
            $resp = Invoke-WebRequest -Uri $uri -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 300) {
                $payload = $null
                if (-not [string]::IsNullOrWhiteSpace($resp.Content)) {
                    try {
                        $payload = $resp.Content | ConvertFrom-Json
                    } catch {
                        $payload = $null
                    }
                }

                $statusVal = Get-ResQJsonPropertyValue -Object $payload -CandidateNames @('status', 'health', 'state')
                $dbConnVal = Get-ResQJsonPropertyValue -Object $payload -CandidateNames @('dbConnected', 'databaseConnected', 'postgresConnected', 'dbOk')
                $dbLatencyVal = Get-ResQJsonPropertyValue -Object $payload -CandidateNames @('dbLatencyMs', 'databaseLatencyMs', 'latencyMs')
                $userCountVal = Get-ResQJsonPropertyValue -Object $payload -CandidateNames @('userCount', 'usersCount', 'totalUsers')

                $parsedDbConn = $null
                if ($null -ne $dbConnVal) {
                    $parsedDbConn = [bool]$dbConnVal
                }

                $parsedLatency = $null
                if ($null -ne $dbLatencyVal -and "$dbLatencyVal" -match '^\d+(\.\d+)?$') {
                    $parsedLatency = [double]$dbLatencyVal
                }

                $parsedUsers = $null
                if ($null -ne $userCountVal -and "$userCountVal" -match '^\d+$') {
                    $parsedUsers = [int64]$userCountVal
                }

                return [PSCustomObject]@{
                    ApiHealthy         = $true
                    ApiStatus          = if ($statusVal) { [string]$statusVal } else { 'OK' }
                    ApiEndpointUsed    = $uri
                    DbConnectedFromApi = $parsedDbConn
                    DbLatencyMs        = $parsedLatency
                    UserCount          = $parsedUsers
                }
            }
        } catch {
            $httpCode = $null
            if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
                try {
                    $httpCode = [int]$_.Exception.Response.StatusCode
                } catch {
                    $httpCode = $null
                }
            }
            if ($httpCode -eq 404 -and $uri -like '*/api/health/deep') {
                continue
            }
            $lastError = if ($httpCode) { "HTTP $httpCode" } else { 'DOWN' }
            if ($uri -like '*/api/health/deep') {
                continue
            }
        }
    }

    return [PSCustomObject]@{
        ApiHealthy         = $false
        ApiStatus          = $lastError
        ApiEndpointUsed    = ''
        DbConnectedFromApi = $null
        DbLatencyMs        = $null
        UserCount          = $null
    }
}

function Get-ResQRoleLabel {
    param([string]$RawRole)
    switch ($RawRole.Trim()) {
        '1' { return 'LDRRMO_Admin' }
        '2' { return 'Responder' }
        '3' { return 'Civilian' }
        default { return $RawRole.Trim() }
    }
}

function Get-ResQUnitLabel {
    param([string]$RawUnit)
    switch ($RawUnit.Trim()) {
        '0' { return 'None' }
        '1' { return 'LDRRMO' }
        '2' { return 'RHU' }
        '3' { return 'FIRE' }
        '4' { return 'PNP' }
        '5' { return 'Security' }
        default { return $RawUnit.Trim() }
    }
}

function Get-ResQStackHealthSnapshot {
    param([string]$Serial = '')

    $dockerInfo = Invoke-ResQNativeCapture -FilePath 'docker' -ArgumentList @('info', '--format', '{{.ServerVersion}}')
    $dockerRunning = ($dockerInfo.ExitCode -eq 0)
    $dockerError = if ($dockerRunning) { '' } else { $dockerInfo.Output }

    $expectedContainers = @(
        [PSCustomObject]@{ Name = 'resqtrack-admin-ui';         Port = 1996; Role = 'Admin Web UI' }
        [PSCustomObject]@{ Name = 'resqtrack-responders-ui';    Port = 1997; Role = 'Responders Web UI' }
        [PSCustomObject]@{ Name = 'resqtrack-civilian-ui';      Port = 1998; Role = 'Civilian Web UI' }
        [PSCustomObject]@{ Name = 'resqtrack-api-backend';      Port = 1999; Role = 'Backend API' }
        [PSCustomObject]@{ Name = 'resqtrack-postgres-primary'; Port = 5432; Role = 'Postgres DB' }
        [PSCustomObject]@{ Name = 'resqtrack-redis-cache';      Port = 6379; Role = 'Redis Cache' }
    )

    $psByName = @{}
    if ($dockerRunning) {
        $psRes = Invoke-ResQNativeCapture -FilePath 'docker' -ArgumentList @('ps', '-a', '--format', '{{.Names}}|{{.State}}|{{.Status}}')
        if ($psRes.ExitCode -eq 0 -and -not [string]::IsNullOrWhiteSpace($psRes.Output)) {
            foreach ($line in ($psRes.Output -split "`r?`n")) {
                $parts = $line.Split('|', 3)
                if ($parts.Count -ge 3) {
                    $cName = $parts[0].Trim()
                    $psByName[$cName] = [PSCustomObject]@{
                        State  = $parts[1].Trim()
                        Status = $parts[2].Trim()
                    }
                }
            }
        }
    }

    $containerSnapshots = @()
    $allContainersUp = $dockerRunning
    foreach ($spec in $expectedContainers) {
        $info = if ($psByName.ContainsKey($spec.Name)) { $psByName[$spec.Name] } else { $null }
        $cState = if ($info) { $info.State } else { 'missing' }
        $cStatus = if ($info) { $info.Status } else { 'Not created' }
        $isRunning = ($cState -eq 'running')
        $isHealthy = $isRunning -and ($cStatus -notmatch '\(unhealthy\)')
        if (-not $isRunning) {
            $allContainersUp = $false
        }
        $containerSnapshots += [PSCustomObject]@{
            Name    = $spec.Name
            Port    = $spec.Port
            Role    = $spec.Role
            State   = $cState
            Status  = $cStatus
            Running = $isRunning
            Healthy = $isHealthy
        }
    }

    $apiProbe = Test-ResQApiHealthEndpoint

    $postgresReady = $false
    $dbLatencyMs = $apiProbe.DbLatencyMs
    $userCount = $apiProbe.UserCount

    if ($dockerRunning) {
        $pgReadyRes = Invoke-ResQNativeCapture -FilePath 'docker' -ArgumentList @('exec', 'resqtrack-postgres-primary', 'pg_isready', '-U', 'postgres', '-d', 'ResQTrackDb')
        $postgresReady = ($pgReadyRes.ExitCode -eq 0)

        if ($postgresReady -and ($null -eq $userCount -or $null -eq $dbLatencyMs)) {
            $sw = [System.Diagnostics.Stopwatch]::StartNew()
            $prevPref = $ErrorActionPreference
            $ErrorActionPreference = 'Continue'
            try {
                $countOut = 'SELECT COUNT(*)::bigint FROM "Users";' | & docker exec -i resqtrack-postgres-primary psql -U postgres -d ResQTrackDb -t -A 2>&1
                $countCode = $LASTEXITCODE
            } finally {
                $ErrorActionPreference = $prevPref
            }
            $sw.Stop()
            if ($null -eq $dbLatencyMs) {
                $dbLatencyMs = [math]::Round($sw.Elapsed.TotalMilliseconds, 1)
            }
            $countText = ($countOut | Out-String).Trim()
            if ($countCode -eq 0 -and $countText -match '(\d+)') {
                $userCount = [int64]$Matches[1]
            }
        }
    }

    $redisReady = $false
    if ($dockerRunning) {
        $redisRes = Invoke-ResQNativeCapture -FilePath 'docker' -ArgumentList @('exec', 'resqtrack-redis-cache', 'redis-cli', 'ping')
        $redisReady = ($redisRes.ExitCode -eq 0 -and $redisRes.Output -match 'PONG')
    }

    $cleanSerial = if ($null -ne $Serial) { $Serial.Trim() } else { '' }
    $tunnel8081 = $false
    $tunnel1999 = $false
    $resolvedAdb = Resolve-ResQAdbExe
    if ($cleanSerial -and ($cleanSerial -match '^[A-Za-z0-9._:\-]+$') -and (Test-Path -LiteralPath $resolvedAdb)) {
        $revRes = Invoke-ResQNativeCapture -FilePath $resolvedAdb -ArgumentList @('-s', $cleanSerial, 'reverse', '--list')
        if ($revRes.ExitCode -eq 0) {
            if ($revRes.Output -match 'tcp:8081\b') { $tunnel8081 = $true }
            if ($revRes.Output -match 'tcp:1999\b') { $tunnel1999 = $true }
        }
    }

    return [PSCustomObject]@{
        CheckedAtUtc       = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
        DockerRunning      = $dockerRunning
        DockerError        = $dockerError
        Containers         = $containerSnapshots
        AllContainersUp    = $allContainersUp
        ApiHealthy         = $apiProbe.ApiHealthy
        ApiStatus          = $apiProbe.ApiStatus
        ApiEndpointUsed    = $apiProbe.ApiEndpointUsed
        DbConnectedFromApi = $apiProbe.DbConnectedFromApi
        DbLatencyMs        = $dbLatencyMs
        PostgresReady      = $postgresReady
        UserCount          = $userCount
        RedisReady         = $redisReady
        DeviceSerial       = $cleanSerial
        DeviceTunnel8081   = $tunnel8081
        DeviceTunnel1999   = $tunnel1999
    }
}

function Find-ResQDatabaseAccount {
    param([string]$EmailFilter = '')

    $trimmedFilter = if ($null -eq $EmailFilter) { '' } else { $EmailFilter.Trim() }
    if ($trimmedFilter -notmatch '^[A-Za-z0-9@._\-+]*$') {
        throw "Invalid EmailFilter. Only alphanumeric characters and @ . _ - + are allowed."
    }

    $psqlArgs = @('exec', '-i', 'resqtrack-postgres-primary', 'psql', '-U', 'postgres', '-d', 'ResQTrackDb', '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-F', '|')
    if ($trimmedFilter.Length -gt 0) {
        $psqlArgs += @('-v', "email_filter=$trimmedFilter")
        $sql = @"
SELECT
    COALESCE("Email", ''),
    "Role"::text,
    "Unit"::text,
    ("Status" <> 2)::text,
    ("Status" = 1)::text
FROM "Users"
WHERE NOT "IsDeleted"
  AND "Email" ILIKE '%' || :'email_filter' || '%'
ORDER BY "CreatedAt" DESC, "Email" ASC
LIMIT 20;
"@
    } else {
        $sql = @"
SELECT
    COALESCE("Email", ''),
    "Role"::text,
    "Unit"::text,
    ("Status" <> 2)::text,
    ("Status" = 1)::text
FROM "Users"
WHERE NOT "IsDeleted"
ORDER BY "CreatedAt" DESC, "Email" ASC
LIMIT 20;
"@
    }

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $rawOut = $sql | & docker @psqlArgs 2>&1
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevPref
    }

    $outText = ($rawOut | Out-String).Trim()
    if ($code -ne 0) {
        throw "Failed to query Users in ResQTrackDb: $outText"
    }

    $results = @()
    foreach ($line in ($outText -split "`r?`n")) {
        $trimmedLine = $line.Trim()
        if (-not $trimmedLine) { continue }
        $cols = $trimmedLine.Split('|')
        if ($cols.Count -lt 5) { continue }

        $results += [PSCustomObject]@{
            Email      = $cols[0].Trim()
            Role       = (Get-ResQRoleLabel -RawRole $cols[1])
            Unit       = (Get-ResQUnitLabel -RawUnit $cols[2])
            IsActive   = ($cols[3].Trim() -eq 't' -or $cols[3].Trim() -ieq 'true')
            IsApproved = ($cols[4].Trim() -eq 't' -or $cols[4].Trim() -ieq 'true')
        }
    }

    return ,$results
}

function Write-ResQPreFlightPanel {
    param([PSCustomObject]$Snapshot)

    if (Get-Command Write-Section -ErrorAction SilentlyContinue) {
        Write-Section "RESQTRACK STACK PRE-FLIGHT HEALTH"
    } else {
        Write-Host ""
        Write-Host "================================================================================" -ForegroundColor Cyan
        Write-Host "  RESQTRACK STACK PRE-FLIGHT HEALTH" -ForegroundColor Yellow
        Write-Host "================================================================================" -ForegroundColor Cyan
    }

    if ($Snapshot.DockerRunning) {
        Write-Host "  Docker Daemon : [OK] RUNNING" -ForegroundColor Green
    } else {
        Write-Host "  Docker Daemon : [DOWN] Docker daemon unreachable" -ForegroundColor Red
    }

    Write-Host "  Containers    :" -ForegroundColor Cyan
    foreach ($c in $Snapshot.Containers) {
        $portTag = ":$($c.Port)"
        $label = ("{0,-28} {1,-6}" -f $c.Name, $portTag)
        if ($c.Running -and $c.Healthy) {
            Write-Host ("    [OK]   {0} ({1}) -> {2}" -f $label, $c.Role, $c.Status) -ForegroundColor Green
        } elseif ($c.Running) {
            Write-Host ("    [WARN] {0} ({1}) -> {2}" -f $label, $c.Role, $c.Status) -ForegroundColor Yellow
        } else {
            Write-Host ("    [DOWN] {0} ({1}) -> {2}" -f $label, $c.Role, $c.Status) -ForegroundColor Red
        }
    }

    if ($Snapshot.ApiHealthy) {
        Write-Host ("  Backend API   : [OK] :1999 ({0} via {1})" -f $Snapshot.ApiStatus, $Snapshot.ApiEndpointUsed) -ForegroundColor Green
    } else {
        Write-Host ("  Backend API   : [DOWN] :1999 ({0})" -f $Snapshot.ApiStatus) -ForegroundColor Red
    }

    $latencyText = if ($null -ne $Snapshot.DbLatencyMs) { "$($Snapshot.DbLatencyMs) ms" } else { 'n/a' }
    $userCountText = if ($null -ne $Snapshot.UserCount) { "$($Snapshot.UserCount)" } else { 'n/a' }
    if ($Snapshot.PostgresReady) {
        Write-Host ("  Shared DB     : [OK] ResQTrackDb CONNECTED | Latency: {0} | Users: {1}" -f $latencyText, $userCountText) -ForegroundColor Green
    } else {
        Write-Host "  Shared DB     : [DOWN] ResQTrackDb unreachable" -ForegroundColor Red
    }

    if ($Snapshot.RedisReady) {
        Write-Host "  Redis :6379   : [OK] PONG" -ForegroundColor Green
    } else {
        Write-Host "  Redis :6379   : [DOWN] No PONG response" -ForegroundColor Red
    }

    if (-not [string]::IsNullOrWhiteSpace($Snapshot.DeviceSerial)) {
        $t1999 = if ($Snapshot.DeviceTunnel1999) { 'OK' } else { 'MISSING' }
        $t8081 = if ($Snapshot.DeviceTunnel8081) { 'OK' } else { 'MISSING' }
        $tColor = if ($Snapshot.DeviceTunnel1999 -and $Snapshot.DeviceTunnel8081) { 'Green' } else { 'Yellow' }
        Write-Host ("  ADB Tunnels   : [{0}] tcp:1999={1} | tcp:8081={2}" -f $Snapshot.DeviceSerial, $t1999, $t8081) -ForegroundColor $tColor
    }
}

function Show-ResQStackPreFlightReport {
    param(
        [string]$Serial = '',
        [switch]$OfferStartIfDown
    )

    $snap = Get-ResQStackHealthSnapshot -Serial $Serial
    Write-ResQPreFlightPanel -Snapshot $snap

    if ((-not $snap.ApiHealthy -or -not $snap.PostgresReady) -and $OfferStartIfDown -and (-not [Console]::IsInputRedirected)) {
        if (-not $snap.DockerRunning) {
            $dockerCandidates = @(
                (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe'),
                (Join-Path $env:LOCALAPPDATA 'Programs\Docker\Docker\Docker Desktop.exe'),
                'C:\Program Files\Docker\Docker\Docker Desktop.exe'
            )
            $dockerExe = $dockerCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
            if ($dockerExe) {
                $startDockerRaw = Read-Host "Docker Desktop is NOT running. Launch Docker Desktop and start ResQ Stack now? [Y/N]"
                if ($startDockerRaw -and $startDockerRaw.Trim() -match '^(y|yes)$') {
                    Write-Host "[i] Launching Docker Desktop ($dockerExe)..." -ForegroundColor Cyan
                    Start-Process -FilePath $dockerExe | Out-Null
                    $dockerWait = (Get-Date).AddSeconds(90)
                    $dockerUp = $false
                    while ((Get-Date) -lt $dockerWait) {
                        $infoProbe = Invoke-ResQNativeCapture -FilePath 'docker' -ArgumentList @('info', '--format', '{{.ServerVersion}}')
                        if ($infoProbe.ExitCode -eq 0 -and -not [string]::IsNullOrWhiteSpace($infoProbe.Output)) {
                            $dockerUp = $true
                            break
                        }
                        Start-Sleep -Seconds 3
                    }
                    if (-not $dockerUp) {
                        Write-Host "[!] Docker Desktop is still starting. Retry once Docker Desktop shows Running." -ForegroundColor Yellow
                        return $snap
                    }
                    $snap = Get-ResQStackHealthSnapshot -Serial $Serial
                    if ($snap.ApiHealthy -and $snap.PostgresReady) {
                        Write-ResQPreFlightPanel -Snapshot $snap
                        return $snap
                    }
                } else {
                    return $snap
                }
            } else {
                Write-Host "[!] Docker daemon is not running. Start Docker Desktop first, then retry." -ForegroundColor Yellow
                return $snap
            }
        }

        $ansRaw = Read-Host "Backend or Postgres is DOWN. [Y] Start ResQ Docker Stack now (docker compose up -d)? [Y/N]"
        $ans = if ($null -ne $ansRaw) { $ansRaw.Trim() } else { '' }
        if ($ans -match '^(y|yes)$') {
            $composeRoot = Resolve-ResQRootPath
            if (-not (Test-Path -LiteralPath $composeRoot)) {
                Write-Host "[X] ResQ root not found at $composeRoot" -ForegroundColor Red
                return $snap
            }

            Write-Host "[i] Running 'docker compose up -d' in $composeRoot ..." -ForegroundColor Cyan
            Push-Location $composeRoot
            try {
                $upRes = Invoke-ResQNativeCapture -FilePath 'docker' -ArgumentList @('compose', 'up', '-d')
            } finally {
                Pop-Location
            }
            if ($upRes.ExitCode -ne 0) {
                Write-Host "[X] docker compose up -d failed: $($upRes.Output)" -ForegroundColor Red
                return $snap
            }

            Write-Host "[i] Waiting up to 45s for /api/health and pg_isready..." -ForegroundColor Cyan
            $deadline = (Get-Date).AddSeconds(45)
            $ready = $false
            while ((Get-Date) -lt $deadline) {
                $apiCheck = Test-ResQApiHealthEndpoint
                $pgCheck = Invoke-ResQNativeCapture -FilePath 'docker' -ArgumentList @('exec', 'resqtrack-postgres-primary', 'pg_isready', '-U', 'postgres', '-d', 'ResQTrackDb')
                if ($apiCheck.ApiHealthy -and $pgCheck.ExitCode -eq 0) {
                    $ready = $true
                    break
                }
                Start-Sleep -Seconds 2
            }

            $snap = Get-ResQStackHealthSnapshot -Serial $Serial
            if ($ready) {
                Write-Host "[OK] ResQ Docker Stack is up and healthy." -ForegroundColor Green
            } else {
                Write-Host "[!] Timed out after 45s waiting for full stack readiness." -ForegroundColor Yellow
            }
            Write-ResQPreFlightPanel -Snapshot $snap
        }
    }

    return $snap
}

function Start-LiveBackendMonitorWindow {
    param(
        [string]$Serial = '',
        [ValidateSet('Clean', 'Verbose')]
        [string]$Mode = 'Clean'
    )

    $mobRoot = Resolve-ResQMobileRootPath
    $monitorScript = Join-Path (Join-Path $mobRoot 'scripts') 'Live-BackendMonitorWindow.ps1'
    if (-not (Test-Path -LiteralPath $monitorScript)) {
        throw "Live-BackendMonitorWindow.ps1 not found at $monitorScript"
    }

    $safeSerial = if ($null -ne $Serial) { $Serial.Trim() } else { '' }
    if ($safeSerial -and ($safeSerial -notmatch '^[A-Za-z0-9._:\-]+$')) {
        throw "Invalid ADB serial '$safeSerial'."
    }

    $argLine = "-NoProfile -ExecutionPolicy Bypass -File `"$monitorScript`" -Serial `"$safeSerial`" -Mode `"$Mode`""
    Start-Process -FilePath 'powershell.exe' -ArgumentList $argLine -WindowStyle Normal | Out-Null
    Write-Host "[OK] Live Backend, API & DB Monitor opened in a separate window." -ForegroundColor Green
}
