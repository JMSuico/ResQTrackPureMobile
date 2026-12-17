function Test-PostgresContainerRunning {
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $psOut = & docker ps --filter "name=^resqtrack-postgres-primary$" --format "{{.Names}}|{{.Status}}" 2>&1 | Out-String
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevPref
    }
    if ($code -ne 0) {
        return $false
    }
    return ($psOut -match 'resqtrack-postgres-primary\|Up')
}

function Invoke-PostgresSqlQuery {
    param(
        [string]$Sql,
        [switch]$TuplesOnly
    )
    $psqlArgs = @('exec', '-i', 'resqtrack-postgres-primary', 'psql', '-U', 'postgres', '-d', 'ResQTrackDb', '-v', 'ON_ERROR_STOP=1', '-P', 'pager=off')
    if ($TuplesOnly) {
        $psqlArgs += @('-t', '-A', '-F', '|')
    }
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = $Sql | & docker @psqlArgs 2>&1
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevPref
    }
    if ($code -ne 0) {
        throw ($output | Out-String).Trim()
    }
    return ($output | Out-String)
}

function Get-SharedDatabaseTableCounts {
    $rawTables = Invoke-PostgresSqlQuery -TuplesOnly -Sql "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
    $tableNames = @($rawTables -split "`r?`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '^[A-Za-z0-9_]+$' })
    if ($tableNames.Count -eq 0) {
        return @()
    }

    $unionParts = foreach ($tbl in $tableNames) {
        "SELECT '$tbl' AS tbl, COUNT(*)::bigint AS cnt FROM `"$tbl`""
    }
    $countSql = ($unionParts -join " UNION ALL ") + " ORDER BY tbl;"
    $rawCounts = Invoke-PostgresSqlQuery -TuplesOnly -Sql $countSql

    $result = @()
    foreach ($line in ($rawCounts -split "`r?`n")) {
        $trimmed = $line.Trim()
        if ($trimmed -match '^([A-Za-z0-9_]+)\|(\d+)$') {
            $result += [PSCustomObject]@{
                Name = $Matches[1]
                Rows = [int64]$Matches[2]
            }
        }
    }
    return $result
}

function Show-TableRowsPreview {
    param([string]$TableName)

    if ($TableName -notmatch '^[A-Za-z0-9_]+$') {
        throw "Invalid table identifier: $TableName"
    }

    $colSql = "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '$TableName' ORDER BY ordinal_position;"
    $rawCols = Invoke-PostgresSqlQuery -TuplesOnly -Sql $colSql
    $columns = @($rawCols -split "`r?`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '^[A-Za-z0-9_]+$' })
    if ($columns.Count -eq 0) {
        Write-Host "[!] No columns found for table $TableName." -ForegroundColor Yellow
        return
    }

    $sensitiveCols = @('PasswordHash', 'PasswordSalt', 'TokenHash')
    $rawKeyword = Read-Host "Optional keyword filter across non-sensitive columns (Enter for all)"
    if ($null -eq $rawKeyword) { return }
    $keyword = $rawKeyword.Trim()

    $rawLimit = Read-Host "Row limit [default 10, max 50]"
    if ($null -eq $rawLimit) { return }
    $limitInput = $rawLimit.Trim()

    $limit = 10
    if ($limitInput -match '^\d+$') {
        $parsed = [int]$limitInput
        if ($parsed -ge 1 -and $parsed -le 50) {
            $limit = $parsed
        } elseif ($parsed -gt 50) {
            $limit = 50
            Write-Host "[i] Row limit capped at 50." -ForegroundColor Cyan
        }
    }

    $projections = @()
    $searchableCols = @()
    foreach ($col in $columns) {
        if ($sensitiveCols -contains $col) {
            $projections += "'***REDACTED***' AS `"$col`""
        } else {
            $projections += "CASE WHEN LENGTH(COALESCE(`"$col`"::text, '')) > 72 THEN LEFT(`"$col`"::text, 69) || '...' ELSE `"$col`"::text END AS `"$col`""
            $searchableCols += $col
        }
    }

    $whereClause = ""
    if (-not [string]::IsNullOrWhiteSpace($keyword) -and $searchableCols.Count -gt 0) {
        $escapedKw = $keyword.Replace("'", "''")
        $predicates = foreach ($sc in $searchableCols) {
            "COALESCE(`"$sc`"::text, '') ILIKE '%$escapedKw%'"
        }
        $whereClause = "WHERE " + ($predicates -join " OR ")
    }

    $orderClause = ""
    foreach ($candidate in @('CreatedAt', 'Timestamp', 'OccurredAt', 'UpdatedAt', 'Id')) {
        if ($columns -contains $candidate) {
            $orderClause = "ORDER BY `"$candidate`" DESC"
            break
        }
    }

    $selectSql = "SELECT " + ($projections -join ", ") + " FROM `"$TableName`" $whereClause $orderClause LIMIT $limit;"
    Write-Host ""
    Write-Host "=== Table: $TableName (limit $limit, sensitive columns redacted) ===" -ForegroundColor Cyan
    $tableOut = Invoke-PostgresSqlQuery -Sql $selectSql
    Write-Host $tableOut
}

function Invoke-CustomReadOnlySelect {
    Write-Host ""
    Write-Host "Read-only SELECT preview (single statement only; PasswordHash/PasswordSalt/TokenHash blocked)." -ForegroundColor Cyan
    $rawInput = Read-Host "SQL SELECT"
    if ($null -eq $rawInput) { return }
    $rawQuery = $rawInput.Trim()
    if ([string]::IsNullOrWhiteSpace($rawQuery)) { return }

    $cleanQuery = $rawQuery.TrimEnd(';').Trim()
    if ($cleanQuery -match ';') {
        Write-Host "[X] Multiple statements are not allowed in read-only preview." -ForegroundColor Red
        return
    }
    if ($cleanQuery -notmatch '^(?i)(SELECT|WITH)\b') {
        Write-Host "[X] Only read-only SELECT / WITH queries are allowed." -ForegroundColor Red
        return
    }
    if ($cleanQuery -match '(?i)\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE|COPY|VACUUM|REINDEX|CALL|DO|EXECUTE)\b') {
        Write-Host "[X] Write/DDL keywords are blocked in read-only preview." -ForegroundColor Red
        return
    }
    if ($cleanQuery -match '(?i)\b(PasswordHash|PasswordSalt|TokenHash)\b') {
        Write-Host "[X] Direct selection of PasswordHash, PasswordSalt, or TokenHash is blocked. Use table menu [1..N] for redacted preview." -ForegroundColor Red
        return
    }
    if ($cleanQuery -match '(?i)SELECT\s+\*\s+FROM\s+"?(Users|Sessions|VerificationTokenRecords)"?\b') {
        $blockedTable = $Matches[1]
        Write-Host "[X] SELECT * on $blockedTable is blocked to protect credential hashes/tokens. Select explicit columns or use table menu [1..N]." -ForegroundColor Red
        return
    }

    if ($cleanQuery -notmatch '(?i)\bLIMIT\s+\d+\b') {
        $cleanQuery = "$cleanQuery LIMIT 50"
        Write-Host "[i] Added automatic LIMIT 50 safety cap." -ForegroundColor DarkGray
    }

    $out = Invoke-PostgresSqlQuery -Sql "$cleanQuery;"
    Write-Host $out
}

function Show-SharedDatabaseBrowser {
    if (-not (Test-PostgresContainerRunning)) {
        Write-Host ""
        Write-Host "[!] WARNING: Container 'resqtrack-postgres-primary' is not running." -ForegroundColor Yellow
        Write-Host "    Start Docker first via Menu [4] -> [9] (or run 'docker compose up -d' inside ResQ)." -ForegroundColor Yellow
        Pause-Launcher
        return
    }

    $tables = @(Get-SharedDatabaseTableCounts)
    while ($true) {
        Write-Section "SHARED DATABASE INSPECTOR (resqtrack-postgres-primary / ResQTrackDb)"
        if ($tables.Count -eq 0) {
            Write-Host "[!] No user tables found in public schema." -ForegroundColor Yellow
        } else {
            for ($i = 0; $i -lt $tables.Count; $i++) {
                $num = $i + 1
                $t = $tables[$i]
                $padded = $t.Name.PadRight(32)
                Write-Host ("  [{0,2}] {1} ({2} rows)" -f $num, $padded, $t.Rows)
            }
        }
        Write-Host ""
        Write-Host "  [R] Refresh row counts   [S] Custom read-only SELECT preview   [0] Back" -ForegroundColor Cyan
        Write-Host "--------------------------------------------------------------------------------" -ForegroundColor DarkGray

        $rawInput = Read-Host "Select table [1-$($tables.Count)] or name, R, S, or 0"
        if ($null -eq $rawInput) { return }
        $inputChoice = $rawInput.Trim()
        try {
            $namedMatch = $tables | Where-Object { $_.Name -ieq $inputChoice } | Select-Object -First 1
            if ($inputChoice -eq '0') {
                return
            } elseif ($inputChoice -match '^(?i)R$') {
                $tables = @(Get-SharedDatabaseTableCounts)
            } elseif ($inputChoice -match '^(?i)S$') {
                Invoke-CustomReadOnlySelect
                Pause-Launcher
            } elseif ($inputChoice -match '^\d+$') {
                $idx = [int]$inputChoice
                if ($idx -ge 1 -and $idx -le $tables.Count) {
                    Show-TableRowsPreview -TableName $tables[$idx - 1].Name
                    Pause-Launcher
                } else {
                    Write-Host "[!] Table number out of range (1-$($tables.Count))." -ForegroundColor Yellow
                }
            } elseif ($null -ne $namedMatch) {
                Show-TableRowsPreview -TableName $namedMatch.Name
                Pause-Launcher
            } else {
                Write-Host "[!] Invalid selection." -ForegroundColor Yellow
            }
        } catch {
            Write-Host "[X] $($_.Exception.Message)" -ForegroundColor Red
            Pause-Launcher
        }
    }
}
