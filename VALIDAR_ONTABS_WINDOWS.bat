@echo off
chcp 65001 >nul
title OnTabs - Validacao nativa no Windows
cd /d "%~dp0"
rem Diretiva Mestre (secao 8): roda scripts\validate_native_windows.ps1 (npm ci, tsc, lint, vitest x2,
rem build, E2E, 3 ciclos do inicializador com tunel, porta ocupada, orfaos, Job Object).
rem Sem privilegio de administrador. O baseline de seguranca ja foi coletado em 2026-12-11.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\validate_native_windows.ps1" -SkipSecurityBaseline
echo.
echo Codigo de saida: %ERRORLEVEL%
echo Pressione uma tecla para fechar.
pause >nul
