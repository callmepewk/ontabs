@echo off
chcp 65001 >nul
title OnTabs — Inicializador de Túnel Soberano
setlocal EnableDelayedExpansion

cd /d "%~dp0"

echo.
echo ====================================================================
echo   ONTABS — INICIALIZADOR DE TÚNEL SOBERANO
echo ====================================================================
echo.
echo Inicializando ambiente e serviços locais...
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start_tunnel.ps1"
set "EXIT_CODE=%ERRORLEVEL%"

if not "%EXIT_CODE%"=="0" (
    echo.
    echo ====================================================================
    echo   [ERRO] A inicialização do OnTabs não pôde ser concluída.
    echo   Código de saída: %EXIT_CODE%
    echo   Verifique as mensagens acima para diagnosticar a causa.
    echo ====================================================================
    echo.
    pause
    exit /b %EXIT_CODE%
)

exit /b 0

