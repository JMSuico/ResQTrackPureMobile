function Invoke-ManageScript {
    param([string]$ActionName = '')

    if (-not (Test-Path $managePs1)) {
        throw "CommandStart manage.ps1 not found at $managePs1 (CMD wrapper: $manageBat)"
    }

    Push-Location $resqRoot
    try {
        if ([string]::IsNullOrWhiteSpace($ActionName)) {
            & powershell -NoProfile -ExecutionPolicy Bypass -File $managePs1
        } else {
            & powershell -NoProfile -ExecutionPolicy Bypass -File $managePs1 $ActionName
        }
    } finally {
        Pop-Location
    }
}

function Show-DockerUpAndDbMenu {
    while ($true) {
        Write-Section "DOCKER UP & BUILD / DATABASE UPDATE"
        Write-Host "  ResQ Root: $resqRoot" -ForegroundColor DarkGray
        Write-Host "  [1] Docker Up & Build (docker compose up -d --build)"
        Write-Host "  [2] Apply Database Update (docker compose exec resqtrack-backend dotnet Backend.dll updatedatabase)"
        Write-Host "  [3] Both (Docker Up & Build + Database Update)"
        Write-Host "  [0] Back"
        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray

        $rawC = Read-Host "Select option [0-3]"
        if ($null -eq $rawC) { return }
        $c = $rawC.Trim()
        if ($c -eq '0') { return }
        if ($c -notin @('1', '2', '3')) {
            Write-Host "[!] Invalid selection. Choose 0-3." -ForegroundColor Yellow
            continue
        }

        Push-Location $resqRoot
        try {
            if ($c -in @('1', '3')) {
                Write-Host "[i] Running: docker compose up -d --build" -ForegroundColor Cyan
                & docker compose up -d --build
                if ($LASTEXITCODE -ne 0) { throw "docker compose up -d --build failed (exit $LASTEXITCODE)." }
            }
            if ($c -in @('2', '3')) {
                Write-Host "[i] Running: docker compose exec resqtrack-backend dotnet Backend.dll updatedatabase" -ForegroundColor Cyan
                & docker compose exec resqtrack-backend dotnet Backend.dll updatedatabase
                if ($LASTEXITCODE -ne 0) { throw "updatedatabase failed (exit $LASTEXITCODE)." }
            }
            Write-Host "[OK] Docker / Database command completed." -ForegroundColor Green
        } catch {
            Write-Host "[X] $($_.Exception.Message)" -ForegroundColor Red
        } finally {
            Pop-Location
        }
        Pause-Launcher
    }
}

function Show-FreshStartSummary {
    Write-Section "RESQ FRESHSTARTDOCKER.MD CLI CHEAT SHEET"
    if (-not (Test-Path $freshStartDoc)) {
        Write-Host "[!] File not found: $freshStartDoc" -ForegroundColor Yellow
        Pause-Launcher
        return
    }

    Write-Host "Source: $freshStartDoc" -ForegroundColor DarkGray
    Write-Host ""
    Write-Host "ECOSYSTEM PORTS:" -ForegroundColor Green
    Write-Host "  :1996  Admin Command Portal      (http://localhost:1996/admin/login)"
    Write-Host "  :1997  Emergency Responders      (http://localhost:1997/login)"
    Write-Host "  :1998  Civilian Portal           (http://localhost:1998)"
    Write-Host "  :1999  Backend Web API / Scalar  (http://localhost:1999/scalar/v1)"
    Write-Host "  :5432  PostgreSQL Primary        (container: resqtrack-postgres-primary, db: ResQTrackDb)"
    Write-Host ""
    Write-Host "DOCKER CLI USER & DB COMMANDS (run inside ResQ):" -ForegroundColor Green
    Write-Host "  docker compose exec resqtrack-backend dotnet Backend.dll listcliusers"
    Write-Host "  docker compose exec -it resqtrack-backend dotnet Backend.dll createsuperadmin"
    Write-Host "  docker compose exec -it resqtrack-backend dotnet Backend.dll createresponders"
    Write-Host "  docker compose exec -it resqtrack-backend dotnet Backend.dll createcivilians"
    Write-Host "  docker compose exec -it resqtrack-backend dotnet Backend.dll useredit"
    Write-Host "  docker compose exec -it resqtrack-backend dotnet Backend.dll userdelete"
    Write-Host "  docker compose exec resqtrack-backend dotnet Backend.dll updatedatabase"
    Write-Host ""
    Write-Host "COMMANDSTART SHORTCUTS (ResQ\CommandStart\manage.ps1 & manage.bat):" -ForegroundColor Green
    Write-Host "  .\CommandStart\manage.ps1 createsuperadmin | createresponders | createcivilians"
    Write-Host "  .\CommandStart\manage.ps1 useredit | userdelete | updatedatabase | docker-up"
    Write-Host "  .\CommandStart\manage.bat (CMD / double-click launcher)"
    Write-Host ""
    Write-Host "PASSWORD RULE: Minimum 12 characters (ScryptPasswordHelper)." -ForegroundColor Yellow
    Write-Host "CLI-PROTECTED SUPERADMINS: Cannot be edited/deleted in Web UI; use useredit/userdelete." -ForegroundColor Yellow

    $rawView = Read-Host "`nPrint full FRESHSTARTDOCKER.md? (y/N)"
    if ($null -eq $rawView) { return }
    $viewFull = $rawView.Trim()
    if ($viewFull -match '^(y|yes)$') {
        Write-Host ""
        Get-Content -Path $freshStartDoc -Encoding UTF8 | Out-Host
    }
    Pause-Launcher
}

