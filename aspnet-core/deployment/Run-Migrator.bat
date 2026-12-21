@echo off
setlocal EnableExtensions DisableDelayedExpansion

set "MIGRATOR_DLL=C:\Deploy\migrator\onetouch.Migrator.dll"
if not "%~2"=="" set "MIGRATOR_DLL=%~f2"

echo Select the target environment:
echo   1. Testing
echo   2. Staging
echo   3. Production
choice /C 123 /N /M "Enter 1, 2, or 3: "
if errorlevel 4 goto canceled
if errorlevel 3 goto production
if errorlevel 2 goto staging
if errorlevel 1 goto testing
goto canceled

:testing
set "ENVIRONMENT=Testing"
set "BACKEND_ROOT=C:\inetpub\wwwroot\OneTouchTest"
goto selected

:staging
set "ENVIRONMENT=Staging"
set "BACKEND_ROOT=C:\inetpub\wwwroot\OneTouch"
goto selected

:production
set "ENVIRONMENT=Production"
set "BACKEND_ROOT="
if not "%~1"=="" set "BACKEND_ROOT=%~f1"
if not defined BACKEND_ROOT set /p "BACKEND_ROOT=Enter the Production IIS backend physical path without quotes: "
if not defined BACKEND_ROOT goto canceled

:selected
if not "%~1"=="" set "BACKEND_ROOT=%~f1"
set "CONFIG=%BACKEND_ROOT%\appsettings.Production.json"
if not exist "%MIGRATOR_DLL%" goto missing
if not exist "%CONFIG%" goto missing
where dotnet >nul 2>&1
if errorlevel 1 goto missing

echo Target environment: %ENVIRONMENT%
echo Put all matching backend instances offline before migrating.
dotnet "%MIGRATOR_DLL%" --config "%CONFIG%" --environment "%ENVIRONMENT%"
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" echo Migration failed. Keep traffic offline and review the output.
pause
exit /b %RESULT%

:missing
echo ERROR: Migrator, configuration, or dotnet was not found.
pause
exit /b 1

:canceled
echo Migration canceled.
exit /b 1
