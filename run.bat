`@echo off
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

if not exist "server\node_modules" (
  echo Installing server dependencies...
  pushd server
  call npm install
  if errorlevel 1 (
    popd
    echo Server dependency installation failed.
    pause
    exit /b 1
  )
  popd
)

if not exist "client\node_modules" (
  echo Installing web app dependencies...
  pushd client
  call npm install
  if errorlevel 1 (
    popd
    echo Web app dependency installation failed.
    pause
    exit /b 1
  )
  popd
)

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
powershell -NoProfile -Command "$client=New-Object Net.Sockets.TcpClient;try{$client.Connect('127.0.0.1',4000);exit 1}catch{exit 0}finally{$client.Dispose()}" >nul 2>&1
if errorlevel 1 (
  echo Port 4000 is already in use. Close the other app using it, then run this file again.
  pause
  exit /b 1
)

echo Applying database migrations...
pushd server
call npm run db:deploy
if errorlevel 1 (
  popd
  echo Database migrations failed.
  pause
  exit /b 1
)

echo Creating demo accounts...
call npm run db:seed
if errorlevel 1 (
  popd
  echo Database seeding failed.
  pause
  exit /b 1
)
popd

echo Starting the API and web app...
start "EnergiaHub API" /D "%ROOT%server" cmd /k "npm run dev"
start "EnergiaHub Web" /D "%ROOT%client" cmd /k "npm run dev -- --port %WEB_PORT%"
timeout /t 5 /nobreak >nul
start "" "http://localhost:%WEB_PORT%"

echo EnergiaHub is starting at http://localhost:%WEB_PORT%
echo SQLite runs locally; Docker is not required. Keep both app command windows open while using the app.
echo Demo login: demo@energiahub.test / Demo@1234
echo Admin login: admin@energiahub.test / Admin@123
pause
