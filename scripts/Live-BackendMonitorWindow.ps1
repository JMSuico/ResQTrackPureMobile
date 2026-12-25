param(
    [string]$Serial = '',
    [ValidateSet('Clean', 'Verbose')]
    [string]$Mode = 'Clean'
)

$ErrorActionPreference = 'Continue'

$scriptsDir = $PSScriptRoot
$mobileRoot = Split-Path -Parent $scriptsDir
$projectSystemRoot = Split-Path -Parent $mobileRoot
$sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$adbExe = Join-Path $sdk 'platform-tools\adb.exe'

try {
    $Host.UI.RawUI.WindowTitle = "ResQTrack Live Backend, API & DB Monitor [$Mode]"
} catch {
}

$stackMonitorScript = Join-Path (Join-Path $scriptsDir 'launcher') 'StackAndApiMonitor.ps1'
if (-not (Test-Path -LiteralPath $stackMonitorScript)) {
    Write-Host "[X] Required helper missing: $stackMonitorScript" -ForegroundColor Red
    exit 1
}
. $stackMonitorScript
$resqRoot = Resolve-ResQRootPath -ParentRoot $projectSystemRoot

if ([string]::IsNullOrWhiteSpace($Serial) -and (Test-Path -LiteralPath $adbExe)) {
    $adbScan = Invoke-ResQNativeCapture -FilePath $adbExe -ArgumentList @('devices')
    if ($adbScan.ExitCode -eq 0 -and -not [string]::IsNullOrWhiteSpace($adbScan.Output)) {
        foreach ($line in ($adbScan.Output -split "`r?`n")) {
            if ($line -match '^\s*([^\s]+)\s+device\s*$') {
                $Serial = $Matches[1].Trim()
                break
            }
        }
    }
}

function Write-ResQFormattedBackendLine {
    param([string]$Line)

    if ($null -eq $Line) { return }

    if ($Line -match 'Status=5\d\d|\bfail:\s|\bcrit:\s|\bException\b|Unhandled exception') {
        Write-Host $Line -ForegroundColor Red
    } elseif ($Line -match 'Status=4\d\d|\bwarn:\s') {
        Write-Host $Line -ForegroundColor Yellow
    } elseif ($Line -match 'Status=2\d\d') {
        Write-Host $Line -ForegroundColor Green
    } elseif ($Line -match '\[RESQ-API\]') {
        Write-Host $Line -ForegroundColor White
    } elseif ($Line -match 'Executed DbCommand|Microsoft\.EntityFrameworkCore\.Database\.Command|"(Users|Reports|Sessions|AuditLogs|DispatchRequests)"') {
        Write-Host $Line -ForegroundColor Cyan
    } else {
        Write-Host $Line -ForegroundColor Gray
    }
}

function Start-ResQStreamProcess {
    param(
        [string]$FilePath,
        [string]$Arguments
    )

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $FilePath
    $psi.Arguments = $Arguments
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi
    $null = $proc.Start()
    return $proc
}

function Stop-ResQStreamProcess {
    param([System.Diagnostics.Process]$Process)

    if ($null -eq $Process) { return }
    try {
        if (-not $Process.HasExited) {
            $Process.Kill()
        }
    } catch {
    } finally {
        try { $Process.Dispose() } catch {}
    }
}

$initialSnap = Show-ResQStackPreFlightReport -Serial $Serial

Write-Host ""
Write-Host "================================================================================" -ForegroundColor Cyan
Write-Host "  LIVE BACKEND, API & POSTGRES STREAM (Container: resqtrack-api-backend)" -ForegroundColor Yellow
Write-Host "================================================================================" -ForegroundColor Cyan
Write-Host "  Look here while signing in on phone to see POST /api/login, 200/401 status, Postgres SQL, and errors live!" -ForegroundColor Green
if ($Mode -eq 'Clean') {
    Write-Host "  Filter Mode : Clean (idle BiometricEnrollments polling suppressed; pass -Mode Verbose for all SQL)" -ForegroundColor DarkGray
} else {
    Write-Host "  Filter Mode : Verbose (showing all EF Core queries and heartbeats)" -ForegroundColor DarkGray
}
if (-not [string]::IsNullOrWhiteSpace($Serial)) {
    Write-Host "  ADB Device  : $Serial (also watching logcat ReactNativeJS)" -ForegroundColor Cyan
} else {
    Write-Host "  ADB Device  : None attached (streaming Docker backend logs + health heartbeats)" -ForegroundColor DarkGray
}
Write-Host "  Controls    : Press Ctrl+C in this window to stop monitoring." -ForegroundColor DarkGray
Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray

