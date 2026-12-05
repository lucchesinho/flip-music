@echo off
title Lucchese Stem
cd /d "%~dp0"
set "PATH=%~dp0runtime;%PATH%"
set "LUCCHESE_PYTHON=nenhum"
echo Lucchese Stem ligado. Feche esta janela para desligar.
runtime\node.exe servidor.mjs --abrir
if errorlevel 1 pause
