@echo off
setlocal EnableExtensions DisableDelayedExpansion

if "%~1"=="" (
    echo Usage: Run-Migrator.bat ^<backend-folder^> [migrator-dll]
    exit /b 1
)
set "BACKEND_ROOT=%~f1"
set "MIGRATOR_DLL=C:\Deploy\migrator\onetouch.Migrator.dll"
if not "%~2"=="" set "MIGRATOR_DLL=%~f2"
set "CONFIG=%BACKEND_ROOT%\appsettings.Production.json"

if not exist "%MIGRATOR_DLL%" goto missing_files
if not exist "%CONFIG%" goto missing_files
where dotnet >nul 2>&1
if errorlevel 1 goto missing_files

if not exist "%BACKEND_ROOT%\app_offline.htm" (
    echo ERROR: Put the backend in maintenance by placing app_offline.htm in "%BACKEND_ROOT%" before migrating.
    exit /b 1
)

echo Select the environment for "%BACKEND_ROOT%" and review the databases before confirming.
rem Resolve log4net.config from the published Migrator folder.
for %%I in ("%MIGRATOR_DLL%") do pushd "%%~dpI"
if errorlevel 1 exit /b 1
dotnet "%MIGRATOR_DLL%" --config "%CONFIG%"
set "MIGRATION_EXIT=%ERRORLEVEL%"
popd
if not "%MIGRATION_EXIT%"=="0" (
    echo Migration failed or was canceled. Keep the backend offline and review the output.
    exit /b 1
)

echo Migration completed. Keep the backend offline and run Run-Seeder.bat for the same environment.
exit /b 0

:missing_files
echo ERROR: Migrator DLL, production settings, or dotnet is missing.
exit /b 1
