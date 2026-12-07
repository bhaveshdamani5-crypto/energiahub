@echo off
setlocal
set "ROOT=%~dp0"
cd /d "%ROOT%"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is required. Install Node.js 20 or newer, then run this file again.
  pause
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo npm was not found. Reinstall Node.js with npm, then run this file again.
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%V in ('node -p "process.versions.node"') do set "NODE_MAJOR=%%V"
if %NODE_MAJOR% LSS 20 (
  echo Node.js 20 or newer is required. Current major version: %NODE_MAJOR%.
  pause
  exit /b 1
)

if not exist "server\.env" (
  copy "server\.env.example" "server\.env" >nul
  if errorlevel 1 (
    echo Could not create server\.env from its example.
    pause
    exit /b 1
  )
  node -e "const fs=require('fs');const crypto=require('crypto');const p='server/.env';const s=fs.readFileSync(p,'utf8').replace(/^JWT_SECRET=.*$/m,'JWT_SECRET='+crypto.randomBytes(32).toString('hex'));fs.writeFileSync(p,s)"
  if errorlevel 1 (
    echo Could not generate a local JWT secret.
    pause
    exit /b 1
  )
)

findstr /c:"file:" "server\.env" >nul
if errorlevel 1 (
  echo server\.env is not configured for SQLite.
  echo Set DATABASE_URL="file:./dev.db" in server\.env, then run this file again.
  pause
  exit /b 1
)

if not exist "client\.env.local" (
  copy "client\.env.local.example" "client\.env.local" >nul
  if errorlevel 1 (
    echo Could not create client\.env.local from its example.
    pause
    exit /b 1
  )
)

set "WEB_BUILD_STALE=0"
pushd client
powershell -NoProfile -Command "$build=Get-Item '.next/BUILD_ID' -ErrorAction SilentlyContinue;if(-not $build){exit 1};$paths=@('src','public','package.json','package-lock.json','next.config.mjs','postcss.config.mjs','tailwind.config.ts','tsconfig.json','.env','.env.local');foreach($path in $paths){if(Test-Path $path){$item=Get-Item $path;if($item.PSIsContainer){$changed=Get-ChildItem $path -File -Recurse | Where-Object {$_.LastWriteTimeUtc -gt $build.LastWriteTimeUtc} | Select-Object -First 1;if($changed){exit 1}}elseif($item.LastWriteTimeUtc -gt $build.LastWriteTimeUtc){exit 1}}};exit 0" >nul 2>&1
if errorlevel 1 set "WEB_BUILD_STALE=1"
popd

