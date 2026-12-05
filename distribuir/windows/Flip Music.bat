@echo off
title Flip Music
cd /d "%~dp0"
set "PATH=%~dp0runtime;%PATH%"
set "LUCCHESE_PYTHON=nenhum"
echo Flip Music ligado. Feche esta janela para desligar.
runtime\node.exe servidor.mjs --abrir
if errorlevel 1 pause