function Show-CliAndCommandStartMenu {
    while ($true) {
        Write-Section "RESQ CLI USER CREATION & COMMANDSTART TERMINAL"
        Write-Host "  ResQ Root: $resqRoot" -ForegroundColor DarkGray
        Write-Host "  [1]  Create Superadmin (CommandStart\manage.ps1 createsuperadmin)"
        Write-Host "  [2]  Create Responders -- RHU/MEDICS, BFP/FIRE, PNP/POLICE (createresponders)"
        Write-Host "  [3]  Create Civilians (CommandStart\manage.ps1 createcivilians)"
        Write-Host "  [4]  Edit User (CommandStart\manage.ps1 useredit)"
        Write-Host "  [5]  Delete User (CommandStart\manage.ps1 userdelete)"
        Write-Host "  [6]  List All CLI Users (docker compose exec resqtrack-backend dotnet Backend.dll listcliusers)"
        Write-Host "  [7]  Open Full CommandStart Console (ResQ\CommandStart\manage.ps1 / manage.bat)"
        Write-Host "  [8]  Run Requirements Installer (ResQ\CommandStart\install_requirements.ps1)"
        Write-Host "  [9]  Docker Up & Build / DB Update (docker compose up -d --build / updatedatabase)"
        Write-Host "  [10] View ResQ\FRESHSTARTDOCKER.md CLI Cheat Sheet Summary"
        Write-Host "  [0]  Back"
        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray

        $rawChoice = Read-Host "Select CLI option [0-10]"
        if ($null -eq $rawChoice) { return }
        $choice = $rawChoice.Trim()
        try {
            switch ($choice) {
                '1'  { Invoke-ManageScript -ActionName 'createsuperadmin'; Pause-Launcher }
                '2'  { Invoke-ManageScript -ActionName 'createresponders'; Pause-Launcher }
                '3'  { Invoke-ManageScript -ActionName 'createcivilians'; Pause-Launcher }
                '4'  { Invoke-ManageScript -ActionName 'useredit'; Pause-Launcher }
                '5'  { Invoke-ManageScript -ActionName 'userdelete'; Pause-Launcher }
                '6'  {
                    Push-Location $resqRoot
                    try {
                        & docker compose exec resqtrack-backend dotnet Backend.dll listcliusers
                    } finally {
                        Pop-Location
                    }
                    Pause-Launcher
                }
                '7'  { Invoke-ManageScript; Pause-Launcher }
                '8'  {
                    if (-not (Test-Path $installReqPs1)) {
                        throw "Installer script not found at $installReqPs1"
                    }
                    Push-Location $commandStartDir
                    try {
                        & powershell -NoProfile -ExecutionPolicy Bypass -File $installReqPs1
                    } finally {
                        Pop-Location
                    }
                    Pause-Launcher
                }
                '9'  { Show-DockerUpAndDbMenu }
                '10' { Show-FreshStartSummary }
                '0'  { return }
                default {
                    Write-Host "[!] Invalid selection. Choose 0-10." -ForegroundColor Yellow
                }
            }
        } catch {
            Write-Host "[X] $($_.Exception.Message)" -ForegroundColor Red
            Pause-Launcher
        }
    }
}
