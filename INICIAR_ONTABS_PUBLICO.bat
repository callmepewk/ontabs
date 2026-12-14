@echo off
chcp 65001 >nul
title OnTabs
cd /d "%~dp0"
rem Diretiva Mestre (secao 9): o inicializador normal (INICIAR_ONTABS.bat) ja abre o acesso remoto pelo
rem Quick Tunnel. Este atalho existia na Diretiva 007, quando o padrao era so local; agora faz o mesmo
rem que o INICIAR_ONTABS.bat e pode ser apagado. Para usar sem tunel: start_tunnel.ps1 -LocalOnly
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start_tunnel.ps1"
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" (
    echo.
    echo   [ERRO] A inicializacao do OnTabs nao pode ser concluida. Codigo: %EXIT_CODE%
    echo.
    pause
)
exit /b %EXIT_CODE%
