@echo off
setlocal EnableExtensions

rem Configure these two values for the staging server before running.
set "FE_SERVICE_NAME=CHANGE_ME_FE_SERVICE"
set "FE_DEPLOY_DIR=C:\CHANGE_ME\FE"

rem Put dist.rar in the same folder as this script, or change ARCHIVE below.
set "ARCHIVE=%~dp0dist.rar"
set "WORK_DIR=%TEMP%\SIIWII_FE_DEPLOY_%RANDOM%_%RANDOM%"
set "EXTRACT_DIR=%WORK_DIR%\extracted"
set "SOURCE_DIR="
set "EXTRACTOR="
set "COPY_FAILED=0"
set "START_FAILED=0"

if /i "%FE_SERVICE_NAME%"=="CHANGE_ME_FE_SERVICE" (
    echo ERROR: Set FE_SERVICE_NAME in this batch file.
    exit /b 2
)
if /i "%FE_DEPLOY_DIR%"=="C:\CHANGE_ME\FE" (
    echo ERROR: Set FE_DEPLOY_DIR in this batch file.
    exit /b 2
)
if not exist "%ARCHIVE%" (
    echo ERROR: Archive not found: "%ARCHIVE%"
    exit /b 2
)

where 7z.exe >nul 2>&1 && set "EXTRACTOR=7z.exe"
if not defined EXTRACTOR where 7za.exe >nul 2>&1 && set "EXTRACTOR=7za.exe"
if not defined EXTRACTOR if exist "%ProgramFiles%\7-Zip\7z.exe" set "EXTRACTOR=%ProgramFiles%\7-Zip\7z.exe"
if not defined EXTRACTOR if exist "%ProgramFiles(x86)%\7-Zip\7z.exe" set "EXTRACTOR=%ProgramFiles(x86)%\7-Zip\7z.exe"
if not defined EXTRACTOR if exist "%ProgramFiles%\WinRAR\WinRAR.exe" set "EXTRACTOR=%ProgramFiles%\WinRAR\WinRAR.exe"
if not defined EXTRACTOR if exist "%ProgramFiles(x86)%\WinRAR\WinRAR.exe" set "EXTRACTOR=%ProgramFiles(x86)%\WinRAR\WinRAR.exe"
if not defined EXTRACTOR (
    echo ERROR: 7-Zip or WinRAR was not found. Install one or add it to PATH.
    exit /b 2
)

if not exist "%FE_DEPLOY_DIR%\NUL" (
    echo ERROR: FE deployment directory does not exist: "%FE_DEPLOY_DIR%"
    exit /b 2
)

mkdir "%EXTRACT_DIR%" 2>nul
if errorlevel 1 (
    echo ERROR: Could not create temporary extraction folder.
    exit /b 2
)

echo Extracting "%ARCHIVE%"...
echo(%EXTRACTOR%| findstr /i "WinRAR.exe" >nul
if not errorlevel 1 (
    "%EXTRACTOR%" x -y -ibck "%ARCHIVE%" "%EXTRACT_DIR%\"
) else (
    "%EXTRACTOR%" x "%ARCHIVE%" "-o%EXTRACT_DIR%" -y
)
if errorlevel 1 (
    echo ERROR: Archive extraction failed.
    rmdir /s /q "%WORK_DIR%"
    exit /b 2
)

if exist "%EXTRACT_DIR%\dist\index.html" set "SOURCE_DIR=%EXTRACT_DIR%\dist"
if not defined SOURCE_DIR if exist "%EXTRACT_DIR%\index.html" set "SOURCE_DIR=%EXTRACT_DIR%"
if not defined SOURCE_DIR if exist "%EXTRACT_DIR%\ng\dist\index.html" set "SOURCE_DIR=%EXTRACT_DIR%\ng\dist"
if not defined SOURCE_DIR (
    echo ERROR: Could not find index.html in the archive's dist output.
    rmdir /s /q "%WORK_DIR%"
    exit /b 2
)

echo Stopping service "%FE_SERVICE_NAME%"...
net stop "%FE_SERVICE_NAME%"
if errorlevel 1 (
    echo ERROR: Could not stop the service. No files were copied.
    rmdir /s /q "%WORK_DIR%"
    exit /b 3
)

echo Copying files from "%SOURCE_DIR%" to "%FE_DEPLOY_DIR%"...
robocopy "%SOURCE_DIR%" "%FE_DEPLOY_DIR%" /E /COPY:DAT /DCOPY:DAT /R:2 /W:2
if errorlevel 8 set "COPY_FAILED=1"

echo Starting service "%FE_SERVICE_NAME%"...
net start "%FE_SERVICE_NAME%"
if errorlevel 1 set "START_FAILED=1"

rmdir /s /q "%WORK_DIR%"

if "%START_FAILED%"=="1" (
    echo ERROR: Deployment finished, but the service did not start. Start it manually.
    exit /b 5
)
if "%COPY_FAILED%"=="1" (
    echo ERROR: Copy failed. The service was restarted; review the Robocopy output.
    exit /b 4
)

echo Deployment completed successfully.
exit /b 0
