@echo off
setlocal
cd /d "%~dp0"
if not defined LOCAL_ADMIN_PASSWORD (
  echo Configure LOCAL_ADMIN_PASSWORD antes de iniciar.
  set /p LOCAL_ADMIN_PASSWORD="Nueva contraseña administrativa: "
)
set LOCAL_ADMIN_PASSWORD=%LOCAL_ADMIN_PASSWORD%
start "Mercado Todo en Casa" py -3.12 server.py --host 0.0.0.0 --port 8080
timeout /t 2 /nobreak >nul
start http://127.0.0.1:8080
