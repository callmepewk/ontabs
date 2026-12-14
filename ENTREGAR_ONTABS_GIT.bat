@echo off
chcp 65001 >nul
title OnTabs - Entrega Git (commit e push do branch)
cd /d "%~dp0"
rem Diretiva Mestre (secao 13). So faz commit se a validacao nativa mais recente passou inteira.
rem Adiciona apenas os arquivos de scripts\git_delivery_manifest.txt, pede confirmacao, push sem force.
rem NAO faz merge em main (Human Gate do CTO).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\deliver_git.ps1"
echo.
echo Codigo de saida: %ERRORLEVEL%
pause
