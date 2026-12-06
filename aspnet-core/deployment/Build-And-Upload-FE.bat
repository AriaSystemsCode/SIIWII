@echo off
setlocal EnableExtensions

set "ANGULAR_DIR=C:\Hassan\SIIWII\angular"
set "DIST_DIR=%ANGULAR_DIR%\dist"
set "ARCHIVE=%ANGULAR_DIR%\dist.rar"
set "FTP_URL=ftp://162.245.190.120/ariaftp/Hassan/build/dist.rar"
set "FTP_FILE=%ARCHIVE%"
set "RAR_EXE="

if not exist "%ANGULAR_DIR%\node_modules\.bin\ng.cmd" (
    echo ERROR: Angular CLI not found. Run npm/yarn install in "%ANGULAR_DIR%" first.
    exit /b 2
)

echo Building Angular frontend...
pushd "%ANGULAR_DIR%"
call "%ANGULAR_DIR%\node_modules\.bin\ng.cmd" build --aot --output-hashing=all
if errorlevel 1 (
    popd
    echo ERROR: Angular build failed.
    exit /b 3
)

if not exist "%DIST_DIR%\assets\NUL" (
    popd
    echo ERROR: Build completed, but the assets folder was not found: "%DIST_DIR%\assets"
    exit /b 4
)

echo Removing environment-specific app configuration files...
if exist "%DIST_DIR%\assets\appconfig.json" del /q "%DIST_DIR%\assets\appconfig.json"
if exist "%DIST_DIR%\assets\appconfig.production.json" del /q "%DIST_DIR%\assets\appconfig.production.json"
if exist "%DIST_DIR%\assets\appconfig.json" (
    popd
    echo ERROR: Could not remove appconfig.json.
    exit /b 5
)
if exist "%DIST_DIR%\assets\appconfig.production.json" (
    popd
    echo ERROR: Could not remove appconfig.production.json.
    exit /b 5
)

for /f "delims=" %%R in ('where Rar.exe 2^>nul') do if not defined RAR_EXE set "RAR_EXE=%%R"
if not defined RAR_EXE if exist "%ProgramFiles%\WinRAR\Rar.exe" set "RAR_EXE=%ProgramFiles%\WinRAR\Rar.exe"
if not defined RAR_EXE if exist "%ProgramFiles(x86)%\WinRAR\Rar.exe" set "RAR_EXE=%ProgramFiles(x86)%\WinRAR\Rar.exe"
if not defined RAR_EXE (
    popd
    echo ERROR: WinRAR command-line tool Rar.exe was not found. Install WinRAR or add Rar.exe to PATH.
    exit /b 6
)

if exist "%ARCHIVE%" del /q "%ARCHIVE%"
if exist "%ARCHIVE%" (
    popd
    echo ERROR: Could not replace the previous archive: "%ARCHIVE%"
    exit /b 7
)

echo Creating "%ARCHIVE%"...
"%RAR_EXE%" a -r -idq "%ARCHIVE%" "dist"
if errorlevel 1 (
    popd
    echo ERROR: RAR creation failed.
    exit /b 8
)
popd

set /p "FTP_USER=FTP username: "
if not defined FTP_USER (
    echo ERROR: FTP username is required.
    exit /b 9
)

echo Uploading "%FTP_FILE%" to "%FTP_URL%"...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$secure=Read-Host 'FTP password' -AsSecureString; $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure); try { $password=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr); $request=[Net.FtpWebRequest]::Create($env:FTP_URL); $request.Method=[Net.WebRequestMethods+Ftp]::UploadFile; $request.Credentials=[Net.NetworkCredential]::new($env:FTP_USER,$password); $request.UseBinary=$true; $request.UsePassive=$true; $request.KeepAlive=$false; $bytes=[IO.File]::ReadAllBytes($env:FTP_FILE); $request.ContentLength=$bytes.Length; $stream=$request.GetRequestStream(); try { $stream.Write($bytes,0,$bytes.Length) } finally { $stream.Close() }; $response=$request.GetResponse(); Write-Host $response.StatusDescription; $response.Close() } catch { Write-Error $_; exit 1 } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }"
if errorlevel 1 (
    echo ERROR: FTP upload failed. Check the credentials and FTP access to the destination folder.
    exit /b 10
)

echo Build, archive, and FTP upload completed successfully.
exit /b 0
