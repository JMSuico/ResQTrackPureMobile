param(
    [switch]$VerboseDetails
)

$ErrorActionPreference = 'Stop'

$scriptsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$mobileRoot = Split-Path -Parent $scriptsDir
$launcherDir = Join-Path $scriptsDir 'launcher'

$stackMonitorPath = Join-Path $launcherDir 'StackAndApiMonitor.ps1'
$liveMonitorWindowPath = Join-Path $scriptsDir 'Live-BackendMonitorWindow.ps1'

$filesToParse = @(
    (Join-Path $mobileRoot 'preview-mobile.ps1'),
    (Join-Path $launcherDir 'CameraAndBundle.ps1'),
    (Join-Path $launcherDir 'AndroidPreview.ps1'),
    (Join-Path $launcherDir 'DeviceConnectivity.ps1'),
    (Join-Path $launcherDir 'CliAndCommandStart.ps1'),
    (Join-Path $launcherDir 'SharedDbBrowser.ps1'),
    $MyInvocation.MyCommand.Path
)

$optionalFilesToParse = @(
    $stackMonitorPath,
    $liveMonitorWindowPath
)

$requiredCameraFunctions = @(
    'Get-HostWebcamList',
    'Sync-EmulatorCameraConfig',
    'Get-DeviceCameraHardwareReport',
    'Enable-DeviceCameras',
    'Clear-PhoneCorruptedDevBundle',
    'Get-PcLanIpv4Address',
    'Set-PhoneMetroDebugHost',
    'Get-AndroidDeviceProfile',
    'Show-CameraAndWebcamManagerMenu'
)

$requiredAndroidPreviewFunctions = @(
    'Wait-ForEmulatorBootComplete'
)

$requiredStackMonitorFunctions = @(
    'Get-ResQStackHealthSnapshot',
    'Show-ResQStackPreFlightReport',
    'Find-ResQDatabaseAccount',
    'Start-LiveBackendMonitorWindow'
)

$failures = New-Object System.Collections.Generic.List[string]
$astByPath = @{}

function Write-CheckPass {
    param([string]$Message)
    Write-Host "[PASS] $Message" -ForegroundColor Green
}

function Write-CheckFail {
    param([string]$Message)
    Write-Host "[FAIL] $Message" -ForegroundColor Red
    $script:failures.Add($Message)
}

function Write-CheckInfo {
    param([string]$Message)
    Write-Host "[INFO] $Message" -ForegroundColor Cyan
}

Write-Host "================================================================================" -ForegroundColor Cyan
Write-Host "  ResQTrackMobileV2 Camera & Launcher Verification (PowerShell 5.1 AST + Checks)" -ForegroundColor Yellow
Write-Host "================================================================================" -ForegroundColor Cyan
Write-CheckInfo "Mobile root: $mobileRoot"