$dockerProc = $null
$dockerOutTask = $null
$dockerErrTask = $null
$adbProc = $null
$adbOutTask = $null

$efBuffer = New-Object System.Collections.Generic.List[string]
$inEfCommandBlock = $false
$suppressEfBlock = $false
$efBufferStartedAt = Get-Date

$lastHealthCheck = Get-Date
$lastApiHealthy = $initialSnap.ApiHealthy
$lastPgReady = $initialSnap.PostgresReady
$lastDockerRestartNotice = [DateTime]::MinValue

function Flush-ResQEfBuffer {
    if ($script:efBuffer.Count -gt 0) {
        foreach ($buffered in $script:efBuffer) {
            Write-ResQFormattedBackendLine -Line $buffered
        }
        $script:efBuffer.Clear()
    }
    $script:inEfCommandBlock = $false
}

function Process-ResQBackendLogLine {
    param([string]$Line)

    if ($null -eq $Line) { return }

    if ($Mode -eq 'Clean') {
        if ($Line -match '^(info|dbug):\s*Microsoft\.EntityFrameworkCore\.Database\.Command') {
            Flush-ResQEfBuffer
            $script:suppressEfBlock = $false
            $script:inEfCommandBlock = $true
            $script:efBufferStartedAt = Get-Date
            $script:efBuffer.Add($Line)
            return
        }

        if ($script:suppressEfBlock) {
            if ($Line -match '^\s{2,}') {
                return
            }
            $script:suppressEfBlock = $false
        }

        if ($script:inEfCommandBlock) {
            if ($Line -match '^\s{2,}') {
                $script:efBuffer.Add($Line)
                if ($Line -match 'FROM\s+"BiometricEnrollments"') {
                    $script:efBuffer.Clear()
                    $script:inEfCommandBlock = $false
                    $script:suppressEfBlock = $true
                    return
                }
                if ($Line -match 'FROM\s+"(Users|Reports|Sessions|AuditLogs|DispatchRequests)"' -or $script:efBuffer.Count -ge 6) {
                    Flush-ResQEfBuffer
                }
                return
            } else {
                Flush-ResQEfBuffer
            }
        }
    }

    Write-ResQFormattedBackendLine -Line $Line
}

