@echo off
setlocal EnableExtensions DisableDelayedExpansion

set "SEED_DLL=C:\Deploy\seeder\onetouch.Seeder.dll"
set "EXPECTED_VERSION=21"
set "CHECK_LOG="
if not "%~2"=="" set "SEED_DLL=%~f2"

echo Select the target environment:
echo   1. Testing
echo   2. Staging
echo   3. Production
choice /C 123 /N /M "Enter 1, 2, or 3: "
set "ENVIRONMENT_CHOICE=%ERRORLEVEL%"
if "%ENVIRONMENT_CHOICE%"=="1" (
    set "ENVIRONMENT=Testing"
    set "BACKEND_ROOT=C:\inetpub\wwwroot\OneTouchTest"
) else if "%ENVIRONMENT_CHOICE%"=="2" (
    set "ENVIRONMENT=Staging"
    set "BACKEND_ROOT=C:\inetpub\wwwroot\OneTouch"
) else if "%ENVIRONMENT_CHOICE%"=="3" (
    set "ENVIRONMENT=Production"
    set "BACKEND_ROOT="
    if not "%~1"=="" set "BACKEND_ROOT=%~f1"
    if not defined BACKEND_ROOT set /p "BACKEND_ROOT=Enter the Production IIS backend physical path without quotes: "
    if not defined BACKEND_ROOT goto canceled
    powershell.exe -NoProfile -NonInteractive -Command ^
        "$path = $env:BACKEND_ROOT; if ($path -notmatch '^[A-Za-z]:\\' -or $path.IndexOfAny([IO.Path]::GetInvalidPathChars()) -ge 0) { Write-Host 'ERROR: Enter an absolute local folder path such as C:\inetpub\wwwroot\YourBackend.'; exit 1 }; exit 0"
    if errorlevel 1 goto failed
) else (
    goto canceled
)
if not "%~1"=="" set "BACKEND_ROOT=%~f1"
set "CONFIG=%BACKEND_ROOT%\appsettings.Production.json"
set "CHECK_LOG=%TEMP%\onetouch-%ENVIRONMENT%-seed-%RANDOM%-%RANDOM%.log"

if not exist "%SEED_DLL%" (
    echo ERROR: Seeder DLL not found at "%SEED_DLL%".
    goto failed
)
if not exist "%CONFIG%" (
    echo ERROR: Settings file not found at "%CONFIG%".
    goto failed
)
if not exist "%BACKEND_ROOT%\Assets\" (
    echo ERROR: Assets folder not found at "%BACKEND_ROOT%\Assets".
    goto failed
)
where.exe dotnet >nul 2>&1
if errorlevel 1 (
    echo ERROR: dotnet was not found on PATH.
    goto failed
)

if /I "%ENVIRONMENT%"=="Production" if not exist "%BACKEND_ROOT%\app_offline.htm" (
    echo ERROR: Put the production backend in maintenance before seeding.
    goto failed
)

echo Checking seed status for databases registered as %ENVIRONMENT%...
call :check
if "%CHECK_EXIT%"=="0" goto ready
if not "%CHECK_EXIT%"=="2" goto failed

call :check_iis
if errorlevel 1 goto failed
choice /C YN /M "Apply seed version %EXPECTED_VERSION% to the %ENVIRONMENT% databases listed above"
if not "%ERRORLEVEL%"=="1" goto canceled

call :check_iis
if errorlevel 1 goto failed
dotnet "%SEED_DLL%" --config "%CONFIG%" --content-root "%BACKEND_ROOT%" --environment "%ENVIRONMENT%" --apply --maintenance-confirmed --command-timeout 300
if errorlevel 1 goto failed

echo Verifying seed status...
call :check
if not "%CHECK_EXIT%"=="0" goto failed
goto ready

:check
dotnet "%SEED_DLL%" --config "%CONFIG%" --environment "%ENVIRONMENT%" --check --command-timeout 300 > "%CHECK_LOG%" 2>&1
set "CHECK_EXIT=%ERRORLEVEL%"
type "%CHECK_LOG%"
if not "%CHECK_EXIT%"=="0" if not "%CHECK_EXIT%"=="2" exit /b 0
findstr /C:"version=%EXPECTED_VERSION% " "%CHECK_LOG%" >nul
if errorlevel 1 (
    echo ERROR: Published Seeder did not report expected version %EXPECTED_VERSION%.
    set "CHECK_EXIT=1"
)
exit /b 0

:check_iis
powershell.exe -NoProfile -NonInteractive -Command ^
    "$ErrorActionPreference = 'Stop';" ^
    "try {" ^
    "    Add-Type -Path (Join-Path $env:windir 'System32\inetsrv\Microsoft.Web.Administration.dll');" ^
    "    $backendRoot = [IO.Path]::GetFullPath($env:BACKEND_ROOT).TrimEnd([char]92);" ^
    "    $iis = New-Object Microsoft.Web.Administration.ServerManager;" ^
    "    $matched = $false; $blocked = $false;" ^
    "    try {" ^
    "        foreach ($site in $iis.Sites) {" ^
    "            foreach ($app in $site.Applications) {" ^
    "                $root = $app.VirtualDirectories['/'];" ^
    "                if ($null -eq $root -or [string]::IsNullOrWhiteSpace($root.PhysicalPath)) { continue };" ^
    "                $path = [Environment]::ExpandEnvironmentVariables($root.PhysicalPath);" ^
    "                if ([IO.Path]::GetFullPath($path).TrimEnd([char]92) -ine $backendRoot) { continue };" ^
    "                $matched = $true;" ^
    "                $pool = $iis.ApplicationPools[$app.ApplicationPoolName];" ^
    "                if ($null -eq $pool) { throw ('No application pool found for ' + $site.Name + $app.Path); };" ^
    "                $siteState = [string]$site.State; $poolState = [string]$pool.State;" ^
    "                $workers = $pool.WorkerProcesses.Count;" ^
    "                Write-Host ('IIS site {0} ({1}), application {2}, pool {3} ({4}), workers: {5}' -f $site.Name, $siteState, $app.Path, $pool.Name, $poolState, $workers);" ^
    "                if ($workers -ne 0 -or ($siteState -ne 'Stopped' -and $poolState -ne 'Stopped')) { $blocked = $true };" ^
    "            };" ^
    "        };" ^
    "    } finally { $iis.Dispose(); };" ^
    "    if (-not $matched) { throw ('No IIS application uses ' + $backendRoot + '. Check the backend physical path for ' + $env:ENVIRONMENT + '.'); };" ^
    "    if ($blocked) { throw 'Every matching application must have its site or pool stopped and no IIS workers in its pool.'; };" ^
    "} catch { Write-Host ('ERROR: Cannot confirm IIS maintenance status. ' + $_.Exception.Message); exit 1 };" ^
    "exit 0"
exit /b %ERRORLEVEL%

:ready
if exist "%CHECK_LOG%" del /q "%CHECK_LOG%" >nul 2>&1
echo SUCCESS: All selected %ENVIRONMENT% databases are ready at seed version %EXPECTED_VERSION%.
pause
exit /b 0

:canceled
if defined CHECK_LOG if exist "%CHECK_LOG%" del /q "%CHECK_LOG%" >nul 2>&1
echo Apply canceled.
pause
exit /b 1

:failed
if defined CHECK_LOG if exist "%CHECK_LOG%" del /q "%CHECK_LOG%" >nul 2>&1
echo FAILED: Review the message above.
pause
exit /b 1
 