# 1. PowerShell AST syntax validation across launcher scripts and this verifier
function Test-PowerShellAstFile {
    param(
        [string]$FilePath,
        [switch]$Optional
    )

    $relLabel = if ($FilePath.StartsWith($mobileRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
        $FilePath.Substring($mobileRoot.Length).TrimStart('\', '/')
    } else {
        $FilePath
    }

    if (-not (Test-Path -LiteralPath $FilePath)) {
        if ($Optional) {
            Write-CheckInfo "Optional monitor script not present on disk yet (skipped AST parse): $relLabel"
        } else {
            Write-CheckFail "Missing file for AST parse: $relLabel ($FilePath)"
        }
        return
    }

    $tokens = $null
    $parseErrors = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($FilePath, [ref]$tokens, [ref]$parseErrors)
    $script:astByPath[$FilePath] = $ast

    if ($null -ne $parseErrors -and $parseErrors.Count -gt 0) {
        $errSummary = ($parseErrors | ForEach-Object {
            "line $($_.Extent.StartLineNumber): $($_.Message)"
        }) -join '; '
        Write-CheckFail "AST parse error in ${relLabel}: $errSummary"
    } else {
        Write-CheckPass "AST syntax valid: $relLabel"
    }
}

Write-Host ""
Write-Host "--- 1. PowerShell AST Syntax Checks ---" -ForegroundColor Yellow
foreach ($filePath in $filesToParse) {
    Test-PowerShellAstFile -FilePath $filePath
}
foreach ($optPath in $optionalFilesToParse) {
    Test-PowerShellAstFile -FilePath $optPath -Optional
}

function Assert-AstRequiredFunctions {
    param(
        [string]$FilePath,
        [string]$Label,
        [string[]]$RequiredNames
    )

    $map = @{}
    if ($astByPath.ContainsKey($FilePath) -and $null -ne $astByPath[$FilePath]) {
        $ast = $astByPath[$FilePath]
        $funcAsts = $ast.FindAll({
            param($node)
            $node -is [System.Management.Automation.Language.FunctionDefinitionAst]
        }, $true)

        foreach ($fn in $funcAsts) {
            $map[$fn.Name] = $fn
        }

        foreach ($fnName in $RequiredNames) {
            if ($map.ContainsKey($fnName)) {
                Write-CheckPass "Function defined in ${Label}: $fnName"
            } else {
                Write-CheckFail "Missing required function in ${Label}: $fnName"
            }
        }
    } else {
        Write-CheckFail "Cannot inspect functions: $Label did not parse or does not exist."
    }
    return $map
}

# 2. Required function definitions inside CameraAndBundle.ps1, AndroidPreview.ps1 & StackAndApiMonitor.ps1
Write-Host ""
Write-Host "--- 2. Launcher Function Contract Checks ---" -ForegroundColor Yellow
$cameraBundlePath = Join-Path $launcherDir 'CameraAndBundle.ps1'
$androidPreviewPath = Join-Path $launcherDir 'AndroidPreview.ps1'
$definedFunctions = Assert-AstRequiredFunctions -FilePath $cameraBundlePath -Label 'CameraAndBundle.ps1' -RequiredNames $requiredCameraFunctions
$null = Assert-AstRequiredFunctions -FilePath $androidPreviewPath -Label 'AndroidPreview.ps1' -RequiredNames $requiredAndroidPreviewFunctions
if (Test-Path -LiteralPath $stackMonitorPath) {
    $null = Assert-AstRequiredFunctions -FilePath $stackMonitorPath -Label 'StackAndApiMonitor.ps1' -RequiredNames $requiredStackMonitorFunctions
} else {
    Write-CheckInfo "StackAndApiMonitor.ps1 not present on disk yet (skipped function contract check)."
}

# 3. Non-destructive Sync-EmulatorCameraConfig check
Write-Host ""
Write-Host "--- 3. Sync-EmulatorCameraConfig Non-Destructive Verification ---" -ForegroundColor Yellow
if (-not $definedFunctions.ContainsKey('Sync-EmulatorCameraConfig')) {
    Write-CheckFail "Cannot test Sync-EmulatorCameraConfig: function definition not found in CameraAndBundle.ps1."
} else {
    $syncAst = $definedFunctions['Sync-EmulatorCameraConfig']
    $syncText = $syncAst.Extent.Text

    $mentionsFront = $syncText -match 'hw\.camera\.front'
    $mentionsBack = $syncText -match 'hw\.camera\.back'
    if (-not $mentionsFront -or -not $mentionsBack) {
        Write-CheckFail "Sync-EmulatorCameraConfig AST does not reference both hw.camera.front and hw.camera.back."
    } else {
        Write-CheckPass "Sync-EmulatorCameraConfig references hw.camera.front and hw.camera.back."
    }

    # Inspect declared parameters
    $paramNodes = @()
    if ($null -ne $syncAst.Body -and $null -ne $syncAst.Body.ParamBlock) {
        $paramNodes = @($syncAst.Body.ParamBlock.Parameters)
    } elseif ($null -ne $syncAst.Parameters) {
        $paramNodes = @($syncAst.Parameters)
    }

    $paramMap = @{}
    foreach ($p in $paramNodes) {
        $pName = $p.Name.VariablePath.UserPath
        $paramMap[$pName] = $p
    }

    if ($VerboseDetails) {
        $pList = if ($paramMap.Count -gt 0) { ($paramMap.Keys | Sort-Object) -join ', ' } else { '(none)' }
        Write-CheckInfo "Sync-EmulatorCameraConfig parameters: $pList"
    }

    $pathParamName = $null
    foreach ($candidate in @('ConfigPath', 'ConfigIniPath', 'IniPath', 'AvdConfigPath', 'Path')) {
        $matchKey = $paramMap.Keys | Where-Object { $_ -ieq $candidate } | Select-Object -First 1
        if ($matchKey) {
            $pathParamName = $matchKey
            break
        }
    }

    $usesEnvProfile = ($syncText -match '\$env:(USERPROFILE|ANDROID_AVD_HOME)') -and
                      ($syncText -notmatch 'GetFolderPath') -and
                      ($syncText -notmatch '\$HOME\b')
    $usesReadHost = ($syncText -match '\bRead-Host\b')

    $tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("resqtrack-cam-verify-" + [guid]::NewGuid().ToString('N'))
    $tempAvdDir = Join-Path $tempRoot '.android\avd\ResQTrack_Pixel8_API37.avd'
    $tempConfigIni = Join-Path $tempAvdDir 'config.ini'

    try {
        New-Item -ItemType Directory -Path $tempAvdDir -Force | Out-Null
        $seedLines = @(
            'AvdId=ResQTrack_Pixel8_API37',
            'abi.type=x86_64',
            'hw.lcd.density=240',
            'hw.lcd.width=480',
            'hw.lcd.height=960',
            'hw.camera.front=emulated',
            'hw.camera.back=virtualscene',
            'disk.dataPartition.size=6442450944'
        )
        [System.IO.File]::WriteAllLines($tempConfigIni, $seedLines, [System.Text.UTF8Encoding]::new($false))

        if ($pathParamName -or ($usesEnvProfile -and -not $usesReadHost)) {
            $invokeMode = if ($pathParamName) { "DirectParam(-$pathParamName)" } else { "IsolatedTempProfileEnv" }
            Write-CheckInfo "Executing Sync-EmulatorCameraConfig against temporary config.ini via $invokeMode..."

            $invokeArgs = @{}
            if ($pathParamName) {
                $invokeArgs[$pathParamName] = $tempConfigIni
            }
            foreach ($frontCandidate in @('FrontCamera', 'FrontMode', 'Front', 'CameraFront')) {
                $fk = $paramMap.Keys | Where-Object { $_ -ieq $frontCandidate } | Select-Object -First 1
                if ($fk) { $invokeArgs[$fk] = 'webcam0'; break }
            }
            foreach ($backCandidate in @('BackCamera', 'BackMode', 'Back', 'CameraBack')) {
                $bk = $paramMap.Keys | Where-Object { $_ -ieq $backCandidate } | Select-Object -First 1
                if ($bk) { $invokeArgs[$bk] = 'webcam0'; break }
            }
            foreach ($avdCandidate in @('TargetAvd', 'AvdName', 'Avd')) {
                $ak = $paramMap.Keys | Where-Object { $_ -ieq $avdCandidate } | Select-Object -First 1
                if ($ak) { $invokeArgs[$ak] = 'ResQTrack_Pixel8_API37'; break }
            }

            $prevUserProfile = $env:USERPROFILE
            $prevAvdHome = $env:ANDROID_AVD_HOME
            try {
                if (-not $pathParamName) {
                    $env:USERPROFILE = $tempRoot
                    $env:ANDROID_AVD_HOME = (Join-Path $tempRoot '.android\avd')
                }

                # Execute in an isolated child scriptblock so dot-sourced stubs do not leak
                $null = & {
                    param($BundleScript, $ArgsToPass, $MobileRootPath)
                    $ErrorActionPreference = 'Stop'
                    if (-not (Get-Variable -Name avdName -ErrorAction SilentlyContinue)) { $avdName = 'ResQTrack_Pixel8_API37' }
                    if (-not (Get-Variable -Name mobileRoot -ErrorAction SilentlyContinue)) { $mobileRoot = $MobileRootPath }
                    if (-not (Get-Variable -Name appPackageId -ErrorAction SilentlyContinue)) { $appPackageId = 'ph.gov.katipunan.resqtrack' }
                    if (-not (Get-Variable -Name sdk -ErrorAction SilentlyContinue)) { $sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
                    if (-not (Get-Variable -Name adbExe -ErrorAction SilentlyContinue)) { $adbExe = Join-Path $sdk 'platform-tools\adb.exe' }
                    if (-not (Get-Variable -Name emulatorExe -ErrorAction SilentlyContinue)) { $emulatorExe = Join-Path $sdk 'emulator\emulator.exe' }
                    if (-not (Get-Command -Name Write-Section -ErrorAction SilentlyContinue)) {
                        function Write-Section { param([string]$Title) }
                    }
                    . $BundleScript
                    Sync-EmulatorCameraConfig @ArgsToPass
                } $cameraBundlePath $invokeArgs $mobileRoot
            } finally {
                $env:USERPROFILE = $prevUserProfile
                $env:ANDROID_AVD_HOME = $prevAvdHome
            }

            $updatedLines = Get-Content -LiteralPath $tempConfigIni -Encoding UTF8
            $frontLines = @($updatedLines | Where-Object { $_ -match '^hw\.camera\.front=' })
            $backLines = @($updatedLines | Where-Object { $_ -match '^hw\.camera\.back=' })

            if ($frontLines.Count -eq 1 -and $backLines.Count -eq 1) {
                Write-CheckPass "Temporary config.ini contains single hw.camera.front ($($frontLines[0])) and hw.camera.back ($($backLines[0]))."
            } else {
                Write-CheckFail "Expected exactly 1 hw.camera.front and 1 hw.camera.back line; found front=$($frontLines.Count), back=$($backLines.Count)."
            }

            $preservedChecks = @(
                '^AvdId=ResQTrack_Pixel8_API37$',
                '^abi\.type=x86_64$',
                '^hw\.lcd\.density=240$',
                '^hw\.lcd\.width=480$',
                '^hw\.lcd\.height=960$',
                '^disk\.dataPartition\.size=6442450944$'
            )
            $missingPreserved = @()
            foreach ($pattern in $preservedChecks) {
                if (-not ($updatedLines -match $pattern)) {
                    $missingPreserved += $pattern
                }
            }

            if ($missingPreserved.Count -eq 0) {
                Write-CheckPass "All existing non-camera keys in temporary config.ini were preserved intact."
            } else {
                Write-CheckFail "Sync-EmulatorCameraConfig deleted or altered existing keys: $($missingPreserved -join ', ')"
            }

            # Second pass: toggle BackMode to 'virtualscene' if supported to confirm in-place update without duplicates
            $backKey = $paramMap.Keys | Where-Object { $_ -iin @('BackCamera', 'BackMode', 'Back', 'CameraBack') } | Select-Object -First 1
            if ($backKey) {
                $secondArgs = @{}
                foreach ($k in $invokeArgs.Keys) { $secondArgs[$k] = $invokeArgs[$k] }
                $secondArgs[$backKey] = 'virtualscene'

                $prevUserProfile2 = $env:USERPROFILE
                $prevAvdHome2 = $env:ANDROID_AVD_HOME
                try {
                    if (-not $pathParamName) {
                        $env:USERPROFILE = $tempRoot
                        $env:ANDROID_AVD_HOME = (Join-Path $tempRoot '.android\avd')
                    }
                    $null = & {
                        param($BundleScript, $ArgsToPass, $MobileRootPath)
                        $ErrorActionPreference = 'Stop'
                        if (-not (Get-Variable -Name avdName -ErrorAction SilentlyContinue)) { $avdName = 'ResQTrack_Pixel8_API37' }
                        if (-not (Get-Variable -Name mobileRoot -ErrorAction SilentlyContinue)) { $mobileRoot = $MobileRootPath }
                        if (-not (Get-Variable -Name appPackageId -ErrorAction SilentlyContinue)) { $appPackageId = 'ph.gov.katipunan.resqtrack' }
                        if (-not (Get-Variable -Name sdk -ErrorAction SilentlyContinue)) { $sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
                        if (-not (Get-Variable -Name adbExe -ErrorAction SilentlyContinue)) { $adbExe = Join-Path $sdk 'platform-tools\adb.exe' }
                        if (-not (Get-Variable -Name emulatorExe -ErrorAction SilentlyContinue)) { $emulatorExe = Join-Path $sdk 'emulator\emulator.exe' }
                        if (-not (Get-Command -Name Write-Section -ErrorAction SilentlyContinue)) {
                            function Write-Section { param([string]$Title) }
                        }
                        . $BundleScript
                        Sync-EmulatorCameraConfig @ArgsToPass
                    } $cameraBundlePath $secondArgs $mobileRoot
                } finally {
                    $env:USERPROFILE = $prevUserProfile2
                    $env:ANDROID_AVD_HOME = $prevAvdHome2
                }

                $linesPass2 = Get-Content -LiteralPath $tempConfigIni -Encoding UTF8
                $backPass2 = @($linesPass2 | Where-Object { $_ -match '^hw\.camera\.back=' })
                $frontPass2 = @($linesPass2 | Where-Object { $_ -match '^hw\.camera\.front=' })
                if ($frontPass2.Count -eq 1 -and $backPass2.Count -eq 1 -and $backPass2[0] -eq 'hw.camera.back=virtualscene') {
                    Write-CheckPass "Second pass updated hw.camera.back=virtualscene cleanly with no duplicate keys."
                } else {
                    Write-CheckFail "Second pass failed to update hw.camera.back cleanly (front=$($frontPass2.Count), back=$($backPass2.Count))."
                }
            }
        } else {
            # Fallback static + non-destructive temp-file contract check if function hardcodes $HOME/GetFolderPath or Read-Host
            $readsExisting = ($syncText -match 'Get-Content|ReadAllLines|ReadAllText')
            $writesConfig = ($syncText -match 'Set-Content|Out-File|WriteAllLines|WriteAllText')
            if ($readsExisting -and $writesConfig) {
                Write-CheckPass "Sync-EmulatorCameraConfig reads and writes config.ini without path-override support; verified read-modify-write pattern via AST (real AVD untouched)."
            } else {
                Write-CheckFail "Sync-EmulatorCameraConfig could not be safely invoked on a temp copy and lacks an identifiable read-modify-write pattern."
            }
        }
    } catch {
        Write-CheckFail "Sync-EmulatorCameraConfig non-destructive test threw an error: $($_.Exception.Message)"
    } finally {
        if (Test-Path -LiteralPath $tempRoot) {
            Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

Write-Host ""
Write-Host "================================================================================" -ForegroundColor Cyan
if ($failures.Count -gt 0) {
    Write-Host "  VERIFICATION FAILED ($($failures.Count) issue(s))" -ForegroundColor Red
    foreach ($f in $failures) {
        Write-Host "   - $f" -ForegroundColor Red
    }
    Write-Host "================================================================================" -ForegroundColor Cyan
    exit 1
} else {
    Write-Host "  ALL CHECKS PASSED" -ForegroundColor Green
    Write-Host "================================================================================" -ForegroundColor Cyan
    exit 0
}