try {
    while ($true) {
        if ($null -eq $dockerProc -or ($dockerProc.HasExited -and ($null -eq $dockerOutTask -or $dockerOutTask.IsCompleted) -and ($null -eq $dockerErrTask -or $dockerErrTask.IsCompleted))) {
            if ($null -ne $dockerProc) {
                Stop-ResQStreamProcess -Process $dockerProc
                $dockerProc = $null
                $dockerOutTask = $null
                $dockerErrTask = $null
                Flush-ResQEfBuffer
                if (((Get-Date) - $lastDockerRestartNotice).TotalSeconds -ge 5) {
                    Write-Host ("[WARN {0}] resqtrack-api-backend log stream ended. Reconnecting in 3s..." -f (Get-Date -Format 'HH:mm:ss')) -ForegroundColor Yellow
                    $lastDockerRestartNotice = Get-Date
                }
                Start-Sleep -Seconds 3
            }

            $psCheck = Invoke-ResQNativeCapture -FilePath 'docker' -ArgumentList @('ps', '--filter', 'name=^resqtrack-api-backend$', '--format', '{{.Names}}')
            if ($psCheck.ExitCode -eq 0 -and $psCheck.Output -match 'resqtrack-api-backend') {
                $dockerProc = Start-ResQStreamProcess -FilePath 'docker' -Arguments 'logs --tail 35 -f resqtrack-api-backend'
                $dockerOutTask = $dockerProc.StandardOutput.ReadLineAsync()
                $dockerErrTask = $dockerProc.StandardError.ReadLineAsync()
            }
        }

        if (-not [string]::IsNullOrWhiteSpace($Serial) -and (Test-Path -LiteralPath $adbExe) -and $null -eq $adbProc) {
            try {
                $adbProc = Start-ResQStreamProcess -FilePath $adbExe -Arguments "-s `"$Serial`" logcat -T 1 -s ReactNativeJS"
                $adbOutTask = $adbProc.StandardOutput.ReadLineAsync()
            } catch {
                $adbProc = $null
                $adbOutTask = $null
            }
        }

        $didWork = $false

        if ($null -ne $dockerOutTask -and $dockerOutTask.IsCompleted) {
            $didWork = $true
            $line = $dockerOutTask.Result
            if ($null -ne $line) {
                Process-ResQBackendLogLine -Line $line
                $dockerOutTask = $dockerProc.StandardOutput.ReadLineAsync()
            } else {
                $dockerOutTask = $null
            }
        }

        if ($null -ne $dockerErrTask -and $dockerErrTask.IsCompleted) {
            $didWork = $true
            $errLine = $dockerErrTask.Result
            if ($null -ne $errLine) {
                Process-ResQBackendLogLine -Line $errLine
                $dockerErrTask = $dockerProc.StandardError.ReadLineAsync()
            } else {
                $dockerErrTask = $null
            }
        }

        if ($null -ne $adbOutTask -and $adbOutTask.IsCompleted) {
            $didWork = $true
            $rnLine = $adbOutTask.Result
            if ($null -ne $rnLine) {
                if ($rnLine -notmatch '^--------- beginning of') {
                    if ($rnLine -match 'Error|Exception|TypeError|Network request failed|401|500') {
                        Write-Host "[RN-LOGCAT] $rnLine" -ForegroundColor Yellow
                    } elseif ($Mode -eq 'Verbose' -or $rnLine -match 'login|auth|api|1999|RESQ') {
                        Write-Host "[RN-LOGCAT] $rnLine" -ForegroundColor DarkCyan
                    }
                }
                $adbOutTask = $adbProc.StandardOutput.ReadLineAsync()
            } else {
                Stop-ResQStreamProcess -Process $adbProc
                $adbProc = $null
                $adbOutTask = $null
            }
        }

        if ($inEfCommandBlock -and $efBuffer.Count -gt 0 -and ((Get-Date) - $efBufferStartedAt).TotalMilliseconds -ge 250) {
            Flush-ResQEfBuffer
        }

        if (((Get-Date) - $lastHealthCheck).TotalSeconds -ge 15) {
            $lastHealthCheck = Get-Date
            $apiProbe = Test-ResQApiHealthEndpoint
            $pgRes = Invoke-ResQNativeCapture -FilePath 'docker' -ArgumentList @('exec', 'resqtrack-postgres-primary', 'pg_isready', '-U', 'postgres', '-d', 'ResQTrackDb')
            $pgNow = ($pgRes.ExitCode -eq 0)

            $wasDown = (-not $lastApiHealthy -or -not $lastPgReady)
            $isDownNow = (-not $apiProbe.ApiHealthy -or -not $pgNow)

            if ($isDownNow) {
                $pgLabel = if ($pgNow) { 'UP' } else { 'DOWN' }
                Write-Host ("[ALERT {0}] Mid-session health check FAILED -> Backend(:1999)={1} | Postgres(ResQTrackDb)={2}" -f (Get-Date -Format 'HH:mm:ss'), $apiProbe.ApiStatus, $pgLabel) -ForegroundColor Red
            } elseif ($wasDown) {
                Write-Host ("[RECOVERED {0}] Backend(:1999)={1} and Postgres(ResQTrackDb)=UP" -f (Get-Date -Format 'HH:mm:ss'), $apiProbe.ApiStatus) -ForegroundColor Green
            } elseif ($Mode -eq 'Verbose') {
                Write-Host ("[HEARTBEAT {0}] Backend(:1999)={1} | Postgres=CONNECTED" -f (Get-Date -Format 'HH:mm:ss'), $apiProbe.ApiStatus) -ForegroundColor DarkGray
            }

            $lastApiHealthy = $apiProbe.ApiHealthy
            $lastPgReady = $pgNow
        }

        if (-not $didWork) {
            Start-Sleep -Milliseconds 100
        }
    }
} finally {
    Flush-ResQEfBuffer
    Stop-ResQStreamProcess -Process $dockerProc
    Stop-ResQStreamProcess -Process $adbProc
}
