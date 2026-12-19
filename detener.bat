@echo off
for /f "tokens=2" %%p in ('tasklist /FI "WINDOWTITLE eq Mercado Todo en Casa*" /FO LIST ^| findstr /I "PID:"') do taskkill /PID %%p /T /F