REM Reuse only a healthy EnergiaHub API and web app, not any process on those ports.
set "EXISTING_WEB_PORT="
for /f "delims=" %%P in ('powershell -NoProfile -Command "for($p=3000;$p -le 3099;$p++){try{$r=Invoke-WebRequest -UseBasicParsing -Uri ('http://127.0.0.1:'+$p) -TimeoutSec 1;if($r.StatusCode -eq 200 -and $r.Content.Contains('EnergiaHub')){Write-Output $p;exit 0}}catch{}};exit 1" 2^>nul') do set "EXISTING_WEB_PORT=%%P"
set "API_RUNNING=0"
powershell -NoProfile -Command "try{$r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4000/api/health' -TimeoutSec 2;if($r.StatusCode -eq 200){exit 0}}catch{};exit 1" >nul 2>&1
if not errorlevel 1 set "API_RUNNING=1"
if not "%EXISTING_WEB_PORT%"=="" if "%WEB_BUILD_STALE%"=="1" goto web_build_needs_shutdown
if not "%EXISTING_WEB_PORT%"=="" if "%API_RUNNING%"=="1" (
  echo EnergiaHub is already running at http://localhost:%EXISTING_WEB_PORT%.
  start "" "http://localhost:%EXISTING_WEB_PORT%"
  exit /b 0
)

if not exist "server\node_modules" (
  echo Installing server dependencies for the first run...
  pushd server
  call npm ci
  if errorlevel 1 (
    popd
    echo Server dependency installation failed.
    pause
    exit /b 1
  )
  popd
)

if not exist "client\node_modules" (
  echo Installing web app dependencies for the first run...
  pushd client
  call npm ci
  if errorlevel 1 (
    popd
    echo Web app dependency installation failed.
    pause
    exit /b 1
  )
  popd
)

set "SEED_DATABASE=0"
pushd server
node -e "require('dotenv').config({path:'.env',quiet:true});const fs=require('fs');const path=require('path');const url=process.env.DATABASE_URL||'';if(!url.startsWith('file:'))process.exit(2);let db=decodeURIComponent(url.slice(5).split('?')[0]);if(db.startsWith('//'))db=db.slice(2);process.exit(fs.existsSync(path.resolve(db))?0:1)"
set "DB_CHECK=%ERRORLEVEL%"
popd
if "%DB_CHECK%"=="2" (
  echo Could not resolve the SQLite database path from server\.env.
  pause
  exit /b 1
)
if "%DB_CHECK%"=="1" set "SEED_DATABASE=1"

echo Applying database migrations...
pushd server
call npm run db:deploy
if errorlevel 1 (
  popd
  echo Database migrations failed.
  pause
  exit /b 1
)

if "%SEED_DATABASE%"=="1" (
  echo Creating demo accounts for the new database...
  call npm run db:seed
  if errorlevel 1 (
    popd
    echo Database seeding failed.
    pause
    exit /b 1
  )
)
popd

if "%WEB_BUILD_STALE%"=="1" (
  echo Building the optimized web app for the first run or after changes...
  pushd client
  call npm run build
  if errorlevel 1 (
    popd
    echo Web app production build failed.
    pause
    exit /b 1
  )
  popd
)

if "%API_RUNNING%"=="0" (
  powershell -NoProfile -Command "$client=New-Object Net.Sockets.TcpClient;try{$client.Connect('127.0.0.1',4000);exit 0}catch{exit 1}finally{$client.Dispose()}" >nul 2>&1
  if not errorlevel 1 goto api_port_busy

  echo Starting the API on port 4000...
  start "EnergiaHub API" /D "%ROOT%server" cmd /k "npm run dev"
  echo Waiting for the API health check...
  powershell -NoProfile -Command "$deadline=(Get-Date).AddSeconds(45);do{try{$r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4000/api/health' -TimeoutSec 2;if($r.StatusCode -eq 200){exit 0}}catch{};Start-Sleep -Seconds 1}while((Get-Date) -lt $deadline);exit 1" >nul 2>&1
  if errorlevel 1 goto api_start_failed
)

if not "%EXISTING_WEB_PORT%"=="" goto use_existing_web
set "WEB_PORT=3000"
:find_web_port
powershell -NoProfile -Command "$client=New-Object Net.Sockets.TcpClient;try{$client.Connect('127.0.0.1',%WEB_PORT%);exit 1}catch{exit 0}finally{$client.Dispose()}" >nul 2>&1
if not errorlevel 1 goto web_port_free
set /a WEB_PORT+=1
if %WEB_PORT% geq 3100 (
  echo No available web port found between 3000 and 3099.
  pause
  exit /b 1
)
goto find_web_port

:web_port_free
echo Starting the web app on port %WEB_PORT%...
start "EnergiaHub Web" /D "%ROOT%client" cmd /k "npm run start -- --port %WEB_PORT%"
echo Waiting for the web app...
powershell -NoProfile -Command "$deadline=(Get-Date).AddSeconds(60);do{try{$r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:%WEB_PORT%' -TimeoutSec 3;if($r.StatusCode -eq 200){exit 0}}catch{};Start-Sleep -Seconds 1}while((Get-Date) -lt $deadline);exit 1" >nul 2>&1
if errorlevel 1 goto web_start_failed
goto open_app

:use_existing_web
set "WEB_PORT=%EXISTING_WEB_PORT%"

:open_app
start "" "http://localhost:%WEB_PORT%"

echo EnergiaHub is ready at http://localhost:%WEB_PORT%
echo API health check passed at http://localhost:4000/api/health
echo Keep the EnergiaHub API and web command windows open while using the app.
echo Demo login: demo@energiahub.test / Demo@1234
echo Admin login: admin@energiahub.test / Admin@123
pause
exit /b 0

:api_port_busy
echo Port 4000 is in use, but /api/health did not respond. Close the other service or configure the EnergiaHub API port and client URL.
pause
exit /b 1

:api_start_failed
echo The API did not become healthy within 45 seconds. Check the EnergiaHub API window for its startup error.
pause
exit /b 1

:web_build_needs_shutdown
echo The web app build is missing or outdated while EnergiaHub is running.
echo Close the existing EnergiaHub Web window, then run this file again to build it.
pause
exit /b 1

:web_start_failed
echo The web app did not respond within 60 seconds. Check the EnergiaHub Web window for its startup error.
pause
exit /b 1
